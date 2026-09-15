import React from 'react';
import { ArrowUp, Mic, MicOff, Sparkles } from 'lucide-react';
import { useDictation } from '../hooks/useDictation';
import { useJarvis } from './JarvisContext';

export const JarvisHud: React.FC<{ hero?: boolean }> = ({ hero = false }) => {
  const { draft, setDraft, askRef, send, isSending, overlayOpen, settings } = useJarvis();
  const { isListening, isSupported, toggleListening, stopListening, interimTranscript, error } = useDictation({
    onResult: (text, final) => { if (final && text) setDraft((prev) => prev ? prev + ' ' + text : text); },
  });
  return <div className={hero ? 'capture-wrap hero-capture' : 'capture-wrap'}>
    <form className="capture-composer" onSubmit={(e) => { e.preventDefault(); stopListening(); void send(); }}>
      <Sparkles size={21} className="capture-spark" />
      <input ref={hero && overlayOpen ? undefined : askRef} aria-label={'Ask ' + settings.name + ' or take a note'}
        value={draft} onChange={(e) => setDraft(e.target.value)} disabled={isSending}
        placeholder={isListening ? 'Listening…' : 'Hey ' + settings.name + ', take a note…'} />
      {isSupported && <button type="button" aria-label={isListening ? 'Stop dictation' : 'Dictate to ' + settings.name}
        aria-pressed={isListening} onClick={toggleListening} className={isListening ? 'mic-active' : ''}
        title="Dictate, review your words, then send">
        {isListening ? <MicOff size={18} /> : <Mic size={18} />}
      </button>}
      <button className="send-button" type="submit" disabled={!draft.trim() || isSending} aria-label={'Send to ' + settings.name}>
        <ArrowUp size={19} />
      </button>
    </form>
    {(interimTranscript || error) && <p className="capture-feedback" role="status">{error || interimTranscript}</p>}
    {hero && <p className="capture-hint">Capture a thought. Find a connection. Make room for what’s next.</p>}
  </div>;
};
