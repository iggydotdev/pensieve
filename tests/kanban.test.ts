import { describe, expect, it } from 'vitest';

function kanbanTasks<T extends { type: string; status?: string }>(notes: T[]): T[] {
  return notes.filter((n) => n.type === 'task');
}

describe('kanban filter', () => {
  it('includes only type=task, not notes that happen to have a task status', () => {
    const notes = [
      { type: 'task', status: 'todo', title: 'Real task' },
      { type: 'note', status: 'todo', title: 'Note with todo status' },
      { type: 'note', status: 'done', title: 'Archived note' },
      { type: 'diagram', status: 'in_progress', title: 'Board' },
    ];
    expect(kanbanTasks(notes).map((n) => n.title)).toEqual(['Real task']);
  });
});
