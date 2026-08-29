import React, { useState, useEffect, useCallback } from 'react';
import { NoteMetadata, NoteFile, GraphNode, GraphLink, GitCommit, GitStatus, MemoryIndex, OllamaModel, VaultItemType, VaultsListResponse } from './types';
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
  fetchVaults,
  switchVaultApi,
  createVaultApi,
  syncGitRemoteApi,
  searchVaultApi,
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
import { DiagramEditor } from './components/DiagramEditor';
import { JarvisView } from './components/JarvisView';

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

  // Multi-Vault State
  const [vaultsData, setVaultsData] = useState<VaultsListResponse | null>(null);

  // Load vault list, graph, git status, and Ollama agent status
  const loadVaultData = useCallback(async () => {
    try {
      const [vaultList, graph, status, log, ollama, memIndex, vaultsList] = await Promise.all([
        fetchVault(),
        fetchGraph(),
        fetchGitStatus(),
        fetchGitLog(40),
        fetchOllamaModels().catch(() => ({ available: false, models: [] })),
        fetchMemoryIndex().catch(() => null),
        fetchVaults().catch(() => null),
      ]);

      setNotes(vaultList);
      setGraphData(graph);
      setGitStatus(status);
      setGitCommits(log);
      setOllamaStatus(ollama);
      setMemoryIndex(memIndex);
      if (vaultsList) setVaultsData(vaultsList);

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

  // Debounced Full-Text Search Effect
  useEffect(() => {
    if (!searchTerm.trim()) {
      fetchVault().then((vaultList) => setNotes(vaultList)).catch(() => {});
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const searchResults = await searchVaultApi(searchTerm);
        setNotes(searchResults);
      } catch (err) {
        console.error('Full-text search error:', err);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm]);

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

  const handleSwitchVault = async (vaultId: string) => {
    setIsLoading(true);
    try {
      await switchVaultApi(vaultId);
      setActiveFilename(null);
      setActiveNote(null);
      await loadVaultData();
    } catch (err) {
      console.error('Failed to switch vault:', err);
      setIsLoading(false);
    }
  };

  const handleCreateVault = async (name: string, customPath?: string, remoteUrl?: string) => {
    setIsLoading(true);
    try {
      await createVaultApi({ name, path: customPath, remoteUrl });
      setActiveFilename(null);
      setActiveNote(null);
      await loadVaultData();
    } catch (err) {
      console.error('Failed to create vault:', err);
      setIsLoading(false);
    }
  };

  const handleSyncGitRemote = async () => {
    await syncGitRemoteApi();
    await loadVaultData();
  };

  // When opening the whiteboard view, land on a board if the current file isn't one
  useEffect(() => {
    if (activeView !== 'whiteboard') return;
    const currentIsDiagram = notes.some((n) => n.filename === activeFilename && n.type === 'diagram');
    if (currentIsDiagram) return;
    const first = notes.find((n) => n.type === 'diagram');
    if (first) setActiveFilename(first.filename);
  }, [activeView, notes, activeFilename]);

  const handleSelectNote = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    setActiveFilename(clean);
    const meta = notes.find((n) => n.filename === clean);
    setActiveView(meta?.type === 'diagram' ? 'whiteboard' : 'vault');
  };

  const handleSelectDiagram = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    setActiveFilename(clean);
    setActiveView('whiteboard');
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

  const handleQuickCreate = async (type: VaultItemType) => {
    const timeId = Math.floor(Math.random() * 1000);

    if (type === 'diagram') {
      const newFilename = `diagram-new-${timeId}.md`;
      await saveNote(newFilename, {
        title: `New Whiteboard ${timeId}`,
        type: 'diagram',
        status: 'active',
        tags: ['diagram', 'whiteboard'],
        keywords: [],
        content: '```json\n{}\n```',
      });
      await loadVaultData();
      setActiveFilename(newFilename);
      setActiveView('whiteboard');
      return;
    }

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

  const handleSaveDiagram = async (
    filename: string,
    payload: { title?: string; type?: 'diagram'; tags?: string[]; content: string }
  ) => {
    await handleSaveNote(filename, {
      ...payload,
      type: 'diagram',
      status: 'active',
    });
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
  const diagramCount = notes.filter((n) => n.type === 'diagram').length;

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
        vaultsData={vaultsData}
        onSwitchVault={handleSwitchVault}
        onCreateVault={handleCreateVault}
        onSyncGitRemote={handleSyncGitRemote}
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
          diagramCount={diagramCount}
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
            {activeNote?.type === 'diagram' ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-500 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-violet-400">
                  <span className="text-lg">🖼</span>
                </div>
                <p className="text-sm text-slate-300 font-medium">{activeNote.title}</p>
                <p className="text-xs text-slate-500">This vault file is a tldraw whiteboard.</p>
                <button
                  onClick={() => setActiveView('whiteboard')}
                  className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold"
                >
                  Open in Whiteboards
                </button>
              </div>
            ) : activeNote ? (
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

        {activeView === 'jarvis' && (
          <JarvisView onNavigateToNote={handleSelectNote} />
        )}

        {activeView === 'whiteboard' && (
          <DiagramEditor
            diagrams={notes.filter((n) => n.type === 'diagram')}
            activeDiagram={activeNote?.type === 'diagram' ? activeNote : null}
            allVaultNotes={notes}
            onSelectDiagram={handleSelectDiagram}
            onSaveDiagram={handleSaveDiagram}
            onDeleteDiagram={handleDeleteNote}
            onCreateDiagram={() => handleQuickCreate('diagram')}
            onNavigateToNote={handleSelectNote}
          />
        )}

        {activeView === 'kanban' && (
          <KanbanBoard
            tasks={notes.filter((n) => n.type === 'task')}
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
