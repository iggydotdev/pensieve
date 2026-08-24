import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IndexerService } from './indexerService';
import { GitService } from './gitService';
import { Document, IndexState } from '../types';

// Mock dependencies
vi.mock('./gitService', () => ({
  GitService: vi.fn().mockImplementation(() => ({
    getLatestCommitHash: vi.fn(),
    getChangedFiles: vi.fn(),
    createCheckpoint: vi.fn(),
    getStatus: vi.fn(),
    getCurrentBranch: vi.fn(),
    getLog: vi.fn()
  })),
}));

vi.mock('../utils/markdownParser', () => ({
  scanDirectoryForDocuments: vi.fn(),
  parseDocument: vi.fn(() => Promise.resolve({
    id: 'mock1',
    path: '/path/file.md',
    title: 'Mock File',
    content: 'Mock content',
    tags: [],
    links: [],
    frontmatter: {},
    updatedAt: new Date(),
    commitHash: 'abc123'
  } as Document)),
}));

describe('IndexerService Integration Tests', () => {
  let mockGitService: any;
  let indexerService: IndexerService;
  const mockRepoPath = '/home/iggy/twitch/pensieve';

  beforeEach(() => {
    // Reset mocks before each test
    vi.resetAllMocks();
    
    // Setup the mock GitService instance
    mockGitService = new (require('./gitService').GitService)();
    
    // Instantiate the service with the mocked dependencies  
    indexerService = new IndexerService(mockRepoPath, mockGitService);
  });

  it('should successfully perform a full index build and return a valid IndexState', async () => {
    // Arrange
    const mockCommitHash = 'deadbeef1234567890';
    vi.mocked(mockGitService.getLatestCommitHash).mockResolvedValue(mockCommitHash);
    
    // Mock file reading and parsing for full index
    const mockFiles = ['file1.md', 'file2.md'];
    vi.mocked(require('../utils/markdownParser').scanDirectoryForDocuments).mockResolvedValue(mockFiles);
    
    // Mock parseDocument to return valid documents
    vi.mocked(require('../utils/markdownParser').parseDocument).mockImplementation((filePath, commitHash) => {
      return Promise.resolve({
        id: filePath,
        path: filePath,
        title: `File ${filePath}`,
        content: 'content',
        tags: [],
        links: [],
        frontmatter: {},
        updatedAt: new Date(),
        commitHash
      } as Document);
    });
    
    // Act
    const state = await indexerService.fullIndex();

    // Assert
    expect(mockGitService.getLatestCommitHash).toHaveBeenCalledTimes(1);
    expect(state).toHaveProperty('repositoryCommit', mockCommitHash);
    expect(state).toHaveProperty('indexedAt');
    expect(state).toHaveProperty('structure');
  });

  it('should perform an incremental index update only on changed files', async () => {
    // Arrange
    const lastCommit = 'oldhash123';
    const changedFiles = ['new_file.md', 'modified_file.md'];
    vi.mocked(mockGitService.getLatestCommitHash).mockResolvedValue('newhash456');
    vi.mocked(mockGitService.getChangedFiles).mockResolvedValue(changedFiles);

    // Mock file reading and parsing for incremental index
    vi.mocked(require('../utils/markdownParser').scanDirectoryForDocuments).mockResolvedValue(changedFiles);
    
    vi.mocked(require('../utils/markdownParser').parseDocument).mockImplementation((filePath, commitHash) => {
      return Promise.resolve({
        id: filePath,
        path: filePath,
        title: `File ${filePath}`,
        content: 'content',
        tags: [],
        links: [],
        frontmatter: {},
        updatedAt: new Date(),
        commitHash
      } as Document);
    });
    
    // Mock the initial state load to simulate successful recovery
    vi.spyOn(indexerService, 'loadIndexState').mockResolvedValue({
        repositoryCommit: lastCommit,
        indexedAt: new Date(0),
        structure: {}
    });

    // Act
    const state = await indexerService.incrementalIndex();

    // Assert
    expect(mockGitService.getChangedFiles).toHaveBeenCalledWith(lastCommit);
    expect(state).toHaveProperty('repositoryCommit', 'newhash456');
  });

  it('should return the current state if no files have changed', async () => {
    // Arrange with no changes
    const lastCommit = 'stablehash';
    vi.mocked(mockGitService.getLatestCommitHash).mockResolvedValue('stablehash');
    vi.mocked(mockGitService.getChangedFiles).mockResolvedValue([]);
    
    vi.spyOn(indexerService, 'loadIndexState').mockResolvedValue({
        repositoryCommit: lastCommit,
        indexedAt: new Date()
    });

    // Act
    const state = await indexerService.incrementalIndex();

    // Assert
    expect(state).toHaveProperty('repositoryCommit', lastCommit);
  });
});