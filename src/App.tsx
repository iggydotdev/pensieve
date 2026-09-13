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
import { DiagramEditor } from './components/DiagramEditor';
import { JarvisProvider } from './jarvis/JarvisProvider';
import { JarvisOverlay } from './jarvis/JarvisOverlay';
import { useJarvis } from './jarvis/JarvisContext';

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

  const [ollamaStatus, setOllamaStatus] = useState<{ available: boolean; error?: string; models: OllamaModel[] }>({
    available: false,
    models: [],
  });
  const [memoryIndex, setMemoryIndex] = useState<MemoryIndex | null>(null);
  const [vaultsData, setVaultsData] = useState<VaultsListResponse | null>(null);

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
    <JarvisProvider
      activeFilename={activeFilename}
      activeView={activeView}
      activeNote={activeNote}
      chatNotes={notes.filter((n) => n.type === 'chat')}
      ollamaStatus={ollamaStatus}
      memoryIndex={memoryIndex}
      onRefreshVault={loadVaultData}
      onNavigateToNote={handleSelectNote}
    >
      <PensieveShell
        activeView={activeView}
        setActiveView={setActiveView}
        notes={notes}
        activeFilename={activeFilename}
        activeNote={activeNote}
        graphData={graphData}
        gitStatus={gitStatus}
        gitCommits={gitCommits}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        vaultsData={vaultsData}
        noteCount={noteCount}
        taskCount={taskCount}
        diagramCount={diagramCount}
        onSwitchVault={handleSwitchVault}
        onCreateVault={handleCreateVault}
        onSyncGitRemote={handleSyncGitRemote}
        onRefresh={loadVaultData}
        onQuickCreate={handleQuickCreate}
        onSelectNote={handleSelectNote}
        onSelectDiagram={handleSelectDiagram}
        onSaveNote={handleSaveNote}
        onDeleteNote={handleDeleteNote}
        onSaveDiagram={handleSaveDiagram}
        onUpdateTaskStatus={handleUpdateTaskStatus}
      />
    </JarvisProvider>
  );
};

interface PensieveShellProps {
  activeView: ViewMode;
  setActiveView: (view: ViewMode) => void;
  notes: NoteMetadata[];
  activeFilename: string | null;
  activeNote: NoteFile | null;
  graphData: { nodes: GraphNode[]; links: GraphLink[] };
  gitStatus: GitStatus | null;
  gitCommits: GitCommit[];
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  vaultsData: VaultsListResponse | null;
  noteCount: number;
  taskCount: number;
  diagramCount: number;
  onSwitchVault: (vaultId: string) => Promise<void>;
  onCreateVault: (name: string, customPath?: string, remoteUrl?: string) => Promise<void>;
  onSyncGitRemote: () => Promise<void>;
  onRefresh: () => void;
  onQuickCreate: (type: VaultItemType) => Promise<void>;
  onSelectNote: (filename: string) => void;
  onSelectDiagram: (filename: string) => void;
  onSaveNote: (filename: string, payload: any) => Promise<void>;
  onDeleteNote: (filename: string) => Promise<void>;
  onSaveDiagram: (
    filename: string,
    payload: { title?: string; type?: 'diagram'; tags?: string[]; content: string }
  ) => Promise<void>;
  onUpdateTaskStatus: (filename: string, newStatus: string) => Promise<void>;
}

const PensieveShell: React.FC<PensieveShellProps> = ({
  activeView,
  setActiveView,
  notes,
  activeFilename,
  activeNote,
  graphData,
  gitStatus,
  gitCommits,
  searchTerm,
  setSearchTerm,
  vaultsData,
  noteCount,
  taskCount,
  diagramCount,
  onSwitchVault,
  onCreateVault,
  onSyncGitRemote,
  onRefresh,
  onQuickCreate,
  onSelectNote,
  onSelectDiagram,
  onSaveNote,
  onDeleteNote,
  onSaveDiagram,
  onUpdateTaskStatus,
}) => {
  const { loadSession } = useJarvis();

  const handleSelectNote = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    const meta = notes.find((n) => n.filename === clean);
    if (meta?.type === 'chat') {
      loadSession(clean);
      return;
    }
    onSelectNote(clean);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950 text-slate-100 relative">
      <Header
        gitStatus={gitStatus}
        vaultsData={vaultsData}
        onSwitchVault={onSwitchVault}
        onCreateVault={onCreateVault}
        onSyncGitRemote={onSyncGitRemote}
        onRefresh={onRefresh}
        onQuickCreate={onQuickCreate}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar
          activeView={activeView}
          setActiveView={setActiveView}
          noteCount={noteCount}
          taskCount={taskCount}
          diagramCount={diagramCount}
        />

        <div className="flex-1 flex h-full overflow-hidden relative min-w-0">
          {activeView === 'vault' && (
            <div className="flex-1 flex h-full overflow-hidden">
              <VaultExplorer
                notes={notes}
                activeFilename={activeFilename}
                onSelectNote={handleSelectNote}
                onDeleteNote={onDeleteNote}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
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
                  onSave={onSaveNote}
                  onNavigateToNote={handleSelectNote}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-500 text-xs">
                  Select a note from the vault or click + Quick Create.
                </div>
              )}
            </div>
          )}

          {activeView === 'whiteboard' && (
            <DiagramEditor
              diagrams={notes.filter((n) => n.type === 'diagram')}
              activeDiagram={activeNote?.type === 'diagram' ? activeNote : null}
              allVaultNotes={notes}
              onSelectDiagram={onSelectDiagram}
              onSaveDiagram={onSaveDiagram}
              onDeleteDiagram={onDeleteNote}
              onCreateDiagram={() => onQuickCreate('diagram')}
              onNavigateToNote={handleSelectNote}
            />
          )}

          {activeView === 'kanban' && (
            <KanbanBoard
              tasks={notes.filter((n) => n.type === 'task')}
              onUpdateTaskStatus={onUpdateTaskStatus}
              onNavigateToNote={handleSelectNote}
              onQuickCreateTask={() => onQuickCreate('task')}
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
            <GitAudit commits={gitCommits} onRefresh={onRefresh} />
          )}

          <JarvisOverlay />
        </div>
      </div>
    </div>
  );
};
