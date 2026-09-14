import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownView } from '../src/components/MarkdownView';
import { parseNoteCapture } from '../src/jarvis/capture';

describe('Jarvis capture', () => {
  it.each(['Hey Jarvis, take a note: Keep my exact words.', 'take a note Keep my exact words.', '/note Keep my exact words.'])('captures explicit requests: %s', (text) => {
    expect(parseNoteCapture(text)?.content).toBe('Keep my exact words.');
  });
  it.each(['Can you take a note?', 'Find my notes about PostgreSQL', 'Change the architecture note', 'Take a note:'])('does not create notes for %s', (text) => {
    expect(parseNoteCapture(text)).toBeNull();
  });
});
describe('Markdown reading', () => {
  const render = (text: string) => renderToStaticMarkup(createElement(MarkdownView, {text, onNavigate: () => {}}));
  it('keeps inline code inside sentences and fenced code in one block', () => {
    const html = render('Use `type` and `status`.\n\n```js\nconst x = 1;\n```');
    expect(html).toContain('<p>Use <code>type</code> and <code>status</code>.</p>');
    expect(html.match(/<pre>/g)).toHaveLength(1);
  });
  it('makes wiki-links navigable without rewriting code examples', () => {
    const html = render('See [[architecture|Architecture]]. Example: `[[literal]]`');
    expect(html).toContain('class="wiki-link">Architecture</button>');
    expect(html).toContain('<code>[[literal]]</code>');
    expect(html).not.toContain('wikilink:');
  });
  it('does not allow unsafe external link protocols', () => {
    expect(render('[bad](javascript:alert%281%29)')).not.toContain('href="javascript:');
  });
});
