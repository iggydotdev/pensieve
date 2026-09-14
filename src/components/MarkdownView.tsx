import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Transform text nodes only, leaving inline and fenced code untouched.
export function remarkWikiLinks() {
  return (tree: any) => {
    function walk(node: any) {
      if (!node.children || ['link', 'code', 'inlineCode'].includes(node.type)) return;
      node.children = node.children.flatMap((child: any) => {
        if (child.type !== 'text') { walk(child); return [child]; }
        const pieces: any[] = [];
        const pattern = /\[\[([^\]]+)\]\]/g;
        let cursor = 0, match;
        while ((match = pattern.exec(child.value))) {
          if (match.index > cursor) pieces.push({ type: 'text', value: child.value.slice(cursor, match.index) });
          const [target, alias] = match[1].split('|');
          const file = target.split('#')[0].trim();
          if (!file) { pieces.push({ type: 'text', value: match[0] }); }
          else pieces.push({ type: 'link', url: '#vault/' + encodeURIComponent(file.endsWith('.md') ? file : file + '.md'), children: [{ type: 'text', value: alias || target }] });
          cursor = match.index + match[0].length;
        }
        pieces.push({ type: 'text', value: child.value.slice(cursor) });
        return pieces;
      });
    }
    walk(tree);
  };
}
export function MarkdownView({ text, onNavigate }: { text: string; onNavigate: (file: string) => void }) {
  return <div className="prose note-prose"><ReactMarkdown remarkPlugins={[remarkGfm, remarkWikiLinks]}
    components={{
      a: ({ href, children }) => href?.startsWith('#vault/')
        ? <button className="wiki-link" onClick={() => onNavigate(decodeURIComponent(href.slice(7)))}>{children}</button>
        : <a href={href} target="_blank" rel="noreferrer">{children}</a>,
      pre: ({ children }) => <pre>{children}</pre>,
      code: ({ children, className }) => <code className={className}>{children}</code>,
    }}>{text}</ReactMarkdown></div>;
}
