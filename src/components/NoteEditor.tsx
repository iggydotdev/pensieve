import React, { useState, useEffect, useRef } from 'react';
import { NoteFile, VaultItemType } from '../types';
import { Tag } from 'lucide-react';
import { useDictation } from '../hooks/useDictation';
import { useJarvis } from '../jarvis/JarvisContext';
import { ProposalCard } from '../jarvis/ProposalCard';
import { MarkdownView } from './MarkdownView';

interface NoteEditorProps {
  note: NoteFile;
  onSave: (filename: string, payload: any) => Promise<{ raw: string; updatedAt: string }>;
  onNavigateToNote: (filename: string) => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note: initialNote,
  onSave,
  onNavigateToNote,
}) => {
  // The baseline advances only to our acknowledged save, never over the live draft.
  // The parent keys this editor by filename.
  const [note, setSavedNote] = useState(initialNote);
  const savingRef = useRef(false);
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

  const [mode, setMode] = useState<'split' | 'edit' | 'preview'>(note.title.startsWith('New ') ? 'edit' : 'preview');
  const [saveError, setSaveError] = useState('');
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
  }, [title, type, status, tagsInput, keywordsInput, priority, due, content, note]);

  // Debounced Auto-Save effect (3s)
  useEffect(() => {
    if (!autoSaveEnabled || isSaving || !dirty || saveError) return;
    const timer = setTimeout(() => {
      handleManualSave();
    }, 3000);
    return () => clearTimeout(timer);
  }, [content, title, type, status, tagsInput, keywordsInput, priority, due, autoSaveEnabled, isSaving, note, saveError]);

  const handleManualSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    const keywords = keywordsInput.split(',').map((k) => k.trim()).filter(Boolean);

    try {
      const saved = await onSave(note.filename, {
        expectedRaw: note.raw,
        title,
        type,
        status,
        tags,
        keywords,
        priority: type === 'task' ? priority : undefined,
        due: type === 'task' ? due : undefined,
        content,
      });
      setSavedNote({ ...note, title, type, status, tags, keywords,
        priority: type === 'task' ? priority : note.priority,
        due: type === 'task' ? due : note.due, content, ...saved });
      setLastSavedTime(new Date().toLocaleTimeString());
    } catch (err: any) {
      setSaveError(err.message || 'Could not save. Your draft is still here.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };


  const dirty = title !== note.title || content !== note.content || type !== note.type || status !== note.status ||
    JSON.stringify(tagsInput.split(',').map(t => t.trim()).filter(Boolean)) !== JSON.stringify(note.tags) || JSON.stringify(keywordsInput.split(',').map(t => t.trim()).filter(Boolean)) !== JSON.stringify(note.keywords) || due !== (note.due || '') || priority !== (note.priority || 'medium');

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return <article className="note-surface">
    <header className="note-toolbar">
      <input aria-label="Note title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Untitled note"/>
      <div className="note-tools">
        <span className="save-state">{isSaving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved locally'}</span>
        {(['preview','edit','split'] as const).map((value) => <button key={value} aria-pressed={mode === value} className={mode === value ? 'selected' : ''} onClick={() => setMode(value)}>{value === 'preview' ? 'Read' : value === 'edit' ? 'Write' : 'Split'}</button>)}
        <button className="save-note" disabled={isSaving || !dirty} onClick={handleManualSave}>{isSaving ? 'Saving…' : 'Save'}</button>
      </div>
    </header>
    {saveError && <p className="note-feedback" role="alert">{saveError}</p>}
    {pendingPatches.length > 0 && <div className="p-4 space-y-2">{pendingPatches.map((proposal) =>
      <ProposalCard key={proposal.id} proposal={proposal} onAccept={acceptProposal} onReject={rejectProposal} onOpenTarget={onNavigateToNote}/>)}</div>}
    <details className="note-properties">
      <summary><Tag size={13}/>Properties{tagsInput && <span>· {tagsInput.split(',').slice(0,2).join(' · ')}</span>}</summary>
      <div className="properties-grid">
        <label>Type<select value={type} onChange={(e) => { const value = e.target.value as VaultItemType; setType(value); setStatus(value === 'task' ? 'todo' : 'active'); }}>
          <option value="note">Note</option><option value="task">Task</option><option value="chat">Chat</option><option value="diagram">Board</option>
        </select></label>
        <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}>{(type === 'task' ? ['backlog','todo','in_progress','done'] : ['active','draft','archived']).map((s) => <option key={s} value={s}>{s.replace('_',' ')}</option>)}</select></label>
        <label>Tags<input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)}/></label>
        <label>Keywords<input value={keywordsInput} onChange={(e) => setKeywordsInput(e.target.value)}/></label>
        {type === 'task' && <><label>Priority<select value={priority} onChange={(e) => setPriority(e.target.value)}>{['low','medium','high','urgent'].map((p) => <option key={p}>{p}</option>)}</select></label>
          <label>Due date<input type="date" value={due} onChange={(e) => setDue(e.target.value)}/></label></>}
        <label>Autosave<select value={String(autoSaveEnabled)} onChange={(e) => setAutoSaveEnabled(e.target.value === 'true')}><option value="false">Off</option><option value="true">On</option></select></label>
        {isDictationSupported && <button onClick={toggleDictation}>{isListening ? 'Stop dictation' : 'Dictate into note'}</button>}
      </div>
    </details>
    {(interimTranscript || dictationError) && <p className="note-feedback" role="status">{dictationError || interimTranscript}</p>}
    <div className={'note-panes ' + mode}>
      {mode !== 'preview' && <div className="note-write"><textarea aria-label="Note content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Start with a thought…"/></div>}
      {mode !== 'edit' && <div className="note-read">
        <MarkdownView text={content} onNavigate={onNavigateToNote}/>
        {note.backlinks.length > 0 && <div className="note-backlinks">Linked from {note.backlinks.length} note{note.backlinks.length === 1 ? '' : 's'}
          {note.backlinks.map((link) => <button key={link.filename} onClick={() => onNavigateToNote(link.filename)}>{link.title} ↗</button>)}
        </div>}
      </div>}
    </div>
  </article>;
};
