import React, { useState } from 'react';
import { GitCommit as GitCommitType } from '../types';
import { History, GitCommit, GitBranch, RefreshCw, Send, CheckCircle2, Shield, Database, Activity } from 'lucide-react';
import { createCheckpoint, runFullIndex, runIncrementalIndex } from '../api';

interface GitAuditProps {
  commits: GitCommitType[];
  onRefresh: () => void;
}

export const GitAudit: React.FC<GitAuditProps> = ({ commits, onRefresh }) => {
  const [customMsg, setCustomMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusAlert, setStatusAlert] = useState<string | null>(null);
  const [indexingStatus, setIndexingStatus] = useState<'idle' | 'full' | 'incremental'>('idle');

  const handleCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await createCheckpoint(customMsg || undefined);
      if (res.success) {
        setStatusAlert(`Checkpoint recorded: ${res.message}`);
        setCustomMsg('');
        onRefresh();
      } else {
        setStatusAlert(`Error: ${res.error}`);
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setStatusAlert(null), 4000);
    }
  };

  const handleFullIndex = async () => {
    setIndexingStatus('full');
    try {
      const res = await runFullIndex();
      if (res.success) {
        setStatusAlert(`Full index completed: ${res.message}`);
        onRefresh(); // Refresh to show updated state
      } else {
        setStatusAlert(`Error: ${res.message}`);
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    } finally {
      setIndexingStatus('idle');
      setTimeout(() => setStatusAlert(null), 4000);
    }
  };

  const handleIncrementalIndex = async () => {
    setIndexingStatus('incremental');
    try {
      const res = await runIncrementalIndex();
      if (res.success) {
        setStatusAlert(`Incremental index completed: ${res.message}`);
        onRefresh(); // Refresh to show updated state
      } else {
        setStatusAlert(`Error: ${res.message}`);
      }
    } catch (err: any) {
      setStatusAlert(`Error: ${err.message}`);
    } finally {
      setIndexingStatus('idle');
      setTimeout(() => setStatusAlert(null), 4000);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/95 overflow-hidden p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <History className="w-5 h-5 text-amber-400" />
            Git Audit Trail & Commit Log
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Every note save and card movement generates an automated Git audit checkpoint.
          </p>
        </div>

        <button
          onClick={onRefresh}
          className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-medium rounded-lg transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Log
        </button>
      </div>

      {/* Indexing Controls */}
      <div className="mb-6 p-4 rounded-2xl border border-purple-500/30 bg-purple-950/10 glass-panel">
        <div className="flex items-center gap-2 mb-3">
          <Database className="w-5 h-5 text-purple-400" />
          <h3 className="text-sm font-semibold text-purple-300">Index Management</h3>
        </div>
        
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleFullIndex}
            disabled={indexingStatus === 'full'}
            className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-medium text-xs rounded-lg shadow-lg transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Activity className="w-3.5 h-3.5" />
            Full Index
          </button>
          
          <button
            onClick={handleIncrementalIndex}
            disabled={indexingStatus === 'incremental'}
            className="px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-medium text-xs rounded-lg shadow-lg transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Activity className="w-3.5 h-3.5" />
            Incremental Index
          </button>
        </div>
        
        <p className="text-xs text-slate-400 mt-2">
          Full index rebuilds all documents. Incremental sync only processes changed files.
        </p>
      </div>

      {/* Manual Checkpoint Box */}
      <div className="mb-6 p-4 rounded-2xl border border-amber-500/30 bg-amber-950/10 glass-panel">
        <form onSubmit={handleCheckpoint} className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
            <Shield className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-amber-300">
              Create Instant Manual Audit Checkpoint
            </label>
            <input
              type="text"
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
              placeholder="e.g. Added new feature notes and organized task board"
              className="w-full mt-1 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-medium text-xs rounded-xl shadow-lg transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {isSubmitting ? 'Recording...' : 'Commit Checkpoint'}
          </button>
        </form>

        {statusAlert && (
          <p className="text-xs text-emerald-400 mt-2 font-mono flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {statusAlert}
          </p>
        )}
      </div>

      {/* Timeline Audit Log */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-2">
        {commits.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs">No Git commits recorded yet.</div>
        ) : (
          commits.map((commit) => {
            const isAutoSave = commit.message.startsWith('Update') || commit.message.startsWith('Create');
            const isCheckpoint = commit.message.startsWith('checkpoint');

            return (
              <div
                key={commit.hash}
                className="p-4 rounded-xl border border-slate-800/80 bg-slate-900/60 hover:bg-slate-800/60 transition-all flex items-start justify-between gap-4 font-mono"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-lg mt-0.5 ${
                      isCheckpoint
                        ? 'bg-amber-500/20 text-amber-400'
                        : isAutoSave
                        ? 'bg-purple-500/20 text-purple-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    <GitCommit className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-white leading-relaxed">
                      {commit.message}
                    </h4>
                    <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                      <span>{commit.author_name} &lt;{commit.author_email}&gt;</span>
                      <span>•</span>
                      <span>{new Date(commit.date).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300 font-bold">
                    {commit.hash}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
