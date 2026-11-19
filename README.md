# playground-notes

Personal developer notes and sandbox.

Durable notes are organized under [docs/notes/](docs/notes/README.md) with stable filenames and a metadata block. The legacy [NOTES.md](NOTES.md) is deprecated and no longer holds note content.

## Directory layout

```text
.
├── NOTES.md                 # Deprecated redirect notice
├── README.md                # This file
├── CHANGELOG.md             # Dated change history
├── scripts/
│   └── validate-notes.mjs   # Metadata, naming, and index validator
├── tests/
│   └── validate-notes.test.mjs
└── docs/
    ├── project-layout.md    # Baseline audit, classification, and migration rules
    └── notes/
        ├── README.md        # Notes index and metadata contract
        ├── activity-update-001.md
        └── collaboration-001.md
```

## Writing a note

1. Pick a category: `activity`, `collaboration`, `decision`, or `reference`.
2. Name the file `<category>-<short-slug>-<sequence>.md` (lowercase kebab-case, three-digit sequence, never reuse a sequence).
3. Start the file with the required YAML front matter:

```yaml
---
id: activity-update-002
title: Short descriptive title
category: activity
recorded_at: 2026-11-24T14:50:30
source: manual
migrated_on: 2026-11-24
collaborators: none
---
```

`id` must match the file stem. For manually authored notes, set `migrated_on` to the creation date. See [docs/notes/README.md](docs/notes/README.md) for the full field reference and current index.

## Migrating legacy notes

Baseline entries in `NOTES.md` were split into categorized files under `docs/notes/` on 2026-11-24. The full audit, classification table, and migration rules live in [docs/project-layout.md](docs/project-layout.md). Summary of the rules:

- Preserve original wording and `recorded_at` timestamps; record `source` and `migrated_on`.
- Drop empty bullets and blank filler artifacts rather than migrating them.
- Avoid duplicating durable content in `NOTES.md`.
- Update `docs/notes/README.md` and `CHANGELOG.md` whenever notes are added, renamed, or removed.

## Validation

Run the validator to check filenames, front matter, metadata values, duplicate IDs, and index coverage:

```sh
node scripts/validate-notes.mjs
```

Run the unit tests:

```sh
node --test tests/validate-notes.test.mjs
```

Both commands exit non-zero on any violation.

## Change history

See [CHANGELOG.md](CHANGELOG.md).
