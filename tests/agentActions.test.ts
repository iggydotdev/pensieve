import { describe, expect, it } from 'vitest';
import {
  parseExplicitTaskCommand,
  parsePensieveActions,
  stripPensieveActionFences,
  slugifyFilename,
} from '../server/agentActions';

describe('parseExplicitTaskCommand', () => {
  it('creates a task only from a /task command', () => {
    expect(parseExplicitTaskCommand('/task Ship the graph filters')).toBe('Ship the graph filters');
    expect(parseExplicitTaskCommand('/TASK   Review PRs')).toBe('Review PRs');
  });

  it('does not treat casual language as task creation', () => {
    expect(parseExplicitTaskCommand('please add task tracking to the roadmap notes')).toBeNull();
    expect(parseExplicitTaskCommand('create task tracking to the roadmap notes')).toBeNull();
    expect(parseExplicitTaskCommand('add task for later')).toBeNull();
    expect(parseExplicitTaskCommand('we should create task lists in the vault')).toBeNull();
    expect(parseExplicitTaskCommand('/task')).toBeNull();
  });
});

describe('parsePensieveActions', () => {
  it('reads a structured create_task fence from the model', () => {
    const text = [
      'Sure, I will add that.',
      '```pensieve-action',
      '{"action":"create_task","title":"Write README","status":"todo","priority":"high"}',
      '```',
    ].join('\n');

    expect(parsePensieveActions(text)).toEqual([
      {
        action: 'create_task',
        title: 'Write README',
        status: 'todo',
        priority: 'high',
      },
    ]);
  });

  it('ignores free-text mentions of creating tasks', () => {
    expect(parsePensieveActions('please add task tracking to the roadmap notes')).toEqual([]);
    expect(parsePensieveActions('I will create task files next.')).toEqual([]);
    expect(parsePensieveActions('```json\n{"action":"create_task","title":"Nope"}\n```')).toEqual([]);
  });

  it('strips action fences from the visible reply', () => {
    const text = 'Done.\n```pensieve-action\n{"action":"create_task","title":"X"}\n```\n';
    expect(stripPensieveActionFences(text)).toBe('Done.');
  });
});

describe('slugifyFilename', () => {
  it('builds a safe slug', () => {
    expect(slugifyFilename('Ship the Graph Filters!')).toBe('ship-the-graph-filters');
  });
});
