import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { Document, DocumentChunk } from './types';

export function extractWikiLinks(body: string): string[] {
  const wikiLinkRegex = /\[\[([^\]]+)\]\]/g;
  const links = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = wikiLinkRegex.exec(body)) !== null) {
    let target = match[1].trim();
    if (target.includes('#')) {
      target = target.split('#')[0].trim();
    }
    if (target.includes('|')) {
      target = target.split('|')[0].trim();
    }
    if (!target.endsWith('.md')) {
      target = `${target}.md`;
    }
    if (target) {
      links.add(target);
    }
  }
  return Array.from(links);
}

export function extractMarkdownLinks(body: string): string[] {
  const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
  const links = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(body)) !== null) {
    const url = match[2].trim();
    if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
      links.add(url.endsWith('.md') ? url : `${url}.md`);
    }
  }
  return Array.from(links);
}

export function extractHashTags(body: string): string[] {
  const hashTagRegex = /(?:^|\s)#([a-zA-Z0-9_\-]+)/g;
  const tags = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = hashTagRegex.exec(body)) !== null) {
    const tag = match[1].trim().toLowerCase();
    if (tag && !['note', 'task', 'chat', 'diagram'].includes(tag)) {
      tags.add(tag);
    }
  }
  return Array.from(tags);
}

export async function parseDocumentFile(filePath: string, commitHash: string = 'initial'): Promise<Document | null> {
  try {
    if (!await fs.pathExists(filePath)) return null;
    const rawContent = await fs.readFile(filePath, 'utf-8');
    const parsed = matter(rawContent);
    const data = parsed.data || {};
    const filename = path.basename(filePath);

    const wikiLinks = extractWikiLinks(parsed.content);
    const mdLinks = extractMarkdownLinks(parsed.content);
    const explicitLinks = Array.isArray(data.links) ? data.links : [];
    const allLinks = Array.from(new Set([...explicitLinks, ...wikiLinks, ...mdLinks]));

    const contentTags = extractHashTags(parsed.content);
    const explicitTags = Array.isArray(data.tags)
      ? data.tags.map((t: string) => String(t).trim().toLowerCase())
      : [];
    const allTags = Array.from(new Set([...explicitTags, ...contentTags]));

    const stats = await fs.stat(filePath);
    const updatedAt = data.updatedAt || stats.mtime.toISOString();

    const title = data.title || filename.replace(/\.md$/, '');

    return {
      id: filename,
      path: filePath,
      title,
      content: parsed.content,
      tags: allTags,
      links: allLinks,
      frontmatter: data,
      updatedAt,
      commitHash,
    };
  } catch (error) {
    console.error(`[MarkdownParser] Error parsing ${filePath}:`, error);
    return null;
  }
}

export function chunkDocument(document: Document, maxChunkSize: number = 600): DocumentChunk[] {
  const content = document.content.trim();
  if (!content) {
    return [];
  }

  // Split content by Markdown headers or double newlines (paragraphs)
  const sections = content.split(/(?=\n#{1,6}\s+)/g);
  const chunks: DocumentChunk[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const trimmed = section.trim();
    if (!trimmed) continue;

    if (trimmed.length <= maxChunkSize) {
      const startIndex = content.indexOf(trimmed);
      chunks.push({
        id: `${document.id}#chunk-${chunkIndex++}`,
        documentId: document.id,
        documentTitle: document.title,
        content: trimmed,
        startIndex: startIndex >= 0 ? startIndex : 0,
        endIndex: (startIndex >= 0 ? startIndex : 0) + trimmed.length,
      });
    } else {
      // Split large sections by paragraphs
      const paragraphs = trimmed.split(/\n\s*\n/);
      let currentBuffer = '';
      let bufferStart = content.indexOf(trimmed);

      for (const para of paragraphs) {
        if ((currentBuffer + '\n\n' + para).length > maxChunkSize && currentBuffer.length > 0) {
          chunks.push({
            id: `${document.id}#chunk-${chunkIndex++}`,
            documentId: document.id,
            documentTitle: document.title,
            content: currentBuffer.trim(),
            startIndex: bufferStart,
            endIndex: bufferStart + currentBuffer.length,
          });
          bufferStart += currentBuffer.length + 2;
          currentBuffer = para;
        } else {
          currentBuffer = currentBuffer ? `${currentBuffer}\n\n${para}` : para;
        }
      }

      if (currentBuffer.trim()) {
        chunks.push({
          id: `${document.id}#chunk-${chunkIndex++}`,
          documentId: document.id,
          documentTitle: document.title,
          content: currentBuffer.trim(),
          startIndex: bufferStart,
          endIndex: bufferStart + currentBuffer.length,
        });
      }
    }
  }

  if (chunks.length === 0) {
    chunks.push({
      id: `${document.id}#chunk-0`,
      documentId: document.id,
      documentTitle: document.title,
      content: content.slice(0, maxChunkSize),
      startIndex: 0,
      endIndex: Math.min(content.length, maxChunkSize),
    });
  }

  return chunks;
}
