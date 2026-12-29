# Product and engineering decisions

## Purpose

Atelier turns raw information into reusable work. Its categories connect collection, transformation, automation, organization and delivery. The spreadsheet-to-app system remains a complete category. Utility results, AI text, website reports and workflow outputs share an artifact library and handoff controls.

## ADR-001: Local workbench with explicit execution

**Status:** Accepted for 0.5.

### Context

Meaningful breadth must retain the data-integrity fixes in 0.4. Local operation, responsive memory use, visible execution and reusable results matter more than disconnected feature counts. Future commercial distribution is distinct from current hosted-service readiness.

### Decision

Retain Node/React/SQLite and isolated data-app logic. Add distinct record kinds for artifacts, workflows and runs. Each bounded workflow step consumes its preceding output. AI uses installed local Ollama models. Scheduling is visible, opt-in and pausable. No arbitrary shell commands or executable model-generated code run in this release.

### Alternatives

Reviving legacy workers would restore hidden execution paths. Remote orchestration would introduce credentials and operating costs before the workflow is established. Native system utilities require a platform shell and permissions; a browser app cannot honestly claim system cleanup or window management.

### Consequences

The workbench runs without cloud accounts; local AI needs Ollama. AI limits are explicit and results require review. Schedules repeat saved input while the server runs, rather than watching directories or inboxes. Large-document retrieval, cloud providers and OS actions need future designs rather than placeholder buttons.

## Integrity and privacy

Preserve version-bound data-app writes, transactional updates, reviewed imports, linked-record checks, private-field projection and reversible CSV guards. AI does not mutate source rows. Private fields start excluded from AI context. Cloud model entries are rejected before text is sent. Shared-mode workbench access is admin-only.

Website inspection uses public HTTP(S) retrieval with DNS pinning, redirect checks and resource bounds. Returned HTML remains untrusted text and is never executed. Generated text appears in editable text areas rather than injected HTML. Repository delivery previews changes and creates a pull request after explicit approval.

## Commercial direction

This release establishes a connected local toolbox. Selling a hosted product requires security review, account lifecycle, tenant isolation, licensing/billing decisions, update/distribution design, accessibility and broader performance validation. These are not implied by this release.

## Verification

Retain the data-app regression suite and add transform, workflow persistence, short-circuit failure, cancellation, busy/offline, schedule pause/restart, role, bound and website-boundary tests. Browser verification covers actual category handoffs and data-app review. Real installed-model inference is checked separately from controlled model fixtures.
