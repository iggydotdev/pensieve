import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Tldraw, Editor, getSnapshot } from 'tldraw';
import 'tldraw/tldraw.css';
import { NoteMetadata, NoteFile } from '../types';
import {
  Shapes,
  Plus,
  Save,
  Trash2,
  Download,
  Link,
  Search,
  ExternalLink,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface DiagramEditorProps {
  diagrams: NoteMetadata[];
  activeDiagram: NoteFile | null;
  allVaultNotes: NoteMetadata[];
  onSelectDiagram: (filename: string) => void;
  onSaveDiagram: (
    filename: string,
    payload: { title?: string; type?: 'diagram'; tags?: string[]; content: string; expectedRaw: string }
  ) => Promise<void>;
  onDeleteDiagram: (filename: string) => Promise<void>;
  onCreateDiagram: () => Promise<void>;
  onNavigateToNote: (filename: string) => void;
}

// Helper to extract JSON snapshot and text content from markdown body
function parseDiagramContent(content: string): { snapshot: any | null; description: string } {
  if (!content) return { snapshot: null, description: '' };

  const jsonBlockRegex = /```json\s*\n([\s\S]*?)\n```/;
  const match = content.match(jsonBlockRegex);

  let snapshot: any | null = null;
  let description = content;

  if (match && match[1]) {
    try {
      snapshot = JSON.parse(match[1]);
      description = content.replace(jsonBlockRegex, '').trim();
    } catch (e) {
      console.warn('Could not parse diagram JSON snapshot:', e);
    }
  } else {
    // Try parsing raw content as JSON fallback
    try {
      snapshot = JSON.parse(content);
      description = '';
    } catch (e) {
      // Content might be plain text
    }
  }

  // Auto-heal missing required shape props (e.g., scale: 1 for geo shapes)
  if (snapshot && typeof snapshot === 'object') {
    const store = snapshot.store || snapshot.document?.store;
    if (store && typeof store === 'object') {
      Object.values(store).forEach((record: any) => {
        if (record && record.typeName === 'shape' && record.type === 'geo' && record.props) {
          if (record.props.scale === undefined) {
            record.props.scale = 1;
          }
        }
      });
    }
  }

  return { snapshot, description };
}

// Helper to format diagram markdown content
function formatDiagramContent(snapshot: any | null, linksText: string): string {
  const jsonStr = snapshot ? JSON.stringify(snapshot, null, 2) : '{}';
  const linksHeader = linksText ? `${linksText}\n\n` : '';
  return `${linksHeader}\`\`\`json\n${jsonStr}\n\`\`\``;
}

export const DiagramEditor: React.FC<DiagramEditorProps> = ({
  diagrams,
  activeDiagram,
  allVaultNotes,
  onSelectDiagram,
  onSaveDiagram,
  onDeleteDiagram,
  onCreateDiagram,
  onNavigateToNote,
}) => {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [title, setTitle] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedLinkTarget, setSelectedLinkTarget] = useState('');
  const [showLinkMenu, setShowLinkMenu] = useState(false);

  const snapshotFromFile = useMemo(() => {
    if (!activeDiagram) return null;
    const { snapshot } = parseDiagramContent(activeDiagram.content);
    if (snapshot && typeof snapshot === 'object' && Object.keys(snapshot).length > 0) {
      return snapshot;
    }
    return null;
  }, [activeDiagram?.filename, activeDiagram?.content]);

  useEffect(() => {
    if (activeDiagram) {
      setTitle(activeDiagram.title || activeDiagram.filename.replace(/\.md$/, ''));
      setHasUnsavedChanges(false);
    } else {
      setTitle('');
      setHasUnsavedChanges(false);
    }
    setEditor(null);
  }, [activeDiagram?.filename]);

  const handleMount = useCallback((editorInstance: Editor) => {
    setEditor(editorInstance);
    try {
      editorInstance.user.updateUserPreferences({ colorScheme: 'dark' });
    } catch {
      // Older tldraw builds may not expose colorScheme
    }

    const unlisten = editorInstance.store.listen(
      () => {
        setHasUnsavedChanges(true);
      },
      { scope: 'document', source: 'user' }
    );

    return () => {
      unlisten();
    };
  }, []);

  // Save current diagram
  const handleSave = async () => {
    if (!activeDiagram) return;
    setIsSaving(true);
    try {
      let currentSnapshot: any = snapshotFromFile;
      if (editor) {
        currentSnapshot = getSnapshot(editor.store);
      }

      const existingWikiLinks = activeDiagram.wikiLinks.map((l) => `[[${l}]]`).join(' ');
      const newContent = formatDiagramContent(currentSnapshot, existingWikiLinks);

      await onSaveDiagram(activeDiagram.filename, {
        expectedRaw: activeDiagram.raw,
        title: title || activeDiagram.title,
        type: 'diagram',
        tags: ['diagram', 'whiteboard', ...activeDiagram.tags.filter((t) => t !== 'diagram' && t !== 'whiteboard')],
        content: newContent,
      });

      setHasUnsavedChanges(false);
    } catch (err) {
      console.error('Failed to save diagram:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Add wiki link to diagram
  const handleAddLink = async (targetFilename: string) => {
    if (!activeDiagram) return;
    const cleanTarget = targetFilename.endsWith('.md') ? targetFilename : `${targetFilename}.md`;

    // Check if already linked
    if (activeDiagram.links.includes(cleanTarget)) return;

    const currentWikiLinks = Array.from(
      new Set([...activeDiagram.links, cleanTarget])
    ).map((l) => `[[${l}]]`).join('\n');

    let currentSnapshot: any = snapshotFromFile;
    if (editor) {
      currentSnapshot = getSnapshot(editor.store);
    }

    const newContent = formatDiagramContent(currentSnapshot, currentWikiLinks);

    await onSaveDiagram(activeDiagram.filename, {
        expectedRaw: activeDiagram.raw,
      title,
      type: 'diagram',
      tags: activeDiagram.tags,
      content: newContent,
    });

    setShowLinkMenu(false);
  };

  // Export diagram as PNG
  const handleExportPNG = async () => {
    if (!editor) return;
    const shapeIds = Array.from(editor.getCurrentPageShapeIds());
    if (shapeIds.length === 0) return;

    try {
      const svgRes = await editor.getSvgElement(shapeIds);
      const svg = svgRes?.svg;
      if (!svg) return;
      const svgString = new XMLSerializer().serializeToString(svg);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const URL = window.URL || window.webkitURL || window;
      const blobURL = URL.createObjectURL(svgBlob);

      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = svg.width.baseVal.value || 1200;
        canvas.height = svg.height.baseVal.value || 800;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.fillStyle = '#0f172a'; // Slate-900 background
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);

        const png = canvas.toDataURL('image/png');
        const downloadLink = document.createElement('a');
        downloadLink.href = png;
        downloadLink.download = `${title || 'diagram'}.png`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
      };
      image.src = blobURL;
    } catch (err) {
      console.error('Failed to export PNG:', err);
    }
  };

  const filteredDiagrams = diagrams.filter(
    (d) =>
      d.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.filename.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="flex-1 flex h-full overflow-hidden bg-slate-950">
      {/* Left Sidebar: Diagram Explorer */}
      <div className="w-72 border-r border-slate-800/80 bg-slate-900/40 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Shapes className="w-4 h-4 text-violet-400" />
              Whiteboards ({diagrams.length})
            </div>
            <button
              onClick={onCreateDiagram}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-violet-600/30 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search diagrams..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-violet-500/50"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredDiagrams.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs">
              No diagrams found. Click <span className="text-violet-400 font-semibold">+ New</span> to create one!
            </div>
          ) : (
            filteredDiagrams.map((diag) => {
              const isSelected = activeDiagram?.filename === diag.filename;
              return (
                <button
                  key={diag.filename}
                  onClick={() => onSelectDiagram(diag.filename)}
                  className={`w-full text-left p-2.5 rounded-xl transition-all flex flex-col gap-1 border ${isSelected
                      ? 'bg-violet-950/40 border-violet-500/40 text-white shadow-sm'
                      : 'border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                >
                  <div className="flex items-center justify-between font-medium text-xs">
                    <span className="truncate">{diag.title}</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {diag.links.length > 0 && `🔗 ${diag.links.length}`}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono truncate">{diag.filename}</div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Main Area: tldraw Editor */}
      {activeDiagram ? (
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Top Bar */}
          <div className="h-14 border-b border-slate-800 bg-slate-900/60 px-4 flex items-center justify-between z-10 shrink-0">
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setHasUnsavedChanges(true);
                }}
                className="bg-transparent text-base font-bold text-white focus:outline-none focus:border-b focus:border-violet-400 px-1 py-0.5"
                placeholder="Diagram Title"
              />

              {hasUnsavedChanges ? (
                <span className="flex items-center gap-1 text-[11px] text-amber-400 font-medium bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                  <Clock className="w-3 h-3" /> Unsaved
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                  <CheckCircle2 className="w-3 h-3" /> Saved
                </span>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 relative">
              {/* Linked Notes Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setShowLinkMenu(!showLinkMenu)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold border border-slate-700 transition-colors"
                >
                  <Link className="w-3.5 h-3.5 text-cyan-400" />
                  Linked Notes ({activeDiagram.links.length})
                </button>

                {showLinkMenu && (
                  <div className="absolute right-0 top-10 w-72 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-3 z-50 text-xs space-y-3">
                    <div className="font-semibold text-slate-300 flex items-center justify-between">
                      <span>Linked Notes & Tasks</span>
                      <button
                        onClick={() => setShowLinkMenu(false)}
                        className="text-slate-500 hover:text-white"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Current Links */}
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {activeDiagram.links.length === 0 ? (
                        <p className="text-[11px] text-slate-500">No notes linked yet.</p>
                      ) : (
                        activeDiagram.links.map((linkFilename) => (
                          <div
                            key={linkFilename}
                            className="flex items-center justify-between bg-slate-950 p-2 rounded-lg border border-slate-800"
                          >
                            <span className="font-mono text-[11px] text-slate-300 truncate">
                              {linkFilename}
                            </span>
                            <button
                              onClick={() => {
                                setShowLinkMenu(false);
                                onNavigateToNote(linkFilename);
                              }}
                              className="text-purple-400 hover:text-purple-300 text-[10px] font-semibold flex items-center gap-1"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Add Link Selector */}
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-400">Add Link to Note:</p>
                      <select
                        value={selectedLinkTarget}
                        onChange={(e) => {
                          if (e.target.value) handleAddLink(e.target.value);
                        }}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-1.5 text-xs text-slate-200 focus:outline-none"
                      >
                        <option value="">-- Select note, task, or board --</option>
                        {allVaultNotes
                          .filter((n) => n.filename !== activeDiagram.filename)
                          .map((n) => (
                            <option key={n.filename} value={n.filename}>
                              {n.type === 'task' ? '⚡' : n.type === 'diagram' ? '🖼' : n.type === 'chat' ? '💬' : '📄'} {n.title} ({n.filename})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Export PNG */}
              <button
                onClick={handleExportPNG}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold border border-slate-700 transition-colors"
                title="Export Canvas as PNG"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Export PNG
              </button>

              {/* Save Button */}
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-violet-600/30 transition-all disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? 'Saving...' : 'Save'}
              </button>

              {/* Delete Button */}
              <button
                onClick={() => {
                  if (confirm(`Delete diagram ${activeDiagram.title}?`)) {
                    onDeleteDiagram(activeDiagram.filename);
                  }
                }}
                className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"
                title="Delete Diagram"
              >
                <Trash2 className="w-4 h-4 text-slate-400 hover:text-red-400" />
              </button>
            </div>
          </div>

          {/* tldraw Canvas */}
          <div className="flex-1 w-full h-full relative">
            <Tldraw
              key={activeDiagram.filename}
              onMount={handleMount}
              snapshot={snapshotFromFile || undefined}
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-violet-400 shadow-xl">
            <Shapes className="w-8 h-8" />
          </div>
          <div className="text-center space-y-1">
            <h3 className="text-lg font-bold text-white">Pensieve Whiteboards</h3>
            <p className="text-xs text-slate-400 max-w-sm">
              Create vector diagrams, architectural schemas, and flowcharts stored directly in your vault.
            </p>
          </div>
          <button
            onClick={onCreateDiagram}
            className="flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-violet-600/30 transition-all"
          >
            <Plus className="w-4 h-4" />
            Create New Whiteboard
          </button>
        </div>
      )}
    </div>
  );
};
