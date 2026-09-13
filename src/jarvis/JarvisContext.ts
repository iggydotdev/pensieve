import React, { createContext, useContext, RefObject } from 'react';
import {
  ChatMessage,
  JarvisInsight,
  JarvisProposal,
  MemoryIndex,
  NoteFile,
  NoteMetadata,
  OllamaModel,
} from '../types';
import { ViewMode } from '../components/Sidebar';

export interface JarvisContextValue {
  overlayOpen: boolean;
  openOverlay: () => void;
  closeOverlay: () => void;
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  askRef: RefObject<HTMLInputElement | null>;
  focusAsk: () => void;

  messages: ChatMessage[];
  sessionFilename: string | null;
  chatNotes: NoteMetadata[];
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  ollamaStatus: { available: boolean; error?: string; models: OllamaModel[] };
  memoryIndex: MemoryIndex | null;
  isSending: boolean;
  statusAlert: string | null;

  pendingProposals: JarvisProposal[];
  insights: JarvisInsight[];
  activeFilename: string | null;
  activeNote: NoteFile | null;
  activeView: ViewMode;

  send: (text?: string) => Promise<void>;
  acceptProposal: (id: string) => Promise<void>;
  rejectProposal: (id: string) => Promise<void>;
  newSession: () => void;
  loadSession: (filename: string) => Promise<void>;
  pendingFor: (filename: string) => JarvisProposal[];
  insightsFor: (filename: string) => JarvisInsight[];
  navigateToNote: (filename: string) => void;
}

export const JarvisContext = createContext<JarvisContextValue | null>(null);

export function useJarvis(): JarvisContextValue {
  const ctx = useContext(JarvisContext);
  if (!ctx) {
    throw new Error('useJarvis must be used within JarvisProvider');
  }
  return ctx;
}
