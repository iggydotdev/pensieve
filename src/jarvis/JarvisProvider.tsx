import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptJarvisProposal,
  createNote,
  deleteNote,
  fetchJarvisInsights,
  fetchJarvisProposals,
  fetchNote,
  fetchJarvisSettings, defaultAssistantSettings, JarvisSettingsUpdate,
  saveJarvisSettings,
  fetchOllamaModels,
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
  OllamaModel, OllamaStatus,
} from '../types';
import { JarvisContext, JarvisContextValue } from './JarvisContext';
import { parseChatMessages } from './parseChatNote';
import { parseNoteCapture } from './capture';

interface JarvisProviderProps {
  children: React.ReactNode;
  activeFilename: string | null;
  activeView: ViewMode;
  activeNote: NoteFile | null;
  chatNotes: NoteMetadata[];
  ollamaStatus: OllamaStatus;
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
  ollamaStatus: initialOllamaStatus,
  memoryIndex,
  onRefreshVault,
  onNavigateToNote,
}) => {
  const [ollamaStatus, setOllamaStatus] = useState(initialOllamaStatus);
  useEffect(() => setOllamaStatus(initialOllamaStatus), [initialOllamaStatus]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState(defaultAssistantSettings);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState('');
  useEffect(() => {
    let cancelled = false;
    fetchJarvisSettings().then((value) => {
      if (!cancelled) { setSettings(value); setSelectedModel(value.model); }
    }).catch((err) => { if (!cancelled) setSettingsError(err.message); })
      .finally(() => { if (!cancelled) setSettingsLoading(false); });
    return () => { cancelled = true; };
  }, []);
  const saveSettings = useCallback(async (value: JarvisSettingsUpdate) => {
    const saved = await saveJarvisSettings(value);
    setSettings(saved);
    setSelectedModel(saved.model);
    setSettingsError('');
  }, []);
  const refreshModels = useCallback(async () => {
    setOllamaStatus(await fetchOllamaModels(true));
  }, []);
  const openSettings = useCallback(() => { setSettingsOpen(true); setOverlayOpen(true); }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const [capturedNote, setCapturedNote] = useState<{ filename: string; title: string; raw: string } | null>(null);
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



  const openOverlay = useCallback(() => setOverlayOpen(true), []);
  const closeOverlay = useCallback(() => setOverlayOpen(false), []);

  const focusAsk = useCallback(() => {
    setSettingsOpen(false);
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
        const capture = parseNoteCapture(textToSend, settings.name);
        if (capture) {
          const filename = 'note-' + crypto.randomUUID() + '.md';
          await createNote(filename, { ...capture, type: 'note', status: 'active' });
          const saved = await fetchNote(filename);
          setCapturedNote({ filename, title: capture.title, raw: saved.raw });
          setMessages([...nextMessages, { role: 'assistant', content: 'Saved your note. Your words, just as you captured them.', timestamp: new Date().toISOString() }]);
          onRefreshVault();
          return;
        }
        const res = await sendAgentChatMessage({
          model: selectedModel || 'jarvis',
          messages: nextMessages,
          sessionFilename: sessionFilename || undefined,
          context: {
            filename: activeFilename || undefined,
            view: activeView === 'home' ? 'vault' : activeView,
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
          flash(res.error || settings.name + ' could not respond');
        }
      } catch (err: any) {
        setDraft(textToSend);
        flash(err.message || settings.name + ' could not respond');
      } finally {
        setIsSending(false);
      }
    },
    [
      draft,
      isSending,
      messages,
      selectedModel,
      settings,
      ollamaStatus,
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
    setSettingsOpen(false);
    setCapturedNote(null);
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

  const undoCapture = useCallback(async () => {
    if (!capturedNote) return;
    try {
      const current = await fetchNote(capturedNote.filename);
      if (current.raw !== capturedNote.raw) { flash('This note has been edited. Open it to review your changes.'); return; }
      await deleteNote(capturedNote.filename, capturedNote.raw);
      setCapturedNote(null);
      flash('Capture undone');
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Capture undone. The note has been removed.', timestamp: new Date().toISOString() }]);
      onRefreshVault();
    } catch (err: any) { flash(err.message || 'Could not undo capture'); }
  }, [capturedNote, onRefreshVault]);

  const value = useMemo<JarvisContextValue>(
    () => ({
      settingsOpen, openSettings, closeSettings, settings, settingsLoading, settingsError, saveSettings, refreshModels,
      capturedNote, undoCapture,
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
      settingsOpen, openSettings, closeSettings, settings, settingsLoading, settingsError, saveSettings, refreshModels,
      capturedNote, undoCapture,
      overlayOpen,
      openOverlay,
      closeOverlay,
      draft,
      focusAsk,
      messages,
      sessionFilename,
      chatNotes,
      selectedModel,
      settings,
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
