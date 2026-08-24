import { GitService } from './gitService';
import { scanDirectoryForDocuments, parseDocument } from '../utils/markdownParser';
import { Document, IndexState, IndexStructures } from '../types';

/**
 * Service for managing indexes of the knowledge base.
 * This service handles building both full indexes and incremental updates based on Git changes.
 */
export class IndexerService {
  private repositoryPath: string;
  private gitService: GitService;

  constructor(repositoryPath: string, gitService: GitService) {
    this.repositoryPath = repositoryPath;
    this.gitService = gitService;
  }

  /**
   * Performs a full rebuild of the entire index.
   * This resets all index structures and reads from the entire repository.
   * @returns Promise resolving to the new IndexState
   */
  async fullIndex(): Promise<IndexState> {
    console.log('[INDEXER] Starting full index rebuild...');
    
    // Get the current git commit hash to anchor this index state
    const repositoryCommit = await this.gitService.getLatestCommitHash();
    
    // Scan entire directory for documents (all Markdown files)
    const filePaths = await scanDirectoryForDocuments(this.repositoryPath, '.md');
    
    // Parse documents with the current commit hash as context
    const documents: Document[] = [];
    for (const filePath of filePaths) {
      try {
        const document = await parseDocument(filePath, repositoryCommit);
        if (document) {
          documents.push(document);
        }
      } catch (error) {
        console.error(`[INDEXER] Failed to parse document ${filePath}:`, error);
      }
    }
    
    // Build all index structures
    const indexStructures = await this.buildIndexStructures(documents);
    
    // Create and return new index state with current commit and timestamp
    const newState: IndexState = {
      repositoryCommit,
      indexedAt: new Date(),
      structure: indexStructures
    };
    
    console.log('[INDEXER] Full index rebuild completed successfully.');
    return newState;
  }

  /**
   * Performs an incremental update of the index based on Git changes.
   * This compares against the last known commit and only indexes changed files.
   * @returns Promise resolving to the updated IndexState
   */
  async incrementalIndex(): Promise<IndexState> {
    console.log('[INDEXER] Starting incremental index update...');
    
    // Get the current git commit hash to anchor this index state
    const repositoryCommit = await this.gitService.getLatestCommitHash();
    
    // Try to load the previous index state to get the last indexed commit
    let lastIndexedCommit: string;
    try {
      const previousState = await this.loadIndexState();
      lastIndexedCommit = previousState?.repositoryCommit || '';
    } catch (error) {
      console.warn('[INDEXER] No previous index state found, will perform full index:', error);
      // If we can't load the state, fall back to full reindex
      return await this.fullIndex();
    }
    
    // If no commit hash exists yet, this is an initial full index
    if (!lastIndexedCommit) {
      console.log('[INDEXER] No previous commit found, performing full index...');
      return await this.fullIndex();
    }
    
    // Get the list of changed files since last indexed commit
    const changedFiles = await this.gitService.getChangedFiles(lastIndexedCommit);
    
    // If there are no changes, return current state unchanged
    if (changedFiles.length === 0) {
      console.log('[INDEXER] No changed files detected, returning current index state.');
      return {
        repositoryCommit: lastIndexedCommit,
        indexedAt: new Date(),
        structure: {}
      };
    }
    
    console.log(`[INDEXER] Found ${changedFiles.length} changed file(s).`);
    
    // Parse only the changed documents with their commit context  
    const documents: Document[] = [];
    for (const filePath of changedFiles) {
      try {
        // Only process Markdown files
        if (filePath.endsWith('.md')) {
          const document = await parseDocument(filePath, repositoryCommit);
          if (document) {
            documents.push(document);
          }
        }
      } catch (error) {
        console.error(`[INDEXER] Failed to parse changed document ${filePath}:`, error);
      }
    }
    
    // Build updated index structures with only the changed documents
    const indexStructures = await this.buildIndexStructures(documents);
    
    // Create and return new index state with current commit and timestamp
    const newState: IndexState = {
      repositoryCommit,
      indexedAt: new Date(),
      structure: indexStructures
    };
    
    console.log('[INDEXER] Incremental index update completed successfully.');
    return newState;
  }

  /**
   * Builds all the required index structures from documents.
   * This is a placeholder for full implementation of the indexing components.
   * @param documents The documents to build indexes from
   * @returns Promise resolving to IndexStructures object
   */
  private async buildIndexStructures(documents: Document[]): Promise<IndexStructures> {
    // This would be filled in with actual index building logic:
    // - Full-text search index  
    // - Knowledge graph (nodes and links)
    // - Embeddings (vector representations)
    
    console.log(`[INDEXER] Building index structures for ${documents.length} documents...`);
    
    // Create placeholder structures as example
    const structures: IndexStructures = {
      fullTextSearch: {},
      knowledgeGraph: {
        nodes: [],
        links: []
      },
      embeddings: []
    };
    
    // Real implementation would add documents to these structures
    // For now we're just returning a skeleton structure
    
    return structures;
  }

  /**
   * Loads the previous index state from storage.
   * This is used when performing incremental updates to know what was indexed last.
   * @returns Promise resolving to IndexState or null if no previous state exists
   */
  private async loadIndexState(): Promise<IndexState | null> {
    // In a real implementation, this would read from persistent storage (file, DB, etc.)
    // This could be implemented using localStorage, a file-based index, or database
    
    // For now, return null to indicate no previous state
    // A full implementation would read and parse the previous index state
    return null;
  }
}