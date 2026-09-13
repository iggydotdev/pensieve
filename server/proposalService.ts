import fs from 'fs-extra';
import path from 'path';
import { createHash, randomUUID } from 'node:crypto';
import { safeVaultPath, vaultStateDir, withVaultWrite, writeVaultFile } from './vaultStorage';
import { getVaultPath, gitAutoCommit, getGit } from './gitService';
import { getIndexerService } from './indexerService';
import { JarvisProposal, ActionType, ProposalStatus, ContradictionResult } from './types';

function computeDiffText(original: string, proposed: string, filename: string): string {
  const origLines = original.split('\n');
  const propLines = proposed.split('\n');

  const diffLines: string[] = [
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
    } else if (p === undefined && o !== undefined) {
      diffLines.push(`- ${o}`);
    } else if (o !== p) {
      diffLines.push(`- ${o}`);
      diffLines.push(`+ ${p}`);
    } else {
      diffLines.push(`  ${o}`);
    }
  }

  return diffLines.join('\n');
}

export class ProposalService {
  private vaultPath: string;
  private storagePath: string;
  private proposals: Map<string, JarvisProposal> = new Map();

  constructor(vaultPath?: string) {
    this.vaultPath = vaultPath || getVaultPath();
    this.storagePath = path.join(vaultStateDir(this.vaultPath), 'proposals.json');
  }

  private async load(): Promise<void> {
    try {
      if (await fs.pathExists(this.storagePath)) {
        const list: JarvisProposal[] = await fs.readJson(this.storagePath);
        this.proposals.clear();
        list.forEach((p) => this.proposals.set(p.id, p));
      }
    } catch (e) {
      throw e;
    }
  }

  private async save(): Promise<void> {
    await fs.mkdirp(path.dirname(this.storagePath));
    const temporary = this.storagePath + '.' + randomUUID() + '.tmp';
    try {
      await fs.writeJson(temporary, Array.from(this.proposals.values()), { spaces: 2 });
      await fs.rename(temporary, this.storagePath);
    } finally {
      await fs.remove(temporary);
    }
  }

  public async listProposals(statusFilter?: ProposalStatus): Promise<JarvisProposal[]> {
    await this.load();
    const list = Array.from(this.proposals.values());
    if (statusFilter) {
      return list.filter((p) => p.status === statusFilter);
    }
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getProposal(id: string): Promise<JarvisProposal | null> {
    await this.load();
    return this.proposals.get(id) || null;
  }

  public async createProposal(payload: {
    title: string;
    reason: string;
    actionType: ActionType;
    targetFilename: string;
    proposedContent: string;
    commitMessage?: string;
  }): Promise<JarvisProposal> {
    return withVaultWrite(this.vaultPath, async () => {
      await this.load();

      const cleanFilename = payload.targetFilename.endsWith('.md') ? payload.targetFilename : `${payload.targetFilename}.md`;
      const fullPath = safeVaultPath(this.vaultPath, cleanFilename);

      let originalContent = '';
      if (await fs.pathExists(fullPath)) {
        originalContent = await fs.readFile(fullPath, 'utf-8');
      }

      const diffText = computeDiffText(originalContent, payload.proposedContent, cleanFilename);
      const id = 'prop-' + randomUUID();

      const proposal: JarvisProposal = {
        id,
        title: payload.title,
        reason: payload.reason,
        actionType: payload.actionType,
        status: 'pending',
        createdAt: new Date().toISOString(),
        targetPath: cleanFilename,
        originalExists: await fs.pathExists(fullPath),
        originalHash: createHash('sha256').update(originalContent).digest('hex'),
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

  public async generateProposalFromContradiction(contradiction: ContradictionResult): Promise<JarvisProposal> {
    const targetFilename = contradiction.documentA.id;
    const fullPath = safeVaultPath(this.vaultPath, targetFilename);

    let originalContent = '';
    if (await fs.pathExists(fullPath)) {
      originalContent = await fs.readFile(fullPath, 'utf-8');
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

  public async generateProposalFromConnection(sourceDoc: string, targetDoc: string): Promise<JarvisProposal> {
    const cleanSource = sourceDoc.endsWith('.md') ? sourceDoc : `${sourceDoc}.md`;
    const cleanTarget = path.basename(safeVaultPath(this.vaultPath, targetDoc));
    const fullPath = safeVaultPath(this.vaultPath, cleanSource);

    let originalContent = '';
    if (await fs.pathExists(fullPath)) {
      originalContent = await fs.readFile(fullPath, 'utf-8');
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

  public async acceptProposal(proposalId: string): Promise<{ success: boolean; proposal: JarvisProposal; commitHash?: string }> {
    return withVaultWrite(this.vaultPath, async () => {
      await this.load();
      const proposal = this.proposals.get(proposalId);
      if (!proposal) {
        throw new Error(`Proposal '${proposalId}' not found`);
      }

      if (proposal.status !== 'pending') {
        throw new Error(`Proposal '${proposalId}' is already ${proposal.status}`);
      }

      const fullPath = safeVaultPath(this.vaultPath, proposal.targetPath);
      const exists = await fs.pathExists(fullPath);
      const current = exists ? await fs.readFile(fullPath, 'utf8') : '';
      const hash = createHash('sha256').update(current).digest('hex');
      if (proposal.originalExists === undefined || proposal.originalHash === undefined ||
          exists !== proposal.originalExists || hash !== proposal.originalHash) {
        throw new Error('Proposal is stale. Regenerate it against the current document.');
      }
      await writeVaultFile(this.vaultPath, proposal.targetPath, proposal.diff.proposedContent, !exists);

      // Create Git commit for this controlled action
      const commitResult = await gitAutoCommit(proposal.targetPath, `Jarvis Controlled Action: ${proposal.title}`, this.vaultPath);
      if (!commitResult.success || !commitResult.commitHash) {
        // Restore the reviewed input if nobody edited the file while Git was running.
        if (await fs.readFile(fullPath, 'utf8') === proposal.diff.proposedContent) {
          if (exists) await writeVaultFile(this.vaultPath, proposal.targetPath, current);
          else await fs.remove(fullPath);
          // Remove the failed proposal version from the staging area as well.
          const git = getGit(this.vaultPath);
          if (exists) await git.add(['--', proposal.targetPath]);
          else await git.raw(['rm', '--cached', '--ignore-unmatch', '--', proposal.targetPath]);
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
      const indexer = getIndexerService(this.vaultPath);
      await indexer.incrementalIndex().catch((err) => console.warn('[ProposalService] Index sync warning:', err));

      return {
        success: true,
        proposal,
        commitHash,
      };
    });
  }

  public async rejectProposal(proposalId: string, reason?: string): Promise<{ success: boolean; proposal: JarvisProposal }> {
    return withVaultWrite(this.vaultPath, async () => {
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

const instances = new Map<string, ProposalService>();
export function getProposalService(vaultPath = getVaultPath()): ProposalService {
  let instance = instances.get(vaultPath);
  if (!instance) {
    instance = new ProposalService(vaultPath);
    instances.set(vaultPath, instance);
  }
  return instance;
}
