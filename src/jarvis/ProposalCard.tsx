import React, { useState } from 'react';
import { Check, X, GitPullRequest, FileCode, ExternalLink } from 'lucide-react';
import { JarvisProposal } from '../types';

interface ProposalCardProps {
  proposal: JarvisProposal;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onOpenTarget?: (filename: string) => void;
  showDiffDefault?: boolean;
  compact?: boolean;
}

export const ProposalCard: React.FC<ProposalCardProps> = ({
  proposal,
  onAccept,
  onReject,
  onOpenTarget,
  showDiffDefault = false,
  compact = false,
}) => {
  const [showDiff, setShowDiff] = useState(showDiffDefault);
  const pending = proposal.status === 'pending';

  return (
    <div className={`rounded-xl bg-slate-950 border border-violet-500/40 space-y-2 ${compact ? 'p-2.5 text-[11px]' : 'p-3.5 text-xs'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-white min-w-0">
          <GitPullRequest className="w-4 h-4 text-violet-400 shrink-0" />
          <span className="truncate">{proposal.title}</span>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold shrink-0 ${
            proposal.status === 'accepted'
              ? 'bg-emerald-500/20 text-emerald-300'
              : proposal.status === 'rejected'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-amber-500/20 text-amber-300'
          }`}
        >
          {proposal.status}
        </span>
      </div>

      <p className="text-[11px] text-slate-400">{proposal.reason}</p>

      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
        <button
          type="button"
          onClick={() => onOpenTarget?.(proposal.targetPath)}
          className="flex items-center gap-1 text-violet-300 hover:text-violet-200"
        >
          <ExternalLink className="w-3 h-3" />
          {proposal.targetPath}
        </button>
        <button
          type="button"
          onClick={() => setShowDiff((v) => !v)}
          className="flex items-center gap-1 text-slate-400 hover:text-white"
        >
          <FileCode className="w-3 h-3" />
          {showDiff ? 'Hide diff' : 'Show diff'}
        </button>
      </div>

      {showDiff && (
        <div className="p-2 rounded-lg bg-slate-900 font-mono text-[11px] max-h-40 overflow-y-auto space-y-0.5">
          {proposal.diff.diffText.split('\n').map((line, lIdx) => (
            <div
              key={lIdx}
              className={
                line.startsWith('+')
                  ? 'text-emerald-400 font-semibold'
                  : line.startsWith('-')
                    ? 'text-rose-400'
                    : line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++')
                      ? 'text-violet-400'
                      : 'text-slate-500'
              }
            >
              {line || ' '}
            </div>
          ))}
        </div>
      )}

      {pending && (
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onReject(proposal.id)}
            className="px-3 py-1 bg-slate-900 border border-rose-500/40 text-rose-300 hover:bg-rose-950/60 rounded-lg text-xs font-semibold flex items-center gap-1"
          >
            <X className="w-3 h-3" /> Reject
          </button>
          <button
            type="button"
            onClick={() => onAccept(proposal.id)}
            className="px-3.5 py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg text-xs font-bold shadow flex items-center gap-1"
          >
            <Check className="w-3 h-3" /> Accept & Commit
          </button>
        </div>
      )}
    </div>
  );
};
