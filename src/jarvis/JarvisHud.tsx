import React from 'react';
import { Mic, MicOff, Sparkles, GitPullRequest } from 'lucide-react';
import { useDictation } from '../hooks/useDictation';
import { useJarvis } from './JarvisContext';

export const JarvisHud: React.FC = () => {
  const {
    draft,
    setDraft,
    askRef,
    send,
    isSending,
    overlayOpen,
    openOverlay,
    pendingProposals,
    activeNote,
    focusAsk,
  } = useJarvis();

  const { isListening, isSupported, toggleListening, resetTranscript } = useDictation({
    onResult: (text, isFinal) => {
      if (isFinal && text) {
        setDraft((prev) => (prev ? `${prev} ${text}` : text));
      }
    },
  });

  const placeholder = activeNote
    ? `Ask Jarvis about ${activeNote.title}…`
    : 'Ask Jarvis anything in your vault…';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (isListening) {
          toggleListening();
          resetTranscript();
        }
        send();
      }}
      className="flex-1 max-w-xl mx-6 relative"
    >
      <Sparkles className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-violet-400" />
      <input
        ref={askRef}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => {
          if (!overlayOpen && draft) openOverlay();
        }}
        placeholder={isListening ? 'Listening…' : placeholder}
        disabled={isSending}
        className={`w-full pl-9 pr-28 py-1.5 bg-slate-950/70 border rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 transition-all ${
          isListening
            ? 'border-red-500/80 ring-1 ring-red-500/30'
            : overlayOpen
              ? 'border-violet-500 ring-1 ring-violet-500'
              : 'border-slate-800 focus:border-violet-500 focus:ring-violet-500'
        }`}
      />
      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {pendingProposals.length > 0 && (
          <button
            type="button"
            onClick={focusAsk}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono"
            title="Pending Jarvis patches"
          >
            <GitPullRequest className="w-3 h-3" />
            {pendingProposals.length}
          </button>
        )}
        {isSupported && (
          <button
            type="button"
            onClick={toggleListening}
            className={`p-1 rounded-md border ${
              isListening
                ? 'bg-red-600 text-white border-red-500'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
            }`}
            title={isListening ? 'Stop dictation' : 'Dictate'}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
        )}
        <span className="hidden md:inline text-[10px] font-mono text-slate-500 px-1">⌘K</span>
      </div>
    </form>
  );
};
