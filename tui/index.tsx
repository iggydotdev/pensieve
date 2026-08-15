import React, { useState, useEffect } from 'react';
import { render, Text, Box, useInput, useApp } from 'ink';
import TextInput from 'ink-text-input';
import { getAllVaultNotes, getVaultNote, saveVaultNote } from '../server/vaultService';
import { getGitStatus, getGitLog, gitManualCheckpoint } from '../server/gitService';
import { sendOllamaChatMessage } from '../server/agentService';
import { NoteMetadata, NoteFile } from '../src/types';
import { spawn } from 'child_process';
import path from 'path';

type ViewMode = 'vault' | 'kanban' | 'agent' | 'git';

const TuiApp = () => {
  const { exit } = useApp();
  const [activeView, setActiveView] = useState<ViewMode>('vault');
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [openNote, setOpenNote] = useState<NoteFile | null>(null);

  // Git state
  const [gitStatus, setGitStatus] = useState<any>(null);
  const [gitLogs, setGitLogs] = useState<any[]>([]);

  // Agent Chat state
  const [chatMessages, setChatMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [agentInput, setAgentInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isPromptFocused, setIsPromptFocused] = useState(true);
  const [ollamaModel, setOllamaModel] = useState('gemma4:latest');
  const [statusMsg, setStatusMsg] = useState('');

  const reloadVault = async () => {
    try {
      const vaultList = await getAllVaultNotes();
      setNotes(vaultList);
      const status = await getGitStatus();
      setGitStatus(status);
      const logs = await getGitLog(10);
      setGitLogs(logs);

      if (!selectedFilename && vaultList.length > 0) {
        setSelectedFilename(vaultList[0].filename);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    reloadVault();
  }, []);

  useEffect(() => {
    if (!selectedFilename) return;
    getVaultNote(selectedFilename).then((data) => setOpenNote(data));
  }, [selectedFilename]);

  // Global Keyboard Shortcuts (active when prompt isn't capturing or Esc is pressed)
  useInput((input, key) => {
    if (key.escape) {
      if (activeView === 'agent' && isPromptFocused) {
        setIsPromptFocused(false);
      } else {
        setActiveView('vault');
      }
      return;
    }

    if (key.tab) {
      const views: ViewMode[] = ['vault', 'kanban', 'agent', 'git'];
      const nextIdx = (views.indexOf(activeView) + 1) % views.length;
      setActiveView(views[nextIdx]);
      if (views[nextIdx] === 'agent') setIsPromptFocused(true);
      return;
    }

    // Only process global hotkeys if prompt is NOT active or unfocused
    if (activeView !== 'agent' || !isPromptFocused) {
      if (input === 'q') exit();
      if (input === 'v') setActiveView('vault');
      if (input === 'k') setActiveView('kanban');
      if (input === 'a') {
        setActiveView('agent');
        setIsPromptFocused(true);
      }
      if (input === 'g') setActiveView('git');
      if (input === 'c') {
        gitManualCheckpoint('TUI Checkpoint').then((res) => {
          setStatusMsg(`Checkpoint saved: ${res.message}`);
          reloadVault();
          setTimeout(() => setStatusMsg(''), 3000);
        });
      }
      if (input === 'e' && selectedFilename && activeView === 'vault') {
        const editor = process.env.EDITOR || 'vim';
        const filePath = path.resolve(process.cwd(), 'vault', selectedFilename);
        const child = spawn(editor, [filePath], { stdio: 'inherit' });
        child.on('exit', () => {
          reloadVault();
        });
      }
    }
  });

  const handleSendAgentPrompt = async () => {
    if (!agentInput.trim() || isThinking) return;
    const userText = agentInput.trim();
    setAgentInput('');
    setIsThinking(true);

    const updatedMsgs = [...chatMessages, { role: 'user', content: userText }];
    setChatMessages(updatedMsgs);

    try {
      const res = await sendOllamaChatMessage({
        model: ollamaModel,
        messages: updatedMsgs as any,
      });

      if (res.success && res.message) {
        setChatMessages([...updatedMsgs, { role: 'assistant', content: res.message.content }]);
        reloadVault();
      } else {
        setChatMessages([...updatedMsgs, { role: 'assistant', content: `Error: ${res.error}` }]);
      }
    } catch (err: any) {
      setChatMessages([...updatedMsgs, { role: 'assistant', content: `Error: ${err.message}` }]);
    } finally {
      setIsThinking(false);
    }
  };

  const tasks = notes.filter((n) => n.type === 'task');

  return (
    <Box flexDirection="column" padding={1} width={100}>
      {/* Header */}
      <Box borderStyle="round" borderColor="magenta" paddingX={2} justifyContent="space-between">
        <Text color="magenta" bold>
          🧠 PENSIEVE TUI — Git Vault & Ollama Terminal Engine
        </Text>
        <Text color="cyan">
          Git: {gitStatus?.currentBranch || 'master'} ({gitStatus?.not_added?.length || 0} modified)
        </Text>
      </Box>

      {/* Status Bar */}
      {statusMsg ? (
        <Box paddingX={1} marginY={0}>
          <Text color="green" bold>
            ✔ {statusMsg}
          </Text>
        </Box>
      ) : null}

      {/* Navigation Bar */}
      <Box marginY={1} gap={2}>
        <Text color={activeView === 'vault' ? 'black' : 'gray'} backgroundColor={activeView === 'vault' ? 'cyan' : undefined} bold>
           [V] Vault Notes ({notes.filter((n) => n.type === 'note').length}) 
        </Text>
        <Text color={activeView === 'kanban' ? 'black' : 'gray'} backgroundColor={activeView === 'kanban' ? 'yellow' : undefined} bold>
           [K] Kanban Board ({tasks.length}) 
        </Text>
        <Text color={activeView === 'agent' ? 'black' : 'gray'} backgroundColor={activeView === 'agent' ? 'magenta' : undefined} bold>
           [A] Ollama Agent Chat 
        </Text>
        <Text color={activeView === 'git' ? 'black' : 'gray'} backgroundColor={activeView === 'git' ? 'green' : undefined} bold>
           [G] Git Audit Log 
        </Text>
      </Box>

      {/* View 1: Vault Explorer */}
      {activeView === 'vault' && (
        <Box borderStyle="single" borderColor="gray" minHeight={16}>
          {/* File Selector */}
          <Box width={32} flexDirection="column" borderStyle="single" borderColor="gray" padding={1}>
            <Text color="cyan" bold underline>
              Vault Files
            </Text>
            {notes.map((n) => {
              const isSel = n.filename === selectedFilename;
              return (
                <Text key={n.filename} color={isSel ? 'cyan' : 'white'} bold={isSel}>
                  {isSel ? '> ' : '  '}
                  {n.filename} ({n.type})
                </Text>
              );
            })}
          </Box>

          {/* Note Details */}
          <Box flexGrow={1} flexDirection="column" padding={1}>
            {openNote ? (
              <>
                <Text color="yellow" bold>
                  {openNote.title} ({openNote.filename})
                </Text>
                <Text color="gray">
                  Type: {openNote.type} | Status: {openNote.status} | Tags: {openNote.tags.join(', ')}
                </Text>
                <Text color="gray">
                  Links: {openNote.links.join(', ')} | Backlinks: {openNote.backlinks.map((b) => b.title).join(', ')}
                </Text>
                <Box borderStyle="single" borderColor="gray" marginTop={1} padding={1} flexDirection="column">
                  <Text>{openNote.content.slice(0, 500)}...</Text>
                </Box>
                <Text color="gray" italic marginTop={1}>
                  Press 'e' to edit in external editor ({process.env.EDITOR || 'vim'})
                </Text>
              </>
            ) : (
              <Text color="gray">Select a file to inspect</Text>
            )}
          </Box>
        </Box>
      )}

      {/* View 2: Kanban Board */}
      {activeView === 'kanban' && (
        <Box borderStyle="single" borderColor="yellow" flexDirection="column" padding={1} minHeight={16}>
          <Text color="yellow" bold>
            Terminal Kanban Task Board
          </Text>
          <Box marginTop={1} gap={2}>
            {['backlog', 'todo', 'in_progress', 'done'].map((col) => {
              const colTasks = tasks.filter((t) => (t.status || 'todo') === col);
              return (
                <Box key={col} width={22} flexDirection="column" borderStyle="single" borderColor="gray" padding={1}>
                  <Text color="cyan" bold underline>
                    {col.toUpperCase()} ({colTasks.length})
                  </Text>
                  {colTasks.map((t) => (
                    <Box key={t.filename} marginY={0.5} flexDirection="column">
                      <Text color="white" bold>
                        • {t.title}
                      </Text>
                      <Text color="gray">[{t.priority || 'med'}]</Text>
                    </Box>
                  ))}
                </Box>
              );
            })}
          </Box>
        </Box>
      )}

      {/* View 3: Agent Chat */}
      {activeView === 'agent' && (
        <Box borderStyle="single" borderColor="magenta" flexDirection="column" padding={1} minHeight={16}>
          <Box justifyContent="space-between">
            <Text color="magenta" bold>
              Ollama Terminal Agent ({ollamaModel})
            </Text>
            <Text color={isPromptFocused ? 'green' : 'gray'}>
              {isPromptFocused ? '● Prompt Active (Esc/Tab to switch tab)' : '○ Prompt Unfocused (v/k/a/g hotkeys enabled)'}
            </Text>
          </Box>
          <Box flexDirection="column" marginY={1} flexGrow={1}>
            {chatMessages.length === 0 ? (
              <Text color="gray">Type a prompt below to query local Ollama model with vault memory context...</Text>
            ) : (
              chatMessages.map((m, i) => (
                <Box key={i} marginY={0.5}>
                  <Text color={m.role === 'user' ? 'cyan' : 'magenta'} bold>
                    {m.role === 'user' ? '👤 User: ' : '🧠 Agent: '}
                  </Text>
                  <Text color="white">{m.content}</Text>
                </Box>
              ))
            )}
            {isThinking && (
              <Text color="magenta" bold>
                Thinking & querying Ollama...
              </Text>
            )}
          </Box>

          <Box marginTop={1} borderStyle="single" borderColor={isPromptFocused ? 'magenta' : 'gray'} paddingX={1}>
            <Text color="cyan">Prompt: </Text>
            {isPromptFocused ? (
              <TextInput value={agentInput} onChange={setAgentInput} onSubmit={handleSendAgentPrompt} />
            ) : (
              <Text color="gray">{agentInput || 'Press [a] or click to focus prompt...'}</Text>
            )}
          </Box>
        </Box>
      )}

      {/* View 4: Git Audit Log */}
      {activeView === 'git' && (
        <Box borderStyle="single" borderColor="green" flexDirection="column" padding={1} minHeight={16}>
          <Text color="green" bold>
            Git Audit History Log
          </Text>
          <Box flexDirection="column" marginY={1}>
            {gitLogs.map((log) => (
              <Box key={log.hash} marginY={0.5} gap={2}>
                <Text color="yellow" bold>
                  [{log.hash}]
                </Text>
                <Text color="white">{log.message}</Text>
                <Text color="gray">({new Date(log.date).toLocaleTimeString()})</Text>
              </Box>
            ))}
          </Box>
        </Box>
      )}

      {/* Keybindings Footer */}
      <Box borderStyle="single" borderColor="gray" paddingX={1} justifyContent="space-between" marginTop={1}>
        <Text color="gray">
          [Tab] Next Tab | [Esc] Unfocus Prompt | [v] Vault | [k] Kanban | [a] Agent | [g] Git | [c] Checkpoint | [q] Quit
        </Text>
      </Box>
    </Box>
  );
};

render(<TuiApp />);
