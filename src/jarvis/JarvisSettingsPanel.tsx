import React, { useEffect, useState } from 'react';
import { useJarvis } from './JarvisContext';
import { ChatProvider, discoverProviderModels, embeddingRebuild } from '../api';

export function JarvisSettingsPanel() {
  const ctx = useJarvis();
  if (ctx.settingsLoading) return <p role="status" className="p-6">Loading settings…</p>;
  return <SettingsForm key={JSON.stringify(ctx.settings)} {...ctx}/>;
}
function SettingsForm({ settings, saveSettings, refreshModels, ollamaStatus, closeSettings, settingsError }: Pick<ReturnType<typeof useJarvis>, 'settings' | 'saveSettings' | 'refreshModels' | 'ollamaStatus' | 'closeSettings' | 'settingsError'>) {
  const [name, setName] = useState(settings.name || 'Jarvis');
  const [provider, setProvider] = useState<ChatProvider>(settings.provider || 'ollama');
  const [model, setModel] = useState(settings.model);
  const [embeddingModel, setEmbeddingModel] = useState(settings.embeddingModel || 'nomic-embed-text');
  const [instructions, setInstructions] = useState(settings.instructions);
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [job, setJob] = useState<{ state: string; error?: string }>({ state: 'checking' });
  const changedEmbedding = embeddingModel !== (settings.embeddingModel || 'nomic-embed-text');
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try { const result = await embeddingRebuild(); if (!cancelled) setJob(result); }
      catch { if (!cancelled) setJob({ state: 'unknown' }); }
      if (!cancelled) timer = setTimeout(check, 3000);
    };
    void check();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);
  const modelOptions = provider === 'ollama' ? ollamaStatus.models.map(m => ({ id: m.name, name: m.name })) : models;
  return <form className="jarvis-settings" onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await saveSettings({ name, provider, model, embeddingModel, instructions,
        ...(provider !== 'ollama' ? { apiKey: apiKey || undefined, clearKey } : {}),
        rebuildEmbeddings: changedEmbedding });
      closeSettings();
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }}>
    <h2>Assistant settings</h2>
    <p>Saved for this vault on this device.</p>
    <label htmlFor="assistant-name">Assistant name</label>
    <input autoFocus id="assistant-name" value={name} maxLength={40} required onChange={e => setName(e.target.value)}/>
    <label htmlFor="chat-provider">Chat provider</label>
    <select id="chat-provider" value={provider} disabled={refreshing} onChange={e => {
      const next = e.target.value as ChatProvider;
      setProvider(next); setModel(next === settings.provider ? settings.model : '');
      setApiKey(''); setClearKey(false); setModels([]); setError('');
    }}>
      <option value="ollama">Ollama · local</option><option value="copilot">GitHub Copilot</option>
      <option value="openai">OpenAI API</option><option value="anthropic">Anthropic API</option>
    </select>
    {provider !== 'ollama' && <>
      <p>Your prompts, conversation history, and retrieved note excerpts will be sent to {provider === 'copilot' ? 'GitHub Copilot' : provider === 'openai' ? 'OpenAI' : 'Anthropic'}. Embeddings remain local through Ollama.</p>
      <label htmlFor="provider-key">{provider === 'copilot' ? 'GitHub token with Copilot access' : 'API key'}</label>
      <input id="provider-key" type="password" autoComplete="new-password" value={apiKey} onChange={e => { setApiKey(e.target.value); setClearKey(false); }} placeholder={settings.credentials?.[provider] ? 'Credential configured · leave blank to keep' : 'Enter credential or configure it on the server'}/>
      <p>Saved credentials stay on the backend in a restricted local file, not in browser storage. They are not encrypted on disk.</p>
      {provider === 'copilot' && <p>Use a GitHub token with Copilot Requests permission and an account with Copilot access. Copilot has no direct file or shell tools in Pensieve.</p>}
      {settings.credentials?.[provider] && <label><input type="checkbox" checked={clearKey} onChange={e => setClearKey(e.target.checked)}/> Remove saved credential (server environment credentials still apply)</label>}
    </>}
    <label htmlFor="jarvis-model">Chat model</label>
    {provider === 'ollama' ? <select id="jarvis-model" value={model} onChange={e => setModel(e.target.value)}>
      <option value="">Automatic · first available chat model</option>
      {model && !modelOptions.some(m => m.id === model) && <option value={model}>{model} (unavailable)</option>}
      {modelOptions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
    </select> : <><input id="jarvis-model" list="provider-models" value={model} required onChange={e => setModel(e.target.value)} placeholder="Load models or enter an exact model ID"/>
      <datalist id="provider-models">{models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist></>}
    <div className="settings-connection">
      <span role="status">{provider === 'ollama' ? (ollamaStatus.available ? 'Ollama connected' : 'Ollama offline · note capture still works') : 'Provider usage limits and billing apply'}</span>
      <button type="button" disabled={refreshing || busy} onClick={async () => {
        setRefreshing(true); setError('');
        try { if (provider === 'ollama') await refreshModels(); else setModels(await discoverProviderModels(provider, apiKey || undefined)); }
        catch (err: any) { setError(err.message); }
        finally { setRefreshing(false); }
      }}>{refreshing ? 'Checking…' : provider === 'ollama' ? 'Refresh connection' : 'Check connection & load models'}</button>
    </div>
    <label htmlFor="assistant-instructions">Custom instructions</label>
    <textarea id="assistant-instructions" value={instructions} maxLength={8000} rows={4} onChange={e => setInstructions(e.target.value)} placeholder="Keep answers concise. Use Australian English."/>
    <details><summary>Semantic search · advanced</summary>
      <label htmlFor="embedding-model">Ollama embedding model</label>
      <select id="embedding-model" value={embeddingModel} disabled={job.state === 'running'} onChange={e => setEmbeddingModel(e.target.value)}>
        {!(ollamaStatus.embeddingModels || []).some(m => m.name === embeddingModel) && <option value={embeddingModel}>{embeddingModel}</option>}
        {(ollamaStatus.embeddingModels || []).map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
      </select>
      <p>Changing this model rebuilds the search vectors. Keywords and links remain available.</p>
      <p role="status">{job.state === 'running' ? 'Rebuilding embeddings…' : job.error || (ollamaStatus.embedding?.available ? 'Embedding model available' : 'Embedding availability not confirmed')}</p>
      <button type="button" disabled={job.state === 'running' || busy} onClick={async () => {
        try { await refreshModels(); setJob(await embeddingRebuild(true)); } catch (err: any) { setError(err.message); }
      }}>Refresh & rebuild current model</button>
      <button type="button" disabled={busy || refreshing} onClick={() => refreshModels().catch((err: any) => setError(err.message))}>Refresh embedding models</button>
    </details>
    {(error || settingsError) && <p role="alert">{error || settingsError}</p>}
    <div className="settings-actions">
      <button type="button" disabled={busy} onClick={() => { setName('Jarvis'); setProvider('ollama'); setModel(''); setInstructions(''); setApiKey(''); setClearKey(false); }}>Reset assistant</button>
      <button type="button" disabled={busy} onClick={closeSettings}>Cancel</button>
      <button type="submit" disabled={busy || refreshing || !name.trim()}>{busy ? 'Saving…' : changedEmbedding ? 'Save & rebuild embeddings' : 'Save settings'}</button>
    </div>
  </form>;
}
