# Atelier

**A connected local workbench for AI, automation, text and data tools, website inspection, and working data apps.**

Turn raw information into reusable work: collect and clean it, transform it with local AI, repeat the process as an automation, organize records in an app, and deliver the result. Categories share the same outputs. The workspace runs on your computer, with SQLite persistence and no required AI subscription or cloud database.

## Workspaces

- **Command center:** launch workspaces and see saved outputs, automations, data apps and the local-AI connection.
- **AI studio:** real local Ollama inference for briefs, actions, structured records, rewriting and build briefs. Choose source fields from data apps; private fields start excluded. Review generated text before using it.
- **Automations:** build up to ten transform/AI steps, save recipes, run manually, inspect step outcomes, cancel active runs, and explicitly enable or pause interval schedules. Successful runs create library outputs. Schedules repeat saved input while the server runs; they do not watch folders or poll remote systems.
- **Toolbox:** cleanup, deduplication, sorting, CSV/JSON conversion, JSON formatting/minification, email extraction, URL encoding/decoding, Unicode Base64, slugs, text statistics and line comparison.
- **File studio:** preview batch filenames, detect collisions, download a renamed ZIP, or combine text files for AI and Toolbox. Processing stays in the browser; original files are unchanged. Batches are limited to 100 files and 25 MB.
- **Website inspector:** inspect public HTML structure, headings, links, forms, inline colors and text. Send a bounded summary to AI for an original build brief. It does not execute scripts, inspect private networks, copy a backend, or download a working clone.
- **Data apps:** reviewed spreadsheet import, forms, boards, dashboards, calendars, linked records, undo and standalone-app delivery.
- **Output library:** save results, reuse them across categories, download files/ZIPs, or review repository changes and create a GitHub pull request.

Example: clean CSV in Toolbox → extract structured records with AI → review them into a data app → save a reusable recipe → deliver a reviewed result. AI never automatically changes source records.

## Run

Requires Node.js 24.13 or newer.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4391 in your browser. The server accepts loopback connections only. Keep it running while using the workspace. Records and history are saved in `data/workspace.sqlite`; back up that directory while the server is stopped, or use each app's Backup action.

For AI, start Ollama on the same computer and install a small local text model. Installed models are discovered; cloud/remote entries are excluded. No automatic model downloads occur. Instructions plus input must fit 8,000 UTF-8 bytes. AI uses a 4,096-token context, 768-token output budget, one inference at a time and immediate model unloading. Oversized input, truncated output, busy models and connection failures return explicit errors. Utilities and data apps work without Ollama.

Schedules support 5–10,080 minute intervals, skip missed runs after downtime, and pause after three consecutive scheduled failures. They run local transformations and local AI only. The old hidden worker modules are not restored. See Help & tutorials for complete flows.

This is a local product foundation, **not a commercial multi-tenant service**. Shared-mode workbench APIs are admin-only. Security review, account recovery, licensing, billing, distribution, updates and hosted operations need separate work before selling a service. Existing exports remain independent and may retain previously included private values.

## Data-app workflow

1. **Import and review.** Read CSV (including quoted fields and UTF-8 BOM) or a JSON array of flat objects. Check the inferred types, review sample rows, optionally remove exact duplicates, and give your app a purpose. Identifiers with leading zeros remain text.
2. **Use the app.** Add, edit, and duplicate records through typed forms. Search every field; combine filters; sort numerically or alphabetically; select records for bulk updates or deletion. Configure required fields, choice lists, and attention rules for overdue dates or low quantities.
3. **Build the views you need.** Save named table, board, or dashboard views. Move cards across status columns by dragging or editing. View counts, numeric totals, and grouped distributions. Search and attention toggles are temporary; layout, filters, grouping, and sorting are saved with the view.
4. **Review incoming updates.** Import a newer spreadsheet, match on a unique key, and review additions and field-by-field changes before applying. Missing columns and omitted records are retained. Duplicate or empty keys stop the import. A stale preview cannot overwrite subsequent edits.
5. **Deliver the result.** Choose the fields and records to include. Export a ZIP containing the actual app, or send it to your GitHub repository through a reviewed pull request. No automatic merge. The generated app has the same forms, views, search, board, dashboard, and CSV export, and saves changes in each browser.

Empty starting structures are included for project tracking, inventory, and client pipelines. They create real apps with no pretend records. Eight searchable help guides explain the full workflow and its limits.

## Persistence and recovery

The main workspace uses SQLite. Each successful change records one of the last 20 checkpoints. Restoring a checkpoint also captures the state being replaced. Concurrent saves use a version check and return a conflict instead of overwriting another tab's changes.

Full backup downloads all fields and records, private ones included. Restore backup creates a separate app, preserving existing apps. Checkpoints are not included in portable backups. Treat backup and exported files as containing your actual data.

## Exported apps

The ZIP contains `index.html`, `app.js`, `style.css`, data scripts, and a README. Small datasets also include `records.csv`; larger datasets can download CSV from inside the app. Unzip and open the HTML, or serve the files on any static host, including GitHub Pages. No Node server, build, external script, API key, or AI service is needed for the exported app.

An export is a **snapshot**. Each visitor has independent browser storage. Changes do not synchronize with the source workspace or with other visitors. Browser storage under `file://` varies; a stable static-host URL is recommended. Storage failures are reported instead of claiming a successful save. Download backups regularly. Initial data is embedded in the files and is readable by anyone receiving them.

GitHub delivery requires GitHub CLI (`gh auth login`) on the host. Credentials stay in the CLI store. Existing-repository delivery previews file differences and rejects an outdated base commit. New repositories default to private. Publishing creates a branch and pull request for you to review.

## Limits

- Single-user local workspace; 5,000 records, 24 fields, and 20 saved views per app.
- CSV or JSON imports below 5 MB. JSON must be a flat array of objects. Dates may be `YYYY-MM-DD` or US `M/D/YYYY`; they are stored as `YYYY-MM-DD`. Date attention rules compare against today's local date.
- Choice fields support up to 50 choices. A board shows up to 200 matching cards; table pagination shows 50 at a time. Dashboard breakdowns show the top 20 groups. Search, filters, and totals operate on all records.
- Spreadsheet imports are explicit, reviewed updates, not continuous Excel/Google Sheets synchronization.
- Shared mode has three fixed roles. No live collaboration, single sign-on, or per-app permissions.
- CSV downloads neutralize formula prefixes with an apostrophe plus an invisible marker (U+200B), so Atelier can remove only its own guard on re-import. Files exported before this change keep the apostrophe when imported. Original values remain unchanged in the workspace and JSON backups.
- Local workspace size depends on data and retained checkpoints. Avoid collecting large binary files or long document bodies in record fields.

## Old exports and backups

- **Exports made before 0.4 privacy fixes are not changed.** An app ZIP, GitHub copy or CSV made earlier may still hold values that are now private, including copies carried by links. Delete or replace those copies yourself, including in Git history.
- Before replacing a published app, use its backup button: loading the new copy replaces that browser's edits.
- CSV files exported before the guard marker changed import with their leading guard apostrophe intact.
- A full backup holds every current field and record, private ones included. It holds no checkpoints, change log or user accounts.
- Restoring a backup checks that each link value matches one record; it cannot tell whether that is the same record as before. A backup with an unmatched link is refused. Without its source table, a link is restored as private text.
- Checkpoints made before the linked-record fixes are checked the same way, by value only.

## New in 0.4

- **Excel import** (.xlsx, pick the sheet). Rename or skip columns and choose Month/Day or Day/Month order.
- **Calendar view** for any date field, a "coming up" list, and an .ics download with day-before alerts. Atelier does not send email or push notifications.
- **Private fields** are left out of app and CSV exports unless you tick them. A link that copies a private column is treated as private too.
- **Templates** for applicant tracking, onboarding and certification expirations.
- **Linked tables:** make a field type `link` and point it at a unique field in another app. Renaming the target value updates the links. A linked column must stay unique and filled in, a linked record cannot be deleted until its links are cleared, and a restore that would break or re-point a link is refused. Calendar files leave out private date fields. Their event IDs are short hashes that avoid literal record and field names; they are not a guarantee of anonymity. Exports keep the text only.
- **Change log** per record (workspace only, last 5,000 entries per app).
- **Shared mode** with accounts, below.

## Shared mode (optional)

Off by default. Create accounts, then start the server behind an HTTPS reverse proxy on the same machine:

```sh
node server/add-user.js alex admin
ATELIER_SHARED=1 ATELIER_PUBLIC_ORIGIN=https://atelier.example.com npm start
```

The server still listens on 127.0.0.1 only. The proxy must pass the original `Host` header. With Caddy: `atelier.example.com { reverse_proxy 127.0.0.1:4391 }`.

| Role | Can do |
| --- | --- |
| admin | Everything |
| editor | Read non-private fields; add, edit and delete records. Only admins can add records where a private field is required |
| viewer | Read non-private fields |

Run `add-user.js` again with the same name to reset a password or change a role. Sessions last 12 hours and end when the server restarts. Five wrong passwords lock that name for 15 minutes.

**Before putting real employee data on it:** this has had no independent security review. There is no two-factor sign-in, no encryption of the database at rest, no self-service password reset, and no per-app permissions (every account sees every app).

## Development

```sh
npm run dev
npm run check
npm audit --audit-level high
```

`check` builds both the workspace and independent export runtime, then runs tests. The development browser uses port 4390 and proxies the local API at 4391. Build outputs are excluded from Git.

- `shared/records.js`: typed validation, filters, sorting, attention rules, CSV, and export projection.
- `server/record-apps.js`: import analysis, reviewed merges, versioned app state, recovery, and portable delivery.
- `src/product.jsx`: app library, creation flow, help, and delivery.
- `src/records-ui.jsx`: the shared working app interface, used in both the workspace and exports.
- `src/export-entry.jsx`: independent browser persistence and recovery.

The earlier general workbench API has been removed. Its stored data is left untouched in the database.

MIT licensed. See LICENSE.
