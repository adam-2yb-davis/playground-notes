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

