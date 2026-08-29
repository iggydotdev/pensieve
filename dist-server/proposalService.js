"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProposalService = void 0;
exports.getProposalService = getProposalService;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const gitService_1 = require("./gitService");
const indexerService_1 = require("./indexerService");
function computeDiffText(original, proposed, filename) {
    const origLines = original.split('\n');
    const propLines = proposed.split('\n');
    const diffLines = [
        `--- a/${filename}`,
        `+++ b/${filename}`,
        '@@ -1 +1 @@',
    ];
    const maxLen = Math.max(origLines.length, propLines.length);
    for (let i = 0; i < maxLen; i++) {
        const o = origLines[i];
        const p = propLines[i];
        if (o === undefined && p !== undefined) {
            diffLines.push(`+ ${p}`);
        }
        else if (p === undefined && o !== undefined) {
            diffLines.push(`- ${o}`);
        }
        else if (o !== p) {
            diffLines.push(`- ${o}`);
            diffLines.push(`+ ${p}`);
        }
        else {
            diffLines.push(`  ${o}`);
        }
    }
    return diffLines.join('\n');
}
class ProposalService {
    vaultPath;
    storagePath;
    proposals = new Map();
    constructor(vaultPath) {
        this.vaultPath = vaultPath || (0, gitService_1.getVaultPath)();
        this.storagePath = path_1.default.resolve(process.cwd(), '.pensieve', 'proposals.json');
    }
    async load() {
        try {
            if (await fs_extra_1.default.pathExists(this.storagePath)) {
                const list = await fs_extra_1.default.readJson(this.storagePath);
                this.proposals.clear();
                list.forEach((p) => this.proposals.set(p.id, p));
            }
        }
        catch (e) {
            console.warn('[ProposalService] Error loading proposals:', e);
        }
    }
    async save() {
        try {
            await fs_extra_1.default.mkdirp(path_1.default.dirname(this.storagePath));
            await fs_extra_1.default.writeJson(this.storagePath, Array.from(this.proposals.values()), { spaces: 2 });
        }
        catch (e) {
            console.warn('[ProposalService] Error saving proposals:', e);
        }
    }
    async listProposals(statusFilter) {
        await this.load();
        const list = Array.from(this.proposals.values());
        if (statusFilter) {
            return list.filter((p) => p.status === statusFilter);
        }
        return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    async getProposal(id) {
        await this.load();
        return this.proposals.get(id) || null;
    }
    async createProposal(payload) {
        await this.load();
        const cleanFilename = payload.targetFilename.endsWith('.md') ? payload.targetFilename : `${payload.targetFilename}.md`;
        const fullPath = path_1.default.join(this.vaultPath, cleanFilename);
        let originalContent = '';
        if (await fs_extra_1.default.pathExists(fullPath)) {
            originalContent = await fs_extra_1.default.readFile(fullPath, 'utf-8');
        }
        const diffText = computeDiffText(originalContent, payload.proposedContent, cleanFilename);
        const id = `prop-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
        const proposal = {
            id,
            title: payload.title,
            reason: payload.reason,
            actionType: payload.actionType,
            status: 'pending',
            createdAt: new Date().toISOString(),
            targetPath: cleanFilename,
            diff: {
                path: cleanFilename,
                originalContent,
                proposedContent: payload.proposedContent,
                diffText,
            },
            commitMessage: payload.commitMessage || `Jarvis: ${payload.title}`,
        };
        this.proposals.set(id, proposal);
        await this.save();
        return proposal;
    }
    async generateProposalFromContradiction(contradiction) {
        const targetFilename = contradiction.documentA.id;
        const fullPath = path_1.default.join(this.vaultPath, targetFilename);
        let originalContent = '';
        if (await fs_extra_1.default.pathExists(fullPath)) {
            originalContent = await fs_extra_1.default.readFile(fullPath, 'utf-8');
        }
        const resolutionNote = `\n\n> [!NOTE]\n> **Architectural Alignment with [[${contradiction.documentB.title}]]**:\n> ${contradiction.conflictReason}\n> Resolution: ${contradiction.suggestedResolution || 'Standardized architecture.'}\n`;
        const proposedContent = originalContent.trim() + resolutionNote;
        return this.createProposal({
            title: `Resolve Contradiction: ${contradiction.topic}`,
            reason: `Aligns ${contradiction.documentA.title} with decisions in ${contradiction.documentB.title}.`,
            actionType: 'resolve_contradiction',
            targetFilename,
            proposedContent,
            commitMessage: `Jarvis: Resolve architectural contradiction in ${contradiction.documentA.title}`,
        });
    }
    async generateProposalFromConnection(sourceDoc, targetDoc) {
        const cleanSource = sourceDoc.endsWith('.md') ? sourceDoc : `${sourceDoc}.md`;
        const cleanTarget = targetDoc.endsWith('.md') ? targetDoc : `${targetDoc}.md`;
        const fullPath = path_1.default.join(this.vaultPath, cleanSource);
        let originalContent = '';
        if (await fs_extra_1.default.pathExists(fullPath)) {
            originalContent = await fs_extra_1.default.readFile(fullPath, 'utf-8');
        }
        const linkAddition = `\n\n## Related Knowledge\n- See [[${cleanTarget}]]\n`;
        const proposedContent = originalContent.includes('## Related Knowledge')
            ? originalContent.replace('## Related Knowledge', `## Related Knowledge\n- See [[${cleanTarget}]]`)
            : originalContent.trim() + linkAddition;
        return this.createProposal({
            title: `Link [[${cleanSource}]] to [[${cleanTarget}]]`,
            reason: `Discovered implicit knowledge relationship between ${cleanSource} and ${cleanTarget}.`,
            actionType: 'add_link',
            targetFilename: cleanSource,
            proposedContent,
            commitMessage: `Jarvis: Link [[${cleanSource}]] to [[${cleanTarget}]]`,
        });
    }
    async acceptProposal(proposalId) {
        await this.load();
        const proposal = this.proposals.get(proposalId);
        if (!proposal) {
            throw new Error(`Proposal '${proposalId}' not found`);
        }
        if (proposal.status !== 'pending') {
            throw new Error(`Proposal '${proposalId}' is already ${proposal.status}`);
        }
        const fullPath = path_1.default.join(this.vaultPath, proposal.targetPath);
        await fs_extra_1.default.mkdirp(path_1.default.dirname(fullPath));
        await fs_extra_1.default.writeFile(fullPath, proposal.diff.proposedContent, 'utf-8');
        // Create Git commit for this controlled action
        const commitResult = await (0, gitService_1.gitAutoCommit)(proposal.targetPath, `Jarvis Controlled Action: ${proposal.title}`, this.vaultPath);
        const commitHash = commitResult.commitHash || (await (0, gitService_1.getLatestCommitHash)(this.vaultPath));
        proposal.status = 'accepted';
        proposal.auditTrail = {
            reviewedAt: new Date().toISOString(),
            commitHash,
            decision: 'accepted',
        };
        this.proposals.set(proposalId, proposal);
        await this.save();
        // Trigger incremental indexing to sync state immediately
        const indexer = (0, indexerService_1.getIndexerService)();
        await indexer.incrementalIndex().catch((err) => console.warn('[ProposalService] Index sync warning:', err));
        return {
            success: true,
            proposal,
            commitHash,
        };
    }
    async rejectProposal(proposalId, reason) {
        await this.load();
        const proposal = this.proposals.get(proposalId);
        if (!proposal) {
            throw new Error(`Proposal '${proposalId}' not found`);
        }
        proposal.status = 'rejected';
        proposal.auditTrail = {
            reviewedAt: new Date().toISOString(),
            decision: 'rejected',
        };
        if (reason) {
            proposal.reason += ` (Rejection reason: ${reason})`;
        }
        this.proposals.set(proposalId, proposal);
        await this.save();
        return {
            success: true,
            proposal,
        };
    }
}
exports.ProposalService = ProposalService;
let proposalInstance = null;
function getProposalService() {
    if (!proposalInstance) {
        proposalInstance = new ProposalService();
    }
    return proposalInstance;
}
