"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.JarvisService = void 0;
exports.getJarvisService = getJarvisService;
const gitService_1 = require("./gitService");
const indexerService_1 = require("./indexerService");
const knowledgeService_1 = require("./knowledgeService");
class JarvisService {
    indexer;
    knowledge;
    constructor(indexer, knowledge) {
        this.indexer = indexer || (0, indexerService_1.getIndexerService)();
        this.knowledge = knowledge || (0, knowledgeService_1.getKnowledgeService)();
    }
    /**
     * 1. Retrieval & Reasoning Query
     */
    async query(prompt) {
        return this.knowledge.query(prompt);
    }
    /**
     * 2. Context Assembly
     */
    async getContext(topic) {
        return this.knowledge.getContext(topic);
    }
    /**
     * 3. Connections Discovery
     */
    async discoverConnections(documentId) {
        const allDocs = await this.indexer.getAllDocuments();
        const connections = [];
        const targetDocs = documentId
            ? allDocs.filter((d) => d.id === documentId || d.id === `${documentId}.md`)
            : allDocs;
        for (const source of targetDocs) {
            for (const target of allDocs) {
                if (source.id === target.id)
                    continue;
                // Check for unlinked mentions: target's title is mentioned in source content without wiki-link
                const targetTitleClean = target.title.trim();
                if (targetTitleClean.length > 3) {
                    const alreadyLinked = source.links.includes(target.id) || source.content.includes(`[[${targetTitleClean}]]`);
                    if (!alreadyLinked && source.content.toLowerCase().includes(targetTitleClean.toLowerCase())) {
                        connections.push({
                            sourceDoc: source.id,
                            targetDoc: target.id,
                            connectionType: 'unlinked_mention',
                            evidence: `"${source.title}" mentions "${target.title}" in text but does not have a [[WikiLink]].`,
                            score: 0.85,
                        });
                    }
                }
                // Check for shared concepts (3+ shared tags or overlapping keywords)
                const sharedTags = source.tags.filter((t) => target.tags.includes(t));
                if (sharedTags.length >= 2 && !source.links.includes(target.id)) {
                    connections.push({
                        sourceDoc: source.id,
                        targetDoc: target.id,
                        connectionType: 'shared_concept',
                        evidence: `Both notes share tags: #${sharedTags.join(', #')}`,
                        score: 0.75,
                    });
                }
            }
        }
        return connections.slice(0, 20);
    }
    /**
     * 4. Contradiction Detection Engine
     */
    async detectContradictions() {
        const allDocs = await this.indexer.getAllDocuments();
        const contradictions = [];
        // Contradiction pattern rules
        const contradictionPatterns = [
            {
                topic: 'Architecture & Communication Protocol',
                regexA: /\b(?:we use|using|prefer|standardize on)\s+REST\b/i,
                regexB: /\b(?:all (?:services|communication)|prefer|standardize on)\s+(?:events|event-driven|grpc|graphql)\b/i,
                reason: 'One document specifies REST communication while another mandates event-driven / gRPC communication.',
            },
            {
                topic: 'Database & Storage Technology',
                regexA: /\b(?:database|storage|persisted in)\s+(?:is|using|via)\s+(?:sqlite|embedded)\b/i,
                regexB: /\b(?:database|storage|persisted in)\s+(?:is|using|via)\s+(?:postgres|postgresql|mongodb)\b/i,
                reason: 'Conflicting database selections (SQLite vs PostgreSQL/MongoDB).',
            },
            {
                topic: 'State Ownership Model',
                regexA: /\b(?:pensieve|server)\s+owns?\s+(?:all\s+)?knowledge\b/i,
                regexB: /\b(?:git is (?:the )?source of truth|pensieve does not own)\b/i,
                reason: 'Conflicting state ownership: Git-native canonical storage vs proprietary app storage.',
            },
            {
                topic: 'Task Status & Completion Conflict',
                regexA: /\b(?:status:\s*done|completed|finished)\b/i,
                regexB: /\b(?:status:\s*(?:todo|in_progress|blocked))\b/i,
                reason: 'Task marked as completed in one context but active/blocked elsewhere.',
            },
        ];
        for (let i = 0; i < allDocs.length; i++) {
            for (let j = i + 1; j < allDocs.length; j++) {
                const docA = allDocs[i];
                const docB = allDocs[j];
                // Check if documents are related by topic, tags, or links
                const areRelated = docA.links.includes(docB.id) ||
                    docB.links.includes(docA.id) ||
                    docA.tags.some((t) => docB.tags.includes(t)) ||
                    docA.title.toLowerCase().split(/\s+/).some((w) => w.length > 3 && docB.title.toLowerCase().includes(w));
                for (const pattern of contradictionPatterns) {
                    const matchA = pattern.regexA.test(docA.content) || pattern.regexA.test(JSON.stringify(docA.frontmatter));
                    const matchB = pattern.regexB.test(docB.content) || pattern.regexB.test(JSON.stringify(docB.frontmatter));
                    const reverseMatchA = pattern.regexB.test(docA.content) || pattern.regexB.test(JSON.stringify(docA.frontmatter));
                    const reverseMatchB = pattern.regexA.test(docB.content) || pattern.regexA.test(JSON.stringify(docB.frontmatter));
                    if ((matchA && matchB) || (reverseMatchA && reverseMatchB)) {
                        const firstDoc = matchA ? docA : docB;
                        const secondDoc = matchA ? docB : docA;
                        contradictions.push({
                            id: `contra-${docA.id}-${docB.id}-${contradictions.length + 1}`,
                            topic: pattern.topic,
                            documentA: {
                                id: firstDoc.id,
                                title: firstDoc.title,
                                statement: firstDoc.content.slice(0, 150).replace(/\n+/g, ' '),
                                commitHash: firstDoc.commitHash,
                                updatedAt: typeof firstDoc.updatedAt === 'string' ? firstDoc.updatedAt : undefined,
                            },
                            documentB: {
                                id: secondDoc.id,
                                title: secondDoc.title,
                                statement: secondDoc.content.slice(0, 150).replace(/\n+/g, ' '),
                                commitHash: secondDoc.commitHash,
                                updatedAt: typeof secondDoc.updatedAt === 'string' ? secondDoc.updatedAt : undefined,
                            },
                            conflictReason: pattern.reason,
                            confidence: areRelated ? 0.88 : 0.72,
                            suggestedResolution: `Review both [[${firstDoc.title}]] and [[${secondDoc.title}]] to align architectural decisions.`,
                        });
                    }
                }
            }
        }
        return contradictions;
    }
    /**
     * 5. Proactive Intelligence Insights
     */
    async getProactiveInsights() {
        const allDocs = await this.indexer.getAllDocuments();
        const insights = [];
        // 1. Check Contradictions
        const contradictions = await this.detectContradictions();
        contradictions.forEach((c) => {
            insights.push({
                id: `insight-contra-${c.id}`,
                type: 'contradiction',
                title: `Contradiction Detected: ${c.topic}`,
                description: `${c.conflictReason} between [[${c.documentA.title}]] and [[${c.documentB.title}]].`,
                severity: 'alert',
                documents: [c.documentA.id, c.documentB.id],
                suggestedAction: c.suggestedResolution,
            });
        });
        // 2. Check Unlinked Mentions / Connections
        const connections = await this.discoverConnections();
        connections.slice(0, 5).forEach((conn) => {
            insights.push({
                id: `insight-conn-${conn.sourceDoc}-${conn.targetDoc}`,
                type: conn.connectionType === 'unlinked_mention' ? 'unlinked_mention' : 'connection',
                title: conn.connectionType === 'unlinked_mention' ? 'Suggested Link' : 'Related Knowledge Cluster',
                description: conn.evidence,
                severity: 'info',
                documents: [conn.sourceDoc, conn.targetDoc],
                suggestedAction: `Consider linking [[${conn.sourceDoc}]] to [[${conn.targetDoc}]].`,
            });
        });
        // 3. Check Orphan Notes (no incoming or outgoing links)
        allDocs.forEach((doc) => {
            const hasOutgoing = doc.links.length > 0;
            const hasIncoming = allDocs.some((other) => other.id !== doc.id && other.links.includes(doc.id));
            if (!hasOutgoing && !hasIncoming && doc.tags.length <= 1) {
                insights.push({
                    id: `insight-orphan-${doc.id}`,
                    type: 'orphan_note',
                    title: `Isolated Note: ${doc.title}`,
                    description: `"${doc.title}" is an isolated note with no links or backlinks in the knowledge graph.`,
                    severity: 'warning',
                    documents: [doc.id],
                    suggestedAction: `Connect "${doc.title}" to relevant index notes using [[WikiLinks]].`,
                });
            }
        });
        return insights;
    }
}
exports.JarvisService = JarvisService;
const instances = new Map();
function getJarvisService(vaultPath = (0, gitService_1.getVaultPath)()) {
    let instance = instances.get(vaultPath);
    if (!instance) {
        instance = new JarvisService((0, indexerService_1.getIndexerService)(vaultPath), (0, knowledgeService_1.getKnowledgeService)(vaultPath));
        instances.set(vaultPath, instance);
    }
    return instance;
}
