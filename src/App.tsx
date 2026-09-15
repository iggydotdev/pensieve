import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { NoteMetadata, NoteFile, GraphNode, GraphLink, GitCommit, GitStatus, MemoryIndex, OllamaModel, OllamaStatus, VaultItemType, VaultsListResponse } from './types';
import {
  fetchVault,
  fetchNote,
  saveNote,
  createNote,
  updateTaskStatusApi,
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





import { JarvisProvider } from './jarvis/JarvisProvider';
import { JarvisOverlay } from './jarvis/JarvisOverlay';
import { useJarvis } from './jarvis/JarvisContext';
import { JarvisHome } from './components/JarvisHome';
import { useLibrarySearch } from './hooks/useLibrarySearch';
import { PanelLeft } from 'lucide-react';

// Load workspace views only when opened; keep the Jarvis shell available during loading.
const NoteEditor = lazy(() => import('./components/NoteEditor').then((module) => ({ default: module.NoteEditor })));
const KanbanBoard = lazy(() => import('./components/KanbanBoard').then((module) => ({ default: module.KanbanBoard })));
const GraphView = lazy(() => import('./components/GraphView').then((module) => ({ default: module.GraphView })));
const GitAudit = lazy(() => import('./components/GitAudit').then((module) => ({ default: module.GitAudit })));
const DiagramEditor = lazy(() => import('./components/DiagramEditor').then((module) => ({ default: module.DiagramEditor })));

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ViewMode>('home');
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

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>({
    available: false,
    models: [],
  });
  const [memoryIndex, setMemoryIndex] = useState<MemoryIndex | null>(null);
  const [vaultsData, setVaultsData] = useState<VaultsListResponse | null>(null);

  const loadVaultData = useCallback(async () => {
    try {
      const vaultsList = await fetchVaults();
      const [vaultList, graph, status, log] = await Promise.all([
        fetchVault(),
        fetchGraph(),
        fetchGitStatus(),
        fetchGitLog(40),
      ]);

      setNotes(vaultList);
      setGraphData(graph);
      setGitStatus(status);
      setGitCommits(log);
      if (vaultsList) setVaultsData(vaultsList);

      if ((!activeFilename || !vaultList.some((note) => note.filename === activeFilename)) && vaultList.length > 0) {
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

  // Optional AI services never gate the workspace or basic note capture.
  useEffect(() => {
    let cancelled = false;
    setOllamaStatus({ available: false, models: [] });
    setMemoryIndex(null);
    fetchOllamaModels().then(value => { if (!cancelled) setOllamaStatus(value); }).catch(() => {});
    fetchMemoryIndex().then(value => { if (!cancelled) setMemoryIndex(value); }).catch(() => {});
    return () => { cancelled = true; };
  }, [vaultsData?.activeId]);

  const librarySearch = useLibrarySearch(notes, searchTerm, vaultsData?.activeId);

  useEffect(() => {
    if (!activeFilename) return;

    let cancelled = false;
    fetchNote(activeFilename)
      .then((noteData) => {
        if (!cancelled) setActiveNote(noteData);
      })
      .catch((err) => {
        console.error(`Failed to fetch note ${activeFilename}:`, err);
      });
    return () => { cancelled = true; };
  }, [activeFilename, vaultsData?.activeId]);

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
    const saved = await saveNote(filename, payload);
    setActiveNote((current) => current?.filename === filename && current.raw === payload.expectedRaw
      ? { ...current, ...payload, ...saved } : current);
    void loadVaultData();
    return saved;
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
    const timeId = crypto.randomUUID();

    if (type === 'diagram') {
      const newFilename = `diagram-new-${timeId}.md`;
      await createNote(newFilename, {
        title: 'New Whiteboard',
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
    const defaultTitle = type === 'task' ? 'New Task' : 'New Note';

    await createNote(newFilename, {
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
    payload: { title?: string; type?: 'diagram'; tags?: string[]; content: string; expectedRaw: string }
  ) => {
    await handleSaveNote(filename, {
      ...payload,
      type: 'diagram',
      status: 'active',
    });
  };

  const handleUpdateTaskStatus = async (filename: string, newStatus: string) => {
    await updateTaskStatusApi(filename, newStatus);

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
      key={vaultsData?.activeId}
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
        librarySearch={librarySearch}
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
  librarySearch: ReturnType<typeof useLibrarySearch>;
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
  onSaveNote: (filename: string, payload: any) => Promise<{ raw: string; updatedAt: string }>;
  onDeleteNote: (filename: string) => Promise<void>;
  onSaveDiagram: (
    filename: string,
    payload: { title?: string; type?: 'diagram'; tags?: string[]; content: string; expectedRaw: string }
  ) => Promise<void>;
  onUpdateTaskStatus: (filename: string, newStatus: string) => Promise<void>;
}

const PensieveShell: React.FC<PensieveShellProps> = ({
  activeView,
  setActiveView,
  notes,
  librarySearch,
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
  const { loadSession, settings } = useJarvis();
  const [libraryOpen, setLibraryOpen] = useState(true);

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
    <div className="pensieve-app h-screen w-screen flex flex-col overflow-hidden text-slate-100 relative">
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
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-slate-400 text-sm" role="status">Loading view…</div>}>
          {activeView === 'home' && <JarvisHome notes={notes} onOpen={handleSelectNote} onBrowse={() => setActiveView('vault')}/>}
          {activeView === 'vault' && (
            <div className="flex-1 flex h-full overflow-hidden">
              <button className="library-toggle" title={libraryOpen ? 'Hide library' : 'Show library'} aria-label={libraryOpen ? 'Hide library' : 'Show library'} onClick={() => setLibraryOpen(!libraryOpen)}><PanelLeft size={17}/></button>
              {libraryOpen && <VaultExplorer
                notes={librarySearch.items}
                loading={librarySearch.loading}
                error={librarySearch.error}
                activeFilename={activeFilename}
                onSelectNote={handleSelectNote}
                onDeleteNote={onDeleteNote}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
              />}
              {activeNote?.type === 'diagram' ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-500 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-violet-400">
                    <span className="text-lg">🖼</span>
                  </div>
                  <p className="text-sm text-slate-300 font-medium">{activeNote.title}</p>
                  <p className="text-xs text-slate-500">This item is a board.</p>
                  <button
                    onClick={() => setActiveView('whiteboard')}
                    className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold"
                  >
                    Open in Boards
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
                  Select an item from your library, or capture a thought with {settings.name}.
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

          </Suspense>

          <JarvisOverlay />
        </div>
      </div>
    </div>
  );
};
