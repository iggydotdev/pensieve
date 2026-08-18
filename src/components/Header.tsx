import React, { useState } from 'react';
import { Brain, GitCommit, GitBranch, RefreshCw, Plus, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { createCheckpoint } from '../api';

interface HeaderProps {
  gitStatus: any;
  onRefresh: () => void;
  onQuickCreate: (type: 'note' | 'task' | 'diagram') => void;
  onToggleAgentDrawer: () => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  gitStatus,
  onRefresh,
  onQuickCreate,
  onToggleAgentDrawer,
  searchTerm,
  setSearchTerm,
}) => {
  const [isCheckpointing, setIsCheckpointing] = useState(false);
  const [checkpointMsg, setCheckpointMsg] = useState('');
  const [showCommitModal, setShowCommitModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleCheckpoint = async () => {
    setIsCheckpointing(true);
    try {
      const res = await createCheckpoint(checkpointMsg || undefined);
      if (res.success) {
        setStatusMessage(`Checkpoint saved: ${res.message}`);
        setCheckpointMsg('');
        setShowCommitModal(false);
        onRefresh();
      } else {
        setStatusMessage(`Checkpoint warning: ${res.error || 'Check console'}`);
      }
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    } finally {
      setIsCheckpointing(false);
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const modifiedCount = (gitStatus?.modified?.length || 0) + (gitStatus?.not_added?.length || 0);

  return (
    <header className="h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-6 flex items-center justify-between z-30 relative">
      {/* Brand & Logo */}
      <div className="flex items-center space-x-3">
        <div className="p-2 bg-gradient-to-tr from-purple-600 to-indigo-500 rounded-xl shadow-lg glow-purple">
          <Brain className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="font-bold text-lg text-white tracking-tight flex items-center gap-2">
            Pensieve
            <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
              v1.0 Local
            </span>
          </h1>
          <p className="text-xs text-slate-400">Low-Level Git Second Brain & Task Engine</p>
        </div>
      </div>

      {/* Global Search Bar */}
      <div className="flex-1 max-w-md mx-8 relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search notes, tasks, whiteboards, tags..."
          className="w-full pl-9 pr-4 py-1.5 bg-slate-950/60 border border-slate-800 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
        />
      </div>

      {/* Controls & Git Checkpoint */}
      <div className="flex items-center space-x-3">
        {/* Status Toast */}
        {statusMessage && (
          <div className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-fade-in flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {statusMessage}
          </div>
        )}

        {/* Git Status Pill */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs font-mono">
          <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-slate-300">{gitStatus?.currentBranch || 'main'}</span>
          {modifiedCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
              {modifiedCount} uncommitted
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
              Clean
            </span>
          )}
        </div>

        {/* Quick Add Dropdown Buttons */}
        <button
          onClick={() => onQuickCreate('note')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-colors"
        >
          <Plus className="w-3.5 h-3.5 text-purple-400" />
          Note
        </button>

        <button
          onClick={() => onQuickCreate('task')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-colors"
        >
          <Plus className="w-3.5 h-3.5 text-cyan-400" />
          Task
        </button>

        <button
          onClick={() => onQuickCreate('diagram')}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-colors"
        >
          <Plus className="w-3.5 h-3.5 text-violet-400" />
          Board
        </button>

        {/* AI Assistant Drawer Trigger */}
        <button
          onClick={onToggleAgentDrawer}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 rounded-lg text-xs font-medium border border-purple-500/30 transition-colors shadow-sm"
          title="Toggle Slide-out AI Assistant Drawer"
        >
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          AI Assistant
        </button>

        {/* Manual Git Checkpoint Button */}
        <button
          onClick={() => setShowCommitModal(true)}
          className="flex items-center gap-1.5 px-4 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-lg text-xs font-medium shadow-md transition-all active:scale-95"
        >
          <GitCommit className="w-4 h-4" />
          Checkpoint
        </button>

        <button
          onClick={onRefresh}
          title="Reload Vault & Git Status"
          className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Checkpoint Modal */}
      {showCommitModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-100 flex items-center gap-2">
                <GitCommit className="w-5 h-5 text-purple-400" />
                Manual Git Checkpoint
              </h3>
              <button
                onClick={() => setShowCommitModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Create a Git commit snapshot of all current vault notes, tasks, and whiteboards.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Custom Commit Message (Optional)
              </label>
              <input
                type="text"
                value={checkpointMsg}
                onChange={(e) => setCheckpointMsg(e.target.value)}
                placeholder="e.g. Completed initial draft of design notes"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-none focus:border-purple-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Auto-appends timestamp: <code className="text-purple-300">checkpoint - YYYY-MM-DD HH:mm:ss</code>
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowCommitModal(false)}
                className="px-3 py-1.5 bg-slate-800 text-slate-300 hover:bg-slate-700 rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleCheckpoint}
                disabled={isCheckpointing}
                className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                {isCheckpointing ? 'Saving...' : 'Create Checkpoint'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
