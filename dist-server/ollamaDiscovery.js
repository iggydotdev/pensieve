"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchOllamaModels = fetchOllamaModels;
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
async function fetchOllamaModels() {
    try {
        const signal = AbortSignal.timeout(5000);
        const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal });
        if (!res.ok)
            throw new Error('Model discovery failed');
        const data = await res.json();
        const inspected = await Promise.all((data.models || []).map(async (model) => {
            try {
                const details = await fetch(`${OLLAMA_BASE_URL}/api/show`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: model.name }), signal,
                });
                if (!details.ok)
                    return null;
                const info = await details.json();
                return { name: model.name, size: model.size, modified_at: model.modified_at,
                    capabilities: Array.isArray(info.capabilities) ? info.capabilities : [] };
            }
            catch {
                return null;
            }
        }));
        return { available: true,
            models: inspected.filter((model) => !!model && model.capabilities.includes('completion')),
            embeddingModels: inspected.filter((model) => !!model && model.capabilities.includes('embedding')),
        };
    }
    catch {
        return { available: false, error: 'Ollama is offline or model discovery timed out.', models: [], embeddingModels: [] };
    }
}
