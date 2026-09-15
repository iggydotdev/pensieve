/**
 * Embedding Service — Real dense vector embeddings via Ollama.
 *
 * Uses Ollama's /api/embed endpoint (nomic-embed-text or user-selected model)
 * to compute real dense vector representations for document chunks.
 *
 * Graceful degradation: if Ollama is offline, embedding operations are skipped
 * and hybrid search falls back to keyword + graph signals only.
 */
import fs from 'fs-extra';
import path from 'path';
import { createHash } from 'node:crypto';
import { configuredEmbeddingModel } from './jarvisSettings';
import { getVaultPath } from './gitService';
import { vaultStateDir } from './vaultStorage';

const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const DEFAULT_EMBED_MODEL = process.env.JARVIS_EMBED_MODEL || 'nomic-embed-text';


export interface ChunkEmbedding {
  chunkId: string;
  documentId: string;
  vector: number[];
  contentHash: string; // simple hash for cache invalidation
}

interface EmbeddingsCache {
  model: string;
  commitHash: string;
  chunks: ChunkEmbedding[];
}

function simpleHash(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const chr = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + chr;
    hash |= 0;
  }
  return hash.toString(36);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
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

export class EmbeddingService {
  private model: string;
  private cache: Map<string, ChunkEmbedding> = new Map();
  private available: boolean | null = null;
  private availabilityCheckedAt = 0;
  public getModel() { return this.model; }

  private cachePath: string;
  constructor(model?: string, vaultPath = getVaultPath()) {
    this.model = model || DEFAULT_EMBED_MODEL;
    this.cachePath = path.join(vaultStateDir(vaultPath), 'embeddings-' + createHash('sha256').update(this.model).digest('hex').slice(0, 16) + '.json');
  }

  /**
   * Check if Ollama embedding model is available.
   */
  public async isAvailable(): Promise<boolean> {
    if (this.available !== null && Date.now() - this.availabilityCheckedAt < 10000) return this.available;
    this.availabilityCheckedAt = Date.now();
    try {
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) { this.available = false; return false; }
      const data = await res.json();
      const models = (data.models || []).map((m: any) => m.name);
      const available = models.some((m: string) => (m.includes(':') ? m : m + ':latest') === (this.model.includes(':') ? this.model : this.model + ':latest'));
      this.available = available;
      if (!available) {
        console.log(`[EmbeddingService] Model '${this.model}' not found in Ollama. Available: ${models.join(', ')}`);
      }
      return available;
    } catch {
      this.available = false;
      return false;
    }
  }

  /**
   * Reset availability cache (e.g. after user pulls a new model).
   */
  public resetAvailability(): void {
    this.available = null;
    this.availabilityCheckedAt = 0;
  }

  /**
   * Embed a single text string into a dense vector.
   */
  public async embedText(text: string): Promise<number[] | null> {
    if (!(await this.isAvailable())) return null;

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

      if (!res.ok) return null;
      const data = await res.json();
      // Ollama /api/embed returns { embeddings: [[...]] }
      if (data.embeddings && Array.isArray(data.embeddings) && data.embeddings.length > 0) {
        return data.embeddings[0];
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Embed a batch of texts. Returns array of vectors (null for failures).
   */
  public async embedBatch(texts: string[]): Promise<(number[] | null)[]> {
    if (!(await this.isAvailable())) return texts.map(() => null);

    const results: (number[] | null)[] = [];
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
  public async embedChunks(
    chunks: Array<{ id: string; documentId: string; content: string }>,
    commitHash: string
  ): Promise<ChunkEmbedding[]> {
    const embeddings: ChunkEmbedding[] = [];

    // Check cache for existing embeddings
    const toEmbed: Array<{ idx: number; chunk: typeof chunks[number]; hash: string }> = [];

    chunks.forEach((chunk, idx) => {
      const hash = simpleHash(chunk.content);
      const cached = this.cache.get(chunk.id);
      if (cached && cached.contentHash === hash) {
        embeddings[idx] = cached;
      } else {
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
          const entry: ChunkEmbedding = {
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
    if (toEmbed.length > 0) await this.saveCache(commitHash);

    return embeddings.filter(Boolean);
  }

  /**
   * Search for most similar chunks to a query vector.
   */
  public searchByVector(
    queryVector: number[],
    chunkEmbeddings: ChunkEmbedding[],
    limit = 10
  ): Array<{ chunkId: string; documentId: string; score: number }> {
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
  public async loadCache(): Promise<void> {
    try {
      if (await fs.pathExists(this.cachePath)) {
        const data: EmbeddingsCache = await fs.readJson(this.cachePath);
        if (data.model === this.model && data.chunks) {
          this.cache.clear();
          data.chunks.forEach((c) => this.cache.set(c.chunkId, c));
          console.log(`[EmbeddingService] Loaded ${this.cache.size} cached embeddings.`);
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  private async saveCache(commitHash: string): Promise<void> {
    try {
      await fs.mkdirp(path.dirname(this.cachePath));
      const data: EmbeddingsCache = {
        model: this.model,
        commitHash,
        chunks: Array.from(this.cache.values()),
      };
      await fs.writeJson(this.cachePath, data);
    } catch (e) {
      console.warn('[EmbeddingService] Failed to save cache:', e);
    }
  }

  public async clearCache() { this.cache.clear(); await this.saveCache('rebuilding'); }

  public getCachedEmbeddings(): ChunkEmbedding[] {
    return Array.from(this.cache.values());
  }
}

const instances = new Map<string, EmbeddingService>();
export function getEmbeddingService(vaultPath = getVaultPath()): EmbeddingService {
  const model = configuredEmbeddingModel(vaultPath);
  const key = vaultPath + '\0' + model;
  let instance = instances.get(key);
  if (!instance) { instance = new EmbeddingService(model, vaultPath); instances.set(key, instance); }
  return instance;
}
