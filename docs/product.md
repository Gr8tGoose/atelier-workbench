# Product and engineering decisions

## Who this serves

A person managing a small operational dataset in Excel, Sheets, or CSV who repeatedly needs to find a record, update a status, see what needs attention, and hand someone a usable interface. Typical cases include inventory, delivery requests, a production queue, and a client pipeline.

The core promise is: **a spreadsheet in, a working app out**. Every primary feature supports that journey. Standalone developer utilities and the old broad dashboard are no longer the entry point.

## A complete use case

1. Import `examples/production-tracker.csv` and review its types.
2. Create an app with table, status board, and dashboard views.
3. Update an estimate in its form; the dashboard total changes.
4. Filter Status equals Blocked and save a named view.
5. Import `examples/production-update.csv`, matching on ID. Review changes before applying. Missing rows and omitted columns remain intact.
6. Restore the pre-import checkpoint if the file was wrong.
7. Export selected fields to a standalone app. Open it separately, edit a record, reload, and verify browser persistence. The source workspace stays unchanged.

## Boundaries that matter

The workspace is the source of truth, stored in SQLite. An export is an independent snapshot, not a shared backend. This keeps delivery dependency-free and avoids pretending that a static ZIP provides authentication or team synchronization. Those would require a different deployment architecture.

Deterministic validation and import planning do not depend on a language model. This makes errors reviewable and avoids spending tokens to clean a number or match an ID. AI is not placed in the critical path just to add an AI label.

## Data integrity

All workspace saves carry an expected version. A stale edit or import preview returns a conflict. Imports match on a declared, unique key; they do not use fuzzy matching or delete omitted records. A preview is an expiring, version-bound plan and is consumed once.

Each mutation validates the complete resulting dataset before writing and captures the previous state for recovery. Changing a field type can fail if existing records cannot convert. Required fields cannot silently become blank or whitespace-only values.

The same pure record logic and UI are used in the workspace and exported apps. Exports project only the selected fields and rows, remove view/rule references to omitted fields, and keep a stable browser-storage key per source app and hosted path. Data is chunked into local scripts so static apps can open without fetching JSON from file URLs.

## Validation

Automated coverage includes type boundaries, leading-zero identifiers, whitespace headers, duplicate and missing keys, partial update retention, saved filters, sorting, attention rules, conflict handling, recovery, field/row projection, formula-safe CSV, and portable files. HTTP integration tests run against a temporary SQLite store. Manual browser verification covers the complete import/edit/reimport/undo/export path, exported edits surviving reload, and phone layouts.

The app has explicit size and record limits. It has not been load-tested as a hosted multi-user service and is not presented as one.
