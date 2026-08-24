import * as child_process from 'child_process';
import * as path from 'path';
import { GitCommit, GitStatus } from '../types';

/**
 * Service for interacting with Git repositories.
 * This service provides methods to query Git state and perform operations.
 */
export class GitService {
  private repositoryPath: string;

  constructor(repositoryPath: string) {
    this.repositoryPath = repositoryPath;
  }

  /**
   * Executes a Git command and returns the output.
   * @param command The Git command to execute
   * @returns Promise resolving to the stdout of the command
   */
  async runCommand(command: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const fullCommand = `cd "${this.repositoryPath}" && git ${command}`;
      
      child_process.exec(fullCommand, (error, stdout, stderr) => {
        if (error) {
          // For common Git errors that aren't actual failures, we handle gracefully
          if (stderr.includes('fatal: bad object HEAD')) {
            // This is expected when the repo has no commits yet
            resolve('');
          } else {
            reject(new Error(`Git command failed: ${fullCommand}\nError: ${error.message}\nStderr: ${stderr}`));
          }
        } else {
          resolve(stdout.trim());
        }
      });
    });
  }

  /**
   * Gets the hash of the latest commit in the repository.
   * @returns Promise resolving to the latest commit hash, or empty string if no commits
   */
  async getLatestCommitHash(): Promise<string> {
    try {
      const result = await this.runCommand('rev-parse HEAD');
      return result || '';
    } catch (error) {
      // Handle the case where repo has no commits yet
      return '';
    }
  }

  /**
   * Gets information about changed files between commits.
   * @param lastCommit The hash of the previous commit to compare against (use empty string for initial state).
   * @returns Promise resolving to list of changed file paths
   */
  async getChangedFiles(lastCommit: string): Promise<string[]> {
    try {
      // If there's no last commit, we get all files in the repository
      if (!lastCommit || lastCommit.trim() === '') {
        const result = await this.runCommand('ls-files');
        return result ? result.split('\n').filter(f => f.trim() !== '') : [];
      }
      
      // Get changed files between the last commit and HEAD
      const result = await this.runCommand(`diff-tree --no-commit-id --name-only -r ${lastCommit} HEAD`);
      return result ? result.split('\n').filter(f => f.trim() !== '') : [];
    } catch (error) {
      console.error('Error getting changed files:', error);
      return [];
    }
  }

  /**
   * Gets the Git status of the repository.
   * @returns Promise resolving to GitStatus object
   */
  async getStatus(): Promise<GitStatus> {
    try {
      const status = await this.runCommand('status --porcelain');
      const lines = status ? status.split('\n') : [];
      
      // Parse status lines
      const changes: { type: string; path: string }[] = [];
      for (const line of lines) {
        if (line.trim() !== '') {
          const parts = line.trim().split(/\s+/, 2);
          if (parts.length === 2) {
            changes.push({
              type: parts[0],
              path: parts[1]
            });
          }
        }
      }
      
      return {
        branch: await this.getCurrentBranch(),
        commitsAhead: 0, // This would require additional logic to compute
        changes: changes,
        hasUncommittedChanges: lines.length > 0
      };
    } catch (error) {
      console.error('Error getting git status:', error);
      return { branch: 'unknown', commitsAhead: 0, changes: [], hasUncommittedChanges: false };
    }
  }

  /**
   * Gets the current Git branch name.
   * @returns Promise resolving to the active branch name
   */
  async getCurrentBranch(): Promise<string> {
    try {
      const result = await this.runCommand('rev-parse --abbrev-ref HEAD');
      return result || 'master';
    } catch (error) {
      return 'unknown';
    }
  }

  /**
   * Gets Git log information.
   * @param limit Number of commits to retrieve
   * @returns Promise resolving to array of GitCommit objects
   */
  async getLog(limit = 30): Promise<GitCommit[]> {
    try {
      const result = await this.runCommand(`log --oneline -n ${limit}`);
      const lines = result ? result.split('\n') : [];
      
      return lines.map(line => {
        const parts = line.trim().split(/\s+/, 2);
        return {
          hash: parts[0] || '',
          message: parts.slice(1).join(' ') || '',
          author: '',
          date: new Date()
        };
      }).filter(commit => commit.hash !== '');
    } catch (error) {
      console.error('Error getting git log:', error);
      return [];
    }
  }

  /**
   * Creates a Git checkpoint (commit).
   * @param message Commit message
   * @returns Promise resolving to commit hash
   */
  async createCheckpoint(message: string): Promise<string> {
    try {
      // Add all changes and commit
      await this.runCommand('add -A');
      const result = await this.runCommand(`commit -m "${message}"`);
      
      // Get the hash of the new commit
      const lastCommit = await this.getLatestCommitHash();
      return lastCommit;
    } catch (error) {
      throw new Error(`Failed to create checkpoint: ${error}`);
    }
  }
}