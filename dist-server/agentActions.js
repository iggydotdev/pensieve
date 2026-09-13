"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseExplicitTaskCommand = parseExplicitTaskCommand;
exports.parsePensieveActions = parsePensieveActions;
exports.stripPensieveActionFences = stripPensieveActionFences;
exports.resolveProposalTarget = resolveProposalTarget;
exports.slugifyFilename = slugifyFilename;
const ACTION_FENCE = /```pensieve-action\s*\n([\s\S]*?)\n```/g;
function sanitizeTitle(raw) {
    if (typeof raw !== 'string')
        return null;
    const title = raw.replace(/\s+/g, ' ').trim();
    if (title.length < 1 || title.length > 120)
        return null;
    return title;
}
/**
 * Explicit user command only: a message that is exactly `/task <title>`.
 * Casual phrases like "add task tracking" must not match.
 */
function parseExplicitTaskCommand(userText) {
    const m = userText.trim().match(/^\/task\s+(.+)$/i);
    if (!m)
        return null;
    return sanitizeTitle(m[1]);
}
function normalizeStatus(raw) {
    return raw === 'backlog' || raw === 'in_progress' ? raw : 'todo';
}
function normalizePriority(raw) {
    return raw === 'low' || raw === 'high' || raw === 'urgent' ? raw : 'medium';
}
/**
 * Structured tool calls from the model.
 */
function parsePensieveActions(text) {
    const actions = [];
    const fence = new RegExp(ACTION_FENCE.source, ACTION_FENCE.flags);
    let match;
    while ((match = fence.exec(text)) !== null) {
        try {
            const parsed = JSON.parse(match[1]);
            if (!parsed)
                continue;
            if (parsed.action === 'create_task') {
                const title = sanitizeTitle(parsed.title);
                if (!title)
                    continue;
                actions.push({
                    action: 'create_task',
                    title,
                    status: normalizeStatus(parsed.status),
                    priority: normalizePriority(parsed.priority),
                });
            }
            else if (parsed.action === 'propose_change') {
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
        }
        catch {
            // Ignore malformed fences
        }
    }
    return actions;
}
function stripPensieveActionFences(text) {
    return text.replace(new RegExp(ACTION_FENCE.source, ACTION_FENCE.flags), '').trim();
}
function resolveProposalTarget(action, contextFilename) {
    const raw = (action.targetFilename || contextFilename || '').trim();
    if (!raw)
        return null;
    return raw.endsWith('.md') ? raw : `${raw}.md`;
}
function slugifyFilename(title) {
    const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    return slug || 'task';
}
