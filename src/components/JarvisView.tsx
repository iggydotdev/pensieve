import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  GitCommit,
  AlertTriangle,
  Link as LinkIcon,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  ExternalLink,
  Cpu,
  Layers,
  ChevronRight,
  CheckCircle2,
  GitPullRequest,
  Check,
  X,
  FileCode,
  ShieldAlert,
  Send,
} from 'lucide-react';
import {
  knowledgeQuery,
  fetchJarvisInsights,
  fetchJarvisContradictions,
  fetchJarvisConnections,
  fetchJarvisProposals,
  acceptJarvisProposal,
  rejectJarvisProposal,
  generateJarvisProposal,
} from '../api';
import {
  KnowledgeResponse,
  JarvisInsight,
  ContradictionResult,
  JarvisProposal,
} from '../types';

interface JarvisViewProps {
  onNavigateToNote: (filename: string) => void;
}

export const JarvisView: React.FC<JarvisViewProps> = ({ onNavigateToNote }) => {
  const [activeTab, setActiveTab] = useState<'proposals' | 'retrieval' | 'contradictions' | 'insights' | 'connections'>('proposals');
  const [queryInput, setQueryInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [queryResult, setQueryResult] = useState<KnowledgeResponse | null>(null);

  const [insights, setInsights] = useState<JarvisInsight[]>([]);
  const [contradictions, setContradictions] = useState<ContradictionResult[]>([]);
  const [connections, setConnections] = useState<Array<{
    sourceDoc: string;
    targetDoc: string;
    connectionType: string;
    evidence: string;
    score: number;
  }>>([]);
  const [proposals, setProposals] = useState<JarvisProposal[]>([]);
  const [selectedProposal, setSelectedProposal] = useState<JarvisProposal | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadJarvisData = async () => {
    setIsLoadingData(true);
    try {
      const [insightsData, contraData, connData, proposalsData] = await Promise.all([
        fetchJarvisInsights().catch(() => []),
        fetchJarvisContradictions().catch(() => []),
        fetchJarvisConnections().catch(() => []),
        fetchJarvisProposals().catch(() => []),
      ]);
      setInsights(insightsData);
      setContradictions(contraData);
      setConnections(connData);
      setProposals(proposalsData);
      if (proposalsData.length > 0 && !selectedProposal) {
        setSelectedProposal(proposalsData[0]);
      }
    } catch (e) {
      console.error('Error loading Jarvis data:', e);
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    loadJarvisData();
  }, []);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!queryInput.trim() || isSearching) return;

    setIsSearching(true);
    try {
      const res = await knowledgeQuery(queryInput.trim());
      setQueryResult(res);
    } catch (err: any) {
      console.error('Jarvis search failed:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleAcceptProposal = async (proposalId: string) => {
    try {
      const res = await acceptJarvisProposal(proposalId);
      if (res.success) {
        setActionMessage(`Proposal accepted and committed to Git (${res.commitHash?.slice(0, 7) || 'committed'})!`);
        await loadJarvisData();
      }
    } catch (err: any) {
      setActionMessage(`Error accepting proposal: ${err.message}`);
    } finally {
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const handleRejectProposal = async (proposalId: string) => {
    try {
      const res = await rejectJarvisProposal(proposalId);
      if (res.success) {
        setActionMessage('Proposal rejected. No changes were made.');
        await loadJarvisData();
      }
    } catch (err: any) {
      setActionMessage(`Error rejecting proposal: ${err.message}`);
    } finally {
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const handleGenerateProposalForContradiction = async (contradictionId: string) => {
    try {
      const res = await generateJarvisProposal({ type: 'contradiction', contradictionId });
      if (res.success) {
        setActionMessage('Generated controlled resolution proposal!');
        await loadJarvisData();
        setSelectedProposal(res.proposal);
        setActiveTab('proposals');
      }
    } catch (err: any) {
      setActionMessage(`Error generating proposal: ${err.message}`);
    } finally {
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const handleGenerateProposalForConnection = async (sourceDoc: string, targetDoc: string) => {
    try {
      const res = await generateJarvisProposal({ type: 'connection', sourceDoc, targetDoc });
      if (res.success) {
        setActionMessage('Generated controlled link proposal!');
        await loadJarvisData();
        setSelectedProposal(res.proposal);
        setActiveTab('proposals');
      }
    } catch (err: any) {
      setActionMessage(`Error generating proposal: ${err.message}`);
    } finally {
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const pendingProposals = proposals.filter((p) => p.status === 'pending');

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/95 overflow-hidden text-slate-100 p-6">
      {/* Top Banner */}
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-500 shadow-lg shadow-indigo-500/20 text-white">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white tracking-tight">Jarvis Intelligence & Actions</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-950 border border-violet-700/50 text-violet-300">
                Phase 7 • Controlled Mutations
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              AI reasons and proposes; user reviews diffs and commits changes explicitly.
            </p>
          </div>
        </div>

        <button
          onClick={loadJarvisData}
          disabled={isLoadingData}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
          Refresh Jarvis
        </button>
      </div>

      {actionMessage && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs flex items-center justify-between font-mono animate-in fade-in">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            {actionMessage}
          </span>
          <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => setActiveTab('proposals')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'proposals'
              ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <GitPullRequest className="w-3.5 h-3.5" />
          Controlled Actions & Diffs
          {pendingProposals.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-mono">
              {pendingProposals.length} pending
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('retrieval')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'retrieval'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          Retrieval & RAG
        </button>

        <button
          onClick={() => setActiveTab('contradictions')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'contradictions'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Contradictions
          {contradictions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-950 border border-amber-500/40 text-amber-200 font-mono">
              {contradictions.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('insights')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'insights'
              ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          Proactive Insights
          {insights.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-cyan-950 border border-cyan-500/40 text-cyan-200 font-mono">
              {insights.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('connections')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'connections'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Connections
          {connections.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-950 border border-indigo-500/40 text-indigo-200 font-mono">
              {connections.length}
            </span>
          )}
        </button>
      </div>

      {/* Main Content Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {/* Tab: Proposals / Controlled Actions */}
        {activeTab === 'proposals' && (
          <div className="h-full flex flex-col md:flex-row gap-6 overflow-hidden">
            {/* Left: Proposals List */}
            <div className="w-full md:w-1/3 flex flex-col space-y-3 overflow-y-auto pr-2">
              <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800 text-xs text-slate-400">
                <div className="flex items-center gap-1.5 text-violet-300 font-semibold mb-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Controlled Action Sandbox
                </div>
                Jarvis proposals require explicit user approval before modifying files or creating Git commits.
              </div>

              {proposals.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-xs font-mono">
                  No action proposals recorded yet.
                </div>
              ) : (
                proposals.map((p) => {
                  const isSelected = selectedProposal?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedProposal(p)}
                      className={`p-4 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-violet-500 bg-slate-900/90 shadow-md shadow-violet-500/10'
                          : 'border-slate-800 bg-slate-900/50 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-bold text-white truncate">{p.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                            p.status === 'pending'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : p.status === 'accepted'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed mb-2">
                        {p.reason}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                        <span>{p.targetPath}</span>
                        <span>{new Date(p.createdAt).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right: Proposal Diff Inspector & Action Panel */}
            <div className="flex-1 flex flex-col bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden p-5">
              {selectedProposal ? (
                <div className="flex-1 flex flex-col overflow-hidden space-y-4">
                  {/* Proposal Header */}
                  <div className="flex items-start justify-between pb-3 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-white">{selectedProposal.title}</h3>
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] font-mono text-violet-300">
                          {selectedProposal.targetPath}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{selectedProposal.reason}</p>
                    </div>

                    {selectedProposal.status === 'pending' ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleRejectProposal(selectedProposal.id)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition-all"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                        <button
                          onClick={() => handleAcceptProposal(selectedProposal.id)}
                          className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 transition-all active:scale-95"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept & Commit
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="text-slate-400">Decision:</span>
                        <span
                          className={`font-bold ${
                            selectedProposal.status === 'accepted' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {selectedProposal.status.toUpperCase()}
                        </span>
                        {selectedProposal.auditTrail?.commitHash && (
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-400">
                            Commit: {selectedProposal.auditTrail.commitHash.slice(0, 7)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Diff Viewer */}
                  <div className="flex-1 flex flex-col overflow-hidden bg-slate-950 rounded-xl border border-slate-800 font-mono text-xs">
                    <div className="p-2.5 bg-slate-900/90 border-b border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <FileCode className="w-3.5 h-3.5 text-violet-400" />
                        Proposed Git Diff
                      </span>
                      <span>Commit Message: "{selectedProposal.commitMessage}"</span>
                    </div>

                    <div className="flex-1 p-3 overflow-y-auto space-y-0.5 leading-relaxed">
                      {selectedProposal.diff.diffText.split('\n').map((line, idx) => {
                        const isAdd = line.startsWith('+');
                        const isDel = line.startsWith('-');
                        const isHunk = line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++');

                        return (
                          <div
                            key={idx}
                            className={`px-2 py-0.5 rounded ${
                              isAdd
                                ? 'bg-emerald-950/60 text-emerald-300 font-semibold'
                                : isDel
                                ? 'bg-rose-950/60 text-rose-300'
                                : isHunk
                                ? 'text-violet-400 font-bold'
                                : 'text-slate-400'
                            }`}
                          >
                            {line}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-500 text-xs">
                  Select a proposal to inspect its diff and review actions.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Retrieval */}
        {activeTab === 'retrieval' && (
          <div className="space-y-6">
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Ask Jarvis anything from your vault (e.g. 'Explain our architecture principles and sync mechanism')..."
                  className="w-full pl-10 pr-4 py-3 bg-slate-900/90 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 transition-all font-mono"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              </div>
              <button
                type="submit"
                disabled={isSearching || !queryInput.trim()}
                className="px-5 py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-medium text-xs rounded-xl shadow-lg transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
              >
                {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Retrieve & Reason</span>
              </button>
            </form>

            {/* Quick suggested queries */}
            {!queryResult && (
              <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40">
                <h4 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Try Sample Knowledge Retrieval Queries
                </h4>
                <div className="flex flex-wrap gap-2">
                  {[
                    'What is the Git-native philosophy of Pensieve?',
                    'How does incremental synchronization work?',
                    'Explain our knowledge graph and wiki-links.',
                    'List our active architectural decisions.',
                  ].map((sample) => (
                    <button
                      key={sample}
                      onClick={() => {
                        setQueryInput(sample);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-violet-500/50 text-slate-400 hover:text-violet-300 text-xs font-mono transition-all text-left"
                    >
                      "{sample}"
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Query Result */}
            {queryResult && (
              <div className="space-y-5 animate-in fade-in duration-300">
                {/* Answer Box */}
                <div className="p-5 rounded-2xl border border-violet-500/30 bg-violet-950/20 backdrop-blur-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-violet-400" />
                      <h3 className="text-sm font-bold text-white">Jarvis Grounded Answer</h3>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                      <span>Confidence:</span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-400 font-bold">
                        {(queryResult.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  <div className="text-xs leading-relaxed text-slate-200 whitespace-pre-line font-sans">
                    {queryResult.answer}
                  </div>
                </div>

                {/* Sources Attribution */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                      <GitCommit className="w-3.5 h-3.5 text-amber-400" />
                      Traceable Git Sources ({queryResult.sources.length})
                    </h4>
                    <span className="text-[11px] font-mono text-slate-500">
                      Anchored to commit {queryResult.context?.repositoryCommit?.slice(0, 7) || 'HEAD'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {queryResult.sources.map((src, i) => (
                      <div
                        key={i}
                        onClick={() => onNavigateToNote(src.documentId)}
                        className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 hover:border-violet-500/40 transition-all cursor-pointer group"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <h5 className="text-xs font-bold text-violet-300 group-hover:text-violet-200 flex items-center gap-1.5 truncate">
                            <span>[[{src.title}]]</span>
                            <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </h5>
                          <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] font-mono text-amber-400">
                            {src.commitHash.slice(0, 7)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                          {src.contentPreview}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Contradictions */}
        {activeTab === 'contradictions' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-950/10 mb-4">
              <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Contradiction Detection Engine
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Jarvis continuously parses the knowledge graph to detect opposing architectural claims, conflicting decisions, or incompatible requirements across documents.
              </p>
            </div>

            {contradictions.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-xs font-mono">
                <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 mb-2 opacity-80" />
                No conflicting or contradictory decisions detected across the current vault.
              </div>
            ) : (
              contradictions.map((c) => (
                <div
                  key={c.id}
                  className="p-5 rounded-2xl border border-amber-500/30 bg-slate-900/80 shadow-lg space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 rounded-md bg-amber-950/80 border border-amber-600/50 text-amber-300 font-semibold text-xs">
                      {c.topic}
                    </span>
                    <button
                      onClick={() => handleGenerateProposalForContradiction(c.id)}
                      className="px-3 py-1 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold rounded-lg shadow flex items-center gap-1.5 transition-all"
                    >
                      <GitPullRequest className="w-3.5 h-3.5" />
                      Propose Resolution Diff
                    </button>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed font-medium">
                    {c.conflictReason}
                  </p>

                  {/* Side-by-side evidence */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div
                      onClick={() => onNavigateToNote(c.documentA.id)}
                      className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/90 hover:border-amber-500/40 cursor-pointer transition-all"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-amber-300 mb-1">
                        <span>[[{c.documentA.title}]]</span>
                        <span className="font-mono text-[10px] text-slate-500">{c.documentA.commitHash.slice(0, 7)}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 italic font-mono">
                        "{c.documentA.statement}"
                      </p>
                    </div>

                    <div
                      onClick={() => onNavigateToNote(c.documentB.id)}
                      className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/90 hover:border-amber-500/40 cursor-pointer transition-all"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-amber-300 mb-1">
                        <span>[[{c.documentB.title}]]</span>
                        <span className="font-mono text-[10px] text-slate-500">{c.documentB.commitHash.slice(0, 7)}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 italic font-mono">
                        "{c.documentB.statement}"
                      </p>
                    </div>
                  </div>

                  {c.suggestedResolution && (
                    <div className="text-xs text-slate-400 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 font-sans">
                      <span className="text-amber-400 font-semibold">Suggested Action: </span>
                      {c.suggestedResolution}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 4: Insights */}
        {activeTab === 'insights' && (
          <div className="space-y-3">
            {insights.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-xs font-mono">
                All vault documents are well-structured and interconnected.
              </div>
            ) : (
              insights.map((insight) => (
                <div
                  key={insight.id}
                  className="p-4 rounded-xl border border-slate-800/80 bg-slate-900/60 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          insight.severity === 'alert'
                            ? 'bg-amber-400 animate-pulse'
                            : insight.severity === 'warning'
                            ? 'bg-orange-400'
                            : 'bg-cyan-400'
                        }`}
                      />
                      <h4 className="text-xs font-bold text-white">{insight.title}</h4>
                    </div>
                    <p className="text-xs text-slate-300">{insight.description}</p>
                    {insight.suggestedAction && (
                      <p className="text-[11px] text-slate-400 italic">{insight.suggestedAction}</p>
                    )}
                  </div>

                  {insight.documents.length > 0 && (
                    <div className="flex items-center gap-1 shrink-0">
                      {insight.documents.map((doc) => (
                        <button
                          key={doc}
                          onClick={() => onNavigateToNote(doc)}
                          className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 hover:border-violet-500 text-[11px] font-mono text-slate-300 hover:text-violet-300 transition-all flex items-center gap-1"
                        >
                          <span>{doc.replace(/\.md$/, '')}</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 5: Connections */}
        {activeTab === 'connections' && (
          <div className="space-y-3">
            {connections.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-xs font-mono">
                No implicit connections or unlinked mentions discovered yet.
              </div>
            ) : (
              connections.map((conn, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 hover:bg-slate-800/60 transition-all flex items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <LinkIcon className="w-3.5 h-3.5 text-indigo-400" />
                      <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider font-mono">
                        {conn.connectionType.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{conn.evidence}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleGenerateProposalForConnection(conn.sourceDoc, conn.targetDoc)}
                      className="px-2.5 py-1 bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold rounded-lg shadow transition-all flex items-center gap-1"
                    >
                      <GitPullRequest className="w-3 h-3" />
                      Propose Link
                    </button>
                    <button
                      onClick={() => onNavigateToNote(conn.sourceDoc)}
                      className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 hover:border-indigo-500 text-[11px] font-mono text-slate-300 hover:text-indigo-300 transition-all"
                    >
                      {conn.sourceDoc.replace(/\.md$/, '')}
                    </button>
                    <ArrowRight className="w-3 h-3 text-slate-500" />
                    <button
                      onClick={() => onNavigateToNote(conn.targetDoc)}
                      className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 hover:border-indigo-500 text-[11px] font-mono text-slate-300 hover:text-indigo-300 transition-all"
                    >
                      {conn.targetDoc.replace(/\.md$/, '')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
