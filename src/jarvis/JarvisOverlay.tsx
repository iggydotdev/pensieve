import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Settings,
  GitCommit,
  Link2,
  MessageSquare,
  Plus,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useJarvis } from './JarvisContext';
import { ProposalCard } from './ProposalCard';
import { WikiText } from './WikiText';
import { JarvisSettingsPanel } from './JarvisSettingsPanel';
import { JarvisHud } from './JarvisHud';

export const JarvisOverlay: React.FC = () => {
  const {
    settings,
    settingsOpen, openSettings, closeSettings,
    overlayOpen,
    closeOverlay,
    messages,
    isSending,
    chatNotes,
    sessionFilename,
    selectedModel,
    setSelectedModel,
    ollamaStatus,
    memoryIndex,
    statusAlert,
    newSession,
    loadSession,
    acceptProposal,
    rejectProposal,
    navigateToNote,
    activeFilename,
    pendingFor,
    insightsFor,
    capturedNote,
    undoCapture,
    focusAsk,
  } = useJarvis();

  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending, overlayOpen]);

  useEffect(() => {
    if (!overlayOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('.jarvis-dialog');
    dialog?.querySelector<HTMLElement>(settingsOpen ? '#assistant-name' : '.capture-composer input')?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, a[href]')).filter((el) => el.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); previous?.focus(); };
  }, [overlayOpen, settingsOpen]);

  if (!overlayOpen) return null;

  const onThisNote = activeFilename ? pendingFor(activeFilename) : [];
  const noteInsights = activeFilename ? insightsFor(activeFilename) : [];

  return (
    <div className="jarvis-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeOverlay(); }}>
      <section role="dialog" aria-modal="true" aria-label={settings.name} className="jarvis-dialog animate-jarvis-drop">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 text-white">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              {settings.name}
              {sessionFilename && (
                <span className="text-[11px] font-mono font-normal text-slate-500 truncate">{sessionFilename}</span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Capture, find, and connect your ideas
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={settingsOpen ? closeSettings : openSettings} aria-label={settingsOpen ? 'Back to conversation' : 'Assistant settings'} aria-pressed={settingsOpen} className="p-1.5 text-slate-300 rounded-lg hover:bg-slate-800">
            <Settings size={17}/>
          </button>
          <button
            type="button"
            onClick={newSession}
            className="flex items-center gap-1 px-2 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-[11px] font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={closeOverlay}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {settingsOpen ? <JarvisSettingsPanel/> : <>
      {statusAlert && (
        <div className="px-4 py-1.5 bg-emerald-500/15 text-emerald-300 text-xs font-mono border-b border-emerald-500/30 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {statusAlert}
        </div>
      )}

      <details className="conversation-history"><summary>Conversations & context</summary>
      {chatNotes.length > 0 && (
        <div className="px-4 py-2 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <MessageSquare className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          {chatNotes.slice(0, 12).map((chat) => {
            const selected = sessionFilename === chat.filename;
            return (
              <button
                key={chat.filename}
                type="button"
                onClick={() => loadSession(chat.filename)}
                className={`px-2 py-1 rounded-lg text-[11px] truncate max-w-[180px] border ${
                  selected
                    ? 'bg-violet-600/20 border-violet-500/40 text-violet-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {chat.title.replace(/^Jarvis:\s*/, '')}
              </button>
            );
          })}
        </div>
      )}

      {(onThisNote.length > 0 || noteInsights.length > 0) && activeFilename && (
        <div className="px-4 py-2 border-b border-slate-800/60 flex flex-wrap gap-1.5">
          {onThisNote.map((p) => (
            <span
              key={p.id}
              className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/15 text-amber-200 border border-amber-500/30"
            >
              patch · {p.title}
            </span>
          ))}
          {noteInsights.slice(0, 4).map((ins) => (
            <span
              key={ins.id}
              className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyan-500/10 text-cyan-200 border border-cyan-500/20"
            >
              {ins.type.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      )}

      </details>
      <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0">
        {messages.length === 0 && !isSending ? (
          <div className="text-center py-10 max-w-md mx-auto space-y-3">
            <div className="p-3 bg-violet-500/10 rounded-2xl w-12 h-12 mx-auto flex items-center justify-center border border-violet-500/20">
              <Bot className="w-6 h-6 text-violet-400" />
            </div>
            <h3 className="font-semibold text-sm text-white">What’s on your mind?</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Capture a note, ask about your knowledge, or propose a change. You review edits before they’re applied.
            </p>
            <div className="pt-1 space-y-1.5">
              {[
                'Take a note: ',
                'Find my notes about ',
                activeFilename ? `Propose a clarifying paragraph for [[${activeFilename}]]` : '/task Audit vault links',
              ].map((prompt) => (
                <QuickPrompt key={prompt} prompt={prompt} />
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div key={idx} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <div className="p-1.5 bg-violet-500/20 border border-violet-500/30 text-violet-300 rounded-xl h-fit shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`p-3 rounded-2xl max-w-[85%] space-y-2.5 ${
                    isUser
                      ? 'bg-violet-600 text-white rounded-tr-none'
                      : 'bg-slate-900 text-slate-200 border border-slate-800 rounded-tl-none'
                  }`}
                >
                  <WikiText text={msg.content} onNavigateToNote={navigateToNote} />

                  {msg.contradictions && msg.contradictions.length > 0 && (
                    <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-200 space-y-0.5">
                      <div className="font-bold flex items-center gap-1 text-amber-400">
                        <AlertTriangle className="w-3 h-3" /> Contradiction
                      </div>
                      {msg.contradictions.map((c) => (
                        <div key={c.id}>
                          {c.conflictReason} (between [[{c.documentA.title}]] and [[{c.documentB.title}]])
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.proposals && msg.proposals.length > 0 && (
                    <div className="space-y-2">
                      {msg.proposals.map((prop) => (
                        <ProposalCard
                          key={prop.id}
                          proposal={prop}
                          compact
                          onAccept={acceptProposal}
                          onReject={rejectProposal}
                          onOpenTarget={(file) => {
                            navigateToNote(file);
                            closeOverlay();
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {!isUser && msg.sources && msg.sources.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/60 space-y-1.5">
                      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                        <GitCommit className="w-3.5 h-3.5 text-amber-400" />
                        Sources ({msg.sources.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => {
                              navigateToNote(src.documentId);
                              closeOverlay();
                            }}
                            className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 hover:border-violet-500 text-[10px] font-mono text-slate-300 hover:text-violet-300 flex items-center gap-1"
                          >
                            <Link2 className="w-3 h-3" />
                            [[{src.title}]]
                            <span className="text-amber-400">({src.commitHash.slice(0, 7)})</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                {isUser && (
                  <div className="p-1.5 bg-slate-800 text-slate-300 rounded-xl h-fit shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex gap-3 items-center text-xs text-violet-400 font-mono py-2">
            <Bot className="w-4 h-4 animate-bounce" />
            {settings.name} is reading the vault…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {capturedNote && <div className="capture-receipt" role="status"><CheckCircle2 size={16}/><span>Saved: {capturedNote.title}</span>
        <button onClick={() => { navigateToNote(capturedNote.filename); closeOverlay(); }}>Open</button>
        <button onClick={undoCapture}>Undo</button>
      </div>}
      <div className="dialog-composer"><JarvisHud/><p>Enter to send <span>Esc to close</span></p></div>
      </>}
      </section>
    </div>
  );
};

const QuickPrompt: React.FC<{ prompt: string }> = ({ prompt }) => {
  const { setDraft, focusAsk } = useJarvis();
  return (
    <button
      type="button"
      onClick={() => { setDraft(prompt); focusAsk(); }}
      className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-violet-500/40 text-left text-xs text-slate-300"
    >
      {prompt}
    </button>
  );
};
