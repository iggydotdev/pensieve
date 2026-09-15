import fs from 'fs-extra';
import path from 'path';
import { safeVaultPath, vaultStateDir } from './vaultStorage';
import { getVaultPath, getLatestCommitHash, getChangedFilesBetweenCommits } from './gitService';
import { parseDocumentFile as parseFile, chunkDocument } from './markdownParser';
import { getEmbeddingService } from './embeddingService';
import { Document, IndexState, IndexStructures, GraphNode, GraphLink } from './types';

async function parseDocumentFile(fullPath: string, commit: string) {
  try {
    return await parseFile(safeVaultPath(path.dirname(fullPath), path.basename(fullPath)), commit);
  } catch (err) {
    console.warn('[IndexerService] Skipping unsafe file:', fullPath);
    return null;
  }
}

export class IndexerService {
  private vaultPath: string;
  private indexPath: string;
  private documents: Map<string, Document> = new Map();
  private currentState: IndexState | null = null;

  constructor(vaultPath?: string) {
    this.vaultPath = vaultPath || getVaultPath();
    this.indexPath = path.join(vaultStateDir(this.vaultPath), 'index_state.json');
  }

  public setVaultPath(dir: string) {
    this.vaultPath = path.resolve(dir);
    this.indexPath = path.join(vaultStateDir(this.vaultPath), 'index_state.json');
    this.documents.clear();
    this.currentState = null;
  }

  public async getStoredIndexState(): Promise<IndexState | null> {
    if (this.currentState) return this.currentState;
    try {
      if (await fs.pathExists(this.indexPath)) {
        this.currentState = await fs.readJson(this.indexPath);
        return this.currentState;
      }
    } catch (e) {
      console.warn('[IndexerService] Error loading stored index state:', e);
    }
    return null;
  }

  private async saveIndexState(state: IndexState): Promise<void> {
    this.currentState = state;
    try {
      await fs.mkdirp(path.dirname(this.indexPath));
      await fs.writeJson(this.indexPath, state, { spaces: 2 });
    } catch (e) {
      console.warn('[IndexerService] Error saving index state:', e);
    }
  }

  public async fullIndex(): Promise<IndexState> {
    console.log(`[IndexerService] Rebuilding full index at ${this.vaultPath}...`);
    const commitHash = await getLatestCommitHash(this.vaultPath);
    await fs.mkdirp(this.vaultPath);
    const files = (await fs.readdir(this.vaultPath)).filter((f) => f.endsWith('.md'));

    this.documents.clear();

    for (const filename of files) {
      const fullPath = path.join(this.vaultPath, filename);
      const doc = await parseDocumentFile(fullPath, commitHash);
      if (doc) {
        this.documents.set(doc.id, doc);
      }
    }

    const structure = this.buildStructures(Array.from(this.documents.values()));

    // Compute real dense vector embeddings (non-blocking, graceful fallback)
    await this.computeEmbeddings(Array.from(this.documents.values()), commitHash);

    const newState: IndexState = {
      repositoryCommit: commitHash,
      indexedAt: new Date().toISOString(),
      documentCount: this.documents.size,
      structure,
    };

    await this.saveIndexState(newState);
    console.log(`[IndexerService] Full index completed: ${this.documents.size} documents anchored to ${commitHash}.`);
    return newState;
  }

  public async rebuildEmbeddings(): Promise<void> {
    const embedder = getEmbeddingService(this.vaultPath);
    embedder.resetAvailability();
    if (!await embedder.isAvailable()) throw new Error('Embedding model is unavailable. Start Ollama and install the selected model, then retry.');
    const docs = await this.getAllDocuments();
    await embedder.clearCache();
    const chunks = docs.flatMap(doc => chunkDocument(doc).map(chunk => ({ id: chunk.id, documentId: chunk.documentId, content: chunk.content })));
    const result = await embedder.embedChunks(chunks, await getLatestCommitHash(this.vaultPath));
    if (result.length !== chunks.length) throw new Error('Some embeddings could not be generated. Retry the rebuild.');
  }

  public async incrementalIndex(): Promise<IndexState> {
    console.log('[IndexerService] Running incremental index check...');
    const currentCommit = await getLatestCommitHash(this.vaultPath);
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
      const files = (await fs.readdir(this.vaultPath)).filter((f) => f.endsWith('.md'));
      for (const filename of files) {
        const fullPath = path.join(this.vaultPath, filename);
        const doc = await parseDocumentFile(fullPath, currentCommit);
        if (doc) this.documents.set(doc.id, doc);
      }
    }

    const diff = await getChangedFilesBetweenCommits(stored.repositoryCommit, 'HEAD', this.vaultPath);
    console.log(`[IndexerService] Incremental diff: ${diff.added.length} added, ${diff.modified.length} modified, ${diff.deleted.length} deleted.`);

    // Remove deleted files
    diff.deleted.forEach((file) => {
      const id = path.basename(file);
      this.documents.delete(id);
    });

    // Re-index added & modified
    const toUpdate = Array.from(new Set([...diff.added, ...diff.modified])).filter((f) => f.endsWith('.md'));
    for (const file of toUpdate) {
      const fullPath = path.isAbsolute(file) ? file : path.join(this.vaultPath, file);
      const doc = await parseDocumentFile(fullPath, currentCommit);
      if (doc) {
        this.documents.set(doc.id, doc);
      }
    }

    const structure = this.buildStructures(Array.from(this.documents.values()));

    // Re-embed changed documents only
    if (toUpdate.length > 0) {
      const changedDocs = toUpdate
        .map((f) => this.documents.get(path.basename(f)))
        .filter(Boolean) as Document[];
      await this.computeEmbeddings(changedDocs, currentCommit);
    }

    const newState: IndexState = {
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
  private async computeEmbeddings(docs: Document[], commitHash: string): Promise<void> {
    const embedder = getEmbeddingService(this.vaultPath);
    try {
      if (!(await embedder.isAvailable())) return;

      const chunks: Array<{ id: string; documentId: string; content: string }> = [];
      for (const doc of docs) {
        const docChunks = chunkDocument(doc);
        docChunks.forEach((c) => {
          chunks.push({ id: c.id, documentId: c.documentId, content: c.content });
        });
      }

      if (chunks.length > 0) {
        await embedder.embedChunks(chunks, commitHash);
      }
    } catch (e) {
      console.warn('[IndexerService] Embedding computation skipped (Ollama offline):', e);
    }
  }

  private buildStructures(docs: Document[]): IndexStructures {
    const termsMap: Record<string, string[]> = {};
    const termFrequencies: Array<{ documentId: string; terms: Record<string, number> }> = [];
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];

    docs.forEach((doc) => {
      // 1. Build FTS Term Index
      const words = `${doc.title} ${doc.tags.join(' ')} ${doc.content}`
        .toLowerCase()
        .replace(/[^a-z0-9_\-\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2);

      const termFreq: Record<string, number> = {};
      words.forEach((w) => {
        if (!termsMap[w]) termsMap[w] = [];
        if (!termsMap[w].includes(doc.id)) termsMap[w].push(doc.id);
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
        type: (doc.frontmatter.type as any) || 'note',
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

  public getVaultPath(): string { return this.vaultPath; }

  public async getAllDocuments(): Promise<Document[]> {
    if (this.documents.size === 0) {
      await this.incrementalIndex();
    }
    return Array.from(this.documents.values());
  }

  public async getDocument(id: string): Promise<Document | null> {
    const cleanId = id.endsWith('.md') ? id : `${id}.md`;
    if (this.documents.has(cleanId)) {
      return this.documents.get(cleanId)!;
    }
    const fullPath = safeVaultPath(this.vaultPath, cleanId);
    if (await fs.pathExists(fullPath)) {
      const commit = await getLatestCommitHash(this.vaultPath);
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
  public async searchWeighted(query: string, limit = 20): Promise<Array<{ document: Document; score: number }>> {
    const docs = await this.getAllDocuments();
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ) {
      return docs.map((d) => ({ document: d, score: 1 }));
    }

    const tokens = cleanQ.split(/\s+/).filter((t) => t.length > 0);
    const scored: Array<{ document: Document; score: number }> = [];

    docs.forEach((doc) => {
      let score = 0;
      const titleLower = doc.title.toLowerCase();
      const filenameLower = doc.id.toLowerCase();
      const contentLower = doc.content.toLowerCase();

      tokens.forEach((t) => {
        // Weighted relevance
        if (titleLower.includes(t)) score += 10;
        if (filenameLower.includes(t)) score += 8;
        if (doc.tags.some((tag) => tag.toLowerCase().includes(t))) score += 6;
        if (doc.links.some((l) => l.toLowerCase().includes(t))) score += 4;
        if (contentLower.includes(t)) score += 2;
      });

      if (score > 0) {
        scored.push({ document: doc, score });
      }
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }
}

const instances = new Map<string, IndexerService>();
export function getIndexerService(vaultPath = getVaultPath()): IndexerService {
  let instance = instances.get(vaultPath);
  if (!instance) {
    instance = new IndexerService(vaultPath);
    instances.set(vaultPath, instance);
  }
  return instance;
}
