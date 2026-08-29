import { getIndexerService, IndexerService } from './indexerService';
import { getLatestCommitHash } from './gitService';
import { chunkDocument } from './markdownParser';
import { Document, KnowledgeResponse, KnowledgeSource, DocumentChunk } from './types';

const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';

export class KnowledgeService {
  private indexer: IndexerService;

  constructor(indexer?: IndexerService) {
    this.indexer = indexer || getIndexerService();
  }

  public async query(queryText: string): Promise<KnowledgeResponse> {
    const cleanQuery = queryText.trim();
    const commitHash = await getLatestCommitHash();
    const scoredDocs = await this.indexer.searchWeighted(cleanQuery, 6);

    const allDocs = await this.indexer.getAllDocuments();
    const relationships: Array<{ source: string; target: string; relationship: string }> = [];

    const sources: KnowledgeSource[] = [];
    const allChunks: DocumentChunk[] = [];

    scoredDocs.forEach(({ document: doc, score }) => {
      const docChunks = chunkDocument(doc);
      allChunks.push(...docChunks);

      // Extract relevant snippet
      const qTokens = cleanQuery.toLowerCase().split(/\s+/).filter(t => t.length > 2);
      let snippet = doc.content.slice(0, 220);
      for (const t of qTokens) {
        const idx = doc.content.toLowerCase().indexOf(t);
        if (idx !== -1) {
          const start = Math.max(0, idx - 40);
          snippet = (start > 0 ? '...' : '') + doc.content.slice(start, start + 240) + '...';
          break;
        }
      }

      sources.push({
        documentId: doc.id,
        path: doc.path,
        title: doc.title,
        contentPreview: snippet.replace(/\n+/g, ' '),
        commitHash: doc.commitHash || commitHash,
        relevanceScore: Math.min(1.0, score / 20),
        type: 'document',
      });

      // Map relationships
      doc.links.forEach((link) => {
        relationships.push({
          source: doc.id,
          target: link,
          relationship: 'links_to',
        });
      });
    });

    // Backlinks & shared tags relationships
    scoredDocs.forEach(({ document: doc }) => {
      allDocs.forEach((other) => {
        if (other.id !== doc.id && other.links.includes(doc.id)) {
          if (!relationships.some((r) => r.source === other.id && r.target === doc.id)) {
            relationships.push({
              source: other.id,
              target: doc.id,
              relationship: 'referenced_by',
            });
          }
        }
      });
    });

    // Generate Grounded Answer (Try Ollama if available, fallback to synthesis)
    let answer = '';
    let confidence = scoredDocs.length > 0 ? Math.min(0.98, 0.6 + scoredDocs[0].score * 0.04) : 0.2;

    const sourceContext = sources
      .map((s, idx) => `[Source ${idx + 1}: ${s.title} (Commit: ${s.commitHash.slice(0, 7)})]\n${s.contentPreview}`)
      .join('\n\n');

    try {
      const ollamaRes = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'qwen2.5:latest',
          messages: [
            {
              role: 'system',
              content: `You are Jarvis, a Git-native knowledge assistant. Answer the user's question using ONLY the provided vault sources. Always cite sources as [[DocTitle]] or [Source N]. If unsure, acknowledge limitations.`,
            },
            {
              role: 'user',
              content: `Context from Git Vault:\n${sourceContext}\n\nQuestion: ${cleanQuery}`,
            },
          ],
          stream: false,
        }),
      });

      if (ollamaRes.ok) {
        const data = await ollamaRes.json();
        answer = data.message?.content || '';
      }
    } catch {
      // Graceful offline fallback
    }

    if (!answer) {
      if (sources.length === 0) {
        answer = `No matching documents found in the current Git vault index for query "${cleanQuery}".`;
        confidence = 0.1;
      } else {
        answer = `Found ${sources.length} relevant document(s) in Git commit \`${commitHash.slice(0, 7)}\`:\n\n` +
          sources.map((s) => `• **${s.title}** (\`${s.documentId}\`): ${s.contentPreview}`).join('\n\n');
      }
    }

    return {
      query: cleanQuery,
      answer,
      sources,
      confidence: parseFloat(confidence.toFixed(2)),
      relationships: relationships.slice(0, 15),
      context: {
        chunks: allChunks.slice(0, 10),
        repositoryCommit: commitHash,
        indexedAt: new Date().toISOString(),
      },
    };
  }

  public async getDocumentWithChunks(id: string): Promise<{ document: Document | null; chunks: DocumentChunk[] }> {
    const doc = await this.indexer.getDocument(id);
    if (!doc) return { document: null, chunks: [] };
    const chunks = chunkDocument(doc);
    return { document: doc, chunks };
  }

  public async getRelatedDocuments(id: string): Promise<KnowledgeSource[]> {
    const targetDoc = await this.indexer.getDocument(id);
    if (!targetDoc) return [];

    const allDocs = await this.indexer.getAllDocuments();
    const related: Array<{ doc: Document; score: number; reason: string }> = [];

    allDocs.forEach((doc) => {
      if (doc.id === targetDoc.id) return;
      let score = 0;
      let reason = '';

      // Direct forward link
      if (targetDoc.links.includes(doc.id)) {
        score += 8;
        reason = 'Directly linked';
      }
      // Backlink
      if (doc.links.includes(targetDoc.id)) {
        score += 8;
        reason = 'Backlink reference';
      }
      // Shared tags
      const sharedTags = doc.tags.filter((t) => targetDoc.tags.includes(t));
      if (sharedTags.length > 0) {
        score += sharedTags.length * 3;
        reason = reason ? `${reason} + Shared tags (#${sharedTags.join(', #')})` : `Shared tags (#${sharedTags.join(', #')})`;
      }

      if (score > 0) {
        related.push({ doc, score, reason });
      }
    });

    related.sort((a, b) => b.score - a.score);

    return related.slice(0, 10).map((r) => ({
      documentId: r.doc.id,
      path: r.doc.path,
      title: r.doc.title,
      contentPreview: `${r.reason}: ${r.doc.content.slice(0, 160).replace(/\n+/g, ' ')}...`,
      commitHash: r.doc.commitHash,
      relevanceScore: Math.min(1.0, r.score / 15),
      type: 'graph',
    }));
  }

  public async getContext(topicOrQuery: string): Promise<{ topic: string; commitHash: string; documents: Document[]; chunks: DocumentChunk[] }> {
    const commitHash = await getLatestCommitHash();
    const scored = await this.indexer.searchWeighted(topicOrQuery, 5);
    const docs = scored.map((s) => s.document);
    const chunks: DocumentChunk[] = [];
    docs.forEach((d) => chunks.push(...chunkDocument(d)));

    return {
      topic: topicOrQuery,
      commitHash,
      documents: docs,
      chunks,
    };
  }
}

let knowledgeInstance: KnowledgeService | null = null;

export function getKnowledgeService(): KnowledgeService {
  if (!knowledgeInstance) {
    knowledgeInstance = new KnowledgeService();
  }
  return knowledgeInstance;
}
