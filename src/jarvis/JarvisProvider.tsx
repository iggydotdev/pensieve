import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptJarvisProposal,
  fetchJarvisInsights,
  fetchJarvisProposals,
  fetchNote,
  rejectJarvisProposal,
  sendAgentChatMessage,
} from '../api';
import { ViewMode } from '../components/Sidebar';
import {
  ChatMessage,
  JarvisInsight,
  JarvisProposal,
  MemoryIndex,
  NoteFile,
  NoteMetadata,
  OllamaModel,
} from '../types';
import { JarvisContext, JarvisContextValue } from './JarvisContext';
import { parseChatMessages } from './parseChatNote';

interface JarvisProviderProps {
  children: React.ReactNode;
  activeFilename: string | null;
  activeView: ViewMode;
  activeNote: NoteFile | null;
  chatNotes: NoteMetadata[];
  ollamaStatus: { available: boolean; error?: string; models: OllamaModel[] };
  memoryIndex: MemoryIndex | null;
  onRefreshVault: () => void;
  onNavigateToNote: (filename: string) => void;
}

export const JarvisProvider: React.FC<JarvisProviderProps> = ({
  children,
  activeFilename,
  activeView,
  activeNote,
  chatNotes,
  ollamaStatus,
  memoryIndex,
  onRefreshVault,
  onNavigateToNote,
}) => {
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionFilename, setSessionFilename] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [statusAlert, setStatusAlert] = useState<string | null>(null);
  const [pendingProposals, setPendingProposals] = useState<JarvisProposal[]>([]);
  const [insights, setInsights] = useState<JarvisInsight[]>([]);
  const askRef = useRef<HTMLInputElement | null>(null);

  const flash = (msg: string) => {
    setStatusAlert(msg);
    setTimeout(() => setStatusAlert(null), 4000);
  };

  const refreshMeta = useCallback(async () => {
    const [proposals, insightList] = await Promise.all([
      fetchJarvisProposals('pending').catch(() => [] as JarvisProposal[]),
      fetchJarvisInsights().catch(() => [] as JarvisInsight[]),
    ]);
    setPendingProposals(proposals);
    setInsights(insightList);
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (ollamaStatus.models.length > 0 && !selectedModel) {
      setSelectedModel(ollamaStatus.models[0].name);
    }
  }, [ollamaStatus, selectedModel]);

  const openOverlay = useCallback(() => setOverlayOpen(true), []);
  const closeOverlay = useCallback(() => setOverlayOpen(false), []);

  const focusAsk = useCallback(() => {
    setOverlayOpen(true);
    requestAnimationFrame(() => askRef.current?.focus());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusAsk();
      }
      if (e.key === 'Escape') {
        setOverlayOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusAsk]);

  const send = useCallback(
    async (text?: string) => {
      const textToSend = (text ?? draft).trim();
      if (!textToSend || isSending) return;

      const userMsg: ChatMessage = {
        role: 'user',
        content: textToSend,
        timestamp: new Date().toISOString(),
      };
      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      setDraft('');
      setIsSending(true);
      setOverlayOpen(true);

      try {
        const res = await sendAgentChatMessage({
          model: selectedModel || 'jarvis',
          messages: nextMessages,
          sessionFilename: sessionFilename || undefined,
          context: {
            filename: activeFilename || undefined,
            view: activeView,
            title: activeNote?.title,
          },
        });
        if (res.success && res.message) {
          setMessages([...nextMessages, res.message]);
          if (res.sessionFilename) {
            setSessionFilename(res.sessionFilename);
            onRefreshVault();
          }
          await refreshMeta();
        } else {
          flash(res.error || 'Jarvis failed to respond');
        }
      } catch (err: any) {
        flash(err.message || 'Jarvis failed to respond');
      } finally {
        setIsSending(false);
      }
    },
    [
      draft,
      isSending,
      messages,
      selectedModel,
      sessionFilename,
      activeFilename,
      activeView,
      activeNote?.title,
      onRefreshVault,
      refreshMeta,
    ]
  );

  const acceptProposal = useCallback(
    async (id: string) => {
      try {
        const res = await acceptJarvisProposal(id);
        if (res.success) {
          flash(`Committed ${res.commitHash?.slice(0, 7) || 'to Git'}`);
          setMessages((prev) =>
            prev.map((m) =>
              m.proposals
                ? { ...m, proposals: m.proposals.map((p) => (p.id === id ? { ...p, status: 'accepted' } : p)) }
                : m
            )
          );
          await refreshMeta();
          onRefreshVault();
        }
      } catch (err: any) {
        flash(err.message || 'Failed to accept proposal');
      }
    },
    [onRefreshVault, refreshMeta]
  );

  const rejectProposal = useCallback(
    async (id: string) => {
      try {
        const res = await rejectJarvisProposal(id);
        if (res.success) {
          flash('Proposal rejected');
          setMessages((prev) =>
            prev.map((m) =>
              m.proposals
                ? { ...m, proposals: m.proposals.map((p) => (p.id === id ? { ...p, status: 'rejected' } : p)) }
                : m
            )
          );
          await refreshMeta();
        }
      } catch (err: any) {
        flash(err.message || 'Failed to reject proposal');
      }
    },
    [refreshMeta]
  );

  const newSession = useCallback(() => {
    setSessionFilename(null);
    setMessages([]);
    setOverlayOpen(true);
    requestAnimationFrame(() => askRef.current?.focus());
  }, []);

  const loadSession = useCallback(async (filename: string) => {
    setOverlayOpen(true);
    setSessionFilename(filename);
    try {
      const note = await fetchNote(filename);
      setMessages(parseChatMessages(note.content));
    } catch (err: any) {
      flash(err.message || `Failed to load ${filename}`);
    }
  }, []);

  const pendingFor = useCallback(
    (filename: string) => pendingProposals.filter((p) => p.targetPath === filename || p.targetPath === `${filename}.md`),
    [pendingProposals]
  );

  const insightsFor = useCallback(
    (filename: string) => {
      const id = filename.endsWith('.md') ? filename : `${filename}.md`;
      return insights.filter((i) => i.documents.some((d) => d === id || d === filename));
    },
    [insights]
  );

  const value = useMemo<JarvisContextValue>(
    () => ({
      overlayOpen,
      openOverlay,
      closeOverlay,
      draft,
      setDraft,
      askRef,
      focusAsk,
      messages,
      sessionFilename,
      chatNotes,
      selectedModel,
      setSelectedModel,
      ollamaStatus,
      memoryIndex,
      isSending,
      statusAlert,
      pendingProposals,
      insights,
      activeFilename,
      activeNote,
      activeView,
      send,
      acceptProposal,
      rejectProposal,
      newSession,
      loadSession,
      pendingFor,
      insightsFor,
      navigateToNote: onNavigateToNote,
    }),
    [
      overlayOpen,
      openOverlay,
      closeOverlay,
      draft,
      focusAsk,
      messages,
      sessionFilename,
      chatNotes,
      selectedModel,
      ollamaStatus,
      memoryIndex,
      isSending,
      statusAlert,
      pendingProposals,
      insights,
      activeFilename,
      activeNote,
      activeView,
      send,
      acceptProposal,
      rejectProposal,
      newSession,
      loadSession,
      pendingFor,
      insightsFor,
      onNavigateToNote,
    ]
  );

  return <JarvisContext.Provider value={value}>{children}</JarvisContext.Provider>;
};
