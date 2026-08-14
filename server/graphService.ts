import { getAllVaultNotes, NoteMetadata } from './vaultService';

export interface GraphNode {
  id: string;
  filename: string;
  title: string;
  type: 'note' | 'task' | 'chat' | 'diagram';
  status: string;
  tags: string[];
}

export interface GraphLink {
  source: string;
  target: string;
}

export async function buildVaultGraph(): Promise<{ nodes: GraphNode[]; links: GraphLink[] }> {
  const allNotes: NoteMetadata[] = await getAllVaultNotes();

  const nodeMap = new Map<string, GraphNode>();
  allNotes.forEach(n => {
    nodeMap.set(n.filename, {
      id: n.filename,
      filename: n.filename,
      title: n.title,
      type: n.type,
      status: n.status,
      tags: n.tags,
    });
  });

  const links: GraphLink[] = [];
  const linkSet = new Set<string>();

  allNotes.forEach(sourceNote => {
    sourceNote.links.forEach(targetLink => {
      let cleanTarget = targetLink.endsWith('.md') ? targetLink : `${targetLink}.md`;

      // If target file doesn't exist yet, we still include it as a placeholder node or linked target!
      if (!nodeMap.has(cleanTarget)) {
        nodeMap.set(cleanTarget, {
          id: cleanTarget,
          filename: cleanTarget,
          title: targetLink.replace(/\.md$/, ''),
          type: 'note',
          status: 'missing',
          tags: ['uncreated'],
        });
      }

      const linkKey = `${sourceNote.filename}->${cleanTarget}`;
      if (!linkSet.has(linkKey)) {
        linkSet.add(linkKey);
        links.push({
          source: sourceNote.filename,
          target: cleanTarget,
        });
      }
    });
  });

  return {
    nodes: Array.from(nodeMap.values()),
    links,
  };
}
