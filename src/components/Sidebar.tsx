import { FileText, Trello, Network, History, FolderKanban, Sparkles, Shapes, Cpu } from 'lucide-react';

export type ViewMode = 'vault' | 'kanban' | 'whiteboard' | 'graph' | 'git' | 'agent' | 'jarvis';

interface SidebarProps {
  activeView: ViewMode;
  setActiveView: (view: ViewMode) => void;
  noteCount: number;
  taskCount: number;
  chatCount: number;
  diagramCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  setActiveView,
  noteCount,
  taskCount,
  chatCount,
  diagramCount,
}) => {
  const navItems = [
    {
      id: 'vault' as ViewMode,
      label: 'Vault & Notes',
      icon: FileText,
      badge: noteCount,
      color: 'text-purple-400',
    },
    {
      id: 'jarvis' as ViewMode,
      label: 'Jarvis Intelligence',
      icon: Cpu,
      color: 'text-violet-400',
    },
    {
      id: 'kanban' as ViewMode,
      label: 'Kanban Board',
      icon: Trello,
      badge: taskCount,
      color: 'text-cyan-400',
    },
    {
      id: 'whiteboard' as ViewMode,
      label: 'Whiteboards',
      icon: Shapes,
      badge: diagramCount,
      color: 'text-violet-400',
    },
    {
      id: 'agent' as ViewMode,
      label: 'Agent Sessions',
      icon: Sparkles,
      badge: chatCount,
      color: 'text-indigo-400',
    },
    {
      id: 'graph' as ViewMode,
      label: 'Graph Network',
      icon: Network,
      color: 'text-emerald-400',
    },
    {
      id: 'git' as ViewMode,
      label: 'Git Audit Log',
      icon: History,
      color: 'text-amber-400',
    },
  ];

  return (
    <aside className="w-64 border-r border-slate-800 bg-slate-900/60 flex flex-col justify-between p-4 z-20 shrink-0">
      {/* Navigation Options */}
      <div className="space-y-6">
        <div className="px-2">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Navigation
          </p>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${isActive
                      ? 'bg-slate-800 text-white shadow-sm border border-slate-700/60 font-semibold'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${item.color}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isActive
                          ? 'bg-purple-500/20 text-purple-300'
                          : 'bg-slate-800 text-slate-400'
                        }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Flat Vault Info Card */}
        <div className="mx-2 p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <FolderKanban className="w-4 h-4 text-purple-400" />
            Flat Vault Storage
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            All markdown files live directly in <code className="text-purple-300">vault/</code>. Frontmatter differentiates notes, tasks, chats, and whiteboards.
          </p>
        </div>
      </div>

      {/* Footer Info */}
      <div className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-800/60 flex items-center justify-between">
        <span>Git Engine: Active</span>
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
      </div>
    </aside>
  );
};
