import React, { useState, useEffect, useRef } from 'react';
import { NoteMetadata, ChatMessage, MemoryIndex, OllamaModel, JarvisProposal } from '../types';
import { sendAgentChatMessage, rebuildMemoryIndex, fetchNote, acceptJarvisProposal, rejectJarvisProposal } from '../api';
import { useDictation } from '../hooks/useDictation';
import {
  Sparkles,
  Bot,
  User,
  Send,
  RefreshCw,
  Cpu,
  Settings,
  Plus,
  MessageSquare,
  Link2,
  AlertCircle,
  Database,
  CheckCircle2,
  Mic,
  MicOff,
  GitCommit,
  GitPullRequest,
  Check,
  X,
  AlertTriangle,
  FileCode,
  ExternalLink,
} from 'lucide-react';

interface AgentChatViewProps {
  chatNotes: NoteMetadata[];
  ollamaStatus: { available: boolean; error?: string; models: OllamaModel[] };
  memoryIndex: MemoryIndex | null;
  onNavigateToNote: (filename: string) => void;
  onRefreshVault: () => void;
}

export const AgentChatView: React.FC<AgentChatViewProps> = ({
  chatNotes,
  ollamaStatus,
  memoryIndex,
  onNavigateToNote,
  onRefreshVault,
}) => {
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [activeChatFilename, setActiveChatFilename] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isRebuilding, setIsRebuilding] = useState(false);

  // Settings & Persona
  const [showSettings, setShowSettings] = useState(false);
  const [systemPersona, setSystemPersona] = useState(
    memoryIndex?.systemPersona ||
      'You are Jarvis, an intelligent Git-native knowledge copilot for Pensieve. You operate directly on top of the user\'s local Git repository. Answer questions with clear explanations, cite sources using [[WikiLinks]], and help organize tasks and architecture. When proposing changes, emit structured action blocks.'
  );
  const [recentLimit, setRecentLimit] = useState(6);
  const [statusAlert, setStatusAlert] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Dictation Hook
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
    if (!activeChatFilename) {
      setMessages([]);
      return;
    }

    fetchNote(activeChatFilename)
      .then((noteData) => {
        const jsonBlockMatch = noteData.content.match(/```json\s*\n([\s\S]*?)\n```/);
        if (jsonBlockMatch && jsonBlockMatch[1]) {
          try {
            const parsed = JSON.parse(jsonBlockMatch[1]);
            if (Array.isArray(parsed) && parsed.every((m: any) => m && m.role && typeof m.content === 'string')) {
              setMessages(parsed);
              return;
            }
          } catch {
            // Fall back to line parsing below
          }
        }

        const parsedMsgs: ChatMessage[] = [];
        const lines = noteData.content.split('\n');
        let currentRole: 'user' | 'assistant' | null = null;
        let currentText = '';

        lines.forEach((line) => {
          if (line.startsWith('### 👤 User')) {
            if (currentRole && currentText.trim()) {
              parsedMsgs.push({ role: currentRole, content: currentText.trim() });
            }
            currentRole = 'user';
            currentText = '';
          } else if (line.startsWith('### 🧠 Jarvis') || line.startsWith('### 🧠 Pensieve Agent')) {
            if (currentRole && currentText.trim()) {
              parsedMsgs.push({ role: currentRole, content: currentText.trim() });
            }
            currentRole = 'assistant';
            currentText = '';
          } else if (currentRole) {
            currentText += line + '\n';
          }
        });

        if (currentRole && currentText.trim()) {
          parsedMsgs.push({ role: currentRole, content: currentText.trim() });
        }

        setMessages(parsedMsgs);
      })
      .catch((err) => console.error('Failed to load chat note:', err));
  }, [activeChatFilename]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputPrompt;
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
    if (!customPrompt) {
      setInputPrompt('');
      resetTranscript();
    }
    setIsSending(true);

    try {
      const res = await sendAgentChatMessage({
        model: selectedModel || 'jarvis',
        messages: newMessages,
        systemPersona,
        sessionFilename: activeChatFilename || undefined,
      });

      if (res.success && res.message) {
        setMessages([...newMessages, res.message]);
        if (res.sessionFilename && (!activeChatFilename || activeChatFilename !== res.sessionFilename)) {
          setActiveChatFilename(res.sessionFilename);
          onRefreshVault();
        }
      } else {
        setStatusAlert(`Agent Error: ${res.error || 'Failed to get response'}`);
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    } finally {
      setIsSending(false);
    }
  };

  const handleAcceptProposal = async (proposalId: string, messageIdx: number) => {
    try {
      const res = await acceptJarvisProposal(proposalId);
      if (res.success) {
        setStatusAlert(`Proposal accepted and committed to Git (${res.commitHash?.slice(0, 7) || 'committed'})!`);
        // Update proposal status in local messages
        setMessages((prev) =>
          prev.map((m, idx) => {
            if (idx === messageIdx && m.proposals) {
              return {
                ...m,
                proposals: m.proposals.map((p) => (p.id === proposalId ? { ...p, status: 'accepted' } : p)),
              };
            }
            return m;
          })
        );
        onRefreshVault();
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    }
  };

  const handleRejectProposal = async (proposalId: string, messageIdx: number) => {
    try {
      const res = await rejectJarvisProposal(proposalId);
      if (res.success) {
        setStatusAlert('Proposal rejected.');
        setMessages((prev) =>
          prev.map((m, idx) => {
            if (idx === messageIdx && m.proposals) {
              return {
                ...m,
                proposals: m.proposals.map((p) => (p.id === proposalId ? { ...p, status: 'rejected' } : p)),
              };
            }
            return m;
          })
        );
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    }
  };

  const handleNewChat = () => {
    setActiveChatFilename(null);
    setMessages([]);
  };

  const handleRebuildMemory = async () => {
    setIsRebuilding(true);
    try {
      await rebuildMemoryIndex(systemPersona, recentLimit);
      setStatusAlert('Memory index & persona successfully updated!');
      onRefreshVault();
    } catch (err: any) {
      setStatusAlert(`Failed to rebuild index: ${err.message}`);
    } finally {
      setIsRebuilding(false);
      setTimeout(() => setStatusAlert(null), 3000);
    }
  };

  const renderMessageContent = (text: string) => {
    const parts = text.split(/(\[\[[^\]]+\]\])/g);
    return (
      <div className="space-y-2 text-sm leading-relaxed">
        {parts.map((part, idx) => {
          if (part.startsWith('[[') && part.endsWith(']]')) {
            const rawTarget = part.slice(2, -2).trim();
            const targetFilename = rawTarget.endsWith('.md') ? rawTarget : `${rawTarget}.md`;
            return (
              <span
                key={idx}
                onClick={() => onNavigateToNote(targetFilename)}
                className="wikilink inline-flex items-center gap-1 mx-0.5 cursor-pointer text-violet-300 hover:text-violet-200 underline font-semibold"
                title={`Open note ${targetFilename}`}
              >
                <Link2 className="w-3.5 h-3.5 inline" />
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
    <div className="flex-1 flex h-full bg-slate-950/90 overflow-hidden">
      {/* Sessions Sidebar */}
      <div className="w-72 border-r border-slate-800 bg-slate-900/40 flex flex-col h-full shrink-0">
        <div className="p-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-xs text-white">
            <MessageSquare className="w-4 h-4 text-violet-400" />
            Jarvis Sessions ({chatNotes.length})
          </div>

          <button
            onClick={handleNewChat}
            className="flex items-center gap-1 px-2.5 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {chatNotes.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 font-mono">
              No sessions yet. Ask Jarvis a question!
            </div>
          ) : (
            chatNotes.map((chat) => {
              const isSelected = activeChatFilename === chat.filename;
              return (
                <div
                  key={chat.filename}
                  onClick={() => setActiveChatFilename(chat.filename)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-slate-800/90 border-violet-500/50 text-white shadow'
                      : 'bg-slate-950/40 border-slate-800/80 text-slate-300 hover:bg-slate-800/40'
                  }`}
                >
                  <div className="font-semibold text-xs truncate leading-snug">{chat.title}</div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
                    <span className="text-cyan-400">{chat.model || 'jarvis'}</span>
                    <span>{chat.updatedAt ? new Date(chat.updatedAt).toLocaleDateString() : ''}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Main Chat Interface */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-slate-950">
        {/* Header Bar */}
        <div className="p-4 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-white flex items-center gap-2">
                Jarvis Git-Native Assistant
                {activeChatFilename && (
                  <span className="text-xs text-slate-400 font-mono font-normal">({activeChatFilename})</span>
                )}
              </h2>
              <p className="text-xs text-slate-400">Intelligent knowledge reasoning grounded in your repository</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              {ollamaStatus.available ? (
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="bg-transparent text-slate-200 focus:outline-none"
                >
                  {ollamaStatus.models.map((m) => (
                    <option key={m.name} value={m.name} className="bg-slate-900">
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-emerald-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Jarvis Native
                </span>
              )}
            </div>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2 rounded-xl border transition-colors ${
                showSettings ? 'bg-violet-600 text-white border-violet-500' : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
              title="Agent Persona & Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Memory Index Pill */}
        <div className="px-6 py-2 bg-slate-900/30 border-b border-slate-800/60 flex items-center justify-between text-xs">
          {memoryIndex ? (
            <div className="flex items-center gap-4 text-slate-400 font-mono text-[11px]">
              <span className="flex items-center gap-1.5 text-violet-300">
                <Database className="w-3.5 h-3.5" /> Git Memory Grounding Active
              </span>
              <span>•</span>
              <span>{memoryIndex.stats.totalNotes} Notes</span>
              <span>•</span>
              <span>{memoryIndex.stats.totalDiagrams ?? 0} Boards</span>
              <span>•</span>
              <span>{memoryIndex.stats.activeTasks} Tasks</span>
            </div>
          ) : (
            <span className="text-slate-500 text-xs">Memory index initializing...</span>
          )}

          {statusAlert && (
            <span className="text-emerald-400 text-xs font-mono flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {statusAlert}
            </span>
          )}
        </div>

        {/* Settings Drawer */}
        {showSettings && (
          <div className="p-4 bg-slate-900 border-b border-slate-800 space-y-3 animate-fade-in">
            <div className="flex justify-between items-center">
              <h4 className="font-semibold text-xs text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-violet-400" />
                Jarvis Personalization & Memory Index Configuration
              </h4>
              <button
                onClick={handleRebuildMemory}
                disabled={isRebuilding}
                className="px-3 py-1 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRebuilding ? 'animate-spin' : ''}`} />
                {isRebuilding ? 'Rebuilding...' : 'Regenerate Memory Index'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 text-xs">
              <div className="col-span-2">
                <label className="block text-slate-400 font-medium mb-1">System Persona / Instructions</label>
                <textarea
                  value={systemPersona}
                  onChange={(e) => setSystemPersona(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200 font-mono text-xs focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-medium mb-1">Recent Notes Limit</label>
                <input
                  type="number"
                  value={recentLimit}
                  onChange={(e) => setRecentLimit(parseInt(e.target.value) || 6)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200 font-mono text-xs focus:outline-none"
                />
                <p className="text-[10px] text-slate-500 mt-1">Number of recent notes included in prompt context.</p>
              </div>
            </div>
          </div>
        )}

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="text-center py-16 max-w-md mx-auto space-y-4">
              <div className="p-4 bg-violet-500/10 rounded-2xl w-16 h-16 mx-auto flex items-center justify-center border border-violet-500/20">
                <Bot className="w-8 h-8 text-violet-400" />
              </div>
              <h3 className="font-bold text-base text-white">Ask Jarvis Anything in Your Vault</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Jarvis retrieves knowledge grounded in your Git repository, detects contradictions, and creates controlled action proposals with reviewable diffs.
              </p>

              <div className="pt-2 grid grid-cols-1 gap-2">
                {[
                  'What is our Git-native knowledge architecture?',
                  'Create a task to implement vector similarity search',
                  'Are there any conflicting decisions in the vault?',
                  'Summarize our active notes and wiki-link structure',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => handleSend(prompt)}
                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-violet-500/50 text-left text-xs text-slate-300 transition-all hover:bg-slate-800/60 flex items-center justify-between group"
                  >
                    <span>💡 {prompt}</span>
                    <Send className="w-3.5 h-3.5 text-slate-500 group-hover:text-violet-400 transition-colors" />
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
                  className={`flex gap-4 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="p-2 bg-violet-500/20 border border-violet-500/30 text-violet-300 rounded-xl h-fit shrink-0">
                      <Bot className="w-5 h-5" />
                    </div>
                  )}
                  <div
                    className={`p-4 rounded-2xl max-w-[85%] space-y-3 ${
                      isUser
                        ? 'bg-violet-600 text-white rounded-tr-none shadow-lg'
                        : 'bg-slate-900 text-slate-200 border border-slate-800 rounded-tl-none shadow-md'
                    }`}
                  >
                    {/* Message Body */}
                    {renderMessageContent(msg.content)}

                    {/* Contradiction Alert if present */}
                    {msg.contradictions && msg.contradictions.length > 0 && (
                      <div className="mt-3 p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-1 text-xs text-amber-200">
                        <div className="font-bold flex items-center gap-1.5 text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Potential Knowledge Contradiction Detected:
                        </div>
                        {msg.contradictions.map((c) => (
                          <div key={c.id} className="text-[11px] text-slate-300">
                            • {c.conflictReason} (Between [[{c.documentA.title}]] and [[{c.documentB.title}]])
                          </div>
                        ))}
                      </div>
                    )}

                    {/* In-Stream Controlled Action / Proposal Diffs */}
                    {msg.proposals && msg.proposals.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {msg.proposals.map((prop) => (
                          <div
                            key={prop.id}
                            className="p-3.5 rounded-xl bg-slate-950 border border-violet-500/40 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 font-bold text-white">
                                <GitPullRequest className="w-4 h-4 text-violet-400" />
                                <span>{prop.title}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                                  prop.status === 'accepted'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : prop.status === 'rejected'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {prop.status}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-400">{prop.reason}</p>

                            {/* Unified Diff Preview */}
                            <div className="p-2 rounded-lg bg-slate-900 font-mono text-[11px] max-h-32 overflow-y-auto space-y-0.5">
                              {prop.diff.diffText.split('\n').map((line, lIdx) => (
                                <div
                                  key={lIdx}
                                  className={
                                    line.startsWith('+')
                                      ? 'text-emerald-400 font-semibold'
                                      : line.startsWith('-')
                                      ? 'text-rose-400'
                                      : line.startsWith('@@')
                                      ? 'text-violet-400'
                                      : 'text-slate-500'
                                  }
                                >
                                  {line}
                                </div>
                              ))}
                            </div>

                            {prop.status === 'pending' && (
                              <div className="flex justify-end gap-2 pt-1">
                                <button
                                  onClick={() => handleRejectProposal(prop.id, idx)}
                                  className="px-3 py-1 bg-slate-900 border border-rose-500/40 text-rose-300 hover:bg-rose-950/60 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                                >
                                  <X className="w-3 h-3" /> Reject
                                </button>
                                <button
                                  onClick={() => handleAcceptProposal(prop.id, idx)}
                                  className="px-3.5 py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg text-xs font-bold shadow flex items-center gap-1 transition-all active:scale-95"
                                >
                                  <Check className="w-3 h-3" /> Accept & Commit
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Traceable Git Sources Bar */}
                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-800/60 space-y-1.5">
                        <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                          <GitCommit className="w-3.5 h-3.5 text-amber-400" />
                          <span>Grounded Sources ({msg.sources.length}):</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.sources.map((src, sIdx) => (
                            <button
                              key={sIdx}
                              onClick={() => onNavigateToNote(src.documentId)}
                              className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 hover:border-violet-500 text-[10px] font-mono text-slate-300 hover:text-violet-300 flex items-center gap-1 transition-all"
                            >
                              <span>[[{src.title}]]</span>
                              <span className="text-amber-400">({src.commitHash.slice(0, 7)})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  {isUser && (
                    <div className="p-2 bg-slate-800 text-slate-300 rounded-xl h-fit shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex gap-3 justify-start items-center text-xs text-violet-400 font-mono py-2">
              <Bot className="w-4 h-4 animate-bounce" />
              <span>Jarvis is querying vault memory and reasoning...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar with Dictation */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/60">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-3"
          >
            <input
              type="text"
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              placeholder={isListening ? 'Listening via dictation...' : 'Ask Jarvis anything about your vault, or type /task <name>...'}
              disabled={isSending}
              className={`flex-1 bg-slate-950 border rounded-xl px-4 py-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-all font-mono ${
                isListening ? 'border-red-500/80 ring-2 ring-red-500/20' : 'border-slate-800 focus:border-violet-500'
              }`}
            />

            {isDictationSupported && (
              <button
                type="button"
                onClick={toggleListening}
                className={`p-3 rounded-xl border transition-all ${
                  isListening
                    ? 'bg-red-600 text-white border-red-500 animate-pulse'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
                title={isListening ? 'Stop recording' : 'Dictate with Voice'}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            <button
              type="submit"
              disabled={isSending || !inputPrompt.trim()}
              className="px-5 py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white rounded-xl font-medium text-xs shadow-lg transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
