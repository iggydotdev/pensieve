---
title: "Pensieve Architecture"
type: "note"
status: "active"
createdAt: "2026-07-29T21:05:00Z"
updatedAt: "2026-07-29T21:05:00Z"
tags: ["pensieve", "architecture", "design"]
keywords: ["express", "react", "gray-matter", "git"]
links: ["welcome.md", "task-setup-kanban.md"]
---

# System Architecture & Storage Specs

Pensieve operates directly on plain Markdown files stored inside the `vault/` root folder.

## Key Design Principles
1. **No Proprietary Database**: Git repository history acts as the immutable audit log and source of truth.
2. **Metadata via YAML Frontmatter**: Frontmatter stores fields like `type`, `status`, `tags`, `keywords`, `createdAt`, `updatedAt`, and `links`.
3. **Graph Engine**: Parsed `[[wiki-link]]` syntax creates dynamic directed graph relationships across all notes.

Refer back to [[welcome.md]] or check [[task-add-graph-filters.md]] for UI enhancement tasks!
