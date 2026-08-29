import fs from 'fs-extra';
import path from 'path';
import { getVaultPath, gitAutoCommit, getLatestCommitHash } from './gitService';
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
    this.storagePath = path.resolve(process.cwd(), '.pensieve', 'proposals.json');
  }

  private async load(): Promise<void> {
    try {
      if (await fs.pathExists(this.storagePath)) {
        const list: JarvisProposal[] = await fs.readJson(this.storagePath);
        this.proposals.clear();
        list.forEach((p) => this.proposals.set(p.id, p));
      }
    } catch (e) {
      console.warn('[ProposalService] Error loading proposals:', e);
    }
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdirp(path.dirname(this.storagePath));
      await fs.writeJson(this.storagePath, Array.from(this.proposals.values()), { spaces: 2 });
    } catch (e) {
      console.warn('[ProposalService] Error saving proposals:', e);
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
    await this.load();

    const cleanFilename = payload.targetFilename.endsWith('.md') ? payload.targetFilename : `${payload.targetFilename}.md`;
    const fullPath = path.join(this.vaultPath, cleanFilename);

    let originalContent = '';
    if (await fs.pathExists(fullPath)) {
      originalContent = await fs.readFile(fullPath, 'utf-8');
    }

    const diffText = computeDiffText(originalContent, payload.proposedContent, cleanFilename);
    const id = `prop-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

    const proposal: JarvisProposal = {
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

  public async generateProposalFromContradiction(contradiction: ContradictionResult): Promise<JarvisProposal> {
    const targetFilename = contradiction.documentA.id;
    const fullPath = path.join(this.vaultPath, targetFilename);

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
    const cleanTarget = targetDoc.endsWith('.md') ? targetDoc : `${targetDoc}.md`;
    const fullPath = path.join(this.vaultPath, cleanSource);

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
    await this.load();
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      throw new Error(`Proposal '${proposalId}' not found`);
    }

    if (proposal.status !== 'pending') {
      throw new Error(`Proposal '${proposalId}' is already ${proposal.status}`);
    }

    const fullPath = path.join(this.vaultPath, proposal.targetPath);
    await fs.mkdirp(path.dirname(fullPath));
    await fs.writeFile(fullPath, proposal.diff.proposedContent, 'utf-8');

    // Create Git commit for this controlled action
    const commitResult = await gitAutoCommit(proposal.targetPath, `Jarvis Controlled Action: ${proposal.title}`, this.vaultPath);
    const commitHash = commitResult.commitHash || (await getLatestCommitHash(this.vaultPath));

    proposal.status = 'accepted';
    proposal.auditTrail = {
      reviewedAt: new Date().toISOString(),
      commitHash,
      decision: 'accepted',
    };

    this.proposals.set(proposalId, proposal);
    await this.save();

    // Trigger incremental indexing to sync state immediately
    const indexer = getIndexerService();
    await indexer.incrementalIndex().catch((err) => console.warn('[ProposalService] Index sync warning:', err));

    return {
      success: true,
      proposal,
      commitHash,
    };
  }

  public async rejectProposal(proposalId: string, reason?: string): Promise<{ success: boolean; proposal: JarvisProposal }> {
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

let proposalInstance: ProposalService | null = null;

export function getProposalService(): ProposalService {
  if (!proposalInstance) {
    proposalInstance = new ProposalService();
  }
  return proposalInstance;
}
