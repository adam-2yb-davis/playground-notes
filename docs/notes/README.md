# Notes Index

Durable notes live in this directory as individual Markdown files with a YAML front-matter metadata block. Legacy free-form entries in `NOTES.md` have been migrated here; see [project layout](../project-layout.md) for the audit and migration rules.

## Naming convention

`<category>-<short-slug>-<sequence>.md`, for example `activity-update-001.md` and `collaboration-001.md`.

## Required metadata fields

| Field | Description |
| --- | --- |
| `id` | Stable identifier; matches the file stem. |
| `title` | Human-readable note title. |
| `category` | One of `activity`, `collaboration`, `reference`, `decision`. |
| `recorded_at` | Original ISO-8601 timestamp from the source entry. |
| `source` | Originating file (`NOTES.md` for baseline entries). |
| `migrated_on` | Date the entry was migrated into `docs/notes/` (ISO date). |
| `collaborators` | Comma-separated handles, or `none`. |

## Entries by category

### Activity

| ID | Title | Recorded at | File |
| --- | --- | --- | --- |
| `activity-update-001` | Update notes #1 | 2026-12-21T22:22:22 | [activity-update-001.md](activity-update-001.md) |

### Collaboration

| ID | Title | Recorded at | Collaborators | File |
| --- | --- | --- | --- | --- |
| `collaboration-001` | Collaborative note #1 with @noblecactus3623 | 2026-12-21T22:23:02 | @noblecactus3623 | [collaboration-001.md](collaboration-001.md) |
