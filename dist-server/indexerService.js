"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IndexerService = void 0;
exports.getIndexerService = getIndexerService;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const gitService_1 = require("./gitService");
const markdownParser_1 = require("./markdownParser");
class IndexerService {
    vaultPath;
    indexPath;
    documents = new Map();
    currentState = null;
    constructor(vaultPath) {
        this.vaultPath = vaultPath || (0, gitService_1.getVaultPath)();
        this.indexPath = path_1.default.resolve(process.cwd(), '.pensieve', 'index_state.json');
    }
    setVaultPath(dir) {
        this.vaultPath = path_1.default.resolve(dir);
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
            const doc = await (0, markdownParser_1.parseDocumentFile)(fullPath, commitHash);
            if (doc) {
                this.documents.set(doc.id, doc);
            }
        }
        const structure = this.buildStructures(Array.from(this.documents.values()));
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
    async incrementalIndex() {
        console.log('[IndexerService] Running incremental index check...');
        const currentCommit = await (0, gitService_1.getLatestCommitHash)(this.vaultPath);
        const stored = await this.getStoredIndexState();
        if (!stored || !stored.repositoryCommit || stored.repositoryCommit === 'initial') {
            return this.fullIndex();
        }
        if (stored.repositoryCommit === currentCommit && this.documents.size > 0) {
            console.log('[IndexerService] Index already up to date with commit:', currentCommit);
            return stored;
        }
        // Populate documents map if empty in memory
        if (this.documents.size === 0) {
            const files = (await fs_extra_1.default.readdir(this.vaultPath)).filter((f) => f.endsWith('.md'));
            for (const filename of files) {
                const fullPath = path_1.default.join(this.vaultPath, filename);
                const doc = await (0, markdownParser_1.parseDocumentFile)(fullPath, currentCommit);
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
            const doc = await (0, markdownParser_1.parseDocumentFile)(fullPath, currentCommit);
            if (doc) {
                this.documents.set(doc.id, doc);
            }
        }
        const structure = this.buildStructures(Array.from(this.documents.values()));
        const newState = {
            repositoryCommit: currentCommit,
            indexedAt: new Date().toISOString(),
            documentCount: this.documents.size,
            structure,
        };
        await this.saveIndexState(newState);
        return newState;
    }
    buildStructures(docs) {
        const termsMap = {};
        const embeddingsList = [];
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
            embeddingsList.push({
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
            embeddings: embeddingsList,
        };
    }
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
        const fullPath = path_1.default.join(this.vaultPath, cleanId);
        if (await fs_extra_1.default.pathExists(fullPath)) {
            const commit = await (0, gitService_1.getLatestCommitHash)(this.vaultPath);
            const doc = await (0, markdownParser_1.parseDocumentFile)(fullPath, commit);
            if (doc) {
                this.documents.set(doc.id, doc);
                return doc;
            }
        }
        return null;
    }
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
let indexerInstance = null;
function getIndexerService() {
    if (!indexerInstance) {
        indexerInstance = new IndexerService();
    }
    return indexerInstance;
}
