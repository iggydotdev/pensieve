import fs from 'fs-extra';
import path from 'path';
import matter from 'gray-matter';
import { getAllVaultNotes, extractWikiLinks, saveVaultNote, loadVaultIndex, getVaultDir, NoteMetadata } from './vaultService';
import { gitAutoCommit } from './gitService';
import {
  parseExplicitTaskCommand,
  parsePensieveActions,
  stripPensieveActionFences,
  slugifyFilename,
} from './agentActions';

const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const MEMORY_INDEX_PATH = path.resolve(process.cwd(), '.pensieve', 'memory_index.json');

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
}

export interface MemoryIndexStats {
  totalNotes: number;
  totalTasks: number;
  activeTasks: number;
  totalChats: number;
  totalDiagrams: number;
  generatedAt: string;
}

export interface MemoryIndex {
  stats: MemoryIndexStats;
  systemPersona: string;
  recentNotes: Array<{ filename: string; title: string; summary: string; tags: string[] }>;
  activeTasks: Array<{ filename: string; title: string; status: string; priority?: string; due?: string }>;
  topLinkedNotes: Array<{ filename: string; title: string; linkCount: number }>;
}

export async function fetchOllamaModels() {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    if (!res.ok) {
      return { available: false, error: `Ollama returned HTTP ${res.status}`, models: [] };
    }
    const data = await res.json();
    const models = (data.models || []).map((m: any) => ({
      name: m.name,
      size: m.size,
      modified_at: m.modified_at,
    }));
    return { available: true, models };
  } catch (err: any) {
    return { available: false, error: 'Ollama is offline or unreachable at http://localhost:11434', models: [] };
  }
}

// Relevant Note RAG Search Engine — uses the in-memory vault index (no per-query disk scan)
export async function searchRelevantVaultNotes(query: string, limit = 4) {
  const allFiles = await loadVaultIndex();
  const qTokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);

  const scoredNotes: Array<{ note: NoteMetadata; score: number; contentSnippet: string }> = [];

  for (const n of allFiles) {
    let score = 0;
    const titleLower = n.title.toLowerCase();
    const bodyLower = n.content.toLowerCase();

    qTokens.forEach(t => {
      if (titleLower.includes(t)) score += 5;
      if (n.tags.some(tag => tag.toLowerCase().includes(t))) score += 3;
      if (n.keywords.some(k => k.toLowerCase().includes(t))) score += 2;
      if (bodyLower.includes(t)) score += 1;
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

export async function buildMemoryIndex(customPersona?: string, recentNotesLimit = 6): Promise<MemoryIndex> {
  const allFiles = await getAllVaultNotes();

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

  const defaultPersona =
    'You are Pensieve AI, an intelligent personal knowledge assistant. You have full access to the user\'s local Git-backed Markdown vault. Help answer questions, organize ideas, link concepts, and track tasks. Use [[WikiLinks]] when referencing notes. To create a vault task, emit exactly one fenced block:\n```pensieve-action\n{"action":"create_task","title":"...","status":"todo","priority":"medium"}\n```\nOnly emit that block when the user explicitly asks you to create a new task item. Mentions of "task tracking" or similar must not create a task.';

  const index: MemoryIndex = {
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

  await fs.mkdirp(path.dirname(MEMORY_INDEX_PATH));
  await fs.writeJson(MEMORY_INDEX_PATH, index, { spaces: 2 });

  return index;
}

export async function getStoredMemoryIndex(): Promise<MemoryIndex | null> {
  try {
    if (await fs.pathExists(MEMORY_INDEX_PATH)) {
      return await fs.readJson(MEMORY_INDEX_PATH);
    }
  } catch (e) {
    console.error('Error reading memory index:', e);
  }
  return null;
}

export async function sendOllamaChatMessage(payload: {
  model: string;
  messages: ChatMessage[];
  systemPersona?: string;
  sessionFilename?: string;
}) {
  let memoryIndex = await getStoredMemoryIndex();
  if (!memoryIndex) {
    memoryIndex = await buildMemoryIndex(payload.systemPersona);
  }

  const lastUserMsg = [...payload.messages].reverse().find(m => m.role === 'user')?.content || '';

  const explicitTaskTitle = parseExplicitTaskCommand(lastUserMsg);
  let explicitTaskFilename: string | null = null;
  if (explicitTaskTitle) {
    explicitTaskFilename = `task-${slugifyFilename(explicitTaskTitle)}-${Date.now().toString(36)}.md`;
    await saveVaultNote(explicitTaskFilename, {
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

  const systemMessage: ChatMessage = {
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

    const structuredActions = parsePensieveActions(replyText);
    const created: string[] = [];
    for (const action of structuredActions) {
      if (action.action !== 'create_task') continue;
      const taskFilename = `task-${slugifyFilename(action.title)}-${Date.now().toString(36)}.md`;
      await saveVaultNote(taskFilename, {
        title: action.title,
        type: 'task',
        status: action.status,
        priority: action.priority,
        tags: ['task', 'ai-generated'],
        content: `# Task: ${action.title}\n\nCreated by Pensieve AI from a structured \`pensieve-action\` block.`,
      });
      created.push(taskFilename);
    }
    replyText = stripPensieveActionFences(replyText);
    if (explicitTaskFilename) {
      created.unshift(explicitTaskFilename);
    }
    if (created.length > 0) {
      replyText += `\n\n✅ Created: ${created.map((f) => `[[${f}]]`).join(', ')}`;
    }

    const assistantMessage: ChatMessage = {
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
  } catch (err: any) {
    console.error('Ollama Chat Error:', err);
    return {
      success: false,
      error: err?.message || String(err),
    };
  }
}

export async function saveChatToVault(
  filename?: string,
  messages: ChatMessage[] = [],
  model: string = 'ollama'
) {
  const VAULT_DIR = getVaultDir();
  await fs.mkdirp(VAULT_DIR);

  const cleanFilename = filename
    ? (filename.endsWith('.md') ? filename : `${filename}.md`)
    : `chat-${new Date().toISOString().slice(0, 10)}-${Math.floor(Math.random() * 1000)}.md`;

  const filePath = path.join(VAULT_DIR, cleanFilename);

  const fullText = messages.map(m => m.content).join('\n');
  const wikiLinks = extractWikiLinks(fullText);

  let markdownBody = `# Chat Session: ${cleanFilename.replace(/\.md$/, '')}\n\n`;
  messages.forEach(m => {
    if (m.role === 'user') {
      markdownBody += `### 👤 User\n${m.content}\n\n`;
    } else if (m.role === 'assistant') {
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

  const rawFileContent = matter.stringify(markdownBody, frontmatter);
  await fs.writeFile(filePath, rawFileContent, 'utf-8');

  await gitAutoCommit(cleanFilename, 'Update Chat');

  return { filename: cleanFilename, title: frontmatter.title };
}
