/** Explicit capture only; questions and modification requests stay with the assistant. */
export function parseNoteCapture(text: string): { title: string; content: string } | null {
  const match = text.trim().match(/^(?:(?:hey\s+)?jarvis[,!:]?\s+)?(?:\/note\s+|(?:take|save|make)\s+a\s+note\s*[:,-]?\s+)([\s\S]+)$/i);
  if (!match) return null;
  const content = match[1].trim();
  if (!content) return null;
  const firstLine = content.split(/\n/)[0].replace(/^#+\s*/, '');
  return { title: firstLine.length > 64 ? firstLine.slice(0, 61) + '…' : firstLine, content };
}
