import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { ProposalService } from '../server/proposalService';
import { initGitRepo, getGitLog } from '../server/gitService';
import { ContradictionResult } from '../server/types';

describe('ProposalService (Phase 7: Controlled Jarvis Actions)', () => {
  let tmpDir: string;
  let vaultDir: string;
  let proposalService: ProposalService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-prop-test-'));
    vaultDir = path.join(tmpDir, 'vault');
    await fs.mkdirp(vaultDir);

    await initGitRepo(vaultDir);
    proposalService = new ProposalService(vaultDir);
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('creates structured proposal with unified diff without mutating the vault', async () => {
    const docPath = path.join(vaultDir, 'architecture.md');
    await fs.writeFile(docPath, '# Pensieve Architecture\nInitial decision.');

    const proposal = await proposalService.createProposal({
      title: 'Update Architecture Decision',
      reason: 'Standardize on event streaming',
      actionType: 'modify_document',
      targetFilename: 'architecture.md',
      proposedContent: '# Pensieve Architecture\nUpdated to event streaming architecture.',
      commitMessage: 'Jarvis: Update architecture to event streaming',
    });

    expect(proposal.id).toBeDefined();
    expect(proposal.status).toBe('pending');
    expect(proposal.diff.diffText).toContain('+ Updated to event streaming architecture.');
    expect(proposal.diff.diffText).toContain('- Initial decision.');

    // Verify file is NOT changed before acceptance
    const diskContent = await fs.readFile(docPath, 'utf-8');
    expect(diskContent).toBe('# Pensieve Architecture\nInitial decision.');
  });

  it('accepts proposal, applies changes to vault, and creates Git commit', async () => {
    const docPath = path.join(vaultDir, 'api-spec.md');
    await fs.writeFile(docPath, '# API Spec\nOld REST spec');

    const proposal = await proposalService.createProposal({
      title: 'Align API Spec',
      reason: 'Sync with decisions',
      actionType: 'modify_document',
      targetFilename: 'api-spec.md',
      proposedContent: '# API Spec\nNew GraphQL spec',
    });

    const result = await proposalService.acceptProposal(proposal.id);

    expect(result.success).toBe(true);
    expect(result.proposal.status).toBe('accepted');
    expect(result.commitHash).toBeDefined();

    // Verify file IS modified
    const diskContent = await fs.readFile(docPath, 'utf-8');
    expect(diskContent).toBe('# API Spec\nNew GraphQL spec');

    // Verify Git commit log
    const log = await getGitLog(5, vaultDir);
    expect(log.length).toBeGreaterThan(0);
    expect(log[0].message).toContain('Jarvis Controlled Action');
  });

  it('rejects proposal without modifying vault or creating commits', async () => {
    const docPath = path.join(vaultDir, 'notes.md');
    await fs.writeFile(docPath, '# My Notes\nKeep this unchanged.');

    const proposal = await proposalService.createProposal({
      title: 'Delete My Notes',
      reason: 'Potential refactor',
      actionType: 'modify_document',
      targetFilename: 'notes.md',
      proposedContent: '# My Notes\nModified text.',
    });

    const result = await proposalService.rejectProposal(proposal.id, 'User prefers original text');

    expect(result.success).toBe(true);
    expect(result.proposal.status).toBe('rejected');

    // Verify file remains intact
    const diskContent = await fs.readFile(docPath, 'utf-8');
    expect(diskContent).toBe('# My Notes\nKeep this unchanged.');
  });

  it('generates resolution proposal from contradiction result', async () => {
    const docPath = path.join(vaultDir, 'decision-rest.md');
    await fs.writeFile(docPath, '# REST Decision\nWe use REST communication.');

    const contradiction: ContradictionResult = {
      id: 'contra-1',
      topic: 'Architecture Communication',
      documentA: {
        id: 'decision-rest.md',
        title: 'REST Decision',
        statement: 'We use REST communication.',
        commitHash: 'abc1234',
      },
      documentB: {
        id: 'decision-events.md',
        title: 'Event Decision',
        statement: 'All communication must use events.',
        commitHash: 'abc5678',
      },
      conflictReason: 'Direct conflict between REST and events',
      confidence: 0.9,
      suggestedResolution: 'Adopt event streams for microservices',
    };

    const proposal = await proposalService.generateProposalFromContradiction(contradiction);

    expect(proposal.targetPath).toBe('decision-rest.md');
    expect(proposal.actionType).toBe('resolve_contradiction');
    expect(proposal.diff.proposedContent).toContain('Architectural Alignment with [[Event Decision]]');
  });
});
