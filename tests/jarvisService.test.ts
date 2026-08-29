import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { IndexerService } from '../server/indexerService';
import { KnowledgeService } from '../server/knowledgeService';
import { JarvisService } from '../server/jarvisService';
import { initGitRepo } from '../server/gitService';

describe('JarvisService (Phase 6 Jarvis Layer 1)', () => {
  let tmpDir: string;
  let vaultDir: string;
  let indexer: IndexerService;
  let knowledge: KnowledgeService;
  let jarvis: JarvisService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-jarvis-test-'));
    vaultDir = path.join(tmpDir, 'vault');
    await fs.mkdirp(vaultDir);

    await initGitRepo(vaultDir);
    indexer = new IndexerService(vaultDir);
    knowledge = new KnowledgeService(indexer);
    jarvis = new JarvisService(indexer, knowledge);
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('detects architectural contradictions between documents', async () => {
    await fs.writeFile(
      path.join(vaultDir, 'decision-rest.md'),
      `---
title: Decision REST
tags: [architecture, network]
---
# Architecture Decision 1

We use REST for all microservice communication.
`
    );

    await fs.writeFile(
      path.join(vaultDir, 'decision-events.md'),
      `---
title: Decision Events
tags: [architecture, network]
---
# Architecture Decision 2

All services must standardize on event-driven message queues and avoid REST.
`
    );

    await indexer.fullIndex();

    const contradictions = await jarvis.detectContradictions();
    expect(contradictions.length).toBeGreaterThan(0);
    expect(contradictions[0].topic).toContain('Architecture');
    expect(contradictions[0].conflictReason).toBeDefined();
    expect(contradictions[0].confidence).toBeGreaterThan(0.7);
  });

  it('discovers unlinked mentions as connection insights', async () => {
    await fs.writeFile(
      path.join(vaultDir, 'compiler-notes.md'),
      `---
title: Compiler Notes
tags: [compiler]
---
# Compiler Design

We need to implement the TypeChecker before the AST Optimizer.
`
    );

    await fs.writeFile(
      path.join(vaultDir, 'type-checker.md'),
      `---
title: TypeChecker
tags: [compiler]
---
# Type Checker Spec

Specification for the type checking pass.
`
    );

    await indexer.fullIndex();

    const connections = await jarvis.discoverConnections('compiler-notes.md');
    expect(connections.length).toBeGreaterThan(0);
    const unlinked = connections.find((c) => c.connectionType === 'unlinked_mention');
    expect(unlinked).toBeDefined();
    expect(unlinked?.targetDoc).toBe('type-checker.md');
  });

  it('generates proactive insights for contradictions and orphan notes', async () => {
    await fs.writeFile(
      path.join(vaultDir, 'orphan-idea.md'),
      `---
title: Isolated Idea
tags: []
---
This note has no outgoing or incoming links.
`
    );

    await indexer.fullIndex();

    const insights = await jarvis.getProactiveInsights();
    expect(insights.length).toBeGreaterThan(0);
    const orphanInsight = insights.find((i) => i.type === 'orphan_note');
    expect(orphanInsight).toBeDefined();
    expect(orphanInsight?.title).toContain('Isolated Idea');
  });
});
