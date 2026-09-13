"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProposalService = void 0;
exports.getProposalService = getProposalService;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const node_crypto_1 = require("node:crypto");
const vaultStorage_1 = require("./vaultStorage");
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
        this.storagePath = path_1.default.join((0, vaultStorage_1.vaultStateDir)(this.vaultPath), 'proposals.json');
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
            throw e;
        }
    }
    async save() {
        await fs_extra_1.default.mkdirp(path_1.default.dirname(this.storagePath));
        const temporary = this.storagePath + '.' + (0, node_crypto_1.randomUUID)() + '.tmp';
        try {
            await fs_extra_1.default.writeJson(temporary, Array.from(this.proposals.values()), { spaces: 2 });
            await fs_extra_1.default.rename(temporary, this.storagePath);
        }
        finally {
            await fs_extra_1.default.remove(temporary);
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
        return (0, vaultStorage_1.withVaultWrite)(this.vaultPath, async () => {
            await this.load();
            const cleanFilename = payload.targetFilename.endsWith('.md') ? payload.targetFilename : `${payload.targetFilename}.md`;
            const fullPath = (0, vaultStorage_1.safeVaultPath)(this.vaultPath, cleanFilename);
            let originalContent = '';
            if (await fs_extra_1.default.pathExists(fullPath)) {
                originalContent = await fs_extra_1.default.readFile(fullPath, 'utf-8');
            }
            const diffText = computeDiffText(originalContent, payload.proposedContent, cleanFilename);
            const id = 'prop-' + (0, node_crypto_1.randomUUID)();
            const proposal = {
                id,
                title: payload.title,
                reason: payload.reason,
                actionType: payload.actionType,
                status: 'pending',
                createdAt: new Date().toISOString(),
                targetPath: cleanFilename,
                originalExists: await fs_extra_1.default.pathExists(fullPath),
                originalHash: (0, node_crypto_1.createHash)('sha256').update(originalContent).digest('hex'),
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
        });
    }
    async generateProposalFromContradiction(contradiction) {
        const targetFilename = contradiction.documentA.id;
        const fullPath = (0, vaultStorage_1.safeVaultPath)(this.vaultPath, targetFilename);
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
        const cleanTarget = path_1.default.basename((0, vaultStorage_1.safeVaultPath)(this.vaultPath, targetDoc));
        const fullPath = (0, vaultStorage_1.safeVaultPath)(this.vaultPath, cleanSource);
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
        return (0, vaultStorage_1.withVaultWrite)(this.vaultPath, async () => {
            await this.load();
            const proposal = this.proposals.get(proposalId);
            if (!proposal) {
                throw new Error(`Proposal '${proposalId}' not found`);
            }
            if (proposal.status !== 'pending') {
                throw new Error(`Proposal '${proposalId}' is already ${proposal.status}`);
            }
            const fullPath = (0, vaultStorage_1.safeVaultPath)(this.vaultPath, proposal.targetPath);
            const exists = await fs_extra_1.default.pathExists(fullPath);
            const current = exists ? await fs_extra_1.default.readFile(fullPath, 'utf8') : '';
            const hash = (0, node_crypto_1.createHash)('sha256').update(current).digest('hex');
            if (proposal.originalExists === undefined || proposal.originalHash === undefined ||
                exists !== proposal.originalExists || hash !== proposal.originalHash) {
                throw new Error('Proposal is stale. Regenerate it against the current document.');
            }
            await (0, vaultStorage_1.writeVaultFile)(this.vaultPath, proposal.targetPath, proposal.diff.proposedContent, !exists);
            // Create Git commit for this controlled action
            const commitResult = await (0, gitService_1.gitAutoCommit)(proposal.targetPath, `Jarvis Controlled Action: ${proposal.title}`, this.vaultPath);
            if (!commitResult.success || !commitResult.commitHash) {
                // Restore the reviewed input if nobody edited the file while Git was running.
                if (await fs_extra_1.default.readFile(fullPath, 'utf8') === proposal.diff.proposedContent) {
                    if (exists)
                        await (0, vaultStorage_1.writeVaultFile)(this.vaultPath, proposal.targetPath, current);
                    else
                        await fs_extra_1.default.remove(fullPath);
                    // Remove the failed proposal version from the staging area as well.
                    const git = (0, gitService_1.getGit)(this.vaultPath);
                    if (exists)
                        await git.add(['--', proposal.targetPath]);
                    else
                        await git.raw(['rm', '--cached', '--ignore-unmatch', '--', proposal.targetPath]);
                }
                throw new Error('Proposal commit failed: ' + (commitResult.error || 'No commit created'));
            }
            const commitHash = commitResult.commitHash;
            proposal.status = 'accepted';
            proposal.auditTrail = {
                reviewedAt: new Date().toISOString(),
                commitHash,
                decision: 'accepted',
            };
            this.proposals.set(proposalId, proposal);
            await this.save();
            // Trigger incremental indexing to sync state immediately
            const indexer = (0, indexerService_1.getIndexerService)(this.vaultPath);
            await indexer.incrementalIndex().catch((err) => console.warn('[ProposalService] Index sync warning:', err));
            return {
                success: true,
                proposal,
                commitHash,
            };
        });
    }
    async rejectProposal(proposalId, reason) {
        return (0, vaultStorage_1.withVaultWrite)(this.vaultPath, async () => {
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
        });
    }
}
exports.ProposalService = ProposalService;
const instances = new Map();
function getProposalService(vaultPath = (0, gitService_1.getVaultPath)()) {
    let instance = instances.get(vaultPath);
    if (!instance) {
        instance = new ProposalService(vaultPath);
        instances.set(vaultPath, instance);
    }
    return instance;
}
