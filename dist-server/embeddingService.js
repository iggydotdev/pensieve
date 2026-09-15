"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmbeddingService = void 0;
exports.cosineSimilarity = cosineSimilarity;
exports.getEmbeddingService = getEmbeddingService;
/**
 * Embedding Service — Real dense vector embeddings via Ollama.
 *
 * Uses Ollama's /api/embed endpoint (nomic-embed-text or user-selected model)
 * to compute real dense vector representations for document chunks.
 *
 * Graceful degradation: if Ollama is offline, embedding operations are skipped
 * and hybrid search falls back to keyword + graph signals only.
 */
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const node_crypto_1 = require("node:crypto");
const jarvisSettings_1 = require("./jarvisSettings");
const gitService_1 = require("./gitService");
const vaultStorage_1 = require("./vaultStorage");
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const DEFAULT_EMBED_MODEL = process.env.JARVIS_EMBED_MODEL || 'nomic-embed-text';
function simpleHash(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        const chr = text.charCodeAt(i);
        hash = ((hash << 5) - hash) + chr;
        hash |= 0;
    }
    return hash.toString(36);
}
function cosineSimilarity(a, b) {
    if (a.length !== b.length || a.length === 0)
        return 0;
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dotProduct / denom;
}
class EmbeddingService {
    model;
    cache = new Map();
    available = null;
    availabilityCheckedAt = 0;
    getModel() { return this.model; }
    cachePath;
    constructor(model, vaultPath = (0, gitService_1.getVaultPath)()) {
        this.model = model || DEFAULT_EMBED_MODEL;
        this.cachePath = path_1.default.join((0, vaultStorage_1.vaultStateDir)(vaultPath), 'embeddings-' + (0, node_crypto_1.createHash)('sha256').update(this.model).digest('hex').slice(0, 16) + '.json');
    }
    /**
     * Check if Ollama embedding model is available.
     */
    async isAvailable() {
        if (this.available !== null && Date.now() - this.availabilityCheckedAt < 10000)
            return this.available;
        this.availabilityCheckedAt = Date.now();
        try {
            const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
            if (!res.ok) {
                this.available = false;
                return false;
            }
            const data = await res.json();
            const models = (data.models || []).map((m) => m.name);
            const available = models.some((m) => (m.includes(':') ? m : m + ':latest') === (this.model.includes(':') ? this.model : this.model + ':latest'));
            this.available = available;
            if (!available) {
                console.log(`[EmbeddingService] Model '${this.model}' not found in Ollama. Available: ${models.join(', ')}`);
            }
            return available;
        }
        catch {
            this.available = false;
            return false;
        }
    }
    /**
     * Reset availability cache (e.g. after user pulls a new model).
     */
    resetAvailability() {
        this.available = null;
        this.availabilityCheckedAt = 0;
    }
    /**
     * Embed a single text string into a dense vector.
     */
    async embedText(text) {
        if (!(await this.isAvailable()))
            return null;
        try {
            const res = await fetch(`${OLLAMA_BASE_URL}/api/embed`, {
                signal: AbortSignal.timeout(15000),
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: this.model,
                    input: text.slice(0, 8000), // truncate to model context window
                }),
            });
            if (!res.ok)
                return null;
            const data = await res.json();
            // Ollama /api/embed returns { embeddings: [[...]] }
            if (data.embeddings && Array.isArray(data.embeddings) && data.embeddings.length > 0) {
                return data.embeddings[0];
            }
            return null;
        }
        catch {
            return null;
        }
    }
    /**
     * Embed a batch of texts. Returns array of vectors (null for failures).
     */
    async embedBatch(texts) {
        if (!(await this.isAvailable()))
            return texts.map(() => null);
        const results = [];
        // Process in batches of 10 to avoid overwhelming Ollama
        const batchSize = 10;
        for (let i = 0; i < texts.length; i += batchSize) {
            const batch = texts.slice(i, i + batchSize);
            const batchResults = await Promise.all(batch.map((t) => this.embedText(t)));
            results.push(...batchResults);
        }
        return results;
    }
    /**
     * Embed document chunks and store in cache.
     */
    async embedChunks(chunks, commitHash) {
        const embeddings = [];
        // Check cache for existing embeddings
        const toEmbed = [];
        chunks.forEach((chunk, idx) => {
            const hash = simpleHash(chunk.content);
            const cached = this.cache.get(chunk.id);
            if (cached && cached.contentHash === hash) {
                embeddings[idx] = cached;
            }
            else {
                toEmbed.push({ idx, chunk, hash });
            }
        });
        if (toEmbed.length > 0) {
            console.log(`[EmbeddingService] Computing ${toEmbed.length} new embeddings (${chunks.length - toEmbed.length} cached)...`);
            const texts = toEmbed.map((t) => t.chunk.content);
            const vectors = await this.embedBatch(texts);
            toEmbed.forEach((item, i) => {
                const vector = vectors[i];
                if (vector) {
                    const entry = {
                        chunkId: item.chunk.id,
                        documentId: item.chunk.documentId,
                        vector,
                        contentHash: item.hash,
                    };
                    this.cache.set(item.chunk.id, entry);
                    embeddings[item.idx] = entry;
                }
            });
        }
        // Save cache
        if (toEmbed.length > 0)
            await this.saveCache(commitHash);
        return embeddings.filter(Boolean);
    }
    /**
     * Search for most similar chunks to a query vector.
     */
    searchByVector(queryVector, chunkEmbeddings, limit = 10) {
        const scored = chunkEmbeddings
            .map((emb) => ({
            chunkId: emb.chunkId,
            documentId: emb.documentId,
            score: cosineSimilarity(queryVector, emb.vector),
        }))
            .filter((r) => r.score > 0.1)
            .sort((a, b) => b.score - a.score);
        return scored.slice(0, limit);
    }
    /**
     * Load cached embeddings from disk.
     */
    async loadCache() {
        try {
            if (await fs_extra_1.default.pathExists(this.cachePath)) {
                const data = await fs_extra_1.default.readJson(this.cachePath);
                if (data.model === this.model && data.chunks) {
                    this.cache.clear();
                    data.chunks.forEach((c) => this.cache.set(c.chunkId, c));
                    console.log(`[EmbeddingService] Loaded ${this.cache.size} cached embeddings.`);
                }
            }
        }
        catch {
            // Ignore corrupt cache
        }
    }
    async saveCache(commitHash) {
        try {
            await fs_extra_1.default.mkdirp(path_1.default.dirname(this.cachePath));
            const data = {
                model: this.model,
                commitHash,
                chunks: Array.from(this.cache.values()),
            };
            await fs_extra_1.default.writeJson(this.cachePath, data);
        }
        catch (e) {
            console.warn('[EmbeddingService] Failed to save cache:', e);
        }
    }
    async clearCache() { this.cache.clear(); await this.saveCache('rebuilding'); }
    getCachedEmbeddings() {
        return Array.from(this.cache.values());
    }
}
exports.EmbeddingService = EmbeddingService;
const instances = new Map();
function getEmbeddingService(vaultPath = (0, gitService_1.getVaultPath)()) {
    const model = (0, jarvisSettings_1.configuredEmbeddingModel)(vaultPath);
    const key = vaultPath + '\0' + model;
    let instance = instances.get(key);
    if (!instance) {
        instance = new EmbeddingService(model, vaultPath);
        instances.set(key, instance);
    }
    return instance;
}
