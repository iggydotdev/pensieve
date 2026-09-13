export interface CreateTaskAction {
  action: 'create_task';
  title: string;
  status: 'backlog' | 'todo' | 'in_progress';
  priority: 'low' | 'medium' | 'high' | 'urgent';
}

export interface ProposeChangeAction {
  action: 'propose_change';
  title?: string;
  reason?: string;
  targetFilename?: string;
  proposedContent: string;
}

export type PensieveAction = CreateTaskAction | ProposeChangeAction;

const ACTION_FENCE = /```pensieve-action\s*\n([\s\S]*?)\n```/g;

function sanitizeTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.replace(/\s+/g, ' ').trim();
  if (title.length < 1 || title.length > 120) return null;
  return title;
}

/**
 * Explicit user command only: a message that is exactly `/task <title>`.
 * Casual phrases like "add task tracking" must not match.
 */
export function parseExplicitTaskCommand(userText: string): string | null {
  const m = userText.trim().match(/^\/task\s+(.+)$/i);
  if (!m) return null;
  return sanitizeTitle(m[1]);
}

function normalizeStatus(raw: unknown): CreateTaskAction['status'] {
  return raw === 'backlog' || raw === 'in_progress' ? raw : 'todo';
}

function normalizePriority(raw: unknown): CreateTaskAction['priority'] {
  return raw === 'low' || raw === 'high' || raw === 'urgent' ? raw : 'medium';
}

/**
 * Structured tool calls from the model.
 */
export function parsePensieveActions(text: string): PensieveAction[] {
  const actions: PensieveAction[] = [];
  const fence = new RegExp(ACTION_FENCE.source, ACTION_FENCE.flags);
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (!parsed) continue;

      if (parsed.action === 'create_task') {
        const title = sanitizeTitle(parsed.title);
        if (!title) continue;
        actions.push({
          action: 'create_task',
          title,
          status: normalizeStatus(parsed.status),
          priority: normalizePriority(parsed.priority),
        });
      } else if (parsed.action === 'propose_change') {
        if (parsed.proposedContent) {
          actions.push({
            action: 'propose_change',
            title: parsed.title,
            reason: parsed.reason,
            targetFilename: parsed.targetFilename ? String(parsed.targetFilename) : undefined,
            proposedContent: String(parsed.proposedContent),
          });
        }
      }
    } catch {
      // Ignore malformed fences
    }
  }
  return actions;
}

export function stripPensieveActionFences(text: string): string {
  return text.replace(new RegExp(ACTION_FENCE.source, ACTION_FENCE.flags), '').trim();
}

export function resolveProposalTarget(action: ProposeChangeAction, contextFilename?: string): string | null {
  const raw = (action.targetFilename || contextFilename || '').trim();
  if (!raw) return null;
  return raw.endsWith('.md') ? raw : `${raw}.md`;
}

export function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'task';
}
