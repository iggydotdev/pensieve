import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { IndexerService } from '../server/indexerService';
import { KnowledgeService } from '../server/knowledgeService';
import { initGitRepo } from '../server/gitService';

describe('KnowledgeService (Phase 5 Knowledge API)', () => {
  let tmpDir: string;
  let vaultDir: string;
  let indexer: IndexerService;
  let knowledge: KnowledgeService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-know-test-'));
    vaultDir = path.join(tmpDir, 'vault');
    await fs.mkdirp(vaultDir);

    await initGitRepo(vaultDir);
    indexer = new IndexerService(vaultDir);
    knowledge = new KnowledgeService(indexer);
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('queries knowledge and always returns traceable sources with commit hashes', async () => {
    await fs.writeFile(
      path.join(vaultDir, 'event-architecture.md'),
      `---
title: Event Architecture
tags: [architecture, events]
---
# Event-Driven Architecture Decision

We decided to use event streams for all inter-service communication to decouple systems.
`
    );

    await indexer.fullIndex();

    const response = await knowledge.query('Why did we choose event-driven architecture?');

    expect(response.query).toBe('Why did we choose event-driven architecture?');
    expect(response.answer).toBeDefined();
    expect(response.sources.length).toBeGreaterThan(0);

    const source = response.sources[0];
    expect(source.documentId).toBe('event-architecture.md');
    expect(source.commitHash).toBeDefined();
    expect(source.title).toBe('Event Architecture');
    expect(source.contentPreview).toContain('event streams');
  });

  it('retrieves related documents via backlinks and shared tags', async () => {
    await fs.writeFile(
      path.join(vaultDir, 'doc-a.md'),
      `---
title: Document A
tags: [core, api]
---
Refers to [[doc-b.md]].
`
    );

    await fs.writeFile(
      path.join(vaultDir, 'doc-b.md'),
      `---
title: Document B
tags: [core, storage]
---
Target document.
`
    );

    await indexer.fullIndex();

    const related = await knowledge.getRelatedDocuments('doc-a.md');
    expect(related.length).toBeGreaterThan(0);
    expect(related[0].documentId).toBe('doc-b.md');
  });
});
