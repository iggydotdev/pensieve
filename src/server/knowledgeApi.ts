import { KnowledgeService } from '../services/knowledgeService';
import { GitService } from './gitService';
import { IndexerService } from '../services/indexerService';

/**
 * Helper class to provide knowledge API functionality.
 * This separates the knowledge logic from the main server while maintaining all required dependencies.
 */
export class KnowledgeApi {
  private knowledgeService: KnowledgeService;
  
  constructor(
    gitService: GitService,
    indexerService: IndexerService
  ) {
    this.knowledgeService = new KnowledgeService(gitService, indexerService);
  }

  /**
   * Execute a knowledge query
   */
  async queryKnowledge(query: string) {
    return await this.knowledgeService.query(query);
  }
}