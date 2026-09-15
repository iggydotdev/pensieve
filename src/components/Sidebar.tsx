import { useJarvis } from '../jarvis/JarvisContext';
import { Library, Trello, Network, History, Shapes, Sparkles } from 'lucide-react';
export type ViewMode = 'home' | 'vault' | 'kanban' | 'whiteboard' | 'graph' | 'git';
interface SidebarProps {
  activeView: ViewMode; setActiveView: (view: ViewMode) => void;
  noteCount: number; taskCount: number; diagramCount: number;
}
export const Sidebar: React.FC<SidebarProps> = ({ activeView, setActiveView }) => {
  const { settings } = useJarvis();
  return (
  <nav className="workspace-nav" aria-label="Workspace">
    {([
      ['home', settings.name, Sparkles], ['vault', 'Library', Library], ['kanban', 'Tasks', Trello],
      ['whiteboard', 'Boards', Shapes], ['graph', 'Graph', Network], ['git', 'History', History],
    ] as const).map(([id, label, Icon]) => (
      <button key={id} onClick={() => setActiveView(id)} title={label}
        aria-current={activeView === id ? 'page' : undefined} className={activeView === id ? 'selected' : ''}>
        <Icon size={19} /><span>{label}</span>
      </button>
    ))}
  </nav>
);
};
