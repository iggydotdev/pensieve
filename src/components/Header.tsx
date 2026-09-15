import React, { useState } from 'react';
import { Brain, GitCommit, GitBranch, RefreshCw, Plus, ShieldCheck, Folder, ChevronDown, Check, Globe, RefreshCcw } from 'lucide-react';
import { createCheckpoint, setGitRemoteApi } from '../api';
import { VaultsListResponse } from '../types';
import { useJarvis } from '../jarvis/JarvisContext';
import { Sparkles, Settings } from 'lucide-react';

interface HeaderProps {
  gitStatus: any;
  vaultsData?: VaultsListResponse | null;
  onSwitchVault?: (vaultId: string) => Promise<void>;
  onCreateVault?: (name: string, customPath?: string, remoteUrl?: string) => Promise<void>;
  onSyncGitRemote?: () => Promise<void>;
  onRefresh: () => void;
  onQuickCreate: (type: 'note' | 'task' | 'diagram') => void;
}

export const Header: React.FC<HeaderProps> = ({
  gitStatus,
  vaultsData,
  onSwitchVault,
  onCreateVault,
  onSyncGitRemote,
  onRefresh,
  onQuickCreate,
}) => {
  const { focusAsk, pendingProposals, openSettings, settings } = useJarvis();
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
    <header className="app-header">
      <div className="brand"><Brain size={22}/><strong>Pensieve</strong>
        <details className="header-menu"><summary>{activeVault?.name || 'My vault'} <ChevronDown size={13}/></summary>
          <div className="menu-panel">
            {vaultsData?.vaults.map((v) => <button key={v.id} onClick={(e) => {
              e.currentTarget.closest('details')?.removeAttribute('open'); onSwitchVault?.(v.id);
            }}><Folder size={15}/>{v.name}{v.id === vaultsData.activeId && <Check size={14}/>}</button>)}
            <button onClick={() => setShowAddVaultModal(true)}><Plus size={15}/>Add a vault</button>
            <button onClick={() => { setRemoteUrlInput(activeVault?.remoteUrl || ''); setShowRemoteModal(true); }}><Globe size={15}/>Remote settings</button>
          </div>
        </details>
      </div>
      <button className="header-jarvis" onClick={focusAsk}><Sparkles size={16}/><span>Call {settings.name}</span><kbd>⌘ K</kbd>
        {pendingProposals.length > 0 && <span className="pending-dot" title="Changes ready to review"/>}
      </button>
      <div className="header-actions">
        <button onClick={openSettings} aria-label="Assistant settings" title="Assistant settings"><Settings size={17}/></button>
        <details className="header-menu"><summary><span className={modifiedCount ? 'status-dot changed' : 'status-dot'}/><span>{modifiedCount ? 'Changes' : 'Saved locally'}</span><ChevronDown size={13}/></summary>
          <div className="menu-panel right">
            <p>{gitStatus?.currentBranch || 'No branch'} · {modifiedCount ? modifiedCount + ' changes' : 'Up to date'}</p>
            <button onClick={handleSyncRemote} disabled={isSyncingGit}><RefreshCcw size={15}/>{isSyncingGit ? 'Syncing…' : 'Sync remote'}</button>
            <button onClick={() => setShowCommitModal(true)}><GitCommit size={15}/>Create checkpoint</button>
            <button onClick={onRefresh}><RefreshCw size={15}/>Refresh</button>
          </div>
        </details>
        <details className="header-menu"><summary className="new-button"><Plus size={16}/>New</summary>
          <div className="menu-panel right">{(['note','task','diagram'] as const).map((type) =>
            <button key={type} onClick={(e) => { e.currentTarget.closest('details')?.removeAttribute('open'); onQuickCreate(type); }}>{type === 'diagram' ? 'Whiteboard' : type === 'task' ? 'Task' : 'Note'}</button>)}
          </div>
        </details>
      </div>
      {statusMessage && <div className="header-toast" role="status">{statusMessage}</div>}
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
