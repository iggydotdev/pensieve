import { MarkdownView } from '../components/MarkdownView';
export function WikiText({ text, onNavigateToNote, className }: { text: string; onNavigateToNote: (file: string) => void; className?: string }) {
  return <div className={className}><MarkdownView text={text} onNavigate={onNavigateToNote}/></div>;
}
