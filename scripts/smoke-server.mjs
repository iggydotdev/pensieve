import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const project = fileURLToPath(new URL('../', import.meta.url));
const fixture = await mkdtemp(path.join(tmpdir(), 'pensieve-startup-'));
let child;
async function start() {
  child = fork(path.join(project, 'dist-server/server.js'), [], {
    cwd: fixture,
    execPath: process.env.PENSIEVE_SMOKE_EXEC_PATH || process.execPath,
    env: { ...process.env, PORT: '0', PENSIEVE_VAULT_DIR: '', PENSIEVE_STATE_DIR: path.join(fixture, 'state'),
      PENSIEVE_STATIC_DIR: path.join(project, 'dist'), OLLAMA_URL: 'http://127.0.0.1:1',
      GIT_AUTHOR_NAME: 'Smoke Test', GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
      GIT_COMMITTER_NAME: 'Smoke Test', GIT_COMMITTER_EMAIL: 'smoke@example.invalid' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Startup timeout: ' + output)), 15000);
    child.once('error', (err) => { clearTimeout(timer); reject(err); });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Exited ' + code + ': ' + output)); });
    child.on('message', (msg) => {
      if (msg.type === 'ready') { clearTimeout(timer); resolve('http://127.0.0.1:' + msg.port); }
    });
  });
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}
let base;
async function api(route, method = 'GET', body, expected = 200) {
  const response = await fetch(base + '/api/' + route, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}
try {
  base = await start();
  assert.equal((await api('health')).ready, true);
  const html = await (await fetch(base)).text();
  assert.match(html, /<div id="root"><\/div>/);
  const asset = html.match(/src="([^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await fetch(new URL(asset, base))).status, 200);
  const initial = await api('vaults');
  const settingsDefaults = { name: 'Jarvis', provider: 'ollama', embeddingModel: 'nomic-embed-text', credentials: { openai: false, anthropic: false, copilot: false } };
  const preferences = { ...settingsDefaults, model: 'local-model', instructions: 'Keep replies concise.' };
  assert.deepEqual(await api('agent/settings'), { ...settingsDefaults, model: '', instructions: '' });
  await api('agent/settings', 'PUT', preferences);
  assert.deepEqual(await api('agent/settings'), preferences);
  await api('agent/settings', 'PUT', { model: null, instructions: '' }, 400);
  await api('vault/task.md', 'PUT', { type: 'task', title: 'Task', content: 'Keep this body', status: 'todo' }, 201);
  await api('vault/task.md', 'PUT', { content: 'Overwrite' }, 409);
  await api('vault/task.md/status', 'PATCH', { status: 'done' });
  assert.equal((await api('vault/task.md')).content.trim(), 'Keep this body');
  const proposal = (await api('jarvis/proposals', 'POST', {
    title: 'Change', reason: 'Smoke', actionType: 'modify_document', targetFilename: 'task.md', proposedContent: 'Proposal',
  })).proposal;
  const saveBase = (await api('vault/task.md')).raw;
  await api('vault/task.md', 'POST', { content: 'Missing revision' }, 428);
  await api('vault/task.md', 'POST', { content: 'Newer work', expectedRaw: saveBase });
  await api('vault/task.md', 'POST', { content: 'Stale work', expectedRaw: saveBase }, 409);
  assert.match((await api('vault/task.md')).content, /Newer work/);
  await api('jarvis/proposals/' + proposal.id + '/accept', 'POST', {}, 409);
  assert.equal((await api('vault/task.md')).content.trim(), 'Newer work');
  await api('index/full', 'POST', {});
  const other = (await api('vaults', 'POST', { name: 'Second', path: path.join(fixture, 'other') })).vault;
  assert.deepEqual(await api('agent/settings'), { ...settingsDefaults, model: '', instructions: '' });
  await api('vault/b.md', 'PUT', { title: 'Beta', content: 'Beta' }, 201);
  await api('index/full', 'POST', {});
  assert.deepEqual((await api('documents')).map((d) => d.id), ['b.md']);
  assert.deepEqual(await api('jarvis/proposals'), []);
  await api('vaults/switch', 'POST', { id: initial.activeId });
  assert.deepEqual((await api('documents')).map((d) => d.id), ['task.md']);
  assert.equal((await api('jarvis/proposals'))[0].id, proposal.id);
  await api('vaults/switch', 'POST', { id: other.id });
  await stop();
  base = await start();
  assert.equal((await api('vaults')).activeId, other.id);
  assert.deepEqual((await api('documents')).map((d) => d.id), ['b.md']);
  assert.equal((await api('vault/b.md')).title, 'Beta');
  await api('vaults/switch', 'POST', { id: initial.activeId });
  assert.deepEqual(await api('agent/settings'), preferences);
  console.log('Production smoke passed: startup, static assets, API, task preservation, exclusive create, stale proposals, vault switching, settings persistence, restart.');
} finally {
  await stop();
  await rm(fixture, { recursive: true, force: true });
}
