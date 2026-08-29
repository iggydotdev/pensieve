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
} from 'lucide-react';
import {
  knowledgeQuery,
  fetchJarvisInsights,
  fetchJarvisContradictions,
  fetchJarvisConnections,
} from '../api';
import { KnowledgeResponse, JarvisInsight, ContradictionResult } from '../types';

interface JarvisViewProps {
  onNavigateToNote: (filename: string) => void;
}

export const JarvisView: React.FC<JarvisViewProps> = ({ onNavigateToNote }) => {
  const [activeTab, setActiveTab] = useState<'retrieval' | 'contradictions' | 'insights' | 'connections'>('retrieval');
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
  const [isLoadingData, setIsLoadingData] = useState(false);

  const loadJarvisData = async () => {
    setIsLoadingData(true);
    try {
      const [insightsData, contraData, connData] = await Promise.all([
        fetchJarvisInsights().catch(() => []),
        fetchJarvisContradictions().catch(() => []),
        fetchJarvisConnections().catch(() => []),
      ]);
      setInsights(insightsData);
      setContradictions(contraData);
      setConnections(connData);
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
              <h2 className="text-xl font-bold text-white tracking-tight">Jarvis Intelligence Layer</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-950 border border-violet-700/50 text-violet-300">
                Phase 6 • Git-Native
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Knowledge retrieval, contradiction detection, and reasoning grounded in Git memory.
            </p>
          </div>
        </div>

        <button
          onClick={loadJarvisData}
          disabled={isLoadingData}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-medium rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
          Refresh Intelligence
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => setActiveTab('retrieval')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === 'retrieval'
              ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          Knowledge Retrieval & RAG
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
          Connections Discovery
          {connections.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-indigo-950 border border-indigo-500/40 text-indigo-200 font-mono">
              {connections.length}
            </span>
          )}
        </button>
      </div>

      {/* Main Content Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {/* Tab 1: Retrieval */}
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

        {/* Tab 2: Contradictions */}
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
                    <span className="text-xs font-mono text-slate-400">
                      Confidence: {(c.confidence * 100).toFixed(0)}%
                    </span>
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

        {/* Tab 3: Insights */}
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

        {/* Tab 4: Connections */}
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
