import * as express from 'express';
import { Api } from '../api';
import { GitService } from './gitService';
import { IndexerService } from './indexerService';
import { KnowledgeService } from '../services/knowledgeService';
import * as path from 'path';
import { MemoryIndex } from '../types';

/**
 * Initializes and runs the main API server for Pensieve.
 * This server acts as the privileged layer, controlling all state changes.
 */
export class Server {
  private apiRoutes: express.Router;
  private expressApp: express.Express;
  private gitService: GitService;
  private indexerService: IndexerService;

  constructor(rootDir: string) {
    this.expressApp = express();
    this.apiRoutes = express.Router();
    
    // 1. Initialize dependencies
    this.gitService = new GitService(rootDir);
    this.indexerService = new IndexerService(rootDir, this.gitService);
    this.knowledgeService = new KnowledgeService(this.gitService, this.indexerService);

    this.setupRoutes();
  }
  
  /**
   * Sets up all internal server endpoints using the service layer.
   */
  private setupRoutes(): void {
    this.expressApp.use('/api', this.apiRoutes);
    
    // Placeholder default route
    this.expressApp.get('/', (req, res) => {
      res.send('Pensieve Server Running: Git-Native Knowledge Engine Active');
    });
  }

  /**
   * Endpoint to trigger a full, comprehensive index rebuild. 
   * This resets the index state fully from the Git repository.
   * POST /api/index/full
   */
  private setupIndexingRoutes(): void {
    this.apiRoutes.post('/index/full', async (req, res) => {
      try {
        console.log('[SERVER] Received request for FULL index rebuild.');
        const indexState = await this.indexerService.fullIndex();
        return res.status(200).json({ 
            success: true, 
            message: "Full index rebuilt successfully.", 
            indexState: indexState 
        });
      } catch (error: any) {
        console.error('[SERVER] Full indexing failed:', error.message);
        return res.status(500).json({ 
            success: false, 
            message: `Failed to build full index: ${error.message}` 
        });
      }
    });

    /**
     * Endpoint to trigger a differential index update based on Git changes (Incremental Sync).
     * POST /api/index/incremental
     */
    this.apiRoutes.post('/index/incremental', async (req, res) => {
      try {
        console.log('[SERVER] Received request for INCREMENTAL index update.');
        const indexState = await this.indexerService.incrementalIndex();
        return res.status(200).json({ 
            success: true, 
            message: "Index updated incrementally successfully.", 
            indexState: indexState 
        });
      } catch (error: any) {
        console.error('[SERVER] Incremental indexing failed:', error.message);
        return res.status(500).json({ 
            success: false, 
            message: `Failed to update index incrementally: ${error.message}` 
        });
      }
    });

    /**
     * Endpoint to execute a knowledge query.
     * POST /api/knowledge/query
     */
    this.apiRoutes.post('/knowledge/query', async (req, res) => {
      try {
        console.log('[SERVER] Received request for KNOWLEDGE QUERY.');
        const { query } = req.body;
        
        if (!query || typeof query !== 'string') {
          return res.status(400).json({ 
            success: false, 
            message: "Query parameter is required and must be a string" 
          });
        }
        
        const result = await this.knowledgeService.query(query);
        return res.status(200).json({ 
            success: true, 
            ...result 
        });
      } catch (error: any) {
        console.error('[SERVER] Knowledge query failed:', error.message);
        return res.status(500).json({ 
            success: false, 
            message: `Failed to execute knowledge query: ${error.message}` 
        });
      }
    });
  }
  
  public start(port: number): void {
    this.setupIndexingRoutes();
    
    console.log(`\n====================================================`);
    console.log(`Pensieve Server starting on http://localhost:${port}`);
    console.log(`API V2 Endpoints Available:`);
    console.log(` - ${this.apiRoutes.path}/index/full (Full Rebuild)`);
    console.log(` - ${this.apiRoutes.path}/index/incremental (Incremental Sync)`);
    console.log(`====================================================\n`);

    this.expressApp.listen(port, () => {
      console.log(`Server listening on port ${port}`);
    });
  }
}
