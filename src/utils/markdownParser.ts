import * as fs from 'fs';
import * as path from 'path';
import { Document } from '../types';

/**
 * Parses a Markdown file and extracts metadata, content, links, and tags.
 * @param filePath Path to the Markdown file
 * @param currentCommitHash The Git commit hash this document is anchored to (for indexing context)
 * @returns Promise resolving to Document object or null if parsing fails
 */
export async function parseDocument(filePath: string, currentCommitHash: string): Promise<Document | null> {
  try {
    // Read the file content
    const fileContent = fs.readFileSync(filePath, 'utf-8');
    
    // Parse frontmatter (YAML at the beginning of the file)
    let title = path.basename(filePath, '.md'); // Default title is filename without extension
    let tags: string[] = [];
    let links: string[] = [];
    let frontmatter: Record<string, any> = {};
    
    // Simple YAML frontmatter parsing
    const frontmatterMatch = fileContent.match(/^---\n([\s\S]*?)\n---\n/);
    if (frontmatterMatch) {
      try {
        const yamlBody = frontmatterMatch[1];
        // Simple regex-based YAML parsing (only handles basic cases for now)
        const lines = yamlBody.split('\n');
        for (const line of lines) {
          const [key, value] = line.split(':', 2);
          if (key && value) {
            const cleanKey = key.trim();
            const cleanValue = value.trim().replace(/['"]/g, '');
            
            if (cleanKey === 'title') {
              title = cleanValue;
            } else if (cleanKey === 'tags') {
              // Handle array of tags
              tags = cleanValue.split(',').map(t => t.trim()).filter(t => t !== '');
            } else {
              frontmatter[cleanKey] = cleanValue;
            }
          }
        }
      } catch (error) {
        console.warn(`Failed to parse frontmatter for ${filePath}:`, error);
      }
    }
    
    // Extract links (markdown-style)
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    let match;
    while ((match = linkRegex.exec(fileContent)) !== null) {
      links.push(match[2]); // Second group is the URL
    }
    
    // Extract tags from content (markdown #tags)
    const hashTagRegex = /#[\w\d]+/g;
    const hashMatches = fileContent.match(hashTagRegex) || [];
    for (const tagMatch of hashMatches) {
      const tag = tagMatch.substring(1); // Remove the #
      if (!tags.includes(tag)) {
        tags.push(tag);
      }
    }
    
    // Extract content (everything after frontmatter)
    let content = fileContent;
    if (frontmatterMatch) {
      content = content.substring(frontmatterMatch[0].length);
    }
    // Clean up extra newlines
    content = content.trim();
    
    // Create document object with all extracted information
    const document: Document = {
      id: filePath, // Use file path as unique ID for now
      path: filePath,
      title,
      content,
      tags,
      links,
      frontmatter,
      updatedAt: new Date(),
      commitHash: currentCommitHash // Store the Git commit this represents
    };
    
    return document;
  } catch (error) {
    console.error(`Failed to parse document ${filePath}:`, error);
    return null;
  }
}

/**
 * Scans a directory recursively for Markdown files.
 * @param dirPath Base directory to scan
 * @param fileExtension File extension to look for (default: '.md')
 * @returns Promise resolving to array of file paths
 */
export async function scanDirectoryForDocuments(dirPath: string, fileExtension: string = '.md'): Promise<string[]> {
  const filePaths: string[] = [];
  
  try {
    const items = fs.readdirSync(dirPath);
    
    for (const item of items) {
      const fullPath = path.join(dirPath, item);
      const stat = fs.statSync(fullPath);
      
      if (stat.isDirectory()) {
        // Recursively scan subdirectories
        const subDirFiles = await scanDirectoryForDocuments(fullPath, fileExtension);
        filePaths.push(...subDirFiles);
      } else if (stat.isFile() && item.endsWith(fileExtension)) {
        filePaths.push(fullPath);
      }
    }
  } catch (error) {
    console.error(`Failed to scan directory ${dirPath}:`, error);
  }
  
  return filePaths;
}