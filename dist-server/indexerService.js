"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IndexerService = void 0;
exports.getIndexerService = getIndexerService;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const vaultStorage_1 = require("./vaultStorage");
const gitService_1 = require("./gitService");
const markdownParser_1 = require("./markdownParser");
const embeddingService_1 = require("./embeddingService");
async function parseDocumentFile(fullPath, commit) {
    try {
        return await (0, markdownParser_1.parseDocumentFile)((0, vaultStorage_1.safeVaultPath)(path_1.default.dirname(fullPath), path_1.default.basename(fullPath)), commit);
    }
    catch (err) {
        console.warn('[IndexerService] Skipping unsafe file:', fullPath);
        return null;
    }
}
class IndexerService {
    vaultPath;
    indexPath;
    documents = new Map();
    currentState = null;
    constructor(vaultPath) {
        this.vaultPath = vaultPath || (0, gitService_1.getVaultPath)();
        this.indexPath = path_1.default.join((0, vaultStorage_1.vaultStateDir)(this.vaultPath), 'index_state.json');
    }
    setVaultPath(dir) {
        this.vaultPath = path_1.default.resolve(dir);
        this.indexPath = path_1.default.join((0, vaultStorage_1.vaultStateDir)(this.vaultPath), 'index_state.json');
        this.documents.clear();
        this.currentState = null;
    }
    async getStoredIndexState() {
        if (this.currentState)
            return this.currentState;
        try {
            if (await fs_extra_1.default.pathExists(this.indexPath)) {
                this.currentState = await fs_extra_1.default.readJson(this.indexPath);
                return this.currentState;
            }
        }
        catch (e) {
            console.warn('[IndexerService] Error loading stored index state:', e);
        }
        return null;
    }
    async saveIndexState(state) {
        this.currentState = state;
        try {
            await fs_extra_1.default.mkdirp(path_1.default.dirname(this.indexPath));
            await fs_extra_1.default.writeJson(this.indexPath, state, { spaces: 2 });
        }
        catch (e) {
            console.warn('[IndexerService] Error saving index state:', e);
        }
    }
    async fullIndex() {
        console.log(`[IndexerService] Rebuilding full index at ${this.vaultPath}...`);
        const commitHash = await (0, gitService_1.getLatestCommitHash)(this.vaultPath);
        await fs_extra_1.default.mkdirp(this.vaultPath);
        const files = (await fs_extra_1.default.readdir(this.vaultPath)).filter((f) => f.endsWith('.md'));
        this.documents.clear();
        for (const filename of files) {
            const fullPath = path_1.default.join(this.vaultPath, filename);
            const doc = await parseDocumentFile(fullPath, commitHash);
            if (doc) {
                this.documents.set(doc.id, doc);
            }
        }
        const structure = this.buildStructures(Array.from(this.documents.values()));
        // Compute real dense vector embeddings (non-blocking, graceful fallback)
        await this.computeEmbeddings(Array.from(this.documents.values()), commitHash);
        const newState = {
            repositoryCommit: commitHash,
            indexedAt: new Date().toISOString(),
            documentCount: this.documents.size,
            structure,
        };
        await this.saveIndexState(newState);
        console.log(`[IndexerService] Full index completed: ${this.documents.size} documents anchored to ${commitHash}.`);
        return newState;
    }
    async rebuildEmbeddings() {
        const embedder = (0, embeddingService_1.getEmbeddingService)(this.vaultPath);
        embedder.resetAvailability();
        if (!await embedder.isAvailable())
            throw new Error('Embedding model is unavailable. Start Ollama and install the selected model, then retry.');
        const docs = await this.getAllDocuments();
        await embedder.clearCache();
        const chunks = docs.flatMap(doc => (0, markdownParser_1.chunkDocument)(doc).map(chunk => ({ id: chunk.id, documentId: chunk.documentId, content: chunk.content })));
        const result = await embedder.embedChunks(chunks, await (0, gitService_1.getLatestCommitHash)(this.vaultPath));
        if (result.length !== chunks.length)
            throw new Error('Some embeddings could not be generated. Retry the rebuild.');
    }
    async incrementalIndex() {
        console.log('[IndexerService] Running incremental index check...');
        const currentCommit = await (0, gitService_1.getLatestCommitHash)(this.vaultPath);
        const stored = await this.getStoredIndexState();
        if (this.documents.size === 0 || !stored || !stored.repositoryCommit || stored.repositoryCommit === 'initial') {
            return this.fullIndex();
        }
        if (stored.repositoryCommit === currentCommit && this.documents.size > 0) {
            console.log('[IndexerService] Index already up to date with commit:', currentCommit);
            // Also repair embeddings skipped while Ollama was offline, even without a new commit.
            await this.computeEmbeddings(Array.from(this.documents.values()), currentCommit);
            return stored;
        }
        // Populate documents map if empty in memory
        if (this.documents.size === 0) {
            const files = (await fs_extra_1.default.readdir(this.vaultPath)).filter((f) => f.endsWith('.md'));
            for (const filename of files) {
                const fullPath = path_1.default.join(this.vaultPath, filename);
                const doc = await parseDocumentFile(fullPath, currentCommit);
                if (doc)
                    this.documents.set(doc.id, doc);
            }
        }
        const diff = await (0, gitService_1.getChangedFilesBetweenCommits)(stored.repositoryCommit, 'HEAD', this.vaultPath);
        console.log(`[IndexerService] Incremental diff: ${diff.added.length} added, ${diff.modified.length} modified, ${diff.deleted.length} deleted.`);
        // Remove deleted files
        diff.deleted.forEach((file) => {
            const id = path_1.default.basename(file);
            this.documents.delete(id);
        });
        // Re-index added & modified
        const toUpdate = Array.from(new Set([...diff.added, ...diff.modified])).filter((f) => f.endsWith('.md'));
        for (const file of toUpdate) {
            const fullPath = path_1.default.isAbsolute(file) ? file : path_1.default.join(this.vaultPath, file);
            const doc = await parseDocumentFile(fullPath, currentCommit);
            if (doc) {
                this.documents.set(doc.id, doc);
            }
        }
        const structure = this.buildStructures(Array.from(this.documents.values()));
        // Re-embed changed documents only
        if (toUpdate.length > 0) {
            const changedDocs = toUpdate
                .map((f) => this.documents.get(path_1.default.basename(f)))
                .filter(Boolean);
            await this.computeEmbeddings(changedDocs, currentCommit);
        }
        const newState = {
            repositoryCommit: currentCommit,
            indexedAt: new Date().toISOString(),
            documentCount: this.documents.size,
            structure,
        };
        await this.saveIndexState(newState);
        return newState;
    }
    /**
     * Compute real dense vector embeddings for document chunks via Ollama.
     * Non-blocking: if Ollama is offline, this silently does nothing.
     */
    async computeEmbeddings(docs, commitHash) {
        const embedder = (0, embeddingService_1.getEmbeddingService)(this.vaultPath);
        try {
            if (!(await embedder.isAvailable()))
                return;
            const chunks = [];
            for (const doc of docs) {
                const docChunks = (0, markdownParser_1.chunkDocument)(doc);
                docChunks.forEach((c) => {
                    chunks.push({ id: c.id, documentId: c.documentId, content: c.content });
                });
            }
            if (chunks.length > 0) {
                await embedder.embedChunks(chunks, commitHash);
            }
        }
        catch (e) {
            console.warn('[IndexerService] Embedding computation skipped (Ollama offline):', e);
        }
    }
    buildStructures(docs) {
        const termsMap = {};
        const termFrequencies = [];
        const nodes = [];
        const links = [];
        docs.forEach((doc) => {
            // 1. Build FTS Term Index
            const words = `${doc.title} ${doc.tags.join(' ')} ${doc.content}`
                .toLowerCase()
                .replace(/[^a-z0-9_\-\s]/g, ' ')
                .split(/\s+/)
                .filter((w) => w.length > 2);
            const termFreq = {};
            words.forEach((w) => {
                if (!termsMap[w])
                    termsMap[w] = [];
                if (!termsMap[w].includes(doc.id))
                    termsMap[w].push(doc.id);
                termFreq[w] = (termFreq[w] || 0) + 1;
            });
            termFrequencies.push({
                documentId: doc.id,
                terms: termFreq,
            });
            // 2. Build Graph Node
            nodes.push({
                id: doc.id,
                filename: doc.id,
                title: doc.title,
                type: doc.frontmatter.type || 'note',
                status: doc.frontmatter.status || 'active',
                tags: doc.tags,
            });
            // 3. Build Graph Links
            doc.links.forEach((target) => {
                links.push({
                    source: doc.id,
                    target,
                });
            });
        });
        return {
            fullTextSearch: {
                documentCount: docs.length,
                terms: termsMap,
            },
            knowledgeGraph: {
                nodes,
                links,
            },
            // Keep backward compat: the "embeddings" field now stores term frequencies
            // Real dense vectors are managed by EmbeddingService separately
            embeddings: termFrequencies,
        };
    }
    getVaultPath() { return this.vaultPath; }
    async getAllDocuments() {
        if (this.documents.size === 0) {
            await this.incrementalIndex();
        }
        return Array.from(this.documents.values());
    }
    async getDocument(id) {
        const cleanId = id.endsWith('.md') ? id : `${id}.md`;
        if (this.documents.has(cleanId)) {
            return this.documents.get(cleanId);
        }
        const fullPath = (0, vaultStorage_1.safeVaultPath)(this.vaultPath, cleanId);
        if (await fs_extra_1.default.pathExists(fullPath)) {
            const commit = await (0, gitService_1.getLatestCommitHash)(this.vaultPath);
            const doc = await parseDocumentFile(fullPath, commit);
            if (doc) {
                this.documents.set(doc.id, doc);
                return doc;
            }
        }
        return null;
    }
    /**
     * BM25-style weighted keyword search (Signal 1 of hybrid retrieval).
     */
    async searchWeighted(query, limit = 20) {
        const docs = await this.getAllDocuments();
        const cleanQ = query.trim().toLowerCase();
        if (!cleanQ) {
            return docs.map((d) => ({ document: d, score: 1 }));
        }
        const tokens = cleanQ.split(/\s+/).filter((t) => t.length > 0);
        const scored = [];
        docs.forEach((doc) => {
            let score = 0;
            const titleLower = doc.title.toLowerCase();
            const filenameLower = doc.id.toLowerCase();
            const contentLower = doc.content.toLowerCase();
            tokens.forEach((t) => {
                // Weighted relevance
                if (titleLower.includes(t))
                    score += 10;
                if (filenameLower.includes(t))
                    score += 8;
                if (doc.tags.some((tag) => tag.toLowerCase().includes(t)))
                    score += 6;
                if (doc.links.some((l) => l.toLowerCase().includes(t)))
                    score += 4;
                if (contentLower.includes(t))
                    score += 2;
            });
            if (score > 0) {
                scored.push({ document: doc, score });
            }
        });
        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, limit);
    }
}
exports.IndexerService = IndexerService;
const instances = new Map();
function getIndexerService(vaultPath = (0, gitService_1.getVaultPath)()) {
    let instance = instances.get(vaultPath);
    if (!instance) {
        instance = new IndexerService(vaultPath);
        instances.set(vaultPath, instance);
    }
    return instance;
}
