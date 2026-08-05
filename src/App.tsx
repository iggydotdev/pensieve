import React, { useState, useEffect, useCallback } from 'react';
import { NoteMetadata, NoteFile, GraphNode, GraphLink, GitCommit, GitStatus } from './types';
import {
  fetchVault,
  fetchNote,
  saveNote,
  deleteNote,
  fetchGraph,
  fetchGitStatus,
  fetchGitLog,
} from './api';
import { Header } from './components/Header';
import { Sidebar, ViewMode } from './components/Sidebar';
import { VaultExplorer } from './components/VaultExplorer';
import { NoteEditor } from './components/NoteEditor';
import { KanbanBoard } from './components/KanbanBoard';
import { DiagramEditor } from './components/DiagramEditor';
import { GraphView } from './components/GraphView';
import { GitAudit } from './components/GitAudit';

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ViewMode>('vault');
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [activeFilename, setActiveFilename] = useState<string | null>('welcome.md');
  const [activeNote, setActiveNote] = useState<NoteFile | null>(null);

  const [activeDiagramFilename, setActiveDiagramFilename] = useState<string | null>(null);
  const [activeDiagram, setActiveDiagram] = useState<NoteFile | null>(null);

  const [graphData, setGraphData] = useState<{ nodes: GraphNode[]; links: GraphLink[] }>({
    nodes: [],
    links: [],
  });
  const [gitStatus, setGitStatus] = useState<GitStatus | null>(null);
  const [gitCommits, setGitCommits] = useState<GitCommit[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Load vault list and git status
  const loadVaultData = useCallback(async () => {
    try {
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

      // Default selections
      if (!activeFilename && vaultList.length > 0) {
        const firstNote = vaultList.find((n) => n.type !== 'diagram') || vaultList[0];
        setActiveFilename(firstNote.filename);
      }

      const diagramsList = vaultList.filter((n) => n.type === 'diagram');
      if (!activeDiagramFilename && diagramsList.length > 0) {
        setActiveDiagramFilename(diagramsList[0].filename);
      }
    } catch (err) {
      console.error('Error loading vault data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeFilename, activeDiagramFilename]);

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

  // Fetch full details of active diagram when selection changes
  useEffect(() => {
    if (!activeDiagramFilename) return;

    fetchNote(activeDiagramFilename)
      .then((diagramData) => {
        setActiveDiagram(diagramData);
      })
      .catch((err) => {
        console.error(`Failed to fetch diagram ${activeDiagramFilename}:`, err);
      });
  }, [activeDiagramFilename]);

  const handleSelectNote = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    const targetMeta = notes.find((n) => n.filename === clean);

    if (targetMeta?.type === 'diagram') {
      setActiveDiagramFilename(clean);
      setActiveView('diagrams');
    } else {
      setActiveFilename(clean);
      setActiveView('vault');
    }
  };

  const handleSelectDiagram = (filename: string) => {
    const clean = filename.endsWith('.md') ? filename : `${filename}.md`;
    setActiveDiagramFilename(clean);
    setActiveView('diagrams');
  };

  const handleSaveNote = async (filename: string, payload: any) => {
    await saveNote(filename, payload);
    await loadVaultData();
    const updatedNote = await fetchNote(filename);
    if (updatedNote?.type === 'diagram') {
      setActiveDiagram(updatedNote);
    } else {
      setActiveNote(updatedNote);
    }
  };

  const handleDeleteNote = async (filename: string) => {
    await deleteNote(filename);
    if (activeFilename === filename) {
      setActiveFilename(null);
      setActiveNote(null);
    }
    if (activeDiagramFilename === filename) {
      setActiveDiagramFilename(null);
      setActiveDiagram(null);
    }
    await loadVaultData();
  };

  const handleCreateDiagram = async () => {
    const timeId = Math.floor(Math.random() * 1000);
    const newFilename = `diagram-new-${timeId}.md`;
    const defaultTitle = `New Whiteboard ${timeId}`;

    await saveNote(newFilename, {
      title: defaultTitle,
      type: 'diagram',
      status: 'active',
      tags: ['diagram', 'whiteboard'],
      keywords: [],
      content: `\`\`\`json\n{}\n\`\`\``,
    });

    await loadVaultData();
    setActiveDiagramFilename(newFilename);
    setActiveView('diagrams');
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
  const diagramCount = notes.filter((n) => n.type === 'diagram').length;

  const diagramsList = notes.filter((n) => n.type === 'diagram');

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center text-slate-300 font-mono text-sm space-x-3">
        <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
        <span>Initializing Pensieve Vault & Git Engine...</span>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Top Header */}
      <Header
        gitStatus={gitStatus}
        onRefresh={loadVaultData}
        onQuickCreate={handleQuickCreate}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar Navigation */}
        <Sidebar
          activeView={activeView}
          setActiveView={setActiveView}
          noteCount={noteCount}
          taskCount={taskCount}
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

        {activeView === 'diagrams' && (
          <DiagramEditor
            diagrams={diagramsList}
            activeDiagram={activeDiagram}
            allVaultNotes={notes}
            onSelectDiagram={handleSelectDiagram}
            onSaveDiagram={handleSaveNote}
            onDeleteDiagram={handleDeleteNote}
            onCreateDiagram={handleCreateDiagram}
            onNavigateToNote={handleSelectNote}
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
    </div>
  );
};
