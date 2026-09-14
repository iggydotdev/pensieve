import React, { useState } from 'react';
import { NoteMetadata } from '../types';
import { FileText, CheckSquare, Trash2, MessageSquare, Shapes, Search } from 'lucide-react';
interface VaultExplorerProps {
  loading?: boolean; error?: string;
  notes: NoteMetadata[]; activeFilename: string | null;
  onSelectNote: (filename: string) => void; onDeleteNote: (filename: string) => void;
  searchTerm: string; setSearchTerm: (term: string) => void;
}
export const VaultExplorer: React.FC<VaultExplorerProps> = ({
  notes, loading, error, activeFilename, onSelectNote, onDeleteNote, searchTerm, setSearchTerm,
}) => {
  const [type, setType] = useState('all');
  // Server search already matches body text; do not filter those results out by title.
  const filtered = notes.filter((n) => type === 'all' || n.type === type);
  return <aside className="note-library" aria-label="Library">
    <div className="library-heading"><h2>Library</h2><span>{filtered.length}</span></div>
    <label className="library-search"><Search size={16}/><input aria-label="Search library" placeholder="Search your library…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}/></label>
    <select className="library-filter" aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
      <option value="all">All</option><option value="note">Notes</option><option value="task">Tasks</option><option value="diagram">Boards</option><option value="chat">Conversations</option>
    </select>
    {error && <p className="empty-copy" role="alert">{error}</p>}
    <div className="library-items">{filtered.map((note) => {
      const Icon = note.type === 'chat' ? MessageSquare : note.type === 'task' ? CheckSquare : note.type === 'diagram' ? Shapes : FileText;
      return <div key={note.filename} className={'library-row ' + (activeFilename === note.filename ? 'selected' : '')}>
        <button className="library-open" aria-current={activeFilename === note.filename ? 'true' : undefined} onClick={() => onSelectNote(note.filename)}>
          <Icon size={16}/><span><strong>{note.title}</strong><small>{note.type === 'task' ? note.status.replace('_', ' ') : note.tags.slice(0,2).join(' · ') || (note.type === 'chat' ? 'Conversation' : note.type === 'diagram' ? 'Board' : 'Note')}</small></span>
        </button>
        <button className="library-delete" aria-label={'Delete ' + note.title} onClick={() => { if (confirm('Delete ' + note.title + '?')) onDeleteNote(note.filename); }}><Trash2 size={14}/></button>
      </div>;
    })}{!filtered.length && !error && <p className="empty-copy" role="status">{loading ? 'Searching…' : 'No items found.'}</p>}</div>
  </aside>;
};
