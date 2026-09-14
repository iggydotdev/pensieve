import React, { useState } from 'react';
import { useJarvis } from './JarvisContext';

export function JarvisSettingsPanel() {
  const { settings, settingsLoading, settingsError, saveSettings, refreshModels, ollamaStatus, closeSettings } = useJarvis();
  if (settingsLoading) return <p role="status" className="p-6">Loading settings…</p>;
  return <SettingsForm key={JSON.stringify(settings)} settings={settings} saveSettings={saveSettings} refreshModels={refreshModels} ollamaStatus={ollamaStatus} closeSettings={closeSettings} settingsError={settingsError}/>;
}

function SettingsForm({ settings, saveSettings, refreshModels, ollamaStatus, closeSettings, settingsError }: Pick<ReturnType<typeof useJarvis>, 'settings' | 'saveSettings' | 'refreshModels' | 'ollamaStatus' | 'closeSettings' | 'settingsError'>) {
  const [model, setModel] = useState(settings.model);
  const [instructions, setInstructions] = useState(settings.instructions);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  return <form className="jarvis-settings" onSubmit={async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await saveSettings({ model, instructions }); closeSettings(); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  }}>
    <h2>Jarvis settings</h2>
    <p>Choose how Jarvis responds. Saved for this vault on this device.</p>
    <label htmlFor="jarvis-model">Model</label>
    <select autoFocus id="jarvis-model" value={model} onChange={(event) => setModel(event.target.value)}>
      <option value="">Automatic · first available model</option>
      {model && !ollamaStatus.models.some(m => m.name === model) && <option value={model}>{model} (unavailable)</option>}
      {ollamaStatus.models.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
    </select>
    <div className="settings-connection"><span role="status">{ollamaStatus.available ? (ollamaStatus.models.length ? 'Ollama connected' : 'Ollama connected · no verified chat models') : 'Ollama offline · note capture still works'}</span>
      <button type="button" disabled={refreshing} onClick={async () => {
        setRefreshing(true); setError('');
        try { await refreshModels(); } catch (err: any) { setError(err.message); }
        finally { setRefreshing(false); }
      }}>{refreshing ? 'Checking…' : 'Refresh connection'}</button>
    </div>
    {ollamaStatus.embedding && <p role="status">Semantic search: {ollamaStatus.embedding.model} · {ollamaStatus.embedding.available ? 'available' : 'unavailable; using keywords and links'}</p>}
    <label htmlFor="jarvis-instructions">Custom instructions</label>
    <textarea id="jarvis-instructions" value={instructions} maxLength={8000} rows={6} onChange={(event) => setInstructions(event.target.value)} placeholder="For example: Keep answers concise. Ask before assuming deadlines. Use Australian English."/>
    <p>Applies to future AI replies. Your captured notes keep your exact words.</p>
    {(error || settingsError) && <p role="alert">{error || settingsError}</p>}
    <div className="settings-actions">
      <button type="button" disabled={busy} onClick={() => { setModel(''); setInstructions(''); }}>Use defaults</button>
      <button type="button" disabled={busy} onClick={closeSettings}>Cancel</button>
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
    </div>
  </form>;
}
