import React, { useState } from 'react';
import { Brain, GitCommit, GitBranch, RefreshCw, Plus, Search, ShieldCheck, Sparkles, Folder, ChevronDown, Check, Globe, RefreshCcw } from 'lucide-react';
import { createCheckpoint, setGitRemoteApi } from '../api';
import { VaultsListResponse } from '../types';

interface HeaderProps {
  gitStatus: any;
  vaultsData?: VaultsListResponse | null;
  onSwitchVault?: (vaultId: string) => Promise<void>;
  onCreateVault?: (name: string, customPath?: string, remoteUrl?: string) => Promise<void>;
  onSyncGitRemote?: () => Promise<void>;
  onRefresh: () => void;
  onQuickCreate: (type: 'note' | 'task' | 'diagram') => void;
  onToggleAgentDrawer: () => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  gitStatus,
  vaultsData,
  onSwitchVault,
  onCreateVault,
  onSyncGitRemote,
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

  // Vault Switcher State
  const [showVaultMenu, setShowVaultMenu] = useState(false);
  const [showAddVaultModal, setShowAddVaultModal] = useState(false);
  const [newVaultName, setNewVaultName] = useState('');
  const [newVaultPath, setNewVaultPath] = useState('');
  const [newVaultRemote, setNewVaultRemote] = useState('');
  const [isCreatingVault, setIsCreatingVault] = useState(false);
  const [isSyncingGit, setIsSyncingGit] = useState(false);

  // Remote Config Modal
  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [remoteUrlInput, setRemoteUrlInput] = useState(vaultsData?.activeVault?.remoteUrl || '');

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

  const handleSyncRemote = async () => {
    if (!onSyncGitRemote || isSyncingGit) return;
    setIsSyncingGit(true);
    try {
      await onSyncGitRemote();
      setStatusMessage('Vault synced with Git remote!');
    } catch (err: any) {
      setStatusMessage(`Sync error: ${err.message}`);
    } finally {
      setIsSyncingGit(false);
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handleCreateVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVaultName.trim() || !onCreateVault || isCreatingVault) return;
    setIsCreatingVault(true);
    try {
      await onCreateVault(newVaultName.trim(), newVaultPath.trim() || undefined, newVaultRemote.trim() || undefined);
      setStatusMessage(`Created vault '${newVaultName}'`);
      setNewVaultName('');
      setNewVaultPath('');
      setNewVaultRemote('');
      setShowAddVaultModal(false);
      setShowVaultMenu(false);
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message}`);
    } finally {
      setIsCreatingVault(false);
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const handleSaveRemoteUrl = async () => {
    if (!vaultsData?.activeVault) return;
    try {
      await setGitRemoteApi(remoteUrlInput.trim(), vaultsData.activeVault.id);
      setStatusMessage('Remote URL updated for active vault!');
      setShowRemoteModal(false);
      onRefresh();
    } catch (err: any) {
      setStatusMessage(`Error setting remote: ${err.message}`);
    } finally {
      setTimeout(() => setStatusMessage(null), 4000);
    }
  };

  const modifiedCount = (gitStatus?.modified?.length || 0) + (gitStatus?.not_added?.length || 0);
  const activeVault = vaultsData?.activeVault;

  return (
    <header className="h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-6 flex items-center justify-between z-30 relative">
      {/* Brand, Logo & Vault Switcher */}
      <div className="flex items-center space-x-3">
        <div className="p-2 bg-gradient-to-tr from-purple-600 to-indigo-500 rounded-xl shadow-lg glow-purple">
          <Brain className="w-6 h-6 text-white" />
        </div>
        <div className="relative">
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-lg text-white tracking-tight">Pensieve</h1>

            {/* Vault Switcher Dropdown Button */}
            {vaultsData && (
              <div className="relative">
                <button
                  onClick={() => setShowVaultMenu(!showVaultMenu)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-950/50 hover:bg-purple-900/60 text-purple-300 border border-purple-500/30 text-xs font-semibold transition-all shadow-sm"
                  title="Switch or manage active vault"
                >
                  <Folder className="w-3.5 h-3.5 text-purple-400" />
                  <span className="truncate max-w-[140px]">{activeVault?.name || 'Default Vault'}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-purple-400" />
                </button>

                {/* Vault Switcher Dropdown Menu */}
                {showVaultMenu && (
                  <div className="absolute left-0 top-9 w-64 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-2 z-50 text-xs space-y-1 animate-fade-in">
                    <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Vault Repositories
                    </div>

                    {vaultsData.vaults.map((v) => {
                      const isSelected = v.id === vaultsData.activeId;
                      return (
                        <button
                          key={v.id}
                          onClick={() => {
                            setShowVaultMenu(false);
                            if (!isSelected && onSwitchVault) {
                              onSwitchVault(v.id);
                            }
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between transition-colors ${
                            isSelected
                              ? 'bg-purple-600/20 text-purple-300 font-semibold border border-purple-500/30'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Folder className={`w-3.5 h-3.5 ${isSelected ? 'text-purple-400' : 'text-slate-500'}`} />
                            <span className="truncate">{v.name}</span>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                        </button>
                      );
                    })}

                    <div className="pt-2 border-t border-slate-800 space-y-1">
                      <button
                        onClick={() => {
                          setShowVaultMenu(false);
                          setShowAddVaultModal(true);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-purple-400 hover:text-purple-300 hover:bg-purple-950/40 flex items-center gap-1.5 font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add or Create Vault...
                      </button>
                      {activeVault && (
                        <button
                          onClick={() => {
                            setShowVaultMenu(false);
                            setRemoteUrlInput(activeVault.remoteUrl || '');
                            setShowRemoteModal(true);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-cyan-400 hover:text-cyan-300 hover:bg-cyan-950/40 flex items-center gap-1.5 font-semibold"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          Configure Remote URL...
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <p className="text-xs text-slate-400">Git-Backed Second Brain & Task Engine</p>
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

      {/* Controls & Git Sync */}
      <div className="flex items-center space-x-3">
        {/* Status Toast */}
        {statusMessage && (
          <div className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-fade-in flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {statusMessage}
          </div>
        )}

        {/* Git Remote Sync Button */}
        {onSyncGitRemote && (
          <button
            onClick={handleSyncRemote}
            disabled={isSyncingGit}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-950/50 hover:bg-cyan-900/60 text-cyan-300 rounded-lg text-xs font-semibold border border-cyan-500/30 transition-all shadow-sm disabled:opacity-50"
            title={activeVault?.remoteUrl ? `Sync with remote (${activeVault.remoteUrl})` : 'Sync Git Remote'}
          >
            <RefreshCcw className={`w-3.5 h-3.5 text-cyan-400 ${isSyncingGit ? 'animate-spin' : ''}`} />
            {isSyncingGit ? 'Syncing...' : 'Git Sync'}
          </button>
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

        {/* Quick Add Buttons */}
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

      {/* Add Vault Modal */}
      {showAddVaultModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateVaultSubmit} className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-100 flex items-center gap-2">
                <Folder className="w-5 h-5 text-purple-400" />
                Add or Create Vault
              </h3>
              <button
                type="button"
                onClick={() => setShowAddVaultModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Vault Name *</label>
                <input
                  type="text"
                  required
                  value={newVaultName}
                  onChange={(e) => setNewVaultName(e.target.value)}
                  placeholder="e.g. Work Tasks or Personal Notes"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Custom Local Path (Optional)</label>
                <input
                  type="text"
                  value={newVaultPath}
                  onChange={(e) => setNewVaultPath(e.target.value)}
                  placeholder="e.g. /home/user/my-notes (defaults to vaults/<name>)"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-medium mb-1">Git Remote URL (Optional)</label>
                <input
                  type="text"
                  value={newVaultRemote}
                  onChange={(e) => setNewVaultRemote(e.target.value)}
                  placeholder="e.g. git@github.com:username/my-vault.git"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddVaultModal(false)}
                className="px-3 py-1.5 bg-slate-800 text-slate-300 hover:bg-slate-700 rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingVault || !newVaultName.trim()}
                className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
              >
                {isCreatingVault ? 'Creating...' : 'Create Vault'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Configure Remote Modal */}
      {showRemoteModal && activeVault && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-100 flex items-center gap-2">
                <Globe className="w-5 h-5 text-cyan-400" />
                Configure Git Remote — {activeVault.name}
              </h3>
              <button
                onClick={() => setShowRemoteModal(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <label className="block text-slate-300 font-medium">Git Remote Origin URL</label>
              <input
                type="text"
                value={remoteUrlInput}
                onChange={(e) => setRemoteUrlInput(e.target.value)}
                placeholder="git@github.com:username/vault.git or https://..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-cyan-500 font-mono text-xs"
              />
              <p className="text-[11px] text-slate-500">
                Sets the <code className="text-cyan-300">origin</code> remote URL for <code className="text-purple-300">{activeVault.path}</code>.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowRemoteModal(false)}
                className="px-3 py-1.5 bg-slate-800 text-slate-300 hover:bg-slate-700 rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveRemoteUrl}
                className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-medium shadow"
              >
                Save Remote URL
              </button>
            </div>
          </div>
        </div>
      )}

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
