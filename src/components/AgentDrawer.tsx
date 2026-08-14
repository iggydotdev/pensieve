import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage, MemoryIndex, OllamaModel } from '../types';
import { sendAgentChatMessage, rebuildMemoryIndex } from '../api';
import { useDictation } from '../hooks/useDictation';
import { Sparkles, X, Send, Bot, User, RefreshCw, Link2, Cpu, AlertCircle, CheckCircle2, Mic, MicOff } from 'lucide-react';

interface AgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  ollamaStatus: { available: boolean; error?: string; models: OllamaModel[] };
  memoryIndex: MemoryIndex | null;
  onNavigateToNote: (filename: string) => void;
  onRefreshVault: () => void;
}

export const AgentDrawer: React.FC<AgentDrawerProps> = ({
  isOpen,
  onClose,
  ollamaStatus,
  memoryIndex,
  onNavigateToNote,
  onRefreshVault,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [sessionFilename, setSessionFilename] = useState<string | undefined>(undefined);
  const [isSending, setIsSending] = useState(false);
  const [isRebuilding, setIsRebuilding] = useState(false);
  const [statusAlert, setStatusAlert] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Dictation Hook Setup
  const { isListening, transcript, isSupported: isDictationSupported, toggleListening, resetTranscript } = useDictation({
    onResult: (text, isFinal) => {
      if (isFinal) {
        setInputPrompt((prev) => (prev ? `${prev} ${text}` : text));
      }
    },
  });

  useEffect(() => {
    if (transcript) {
      setInputPrompt(transcript);
    }
  }, [transcript]);

  useEffect(() => {
    if (ollamaStatus.models && ollamaStatus.models.length > 0 && !selectedModel) {
      setSelectedModel(ollamaStatus.models[0].name);
    }
  }, [ollamaStatus]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  if (!isOpen) return null;

  const handleSend = async (customText?: string) => {
    const textToSend = customText || inputPrompt;
    if (!textToSend.trim() || isSending) return;

    if (isListening) {
      toggleListening();
    }

    const userMsg: ChatMessage = {
      role: 'user',
      content: textToSend.trim(),
      timestamp: new Date().toISOString(),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    if (!customText) {
      setInputPrompt('');
      resetTranscript();
    }
    setIsSending(true);

    try {
      const res = await sendAgentChatMessage({
        model: selectedModel || (ollamaStatus.models[0]?.name || 'llama3'),
        messages: newMessages,
        sessionFilename,
      });

      if (res.success && res.message) {
        setMessages([...newMessages, res.message]);
        if (res.sessionFilename) {
          setSessionFilename(res.sessionFilename);
        }
        onRefreshVault();
      } else {
        setStatusAlert(`Agent error: ${res.error || 'Check Ollama connection'}`);
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    } finally {
      setIsSending(false);
      setTimeout(() => setStatusAlert(null), 4000);
    }
  };

  const handleRebuildIndex = async () => {
    setIsRebuilding(true);
    try {
      await rebuildMemoryIndex();
      setStatusAlert('Memory index rebuilt & updated!');
    } catch (e: any) {
      setStatusAlert('Failed to rebuild memory index');
    } finally {
      setIsRebuilding(false);
      setTimeout(() => setStatusAlert(null), 3000);
    }
  };

  const renderMessageContent = (text: string) => {
    const parts = text.split(/(\[\[[^\]]+\]\])/g);
    return (
      <div className="space-y-2 text-xs leading-relaxed">
        {parts.map((part, idx) => {
          if (part.startsWith('[[') && part.endsWith(']]')) {
            const rawTarget = part.slice(2, -2).trim();
            const targetFilename = rawTarget.endsWith('.md') ? rawTarget : `${rawTarget}.md`;
            return (
              <span
                key={idx}
                onClick={() => {
                  onNavigateToNote(targetFilename);
                  onClose();
                }}
                className="wikilink inline-flex items-center gap-1 mx-0.5"
                title={`Open note ${targetFilename}`}
              >
                <Link2 className="w-3 h-3 inline" />
                {rawTarget}
              </span>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="fixed inset-y-0 right-0 w-[420px] bg-slate-900/95 border-l border-slate-800 shadow-2xl backdrop-blur-xl z-50 flex flex-col animate-slide-in">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-purple-500/20 border border-purple-500/30 text-purple-300">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              Pensieve Assistant
            </h3>
            <p className="text-[11px] text-slate-400 font-mono">Git Vault Memory Agent</p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Model & Memory Index Bar */}
      <div className="px-4 py-2 bg-slate-950 border-b border-slate-800/80 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 flex-1 mr-2">
          <Cpu className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          {ollamaStatus.available ? (
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="bg-slate-900 border border-slate-800 text-slate-200 rounded px-2 py-1 font-mono text-[11px] focus:outline-none w-full truncate"
            >
              {ollamaStatus.models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-amber-400 text-[11px] flex items-center gap-1">
              <AlertCircle className="w-3 h-3" /> Ollama Offline
            </span>
          )}
        </div>

        <button
          onClick={handleRebuildIndex}
          disabled={isRebuilding}
          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono rounded border border-slate-700 flex items-center gap-1 shrink-0"
          title="Rebuild dynamic vault memory index"
        >
          <RefreshCw className={`w-3 h-3 text-purple-400 ${isRebuilding ? 'animate-spin' : ''}`} />
          {isRebuilding ? 'Indexing...' : 'Index'}
        </button>
      </div>

      {/* Memory Status Pill */}
      {memoryIndex && (
        <div className="px-4 py-1.5 bg-purple-950/20 border-b border-purple-500/20 text-[10px] text-purple-300 font-mono flex items-center justify-between">
          <span>⚡ Memory: {memoryIndex.stats.totalNotes} Notes • {memoryIndex.stats.activeTasks} Active Tasks</span>
          {sessionFilename && <span className="text-slate-400">Saving to {sessionFilename}</span>}
        </div>
      )}

      {/* Toast Alert */}
      {statusAlert && (
        <div className="px-4 py-1.5 bg-emerald-500/20 text-emerald-300 text-xs font-mono border-b border-emerald-500/30 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {statusAlert}
        </div>
      )}

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="text-center py-8 px-4 space-y-3">
            <div className="p-3 bg-purple-500/10 rounded-2xl w-12 h-12 mx-auto flex items-center justify-center border border-purple-500/20">
              <Bot className="w-6 h-6 text-purple-400" />
            </div>
            <h4 className="font-semibold text-xs text-slate-200">How can I assist your Second Brain?</h4>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Ask questions about your notes, tasks, or dictate with your voice. Answers auto-commit as a chat note!
            </p>

            <div className="pt-3 space-y-2">
              {[
                'What are my active tasks on the Kanban board?',
                'Create a task to refactor API endpoint',
                'Summarize recent note changes and links',
              ].map((qp) => (
                <button
                  key={qp}
                  onClick={() => handleSend(qp)}
                  className="w-full p-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-purple-500/40 text-left text-[11px] text-slate-300 transition-all hover:bg-slate-900"
                >
                  💡 "{qp}"
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={idx}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="p-1.5 bg-purple-500/20 border border-purple-500/30 text-purple-300 rounded-xl h-fit shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`p-3 rounded-2xl max-w-[85%] ${
                    isUser
                      ? 'bg-purple-600 text-white rounded-tr-none shadow-md'
                      : 'bg-slate-950/80 text-slate-200 border border-slate-800/80 rounded-tl-none'
                  }`}
                >
                  {renderMessageContent(msg.content)}
                </div>
                {isUser && (
                  <div className="p-1.5 bg-slate-800 text-slate-300 rounded-xl h-fit shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex gap-3 justify-start items-center text-xs text-purple-400 font-mono py-2">
            <Bot className="w-4 h-4 animate-bounce" />
            <span>Thinking & querying local Ollama model...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Form with Dictation */}
      <div className="p-3 border-t border-slate-800 bg-slate-950 space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputPrompt}
            onChange={(e) => setInputPrompt(e.target.value)}
            placeholder={isListening ? 'Listening to voice...' : 'Ask Ollama or dictate message...'}
            className={`flex-1 bg-slate-900 border rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none font-mono placeholder-slate-500 transition-colors ${
              isListening ? 'border-red-500/80 ring-1 ring-red-500/50' : 'border-slate-800 focus:border-purple-500'
            }`}
          />

          {/* Dictation Button */}
          {isDictationSupported && (
            <button
              type="button"
              onClick={toggleListening}
              className={`p-2.5 rounded-xl border transition-all ${
                isListening
                  ? 'bg-red-500/20 text-red-400 border-red-500/50 animate-pulse'
                  : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
              }`}
              title={isListening ? 'Stop listening' : 'Start voice dictation'}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="submit"
            disabled={isSending || !inputPrompt.trim()}
            className="p-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl disabled:opacity-50 shadow-md transition-all active:scale-95 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
