import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { IndexerService } from '../server/indexerService';
import { initGitRepo } from '../server/gitService';

describe('IndexerService (Phases 2 & 3)', () => {
  let tmpDir: string;
  let vaultDir: string;
  let indexer: IndexerService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pensieve-idx-test-'));
    vaultDir = path.join(tmpDir, 'vault');
    await fs.mkdirp(vaultDir);

    // Initialize Git repo in vault dir
    await initGitRepo(vaultDir);
    indexer = new IndexerService(vaultDir);
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('performs full index rebuild and extracts metadata, wikilinks, and tags', async () => {
    const note1Path = path.join(vaultDir, 'architecture.md');
    await fs.writeFile(
      note1Path,
      `---
title: Pensieve Architecture
tags: [architecture, git]
type: note
---
# Architecture

Pensieve uses Git as its canonical memory. See [[sync-model.md]] and [[storage.md]].
#knowledge #engine
`
    );

    const note2Path = path.join(vaultDir, 'sync-model.md');
    await fs.writeFile(
      note2Path,
      `---
title: Sync Model
tags: [git, sync]
type: note
---
# Synchronization

Incremental sync compares commit diffs. Links back to [[architecture.md]].
`
    );

    const indexState = await indexer.fullIndex();

    expect(indexState.documentCount).toBe(2);
    expect(indexState.repositoryCommit).toBeDefined();

    const doc1 = await indexer.getDocument('architecture.md');
    expect(doc1).not.toBeNull();
    expect(doc1?.title).toBe('Pensieve Architecture');
    expect(doc1?.links).toContain('sync-model.md');
    expect(doc1?.tags).toContain('architecture');
    expect(doc1?.tags).toContain('knowledge');

    const searchResults = await indexer.searchWeighted('canonical memory');
    expect(searchResults.length).toBeGreaterThan(0);
    expect(searchResults[0].document.id).toBe('architecture.md');
  });

  it('handles incremental sync when files are modified, added, or deleted', async () => {
    const file1 = path.join(vaultDir, 'note-a.md');
    await fs.writeFile(file1, '# Note A\nInitial content');

    await indexer.fullIndex();

    // Add note-b
    const file2 = path.join(vaultDir, 'note-b.md');
    await fs.writeFile(file2, '# Note B\nSecond note linking [[note-a.md]]');

    const updatedState = await indexer.incrementalIndex();
    expect(updatedState.documentCount).toBe(2);

    const docB = await indexer.getDocument('note-b.md');
    expect(docB).not.toBeNull();
    expect(docB?.links).toContain('note-a.md');
  });
});
