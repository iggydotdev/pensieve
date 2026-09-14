"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeVaultType = normalizeVaultType;
exports.getVaultDir = getVaultDir;
exports.ensureVaultDir = ensureVaultDir;
exports.resolveVaultFilePath = resolveVaultFilePath;
exports.extractWikiLinks = extractWikiLinks;
exports.invalidateVaultIndex = invalidateVaultIndex;
exports.loadVaultIndex = loadVaultIndex;
exports.getAllVaultNotes = getAllVaultNotes;
exports.searchVaultNotes = searchVaultNotes;
exports.getVaultNote = getVaultNote;
exports.saveVaultNote = saveVaultNote;
exports.updateTaskStatus = updateTaskStatus;
exports.deleteVaultNote = deleteVaultNote;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const gray_matter_1 = __importDefault(require("gray-matter"));
const vaultStorage_1 = require("./vaultStorage");
const gitService_1 = require("./gitService");
const VAULT_TYPES = ['note', 'task', 'diagram', 'chat'];
function normalizeVaultType(raw) {
    if (raw === 'whiteboard')
        return 'diagram';
    if (typeof raw === 'string' && VAULT_TYPES.includes(raw)) {
        return raw;
    }
    return 'note';
}
const vaultManager_1 = require("./vaultManager");
function getVaultDir() {
    if (process.env.PENSIEVE_VAULT_DIR) {
        return path_1.default.resolve(process.env.PENSIEVE_VAULT_DIR);
    }
    return (0, vaultManager_1.getActiveVaultDirSync)();
}
async function ensureVaultDir() {
    const dir = getVaultDir();
    if (!await fs_extra_1.default.pathExists(dir)) {
        await fs_extra_1.default.mkdirp(dir);
    }
}
function resolveVaultFilePath(filename) {
    return (0, vaultStorage_1.safeVaultPath)(getVaultDir(), filename);
}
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
function toMetadata(entry) {
    const { content: _content, raw: _raw, ...meta } = entry;
    return meta;
}
function parseRawNote(filename, rawContent) {
    const parsed = (0, gray_matter_1.default)(rawContent);
    const data = parsed.data || {};
    const wikiLinks = extractWikiLinks(parsed.content);
    const explicitLinks = Array.isArray(data.links) ? data.links : [];
    const combinedLinks = Array.from(new Set([...explicitLinks, ...wikiLinks]));
    const noteType = normalizeVaultType(data.type);
    return {
        filename,
        title: data.title || filename.replace(/\.md$/, ''),
        type: noteType,
        status: data.status || (noteType === 'task' ? 'todo' : 'active'),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        tags: Array.isArray(data.tags) ? data.tags : [],
        keywords: Array.isArray(data.keywords) ? data.keywords : [],
        links: combinedLinks,
        wikiLinks,
        priority: data.priority,
        due: data.due,
        model: typeof data.model === 'string' ? data.model : undefined,
        content: parsed.content,
        raw: rawContent,
    };
}
let cachedIndex = null;
function invalidateVaultIndex() {
    cachedIndex = null;
}
async function vaultSignature(dir) {
    await fs_extra_1.default.mkdirp(dir);
    const files = (await fs_extra_1.default.readdir(dir))
        .filter((f) => f.endsWith('.md'))
        .sort();
    const parts = await Promise.all(files.map(async (f) => {
        const st = await fs_extra_1.default.lstat(path_1.default.join(dir, f));
        return `${f}:${st.size}:${Math.round(st.mtimeMs)}`;
    }));
    return dir + ':' + parts.join('|');
}
async function loadVaultIndex(force = false) {
    const dir = getVaultDir();
    const signature = await vaultSignature(dir);
    if (!force && cachedIndex && cachedIndex.signature === signature) {
        return Array.from(cachedIndex.entries.values());
    }
    const files = (await fs_extra_1.default.readdir(dir)).filter((f) => f.endsWith('.md'));
    const entries = new Map();
    for (const filename of files) {
        try {
            const rawContent = await fs_extra_1.default.readFile((0, vaultStorage_1.safeVaultPath)(dir, filename), 'utf-8');
            entries.set(filename, parseRawNote(filename, rawContent));
        }
        catch (err) {
            console.error(`Error reading ${filename}:`, err);
        }
    }
    cachedIndex = { signature, entries };
    return Array.from(entries.values());
}
async function getAllVaultNotes() {
    const entries = await loadVaultIndex();
    return entries.map(toMetadata);
}
async function searchVaultNotes(query) {
    const entries = await loadVaultIndex();
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ)
        return entries.map(toMetadata);
    const tokens = cleanQ.split(/\s+/).filter((t) => t.length > 0);
    const scored = entries.map((entry) => {
        let score = 0;
        const titleLower = entry.title.toLowerCase();
        const filenameLower = entry.filename.toLowerCase();
        const bodyLower = entry.content.toLowerCase();
        tokens.forEach((t) => {
            if (titleLower.includes(t) || filenameLower.includes(t))
                score += 5;
            if (entry.tags.some((tag) => tag.toLowerCase().includes(t)))
                score += 3;
            if (entry.keywords.some((k) => k.toLowerCase().includes(t)))
                score += 2;
            if (bodyLower.includes(t))
                score += 1;
        });
        return { entry, score };
    });
    return scored
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((s) => toMetadata(s.entry));
}
async function getVaultNote(filename) {
    const filePath = resolveVaultFilePath(filename);
    const cleanFilename = path_1.default.basename(filePath);
    const entries = await loadVaultIndex();
    const note = entries.find((entry) => entry.filename === cleanFilename);
    if (!note) {
        return null;
    }
    const backlinks = entries
        .filter((n) => n.filename !== cleanFilename && (n.links.includes(cleanFilename) || n.links.includes(cleanFilename.replace(/\.md$/, ''))))
        .map((n) => ({ filename: n.filename, title: n.title }));
    return {
        ...toMetadata(note),
        content: note.content,
        raw: note.raw,
        backlinks,
    };
}
async function saveVaultNote(filename, payload, options = {}) {
    const vault = options.vaultPath || getVaultDir();
    return (0, vaultStorage_1.withVaultWrite)(vault, () => saveVaultNoteUnlocked(vault, filename, payload, options.createOnly));
}
async function saveVaultNoteUnlocked(vault, filename, payload, createOnly = false) {
    await fs_extra_1.default.mkdirp(vault);
    const filePath = (0, vaultStorage_1.safeVaultPath)(vault, filename);
    const cleanFilename = path_1.default.basename(filePath);
    if (payload.expectedRaw !== undefined) {
        const currentRaw = await fs_extra_1.default.readFile(filePath, 'utf8').catch((err) => {
            if (err.code === 'ENOENT')
                return null;
            throw err;
        });
        if (currentRaw !== payload.expectedRaw) {
            throw Object.assign(new Error('This item changed since you opened it. Your draft has been kept. Copy your changes before reopening the latest version.'), { code: 'SAVE_CONFLICT' });
        }
    }
    let existingFrontmatter = {};
    let isNew = !await fs_extra_1.default.pathExists(filePath);
    if (!isNew) {
        try {
            const existingRaw = await fs_extra_1.default.readFile(filePath, 'utf-8');
            existingFrontmatter = (0, gray_matter_1.default)(existingRaw).data || {};
        }
        catch {
            existingFrontmatter = {};
        }
    }
    const wikiLinks = extractWikiLinks(payload.content);
    const now = new Date().toISOString();
    const frontmatter = {
        ...existingFrontmatter,
        title: payload.title !== undefined ? payload.title : (existingFrontmatter.title || cleanFilename.replace(/\.md$/, '')),
        type: payload.type !== undefined ? normalizeVaultType(payload.type) : normalizeVaultType(existingFrontmatter.type),
        status: payload.status !== undefined ? payload.status : (existingFrontmatter.status || (payload.type === 'task' ? 'todo' : 'active')),
        updatedAt: now,
        createdAt: existingFrontmatter.createdAt || now,
        tags: payload.tags !== undefined ? payload.tags : (existingFrontmatter.tags || []),
        keywords: payload.keywords !== undefined ? payload.keywords : (existingFrontmatter.keywords || []),
        links: wikiLinks,
    };
    if (payload.priority !== undefined || existingFrontmatter.priority) {
        frontmatter.priority = payload.priority !== undefined ? payload.priority : existingFrontmatter.priority;
    }
    if (payload.due !== undefined || existingFrontmatter.due) {
        frontmatter.due = payload.due !== undefined ? payload.due : existingFrontmatter.due;
    }
    if (payload.model !== undefined || existingFrontmatter.model) {
        frontmatter.model = payload.model !== undefined ? payload.model : existingFrontmatter.model;
    }
    const newRawContent = gray_matter_1.default.stringify(payload.content, frontmatter);
    await (0, vaultStorage_1.writeVaultFile)(vault, cleanFilename, newRawContent, createOnly);
    invalidateVaultIndex();
    const actionStr = isNew ? 'Create' : 'Update';
    const gitRes = await (0, gitService_1.gitAutoCommit)(cleanFilename, actionStr, vault);
    return {
        filename: cleanFilename,
        git: gitRes,
        raw: newRawContent,
        updatedAt: now,
    };
}
async function updateTaskStatus(filename, status) {
    if (!['backlog', 'todo', 'in_progress', 'done'].includes(status))
        throw new Error('Invalid task status');
    const vault = getVaultDir();
    return (0, vaultStorage_1.withVaultWrite)(vault, async () => {
        const raw = await fs_extra_1.default.readFile((0, vaultStorage_1.safeVaultPath)(vault, filename), 'utf8');
        const parsed = (0, gray_matter_1.default)(raw);
        if (parsed.data.type !== 'task')
            throw new Error('Note is not a task');
        const content = gray_matter_1.default.stringify(parsed.content, {
            ...parsed.data, status, updatedAt: new Date().toISOString(),
        });
        const cleanFilename = path_1.default.basename((0, vaultStorage_1.safeVaultPath)(vault, filename));
        await (0, vaultStorage_1.writeVaultFile)(vault, cleanFilename, content);
        invalidateVaultIndex();
        return { filename: cleanFilename, git: await (0, gitService_1.gitAutoCommit)(cleanFilename, 'Update task status', vault) };
    });
}
async function deleteVaultNote(filename, expectedRaw) {
    const vault = getVaultDir();
    return (0, vaultStorage_1.withVaultWrite)(vault, async () => {
        const filePath = (0, vaultStorage_1.safeVaultPath)(vault, filename);
        if (!await fs_extra_1.default.pathExists(filePath))
            return { success: false, error: 'File not found' };
        if (expectedRaw !== undefined && await fs_extra_1.default.readFile(filePath, 'utf8') !== expectedRaw) {
            throw new Error('This note has been edited. Open it to review your changes.');
        }
        await fs_extra_1.default.remove(filePath);
        invalidateVaultIndex();
        await (0, gitService_1.gitAutoCommit)(path_1.default.basename(filePath), 'Delete', vault);
        return { success: true };
    });
}
