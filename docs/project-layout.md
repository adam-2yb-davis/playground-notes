# Project Layout

Baseline audit date: 2026-11-24.

## Directory structure

```text
.
├── NOTES.md                 # Deprecated entry point; points to docs/notes/
├── README.md                # Usage, layout, and migration rules
├── CHANGELOG.md             # Chronological, dated change log
├── scripts/
│   └── validate-notes.mjs   # Checks naming, metadata, IDs, and index coverage
├── tests/
│   └── validate-notes.test.mjs
└── docs/
    ├── project-layout.md    # This document: audit, classification, layout
    └── notes/
        ├── README.md        # Notes index and metadata contract
        ├── activity-update-001.md
        └── collaboration-001.md
```

## Baseline audit

| Source file | Items found | Classification | Action |
| --- | --- | --- | --- |
| `NOTES.md` | `Update notes #1 (2026-12-21T22:22:22)` | `activity` | Migrated to `docs/notes/activity-update-001.md` |
| `NOTES.md` | `Collaborative note #1 with @noblecactus3623 (2026-12-21T22:23:02)` | `collaboration` | Migrated to `docs/notes/collaboration-001.md` |
| `NOTES.md` | Two bare `- ` lines | formatting artifact | Dropped (no content) |
| `README.md` | Project title and one-line description | durable project overview | Kept and expanded in place |

No code, configuration, or test files existed in the baseline repository, so no implementation tests were applicable for this milestone.

## Classification rules

Each durable note is assigned exactly one category:

| Category | Use for |
| --- | --- |
| `activity` | Personal updates, progress logs, session summaries. |
| `collaboration` | Notes involving external or team handles (`@user`). |
| `decision` | Architecture or process decisions and their rationale. |
| `reference` | External links, commands, snippets worth keeping. |

