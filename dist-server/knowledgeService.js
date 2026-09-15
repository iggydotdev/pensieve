"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KnowledgeService = void 0;
exports.getKnowledgeService = getKnowledgeService;
const gitService_1 = require("./gitService");
/**
 * KnowledgeService — Hybrid RAG retrieval with Reciprocal Rank Fusion.
 *
 * Three retrieval signals:
 *   1. BM25-style keyword search (indexerService.searchWeighted)
 *   2. Dense vector cosine similarity (embeddingService)
 *   3. 2-hop WikiLink graph expansion from top keyword hits
 *
 * Results are fused using RRF: score(doc) = Σ 1/(k + rank_i)
 */
const indexerService_1 = require("./indexerService");
const embeddingService_1 = require("./embeddingService");
const gitService_2 = require("./gitService");
const markdownParser_1 = require("./markdownParser");
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const DEFAULT_MODEL = process.env.JARVIS_MODEL || 'qwen2.5:latest';
const RRF_K = 60; // Standard RRF constant
class KnowledgeService {
    indexer;
    constructor(indexer) {
        this.indexer = indexer || (0, indexerService_1.getIndexerService)();
    }
    /**
     * Hybrid RAG query with three-signal fusion.
     * @param queryText - The user's natural language query
     * @param model - Ollama model to use for answer generation (respects user selection)
     */
    async query(queryText, model, synthesize = true) {
        const cleanQuery = queryText.trim();
        const commitHash = await (0, gitService_2.getLatestCommitHash)(this.indexer.getVaultPath());
        const ollamaModel = model || DEFAULT_MODEL;
        // === Signal 1: BM25-style keyword search ===
        const keywordResults = await this.indexer.searchWeighted(cleanQuery, 15);
        const keywordRanking = new Map();
        keywordResults.forEach(({ document }, rank) => {
            keywordRanking.set(document.id, rank + 1);
        });
        // === Signal 2: Dense vector cosine similarity ===
        const vectorRanking = new Map();
        const embedder = (0, embeddingService_1.getEmbeddingService)(this.indexer.getVaultPath());
        try {
            const queryVector = await embedder.embedText(cleanQuery);
            if (queryVector) {
                const cachedEmbeddings = embedder.getCachedEmbeddings();
                if (cachedEmbeddings.length > 0) {
                    const vectorResults = embedder.searchByVector(queryVector, cachedEmbeddings, 15);
                    vectorResults.forEach((result, rank) => {
                        // Use best chunk rank for each document
                        if (!vectorRanking.has(result.documentId) || vectorRanking.get(result.documentId) > rank + 1) {
                            vectorRanking.set(result.documentId, rank + 1);
                        }
                    });
                }
            }
        }
        catch {
            // Vector search unavailable — degrade gracefully
        }
        // === Signal 3: 2-hop WikiLink graph expansion ===
        const graphRanking = new Map();
        const allDocs = await this.indexer.getAllDocuments();
        const allDocsMap = new Map(allDocs.map((d) => [d.id, d]));
        // Seed: top 5 keyword hits
        const seedDocIds = keywordResults.slice(0, 5).map((r) => r.document.id);
        const visited = new Set(seedDocIds);
        const graphExpanded = [];
        // Hop 1: direct links from seed docs
        for (const seedId of seedDocIds) {
            const seedDoc = allDocsMap.get(seedId);
            if (!seedDoc)
                continue;
            // Forward links
            for (const link of seedDoc.links) {
                if (!visited.has(link) && allDocsMap.has(link)) {
                    visited.add(link);
                    graphExpanded.push(link);
                }
            }
            // Backlinks
            for (const doc of allDocs) {
                if (doc.links.includes(seedId) && !visited.has(doc.id)) {
                    visited.add(doc.id);
                    graphExpanded.push(doc.id);
                }
            }
        }
        // Hop 2: links from hop-1 docs
        const hop1Docs = [...graphExpanded];
        for (const hop1Id of hop1Docs) {
            const hop1Doc = allDocsMap.get(hop1Id);
            if (!hop1Doc)
                continue;
            for (const link of hop1Doc.links) {
                if (!visited.has(link) && allDocsMap.has(link)) {
                    visited.add(link);
                    graphExpanded.push(link);
                }
            }
        }
        graphExpanded.forEach((docId, rank) => {
            graphRanking.set(docId, rank + 1);
        });
        // === Reciprocal Rank Fusion ===
        const allCandidateIds = new Set([
            ...keywordRanking.keys(),
            ...vectorRanking.keys(),
            ...graphRanking.keys(),
        ]);
        const fusedScores = [];
        for (const docId of allCandidateIds) {
            let score = 0;
            const signals = [];
            if (keywordRanking.has(docId)) {
                score += 1.0 / (RRF_K + keywordRanking.get(docId));
                signals.push('keyword');
            }
            if (vectorRanking.has(docId)) {
                score += 1.0 / (RRF_K + vectorRanking.get(docId));
                signals.push('vector');
            }
            if (graphRanking.has(docId)) {
                // Graph signal is weighted lower (0.5x) since it's expansion, not direct match
                score += 0.5 / (RRF_K + graphRanking.get(docId));
                signals.push('graph');
            }
            fusedScores.push({ documentId: docId, score, signals });
        }
        fusedScores.sort((a, b) => b.score - a.score);
        const topResults = fusedScores.slice(0, 8);
        // === Build sources and chunks ===
        const sources = [];
        const allChunks = [];
        const relationships = [];
        for (const result of topResults) {
            const doc = allDocsMap.get(result.documentId);
            if (!doc)
                continue;
            const docChunks = (0, markdownParser_1.chunkDocument)(doc);
            allChunks.push(...docChunks);
            // Extract relevant snippet
            const qTokens = cleanQuery.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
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
                relevanceScore: parseFloat((result.score * 100).toFixed(2)),
                type: result.signals.includes('vector') ? 'embedding' : result.signals.includes('graph') ? 'graph' : 'document',
            });
            // Map relationships
            doc.links.forEach((link) => {
                relationships.push({ source: doc.id, target: link, relationship: 'links_to' });
            });
        }
        // Backlink relationships
        for (const result of topResults) {
            const doc = allDocsMap.get(result.documentId);
            if (!doc)
                continue;
            for (const other of allDocs) {
                if (other.id !== doc.id && other.links.includes(doc.id)) {
                    if (!relationships.some((r) => r.source === other.id && r.target === doc.id)) {
                        relationships.push({ source: other.id, target: doc.id, relationship: 'referenced_by' });
                    }
                }
            }
        }
        // === Generate grounded answer ===
        let answer = '';
        const signalSummary = vectorRanking.size > 0 ? 'keyword + vector + graph' : 'keyword + graph';
        let confidence = topResults.length > 0 ? Math.min(0.98, 0.5 + topResults[0].score * 60) : 0.2;
        const sourceContext = sources
            .map((s, idx) => `[Source ${idx + 1}: ${s.title} (Commit: ${s.commitHash.slice(0, 7)}, via ${s.type})]\\n${s.contentPreview}`)
            .join('\n\n');
        try {
            if (!synthesize)
                throw new Error('Retrieval only');
            const ollamaRes = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
                signal: AbortSignal.timeout(60000),
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: ollamaModel,
                    messages: [
                        {
                            role: 'system',
                            content: `You are Jarvis, a Git-native knowledge assistant. Answer using ONLY the provided vault sources. Cite sources as [[DocTitle]]. Retrieval used: ${signalSummary}.`,
                        },
                        {
                            role: 'user',
                            content: `Context from Git Vault (commit ${commitHash.slice(0, 7)}):\n${sourceContext}\n\nQuestion: ${cleanQuery}`,
                        },
                    ],
                    stream: false,
                }),
            });
            if (ollamaRes.ok) {
                const data = await ollamaRes.json();
                answer = data.message?.content || '';
            }
        }
        catch {
            // Graceful offline fallback
        }
        if (!answer) {
            if (sources.length === 0) {
                answer = `No matching documents found in the current Git vault index for query "${cleanQuery}".`;
                confidence = 0.1;
            }
            else {
                answer = `Found ${sources.length} relevant document(s) via ${signalSummary} in Git commit \`${commitHash.slice(0, 7)}\`:\n\n` +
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
    async getDocumentWithChunks(id) {
        const doc = await this.indexer.getDocument(id);
        if (!doc)
            return { document: null, chunks: [] };
        const chunks = (0, markdownParser_1.chunkDocument)(doc);
        return { document: doc, chunks };
    }
    async getRelatedDocuments(id) {
        const targetDoc = await this.indexer.getDocument(id);
        if (!targetDoc)
            return [];
        const allDocs = await this.indexer.getAllDocuments();
        const related = [];
        allDocs.forEach((doc) => {
            if (doc.id === targetDoc.id)
                return;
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
    async getContext(topicOrQuery) {
        const commitHash = await (0, gitService_2.getLatestCommitHash)(this.indexer.getVaultPath());
        const scored = await this.indexer.searchWeighted(topicOrQuery, 5);
        const docs = scored.map((s) => s.document);
        const chunks = [];
        docs.forEach((d) => chunks.push(...(0, markdownParser_1.chunkDocument)(d)));
        return {
            topic: topicOrQuery,
            commitHash,
            documents: docs,
            chunks,
        };
    }
}
exports.KnowledgeService = KnowledgeService;
const instances = new Map();
function getKnowledgeService(vaultPath = (0, gitService_1.getVaultPath)()) {
    let instance = instances.get(vaultPath);
    if (!instance) {
        instance = new KnowledgeService((0, indexerService_1.getIndexerService)(vaultPath));
        instances.set(vaultPath, instance);
    }
    return instance;
}
