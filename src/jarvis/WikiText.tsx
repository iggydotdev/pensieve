import React from 'react';
import { Link2 } from 'lucide-react';

interface WikiTextProps {
  text: string;
  onNavigateToNote: (filename: string) => void;
  className?: string;
}

export const WikiText: React.FC<WikiTextProps> = ({ text, onNavigateToNote, className }) => {
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return (
    <div className={className || 'space-y-1 text-sm leading-relaxed'}>
      {parts.map((part, idx) => {
        if (part.startsWith('[[') && part.endsWith(']]')) {
          const rawTarget = part.slice(2, -2).trim();
          const targetFilename = rawTarget.endsWith('.md') ? rawTarget : `${rawTarget}.md`;
          return (
            <span
              key={idx}
              onClick={() => onNavigateToNote(targetFilename)}
              className="wikilink inline-flex items-center gap-1 mx-0.5 cursor-pointer text-violet-300 hover:text-violet-200 underline font-semibold"
              title={`Open ${targetFilename}`}
            >
              <Link2 className="w-3 h-3 inline" />
              {rawTarget}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </div>
  );
};
