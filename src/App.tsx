import React, { useState, useEffect, useCallback } from 'react';
import { NoteMetadata, NoteFile, GraphNode, GraphLink, GitCommit, GitStatus, MemoryIndex, OllamaModel } from './types';
import {
  fetchVault,
  fetchNote,
  saveNote,
  deleteNote,
  fetchGraph,
  fetchGitStatus,
  fetchGitLog,
  fetchOllamaModels,
  fetchMemoryIndex,
} from './api';
import { Header } from './components/Header';
import { Sidebar, ViewMode } from './components/Sidebar';
import { VaultExplorer } from './components/VaultExplorer';
import { NoteEditor } from './components/NoteEditor';
import { KanbanBoard } from './components/KanbanBoard';
import { GraphView } from './components/GraphView';
import { GitAudit } from './components/GitAudit';
import { AgentDrawer } from './components/AgentDrawer';
import { AgentChatView } from './components/AgentChatView';

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ViewMode>('vault');
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [activeFilename, setActiveFilename] = useState<string | null>('welcome.md');
  const [activeNote, setActiveNote] = useState<NoteFile | null>(null);

  const [graphData, setGraphData] = useState<{ nodes: GraphNode[]; links: GraphLink[] }>({
    nodes: [],
    links: [],
  });
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [gitCommits, setGitCommits] = useState<GitCommit[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Agent & Ollama state
  const [isAgentDrawerOpen, setIsAgentDrawerOpen] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{ available: boolean; error?: string; models: OllamaModel[] }>({
    available: false,
    models: [],
  });
  const [memoryIndex, setMemoryIndex] = useState<MemoryIndex | null>(null);

  // Load vault list, graph, git status, and Ollama agent status
  const loadVaultData = useCallback(async () => {
    try {
      const [vaultList, graph, status, log, ollama, memIndex] = await Promise.all([
        fetchVault(),
        fetchGraph(),
        fetchGitStatus(),
        fetchGitLog(40),
        fetchOllamaModels().catch(() => ({ available: false, models: [] })),
        fetchMemoryIndex().catch(() => null),
      ]);

      setNotes(vaultList);
      setGraphData(graph);
      setGitStatus(status);
      setGitCommits(log);
      setOllamaStatus(ollama);
      setMemoryIndex(memIndex);

      if (!activeFilename && vaultList.length > 0) {
        setActiveFilename(vaultList[0].filename);
      }
    } catch (err) {
      console.error('Error loading vault data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeFilename]);

  useEffect(() => {
    loadVaultData();
  }, []);

  // Fetch full details of active note when selection changes
  useEffect(() => {
    if (!activeFilename) return;

    fetchNote(activeFilename)
      .then((noteData) => {
        setActiveNote(noteData);
      })
      .catch((err) => {
        console.error(`Failed to fetch note ${activeFilename}:`, err);
      });
  }, [activeFilename]);

  const handleSelectNote = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    setActiveFilename(clean);
    setActiveView('vault');
  };

  const handleSaveNote = async (filename: string, payload: any) => {
    await saveNote(filename, payload);
    await loadVaultData();
    const updatedNote = await fetchNote(filename);
    setActiveNote(updatedNote);
  };

  const handleDeleteNote = async (filename: string) => {
    await deleteNote(filename);
    if (activeFilename === filename) {
      setActiveFilename(null);
      setActiveNote(null);
    }
    await loadVaultData();
  };

  const handleQuickCreate = async (type: 'note' | 'task') => {
    const timeId = Math.floor(Math.random() * 1000);
    const newFilename = type === 'task' ? `task-new-${timeId}.md` : `note-new-${timeId}.md`;
    const defaultTitle = type === 'task' ? `New Task ${timeId}` : `New Note ${timeId}`;

    await saveNote(newFilename, {
      title: defaultTitle,
      type,
      status: type === 'task' ? 'todo' : 'draft',
      tags: [type],
      keywords: [],
      content: `# ${defaultTitle}\n\nWrite content here... Link other notes using [[welcome.md]]!`,
    });

    await loadVaultData();
    setActiveFilename(newFilename);
    setActiveView('vault');
  };

  const handleUpdateTaskStatus = async (filename: string, newStatus: string) => {
    const existing = notes.find((n) => n.filename === filename);
    await saveNote(filename, {
      title: existing?.title,
      type: 'task',
      status: newStatus,
      tags: existing?.tags,
      keywords: existing?.keywords,
      priority: existing?.priority,
      due: existing?.due,
      content: activeNote && activeNote.filename === filename ? activeNote.content : `# ${existing?.title || filename}\n\nTask details...`,
    });

    await loadVaultData();
  };

  const noteCount = notes.filter((n) => n.type === 'note').length;
  const taskCount = notes.filter((n) => n.type === 'task').length;
  const chatCount = notes.filter((n) => n.type === 'chat').length;

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center text-slate-300 font-mono text-sm space-x-3">
        <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
        <span>Initializing Pensieve Vault & Git Engine...</span>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950 text-slate-100 relative">
      {/* Top Header */}
      <Header
        gitStatus={gitStatus}
        onRefresh={loadVaultData}
        onQuickCreate={handleQuickCreate}
        onToggleAgentDrawer={() => setIsAgentDrawerOpen(!isAgentDrawerOpen)}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Sidebar Navigation */}
        <Sidebar
          activeView={activeView}
          setActiveView={setActiveView}
          noteCount={noteCount}
          taskCount={taskCount}
          chatCount={chatCount}
        />

        {/* View Router */}
        {activeView === 'vault' && (
          <div className="flex-1 flex h-full overflow-hidden">
            <VaultExplorer
              notes={notes}
              activeFilename={activeFilename}
              onSelectNote={handleSelectNote}
              onDeleteNote={handleDeleteNote}
              searchTerm={searchTerm}
            />
            {activeNote ? (
              <NoteEditor
                key={activeNote.filename}
                note={activeNote}
                onSave={handleSaveNote}
                onNavigateToNote={handleSelectNote}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-500 text-xs">
                Select a note from the vault or click + Quick Create.
              </div>
            )}
          </div>
        )}

        {activeView === 'kanban' && (
          <KanbanBoard
            tasks={notes.filter((n) => n.type === 'task' || n.status === 'todo' || n.status === 'in_progress' || n.status === 'done')}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            onNavigateToNote={handleSelectNote}
            onQuickCreateTask={() => handleQuickCreate('task')}
          />
        )}

        {activeView === 'agent' && (
          <AgentChatView
            chatNotes={notes.filter((n) => n.type === 'chat')}
            ollamaStatus={ollamaStatus}
            memoryIndex={memoryIndex}
            onNavigateToNote={handleSelectNote}
            onRefreshVault={loadVaultData}
          />
        )}

        {activeView === 'graph' && (
          <GraphView
            nodes={graphData.nodes}
            links={graphData.links}
            onSelectNode={handleSelectNote}
          />
        )}

        {activeView === 'git' && (
          <GitAudit commits={gitCommits} onRefresh={loadVaultData} />
        )}
      </div>

      {/* Slide-out AI Assistant Drawer */}
      <AgentDrawer
        isOpen={isAgentDrawerOpen}
        onClose={() => setIsAgentDrawerOpen(false)}
        ollamaStatus={ollamaStatus}
        memoryIndex={memoryIndex}
        onNavigateToNote={handleSelectNote}
        onRefreshVault={loadVaultData}
      />
    </div>
  );
};
