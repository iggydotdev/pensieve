import { ArrowUpRight, FileText, CheckSquare, Shapes, MessageSquare } from 'lucide-react';
import { NoteMetadata } from '../types';
import { JarvisHud } from '../jarvis/JarvisHud';
import { useJarvis } from '../jarvis/JarvisContext';

export function JarvisHome({ notes, onOpen, onBrowse }: {
  notes: NoteMetadata[]; onOpen: (file: string) => void; onBrowse: () => void;
}) {
  const { setDraft, focusAsk, pendingProposals, settings } = useJarvis();
  const recent = [...notes].sort((a,b) =>
    new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()).slice(0,5);
  return <main className="jarvis-home">
    <div className="home-content">
      <div className="home-eyebrow"><span /> YOUR SPACE TO THINK</div>
      <h1>A little less on your mind.</h1>
      <p className="home-intro">Tell {settings.name}. Keep the thought. Come back to it when you need it.</p>
      <JarvisHud hero />
      <div className="suggestions">
        {[
          ['Capture a thought', 'Take a note: '],
          ['Find something', 'Find anything about '],
          ['Plan the next step', 'What should I focus on next?'],
        ].map(([label, prompt]) => <button key={label} onClick={() => { setDraft(prompt); focusAsk(); }}>
          {label}<ArrowUpRight size={14} />
        </button>)}
      </div>
      <section className="recent-section">
        <div className="section-label"><h2>Pick up where you left off</h2><button onClick={onBrowse}>Browse library <ArrowUpRight size={14}/></button></div>
        {recent.length ? recent.map((note) => {
          const Icon = note.type === 'chat' ? MessageSquare : note.type === 'task' ? CheckSquare : note.type === 'diagram' ? Shapes : FileText;
          return <button className="recent-row" key={note.filename} onClick={() => onOpen(note.filename)}>
            <Icon size={17}/><span>{note.title}</span><small>{note.type === 'chat' ? 'Conversation' : note.type === 'diagram' ? 'Board' : note.type === 'task' ? 'Task' : 'Note'}</small><ArrowUpRight size={15}/>
          </button>;
        }) : <p className="empty-copy">Your first thought belongs here. Try “take a note: …” above.</p>}
      </section>
      {pendingProposals.length > 0 && <button className="review-nudge" onClick={focusAsk}>
        {pendingProposals.length} suggested change{pendingProposals.length === 1 ? '' : 's'} ready to review <ArrowUpRight size={14}/>
      </button>}
      <footer className="home-footer">Your ideas, in your hands.<span>Ctrl / ⌘ K to call {settings.name} from anywhere</span></footer>
    </div>
  </main>;
}
