import { describe, expect, it } from 'vitest';
import { parseChatMessages } from '../src/jarvis/parseChatNote';

describe('parseChatMessages', () => {
  it('reads the json transcript fence', () => {
    const content = [
      '# Jarvis Session',
      '',
      '```json',
      '[{"role":"user","content":"Hello"},{"role":"assistant","content":"Hi"}]',
      '```',
    ].join('\n');

    expect(parseChatMessages(content)).toEqual([
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi' },
    ]);
  });

  it('falls back to heading markers', () => {
    const content = [
      '### 👤 User',
      'What is Git memory?',
      '',
      '### 🧠 Jarvis (qwen)',
      'Git is the database.',
    ].join('\n');

    expect(parseChatMessages(content)).toEqual([
      { role: 'user', content: 'What is Git memory?' },
      { role: 'assistant', content: 'Git is the database.' },
    ]);
  });
});
