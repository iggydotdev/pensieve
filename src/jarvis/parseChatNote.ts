import { ChatMessage } from '../types';

export function parseChatMessages(content: string): ChatMessage[] {
  const jsonBlockMatch = content.match(/```json\s*\n([\s\S]*?)\n```/);
  if (jsonBlockMatch?.[1]) {
    try {
      const parsed = JSON.parse(jsonBlockMatch[1]);
      if (Array.isArray(parsed) && parsed.every((m: any) => m && m.role && typeof m.content === 'string')) {
        return parsed;
      }
    } catch {
      // Fall through to heading parse
    }
  }

  const parsedMsgs: ChatMessage[] = [];
  const lines = content.split('\n');
  let currentRole: 'user' | 'assistant' | null = null;
  let currentText = '';

  const flush = () => {
    if (currentRole && currentText.trim()) {
      parsedMsgs.push({ role: currentRole, content: currentText.trim() });
    }
  };

  lines.forEach((line) => {
    if (line.startsWith('### 👤 User')) {
      flush();
      currentRole = 'user';
      currentText = '';
    } else if (line.startsWith('### 🧠 Jarvis') || line.startsWith('### 🧠 Pensieve Agent')) {
      flush();
      currentRole = 'assistant';
      currentText = '';
    } else if (currentRole) {
      currentText += line + '\n';
    }
  });
  flush();
  return parsedMsgs;
}
