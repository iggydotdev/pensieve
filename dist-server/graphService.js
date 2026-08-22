"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildVaultGraph = buildVaultGraph;
const vaultService_1 = require("./vaultService");
async function buildVaultGraph() {
    const allNotes = await (0, vaultService_1.getAllVaultNotes)();
    const nodeMap = new Map();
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
    const links = [];
    const linkSet = new Set();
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
