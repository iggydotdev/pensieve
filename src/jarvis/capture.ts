/** Explicit capture only; questions and modification requests stay with the assistant. */
export function parseNoteCapture(text: string, assistantName = 'Jarvis'): { title: string; content: string } | null {
  let input = text.trim();
  outer: for (const name of new Set([assistantName, 'Jarvis'])) {
    for (const prefix of [name, 'hey ' + name]) {
      if (input.toLowerCase().startsWith(prefix.toLowerCase())) {
        const rest = input.slice(prefix.length);
        if (/^[,!:]?\s+/.test(rest)) { input = rest.replace(/^[,!:]?\s+/, ''); break outer; }
      }
    }
  }
  const match = input.match(/^(?:\/note\s+|(?:take|save|make)\s+a\s+note\s*[:,-]?\s+)([\s\S]+)$/i);
  if (!match) return null;
  const content = match[1].trim();
  if (!content) return null;
  const firstLine = content.split(/\n/)[0].replace(/^#+\s*/, '');
  return { title: firstLine.length > 64 ? firstLine.slice(0, 61) + '…' : firstLine, content };
}
