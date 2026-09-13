import React, { useState, useEffect } from 'react';
import { NoteFile, VaultItemType } from '../types';
import {
  Save,
  Eye,
  Edit3,
  Link2,
  Tag,
  CheckCircle2,
  Calendar,
  Layers,
  ArrowRight,
  ExternalLink,
  Mic,
  MicOff,
  Volume2,
} from 'lucide-react';
import { useDictation } from '../hooks/useDictation';
import { useJarvis } from '../jarvis/JarvisContext';
import { ProposalCard } from '../jarvis/ProposalCard';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface NoteEditorProps {
  note: NoteFile;
  onSave: (filename: string, payload: any) => Promise<void>;
  onNavigateToNote: (filename: string) => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  onSave,
  onNavigateToNote,
}) => {
  const { pendingFor, acceptProposal, rejectProposal } = useJarvis();
  const pendingPatches = pendingFor(note.filename);
  const [title, setTitle] = useState(note.title);
  const [type, setType] = useState<VaultItemType>(note.type);
  const [status, setStatus] = useState(note.status);
  const [tagsInput, setTagsInput] = useState(note.tags.join(', '));
  const [keywordsInput, setKeywordsInput] = useState(note.keywords.join(', '));
  const [priority, setPriority] = useState(note.priority || 'medium');
  const [due, setDue] = useState(note.due || '');
  const [content, setContent] = useState(note.content);

  const [mode, setMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  // Dictation Hook
  const {
    isListening,
    interimTranscript,
    error: dictationError,
    isSupported: isDictationSupported,
    toggleListening: toggleDictation,
    stopListening: stopDictation,
  } = useDictation({
    onResult: (text, isFinal) => {
      if (isFinal && text) {
        setContent((prev) => {
          const needsSpace = prev.length > 0 && !prev.endsWith(' ') && !prev.endsWith('\n');
          return `${prev}${needsSpace ? ' ' : ''}${text}`;
        });
      }
    },
  });

  // Synchronize state when note changes
  useEffect(() => {
    setTitle(note.title);
    setType(note.type);
    setStatus(note.status);
    setTagsInput(note.tags.join(', '));
    setKeywordsInput(note.keywords.join(', '));
    setPriority(note.priority || 'medium');
    setDue(note.due || '');
    setContent(note.content);
    setLastSavedTime(null);
  }, [note.filename, note.updatedAt]);

  const [autoSaveEnabled, setAutoSaveEnabled] = useState(false);

  // Keyboard shortcut: Ctrl+S / Cmd+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleManualSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [title, type, status, tagsInput, keywordsInput, priority, due, content]);

  // Debounced Auto-Save effect (3s)
  useEffect(() => {
    if (!autoSaveEnabled || content === note.content) return;
    const timer = setTimeout(() => {
      handleManualSave();
    }, 3000);
    return () => clearTimeout(timer);
  }, [content, autoSaveEnabled]);

  const handleManualSave = async () => {
    setIsSaving(true);
    const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    const keywords = keywordsInput.split(',').map((k) => k.trim()).filter(Boolean);

    try {
      await onSave(note.filename, {
        title,
        type,
        status,
        tags,
        keywords,
        priority: type === 'task' ? priority : undefined,
        due: type === 'task' ? due : undefined,
        content,
      });
      setLastSavedTime(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('Save error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  // Helper function to preprocess [[WikiLinks]] and render via ReactMarkdown + GFM
  const renderFormattedMarkdown = (text: string) => {
    // Preprocess [[wiki-link]] or [[wiki-link.md|label]] -> [label](wikilink:filename.md)
    const processedText = text.replace(/\[\[([^\]]+)\]\]/g, (match, inner) => {
      let target = inner.trim();
      let label = target;
      if (target.includes('|')) {
        const parts = target.split('|');
        target = parts[0].trim();
        label = parts[1].trim();
      }
      const cleanTarget = target.endsWith('.md') ? target : `${target}.md`;
      return `[${label}](wikilink:${cleanTarget})`;
    });

    return (
      <div className="prose prose-invert max-w-none text-slate-200 text-sm leading-relaxed space-y-3">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => {
              if (href?.startsWith('wikilink:')) {
                const targetFilename = href.replace('wikilink:', '');
                return (
                  <span
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateToNote(targetFilename);
                    }}
                    className="wikilink inline-flex items-center gap-1 mx-0.5"
                    title={`Navigate to ${targetFilename}`}
                  >
                    <Link2 className="w-3 h-3 inline" />
                    {children}
                  </span>
                );
              }
              return (
                <a href={href} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">
                  {children}
                </a>
              );
            },
            code: ({ inline, className, children, ...props }: any) => {
              return inline ? (
                <code className="bg-slate-800 text-purple-300 px-1.5 py-0.5 rounded text-xs font-mono" {...props}>
                  {children}
                </code>
              ) : (
                <pre className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono overflow-x-auto text-slate-200 my-2">
                  <code {...props}>{children}</code>
                </pre>
              );
            },
            table: ({ children }) => (
              <div className="overflow-x-auto my-3">
                <table className="w-full border-collapse border border-slate-800 text-xs">{children}</table>
              </div>
            ),
            th: ({ children }) => <th className="bg-slate-900 border border-slate-800 px-3 py-1.5 text-left font-semibold text-purple-300">{children}</th>,
            td: ({ children }) => <td className="border border-slate-800 px-3 py-1.5 text-slate-300">{children}</td>,
          }}
        >
          {processedText}
        </ReactMarkdown>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/80 overflow-hidden relative">
      {/* Note Header Toolbar */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-4">
        <div className="flex-1 flex items-center gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note Title..."
            className="text-lg font-bold bg-transparent text-white border-b border-transparent hover:border-slate-700 focus:border-purple-500 focus:outline-none px-1 py-0.5 transition-colors"
          />
          <span className="text-xs font-mono text-slate-500">({note.filename})</span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {lastSavedTime && (
            <span className="text-xs text-emerald-400 flex items-center gap-1 font-mono">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Saved & Committed ({lastSavedTime})
            </span>
          )}

          {/* Dictation Mode Button */}
          {isDictationSupported && (
            <button
              onClick={toggleDictation}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                isListening
                  ? 'bg-red-500/20 text-red-300 border-red-500/50 animate-mic-pulse'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
              title={isListening ? 'Stop Speech Dictation' : 'Start Speech Dictation'}
            >
              {isListening ? (
                <>
                  <Mic className="w-3.5 h-3.5 text-red-400 animate-pulse" />
                  <span>Dictating...</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 text-purple-400" />
                  <span>Dictation</span>
                </>
              )}
            </button>
          )}

          {/* View Mode Toggle */}
          <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-medium">
            <button
              onClick={() => setMode('edit')}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all ${
                mode === 'edit' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              onClick={() => setMode('split')}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all ${
                mode === 'split' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Split
            </button>
            <button
              onClick={() => setMode('preview')}
              className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-all ${
                mode === 'preview' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
          </div>

          <button
            onClick={handleManualSave}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-medium shadow-md transition-all active:scale-95 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save & Commit'}
          </button>
        </div>
      </div>

      {pendingPatches.length > 0 && (
        <div className="px-4 py-3 border-b border-amber-500/30 bg-amber-950/20 space-y-2">
          <div className="text-[11px] font-semibold text-amber-200">
            Jarvis has {pendingPatches.length} patch{pendingPatches.length === 1 ? '' : 'es'} for this note
          </div>
          {pendingPatches.map((proposal) => (
            <ProposalCard
              key={proposal.id}
              proposal={proposal}
              showDiffDefault
              onAccept={acceptProposal}
              onReject={rejectProposal}
              onOpenTarget={onNavigateToNote}
            />
          ))}
        </div>
      )}

      {/* Dictation Live Transcript Banner */}
      {(isListening || interimTranscript || dictationError) && (
        <div className={`px-4 py-2 border-b text-xs flex items-center gap-2 transition-all ${
          isListening
            ? 'bg-red-950/40 border-red-900/50'
            : dictationError
            ? 'bg-amber-950/40 border-amber-900/50'
            : 'bg-slate-900/40 border-slate-800/60'
        }`}>
          {isListening && (
            <>
              <Volume2 className="w-3.5 h-3.5 text-red-400 animate-pulse shrink-0" />
              <span className="text-red-300 font-semibold">RECORDING</span>
              <span className="text-slate-400 mx-1">|</span>
              <span className="text-slate-300 italic truncate flex-1">
                {interimTranscript || 'Listening... speak now'}
              </span>
              <button
                onClick={stopDictation}
                className="px-2 py-0.5 bg-red-500/20 text-red-300 rounded border border-red-500/30 hover:bg-red-500/30 transition-colors shrink-0"
              >
                <MicOff className="w-3 h-3 inline mr-1" />
                Stop
              </button>
            </>
          )}
          {dictationError && !isListening && (
            <span className="text-amber-400">⚠ {dictationError}</span>
          )}
        </div>
      )}

      {/* Frontmatter Metadata Control Bar */}
      <div className="px-4 py-3 border-b border-slate-800/60 bg-slate-900/30 flex flex-wrap items-center gap-4 text-xs">
        {/* Type Selector */}
        <div className="flex items-center gap-1.5">
          <span className="text-slate-400 font-medium">Type:</span>
          <select
            value={type}
            onChange={(e) => {
              const newType = e.target.value as VaultItemType;
              setType(newType);
              if (newType === 'task' && !['todo', 'in_progress', 'done', 'backlog'].includes(status)) {
                setStatus('todo');
              }
            }}
            className="bg-slate-950 border border-slate-800 text-purple-300 rounded px-2 py-1 font-mono focus:outline-none focus:border-purple-500"
          >
            <option value="note">note</option>
            <option value="task">task</option>
            <option value="chat">chat</option>
            <option value="diagram">diagram</option>
          </select>
        </div>

        {/* Status Dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-slate-400 font-medium">Status:</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-cyan-300 rounded px-2 py-1 font-mono focus:outline-none focus:border-cyan-500"
          >
            {type === 'task' ? (
              <>
                <option value="backlog">backlog</option>
                <option value="todo">todo</option>
                <option value="in_progress">in_progress</option>
                <option value="done">done</option>
              </>
            ) : (
              <>
                <option value="draft">draft</option>
                <option value="active">active</option>
                <option value="archived">archived</option>
              </>
            )}
          </select>
        </div>

        {/* Task Priority & Due Date (If task) */}
        {type === 'task' && (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-medium">Priority:</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-amber-300 rounded px-2 py-1 font-mono"
              >
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
                <option value="urgent">urgent</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 rounded px-2 py-0.5 text-xs font-mono"
              />
            </div>
          </>
        )}

        {/* Tags */}
        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <Tag className="w-3.5 h-3.5 text-purple-400" />
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="tags (comma separated)"
            className="w-full bg-slate-950 border border-slate-800 text-slate-300 rounded px-2 py-1 text-xs placeholder-slate-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Editor (Left Pane) */}
        {(mode === 'edit' || mode === 'split') && (
          <div className="flex-1 border-r border-slate-800/80 p-4 flex flex-col">
            <div className="flex justify-between items-center text-xs text-slate-500 mb-2 font-mono">
              <span>MARKDOWN CONTENT</span>
              <span>Obsidian [[WikiLink]] syntax supported</span>
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your markdown note here... Use [[Note Title]] to link to other notes!"
              className="flex-1 w-full bg-slate-950/60 text-slate-200 p-4 rounded-xl border border-slate-800 font-mono text-sm leading-relaxed resize-none focus:outline-none focus:border-purple-500/80 transition-colors"
            />
          </div>
        )}

        {/* Preview & Backlinks (Right Pane) */}
        {(mode === 'preview' || mode === 'split') && (
          <div className="flex-1 p-6 overflow-y-auto bg-slate-950/40 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center text-xs text-slate-500 mb-4 font-mono pb-2 border-b border-slate-800/60">
                <span>LIVE PREVIEW</span>
                <span>Click [[WikiLinks]] to navigate</span>
              </div>
              {renderFormattedMarkdown(content)}
            </div>

            {/* Backlinks & Outgoing Links Panel */}
            <div className="mt-8 pt-4 border-t border-slate-800/80 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-purple-300">
                <Link2 className="w-4 h-4 text-purple-400" />
                Backlinks ({note.backlinks.length}) & Network Links
              </div>

              {note.backlinks.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No incoming links to this note yet.</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {note.backlinks.map((bl) => (
                    <button
                      key={bl.filename}
                      onClick={() => onNavigateToNote(bl.filename)}
                      className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-purple-500/40 text-left text-xs flex items-center justify-between group transition-all"
                    >
                      <span className="text-slate-300 font-medium group-hover:text-purple-300">
                        {bl.title}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-purple-400 transform group-hover:translate-x-0.5 transition-all" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
