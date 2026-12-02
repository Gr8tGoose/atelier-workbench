# Atelier

**Work, composed.** A local operations workbench for transforming files, reconstructing public interfaces, building portable apps, and running inspectable workflows.

This is working software, not a simulated dashboard. Tools produce downloadable artifacts; projects persist in SQLite; workflows execute in a background worker; GitHub delivery creates real branches and pull requests using the installation's own account.

## Run

Requirements: **Node.js 24.13 or later**, npm, and a modern browser.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:4391**. The server binds to loopback and accepts local Host/Origin values only. There are no bundled accounts, credentials, personal records, employer references, or analytics.

Optional integrations:

- **Ollama:** run Ollama on this host, install a model appropriate for your hardware, and select it in Connections. No model is installed automatically. AI requests use a 4,096-token context and unload the model after completion.
- **GitHub:** install [GitHub CLI](https://cli.github.com/) and run `gh auth login`. Each installation uses its own authenticated account. Tokens are not copied into the application database.
- **API bearer credentials:** set environment variables named `ATELIER_SECRET_*` on the server host. Reference variable names in the request console. Do not paste credentials into projects.

## Working capabilities

| Area           | Included                                                                                                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workbench      | CSV cleanup, exact-key reconciliation, JSON formatting and conversion, sample-based schema inference, text comparison, PDF text-layer extraction, local-model tasks                                   |
| Build Studio   | Public-page HTML/CSS inspection, design-token findings, editable source files, sandboxed live previews, leaf-text and color editing, portable record-app generation, optional local AI app generation |
| Project checks | JavaScript syntax checking without execution, missing local file references, unsafe export paths, recognizable credential patterns, missing titles/viewports, basic image/button labels               |
| Connections    | Host-owned GitHub CLI authentication, installed Ollama model selection, saved public API destinations, OpenAPI JSON operation import, real request console with explicit write approval               |
| Automations    | Ordered step builder, manual execution, local intervals, host-local secret webhook URLs, persistent queues, completed-step checkpoints, failed-run resume                                             |
| Delivery       | Checkpoints and restores, ZIP source download, existing-repository diff review, new delivery branches and pull requests, optional creation of private/public repositories under the connected account |
| Help           | Searchable, in-app tutorials for tools, reconstruction, editing, data apps, automations, models, APIs, GitHub, and privacy                                                                            |

### Website reconstruction

The inspector fetches public server-rendered HTML and up to four stylesheets. It extracts headings, navigation, color literals, font declarations, and editable markup. It removes source scripts, embeds, event handlers, and form actions. It does **not** recover private source code, original JavaScript behavior, authentication, databases, or private APIs. JavaScript-only sites may yield incomplete shells. Review reuse rights; external images, fonts, and styles may still require the internet.

### Portable data applications

The data-app builder accepts JSON records and creates a working searchable table, editor, counts, and JSON download. Edits persist in browser localStorage when available; edited values are stored as text. This is not a shared backend database. Initial records are included in exported source, so inspect the data before publishing.

### GitHub delivery

Save a project, choose a repository, inspect its current diff, then approve delivery. The server verifies that the destination branch has not changed since review. Files are committed atomically on a new branch; an open pull request carries the proposed changes. Unrelated files remain in place. The default branch is never force-pushed or automatically merged. Export scanning blocks unsafe paths and several credential patterns, but users must still review their files.

### Workflow execution

Each step consumes the prior step's text output. Supported steps: clean CSV, format JSON, JSON-to-CSV, public URL inspection, local AI, and Markdown reporting. Runs persist their completed steps. Interrupted running steps become pending after a server restart; failed runs can resume without rerunning completed steps. Scheduling requires the process to remain running. Webhook endpoints are host-local; the application does not expose a public inbound webhook service.

## Deployment and scope

Atelier is currently a **single-operator local application**, suitable for individual installations. It is public source that anyone can install; it is **not** a shared hosted SaaS service. Do not bind or reverse-proxy this release onto an untrusted network. A public team service needs authentication, tenant isolation, authorization, centralized secrets, quotas, and stronger job isolation.

Not included: arbitrary server-side code execution, private-app reverse engineering, browser workflow recording, full visual fidelity comparison, shared application databases/authentication, cloud deployment orchestration, MCP adapters, team collaboration, or model evaluation. There are no placeholder controls claiming those features. The included UI, tutorials, and tools describe their actual boundaries.

## Development

```sh
npm test
npm run build
npm audit
```

For development, start `node --watch server/index.js` in one terminal and `npm run dev` in another. Vite uses port 4390 and proxies `/api` to port 4391.

Architecture:

- `src/main.jsx`: workspaces, tool interfaces, source/visual editing, previews, tutorials, run traces, and delivery reviews.
- `src/style.css`: responsive ivory, aubergine, and terracotta visual system. No remote fonts or illustration services.
- `server/tools.js`: parsing, transformations, reconciliation, diffing, and website inspection.
- `server/project-tools.js`: portable record apps and project checks.
- `server/network.js`: size-bounded public HTTP requests; private addresses are blocked and approved DNS results are pinned to the socket connection.
- `server/store.js`: SQLite persistence using Node's built-in SQLite module.
- `server/index.js`: local API, job worker, checkpoint recovery, schedules, and artifact delivery.
- `server/github.js`: host-owned authentication, secret/path checks, repository diffs, and branch/PR delivery.
- `test/`: real unit and local HTTP integration tests using isolated temporary databases. Tests do not require models, accounts, or external services.

## Data and privacy

Workspace records live in `data/workspace.sqlite`, excluded from Git. That directory may contain uploaded text, extracted documents, prompts, generated code, workflow inputs, run outputs, and activity. Protect it and its backups. Set `ATELIER_DATA_DIR` to change its location. Inspecting a URL or executing an API request contacts that external destination. Preview images, fonts, and styles can load externally; preview API requests, parent-window access, and form submission are restricted by sandbox/CSP.

No copyrighted assets, credentials, or private source should be distributed without authorization. Use the in-app Help area for task-specific guidance.

## License

MIT. See [LICENSE](LICENSE).
