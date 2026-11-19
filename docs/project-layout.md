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

## Migration rules

1. **Stable names**: `<category>-<short-slug>-<sequence>.md` using lowercase kebab-case. Sequence numbers are zero-padded to three digits per category and never reused after deletion.
2. **Metadata block**: Every file under `docs/notes/` starts with YAML front matter containing `id`, `title`, `category`, `recorded_at`, `source`, `migrated_on`, and `collaborators`. `id` must equal the file stem.
3. **Preserve provenance**: Keep the original wording and `recorded_at` timestamp of legacy entries; record `source: NOTES.md` and the migration date.
4. **Drop artifacts**: Empty bullets, blank filler lines, and duplicated headings are not migrated.
5. **No duplication**: Durable note content lives only in `docs/notes/`; legacy `NOTES.md` serves solely as a redirect notice.
6. **Index sync**: Adding, renaming, or removing a note requires updating `docs/notes/README.md` and adding a `CHANGELOG.md` entry.
7. **Immutability**: Edit an existing note in place only to fix factual errors; otherwise append a new dated note and link to the earlier `id`.
8. **Verification**: Run `node scripts/validate-notes.mjs` and `node --test tests/validate-notes.test.mjs` before recording a change in `CHANGELOG.md`.
