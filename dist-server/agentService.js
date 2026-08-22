"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchOllamaModels = fetchOllamaModels;
exports.searchRelevantVaultNotes = searchRelevantVaultNotes;
exports.buildMemoryIndex = buildMemoryIndex;
exports.getStoredMemoryIndex = getStoredMemoryIndex;
exports.sendOllamaChatMessage = sendOllamaChatMessage;
exports.saveChatToVault = saveChatToVault;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const gray_matter_1 = __importDefault(require("gray-matter"));
const vaultService_1 = require("./vaultService");
const gitService_1 = require("./gitService");
const agentActions_1 = require("./agentActions");
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const MEMORY_INDEX_PATH = path_1.default.resolve(process.cwd(), '.pensieve', 'memory_index.json');
async function fetchOllamaModels() {
    try {
        const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
        if (!res.ok) {
            return { available: false, error: `Ollama returned HTTP ${res.status}`, models: [] };
        }
        const data = await res.json();
        const models = (data.models || []).map((m) => ({
            name: m.name,
            size: m.size,
            modified_at: m.modified_at,
        }));
        return { available: true, models };
    }
    catch (err) {
        return { available: false, error: 'Ollama is offline or unreachable at http://localhost:11434', models: [] };
    }
}
// Relevant Note RAG Search Engine — uses the in-memory vault index (no per-query disk scan)
async function searchRelevantVaultNotes(query, limit = 4) {
    const allFiles = await (0, vaultService_1.loadVaultIndex)();
    const qTokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
    const scoredNotes = [];
    for (const n of allFiles) {
        let score = 0;
        const titleLower = n.title.toLowerCase();
        const bodyLower = n.content.toLowerCase();
        qTokens.forEach(t => {
            if (titleLower.includes(t))
                score += 5;
            if (n.tags.some(tag => tag.toLowerCase().includes(t)))
                score += 3;
            if (n.keywords.some(k => k.toLowerCase().includes(t)))
                score += 2;
            if (bodyLower.includes(t))
                score += 1;
        });
        if (score > 0) {
            const { content: _content, raw: _raw, ...meta } = n;
            scoredNotes.push({
                note: meta,
                score,
                contentSnippet: n.content.slice(0, 300).replace(/\n+/g, ' '),
            });
        }
    }
    scoredNotes.sort((a, b) => b.score - a.score);
    return scoredNotes.slice(0, limit);
}
async function buildMemoryIndex(customPersona, recentNotesLimit = 6) {
    const allFiles = await (0, vaultService_1.getAllVaultNotes)();
    const notes = allFiles.filter(f => f.type === 'note');
    const tasks = allFiles.filter(f => f.type === 'task');
    const chats = allFiles.filter(f => f.type === 'chat');
    const diagrams = allFiles.filter(f => f.type === 'diagram');
    const sortedNotes = [...notes].sort((a, b) => {
        const da = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const db = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return db - da;
    });
    const recentNotesSlice = sortedNotes.slice(0, recentNotesLimit).map(n => ({
        filename: n.filename,
        title: n.title,
        summary: `Tags: ${n.tags.join(', ')} | Links: ${n.links.join(', ')}`,
        tags: n.tags,
    }));
    const activeTasks = tasks
        .filter(t => t.status === 'in_progress' || t.status === 'todo' || t.status === 'backlog')
        .map(t => ({
        filename: t.filename,
        title: t.title,
        status: t.status,
        priority: t.priority,
        due: t.due,
    }));
    const topLinkedNotes = [...allFiles]
        .sort((a, b) => b.links.length - a.links.length)
        .slice(0, 5)
        .map(n => ({ filename: n.filename, title: n.title, linkCount: n.links.length }));
    const defaultPersona = 'You are Pensieve AI, an intelligent personal knowledge assistant. You have full access to the user\'s local Git-backed Markdown vault. Help answer questions, organize ideas, link concepts, and track tasks. Use [[WikiLinks]] when referencing notes. To create a vault task, emit exactly one fenced block:\n```pensieve-action\n{"action":"create_task","title":"...","status":"todo","priority":"medium"}\n```\nOnly emit that block when the user explicitly asks you to create a new task item. Mentions of "task tracking" or similar must not create a task.';
    const index = {
        stats: {
            totalNotes: notes.length,
            totalTasks: tasks.length,
            activeTasks: activeTasks.length,
            totalChats: chats.length,
            totalDiagrams: diagrams.length,
            generatedAt: new Date().toISOString(),
        },
        systemPersona: customPersona || defaultPersona,
        recentNotes: recentNotesSlice,
        activeTasks,
        topLinkedNotes,
    };
    await fs_extra_1.default.mkdirp(path_1.default.dirname(MEMORY_INDEX_PATH));
    await fs_extra_1.default.writeJson(MEMORY_INDEX_PATH, index, { spaces: 2 });
    return index;
}
async function getStoredMemoryIndex() {
    try {
        if (await fs_extra_1.default.pathExists(MEMORY_INDEX_PATH)) {
            return await fs_extra_1.default.readJson(MEMORY_INDEX_PATH);
        }
    }
    catch (e) {
        console.error('Error reading memory index:', e);
    }
    return null;
}
async function sendOllamaChatMessage(payload) {
    let memoryIndex = await getStoredMemoryIndex();
    if (!memoryIndex) {
        memoryIndex = await buildMemoryIndex(payload.systemPersona);
    }
    const lastUserMsg = [...payload.messages].reverse().find(m => m.role === 'user')?.content || '';
    const explicitTaskTitle = (0, agentActions_1.parseExplicitTaskCommand)(lastUserMsg);
    let explicitTaskFilename = null;
    if (explicitTaskTitle) {
        explicitTaskFilename = `task-${(0, agentActions_1.slugifyFilename)(explicitTaskTitle)}-${Date.now().toString(36)}.md`;
        await (0, vaultService_1.saveVaultNote)(explicitTaskFilename, {
            title: explicitTaskTitle,
            type: 'task',
            status: 'todo',
            priority: 'medium',
            tags: ['task', 'cli'],
            content: `# Task: ${explicitTaskTitle}\n\nCreated via \`/task\` command.`,
        });
    }
    const relevantSearchResults = await searchRelevantVaultNotes(lastUserMsg, 4);
    // Construct enhanced RAG context prompt from memory index & search results
    const memoryContext = `
[PENSIEVE SYSTEM VAULT MEMORY CONTEXT]
- Total Notes: ${memoryIndex.stats.totalNotes} | Total Tasks: ${memoryIndex.stats.totalTasks} | Active Tasks: ${memoryIndex.stats.activeTasks} | Whiteboards: ${memoryIndex.stats.totalDiagrams ?? 0}

- Dynamically Retrieved Relevant Notes for Query:
${relevantSearchResults.map(r => `  * [[${r.note.filename}]] (${r.note.title}): ${r.contentSnippet}`).join('\n')}

- Active Tasks:
${memoryIndex.activeTasks.map(t => `  * [${t.status.toUpperCase()}] [[${t.filename}]] (${t.title}) ${t.priority ? `[Priority: ${t.priority}]` : ''}`).join('\n')}

- Recent Modified Notes:
${memoryIndex.recentNotes.map(n => `  * [[${n.filename}]] (${n.title}): ${n.summary}`).join('\n')}
[END CONTEXT]
`;
    const systemMessage = {
        role: 'system',
        content: `${payload.systemPersona || memoryIndex.systemPersona}\n\n${memoryContext}`,
    };
    const formattedMessages = [systemMessage, ...payload.messages];
    try {
        const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: payload.model,
                messages: formattedMessages.map(m => ({ role: m.role, content: m.content })),
                stream: false,
            }),
        });
        if (!res.ok) {
            throw new Error(`Ollama returned status ${res.status}`);
        }
        const data = await res.json();
        let replyText = data.message?.content || 'No response from model';
        const structuredActions = (0, agentActions_1.parsePensieveActions)(replyText);
        const created = [];
        for (const action of structuredActions) {
            if (action.action !== 'create_task')
                continue;
            const taskFilename = `task-${(0, agentActions_1.slugifyFilename)(action.title)}-${Date.now().toString(36)}.md`;
            await (0, vaultService_1.saveVaultNote)(taskFilename, {
                title: action.title,
                type: 'task',
                status: action.status,
                priority: action.priority,
                tags: ['task', 'ai-generated'],
                content: `# Task: ${action.title}\n\nCreated by Pensieve AI from a structured \`pensieve-action\` block.`,
            });
            created.push(taskFilename);
        }
        replyText = (0, agentActions_1.stripPensieveActionFences)(replyText);
        if (explicitTaskFilename) {
            created.unshift(explicitTaskFilename);
        }
        if (created.length > 0) {
            replyText += `\n\n✅ Created: ${created.map((f) => `[[${f}]]`).join(', ')}`;
        }
        const assistantMessage = {
            role: 'assistant',
            content: replyText,
            timestamp: new Date().toISOString(),
        };
        // Save session to vault as type: chat file
        const updatedMessages = [...payload.messages, assistantMessage];
        const sessionFile = await saveChatToVault(payload.sessionFilename, updatedMessages, payload.model);
        return {
            success: true,
            message: assistantMessage,
            sessionFilename: sessionFile.filename,
        };
    }
    catch (err) {
        console.error('Ollama Chat Error:', err);
        return {
            success: false,
            error: err?.message || String(err),
        };
    }
}
async function saveChatToVault(filename, messages = [], model = 'ollama') {
    const VAULT_DIR = (0, vaultService_1.getVaultDir)();
    await fs_extra_1.default.mkdirp(VAULT_DIR);
    const cleanFilename = filename
        ? (filename.endsWith('.md') ? filename : `${filename}.md`)
        : `chat-${new Date().toISOString().slice(0, 10)}-${Math.floor(Math.random() * 1000)}.md`;
    const filePath = path_1.default.join(VAULT_DIR, cleanFilename);
    const fullText = messages.map(m => m.content).join('\n');
    const wikiLinks = (0, vaultService_1.extractWikiLinks)(fullText);
    let markdownBody = `# Chat Session: ${cleanFilename.replace(/\.md$/, '')}\n\n`;
    messages.forEach(m => {
        if (m.role === 'user') {
            markdownBody += `### 👤 User\n${m.content}\n\n`;
        }
        else if (m.role === 'assistant') {
            markdownBody += `### 🧠 Pensieve Agent (${model})\n${m.content}\n\n`;
        }
    });
    const messagesJson = JSON.stringify(messages, null, 2);
    markdownBody += `\`\`\`json\n${messagesJson}\n\`\`\`\n`;
    const firstUserMsg = messages.find(m => m.role === 'user')?.content || 'Chat Session';
    const shortTitle = firstUserMsg.slice(0, 40).replace(/\n/g, ' ');
    const frontmatter = {
        title: `Chat: ${shortTitle}`,
        type: 'chat',
        status: 'active',
        model,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: ['chat', 'agent'],
        keywords: ['ollama', 'llm', 'session'],
        links: wikiLinks,
    };
    const rawFileContent = gray_matter_1.default.stringify(markdownBody, frontmatter);
    await fs_extra_1.default.writeFile(filePath, rawFileContent, 'utf-8');
    await (0, gitService_1.gitAutoCommit)(cleanFilename, 'Update Chat');
    return { filename: cleanFilename, title: frontmatter.title };
}
