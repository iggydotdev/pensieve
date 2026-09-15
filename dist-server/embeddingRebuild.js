"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.embeddingRebuildStatus = embeddingRebuildStatus;
exports.startEmbeddingRebuild = startEmbeddingRebuild;
exports.withAssistantSettingsUpdate = withAssistantSettingsUpdate;
const indexerService_1 = require("./indexerService");
const jobs = new Map();
function embeddingRebuildStatus(vault) { return jobs.get(vault) || { state: 'ready' }; }
function startEmbeddingRebuild(vault) {
    if (jobs.get(vault)?.state === 'running')
        return;
    jobs.set(vault, { state: 'running' });
    (0, indexerService_1.getIndexerService)(vault).rebuildEmbeddings().then(() => jobs.set(vault, { state: 'ready' }), () => jobs.set(vault, { state: 'failed', error: 'Rebuild failed. Check Ollama and the embedding model, then retry.' }));
}
const updates = new Map();
async function withAssistantSettingsUpdate(vault, work) {
    const pending = (updates.get(vault) || Promise.resolve()).catch(() => { }).then(work);
    updates.set(vault, pending);
    try {
        return await pending;
    }
    finally {
        if (updates.get(vault) === pending)
            updates.delete(vault);
    }
}
