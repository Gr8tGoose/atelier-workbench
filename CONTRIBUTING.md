# Contributing

Run Node.js 24.13 or later, install dependencies with `npm ci`, and run `npm run check` before submitting a pull request.

Keep new tools independently usable, record their actual outputs, and include tests for meaningful success and failure cases. Do not add simulated results or controls for unimplemented capabilities. New external writes must include destination review and explicit user approval. Preserve the local-only trust boundary and preview isolation.

Never include workspace databases, uploaded files, credentials, personal records, or real customer information in commits, examples, screenshots, or tests. Use synthetic fixtures. Describe limitations in both Help and the README.
