"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractWikiLinks = extractWikiLinks;
exports.extractMarkdownLinks = extractMarkdownLinks;
exports.extractHashTags = extractHashTags;
exports.parseDocumentFile = parseDocumentFile;
exports.chunkDocument = chunkDocument;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const gray_matter_1 = __importDefault(require("gray-matter"));
function extractWikiLinks(body) {
    const wikiLinkRegex = /\[\[([^\]]+)\]\]/g;
    const links = new Set();
    let match;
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
function extractMarkdownLinks(body) {
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    const links = new Set();
    let match;
    while ((match = linkRegex.exec(body)) !== null) {
        const url = match[2].trim();
        if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
            links.add(url.endsWith('.md') ? url : `${url}.md`);
        }
    }
    return Array.from(links);
}
function extractHashTags(body) {
    const hashTagRegex = /(?:^|\s)#([a-zA-Z0-9_\-]+)/g;
    const tags = new Set();
    let match;
    while ((match = hashTagRegex.exec(body)) !== null) {
        const tag = match[1].trim().toLowerCase();
        if (tag && !['note', 'task', 'chat', 'diagram'].includes(tag)) {
            tags.add(tag);
        }
    }
    return Array.from(tags);
}
async function parseDocumentFile(filePath, commitHash = 'initial') {
    try {
        if (!await fs_extra_1.default.pathExists(filePath))
            return null;
        const rawContent = await fs_extra_1.default.readFile(filePath, 'utf-8');
        const parsed = (0, gray_matter_1.default)(rawContent);
        const data = parsed.data || {};
        const filename = path_1.default.basename(filePath);
        const wikiLinks = extractWikiLinks(parsed.content);
        const mdLinks = extractMarkdownLinks(parsed.content);
        const explicitLinks = Array.isArray(data.links) ? data.links : [];
        const allLinks = Array.from(new Set([...explicitLinks, ...wikiLinks, ...mdLinks]));
        const contentTags = extractHashTags(parsed.content);
        const explicitTags = Array.isArray(data.tags)
            ? data.tags.map((t) => String(t).trim().toLowerCase())
            : [];
        const allTags = Array.from(new Set([...explicitTags, ...contentTags]));
        const stats = await fs_extra_1.default.stat(filePath);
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
    }
    catch (error) {
        console.error(`[MarkdownParser] Error parsing ${filePath}:`, error);
        return null;
    }
}
function chunkDocument(document, maxChunkSize = 600) {
    const content = document.content.trim();
    if (!content) {
        return [];
    }
    // Split content by Markdown headers or double newlines (paragraphs)
    const sections = content.split(/(?=\n#{1,6}\s+)/g);
    const chunks = [];
    let chunkIndex = 0;
    for (const section of sections) {
        const trimmed = section.trim();
        if (!trimmed)
            continue;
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
        }
        else {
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
                }
                else {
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
