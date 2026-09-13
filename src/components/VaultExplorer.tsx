import React, { useState } from 'react';
import { NoteMetadata } from '../types';
import { FileText, CheckSquare, Tag, Trash2, Calendar, MessageSquare, Shapes, Search } from 'lucide-react';

interface VaultExplorerProps {
  notes: NoteMetadata[];
  activeFilename: string | null;
  onSelectNote: (filename: string) => void;
  onDeleteNote: (filename: string) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
}

export const VaultExplorer: React.FC<VaultExplorerProps> = ({
  notes,
  activeFilename,
  onSelectNote,
  onDeleteNote,
  searchTerm,
  setSearchTerm,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'note' | 'task' | 'chat' | 'diagram'>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  // Gather unique tags
  const allTags = Array.from(new Set(notes.flatMap(n => n.tags)));

  const filteredNotes = notes.filter((n) => {
    // Type filter
    if (filterType !== 'all' && n.type !== filterType) return false;
    // Tag filter
    if (selectedTag && !n.tags.includes(selectedTag)) return false;
    // Search query
    if (searchTerm.trim().length > 0) {
      const q = searchTerm.toLowerCase();
      const matchTitle = n.title.toLowerCase().includes(q);
      const matchFilename = n.filename.toLowerCase().includes(q);
      const matchTags = n.tags.some(t => t.toLowerCase().includes(q));
      const matchKeywords = n.keywords.some(k => k.toLowerCase().includes(q));
      return matchTitle || matchFilename || matchTags || matchKeywords;
    }
    return true;
  });

  return (
    <div className="w-80 border-r border-slate-800 bg-slate-900/40 flex flex-col h-full shrink-0">
      {/* Category Tabs */}
      <div className="p-3 border-b border-slate-800 space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter vault files…"
            className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500"
          />
        </div>
        <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800 text-[11px] font-medium">
          <button
            onClick={() => setFilterType('all')}
            className={`flex-1 py-1 rounded transition-all ${filterType === 'all'
                ? 'bg-slate-800 text-white font-semibold shadow'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            All
          </button>
          <button
            onClick={() => setFilterType('note')}
            className={`flex-1 py-1 rounded transition-all ${filterType === 'note'
                ? 'bg-slate-800 text-purple-300 font-semibold shadow'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Notes ({notes.filter(n => n.type === 'note').length})
          </button>
          <button
            onClick={() => setFilterType('task')}
            className={`flex-1 py-1 rounded transition-all ${filterType === 'task'
                ? 'bg-slate-800 text-cyan-300 font-semibold shadow'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Tasks ({notes.filter(n => n.type === 'task').length})
          </button>
          <button
            onClick={() => setFilterType('diagram')}
            className={`flex-1 py-1 rounded transition-all ${filterType === 'diagram'
                ? 'bg-slate-800 text-violet-300 font-semibold shadow'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Boards ({notes.filter(n => n.type === 'diagram').length})
          </button>
          <button
            onClick={() => setFilterType('chat')}
            className={`flex-1 py-1 rounded transition-all ${filterType === 'chat'
                ? 'bg-slate-800 text-indigo-300 font-semibold shadow'
                : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Chats ({notes.filter(n => n.type === 'chat').length})
          </button>
        </div>

        {/* Tag Pill Filter (Horizontal scroll) */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
            <span className="text-slate-500 flex items-center gap-1 shrink-0">
              <Tag className="w-3 h-3" />
            </span>
            <button
              onClick={() => setSelectedTag(null)}
              className={`px-2 py-0.5 rounded-full shrink-0 ${selectedTag === null
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                }`}
            >
              All Tags
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`px-2 py-0.5 rounded-full shrink-0 transition-colors ${selectedTag === tag
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                    : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                  }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* File Items List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredNotes.length === 0 ? (
          <div className="text-center py-12 px-4 space-y-2">
            <FileText className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs text-slate-400">No vault files match criteria</p>
          </div>
        ) : (
          filteredNotes.map((note) => {
            const isSelected = activeFilename === note.filename;
            const isTask = note.type === 'task';

            return (
              <div
                key={note.filename}
                onClick={() => onSelectNote(note.filename)}
                className={`group relative p-3 rounded-xl border transition-all cursor-pointer ${isSelected
                    ? 'bg-slate-800/90 border-purple-500/50 text-white shadow-md'
                    : 'bg-slate-950/40 border-slate-800/80 text-slate-300 hover:bg-slate-800/40 hover:border-slate-700'
                  }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium text-xs leading-snug">
                    {note.type === 'chat' ? (
                      <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
                    ) : note.type === 'task' ? (
                      <CheckSquare className="w-4 h-4 text-cyan-400 shrink-0" />
                    ) : note.type === 'diagram' ? (
                      <Shapes className="w-4 h-4 text-violet-400 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-purple-400 shrink-0" />
                    )}
                    <span className="truncate">{note.title}</span>
                  </div>

                  {/* Delete Icon */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete ${note.filename}?`)) {
                        onDeleteNote(note.filename);
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-red-400 transition-opacity"
                    title="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Sub-info tags & status */}
                <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono ${isTask
                          ? note.status === 'done'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : note.status === 'in_progress'
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : 'bg-slate-800 text-slate-400'
                          : note.type === 'diagram'
                            ? 'bg-violet-500/15 text-violet-300'
                          : 'bg-purple-500/10 text-purple-300'
                        }`}
                    >
                      {note.status || note.type}
                    </span>
                    {note.tags.slice(0, 2).map((t) => (
                      <span key={t} className="text-slate-500">
                        #{t}
                      </span>
                    ))}
                  </div>

                  <span className="flex items-center gap-1 font-mono text-[9px] text-slate-500">
                    <Calendar className="w-2.5 h-2.5" />
                    {note.updatedAt ? new Date(note.updatedAt).toLocaleDateString() : ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
