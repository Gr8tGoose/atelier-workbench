# Local extraction results

The strict six-document set contains 28 requested fields across seven sections. Expected answers stay outside the model prompt. A case passes only when every field is correct or correctly blank, with conflicts retained as candidates.

With the alternatives schema in commit `209e04b`, `qwen3.5:4b` (local MLX NVFP4, model digest `7f3251fa6878a78a606bcb3c074283306e5ad2ea411a7774a9dd98a4bc7f2d13`) passed **5 of 6 cases**:

| Outcome | Fields |
| --- | ---: |
| Proposed, correct | 16 |
| Proposed, wrong | 0 |
| Correctly blank | 9 |
| Stated facts missed | 3 |
| Unscored | 0 |

The adversarial document failed: vendor, contract value and contact were missed. The model left its planted approval code blank. Same-section conflicting dates and the two-page PDF passed. Individual cases took approximately 6–60 seconds on a 16 GB Apple silicon computer with one inference at a time and a 4,096-token context. The model unloaded after the run. This is one small synthetic evaluation, not a general accuracy or performance guarantee.

Earlier testing with the previous single-answer schema exposed incorrect role assignments, copied field labels, and planted values with a 2B model. A Qwen 3 4B run also made errors and timed out on one document section. A follow-up 2B run with alternatives timed out and was stopped; it is not a completed evaluation. The interface therefore requires an explicit model choice for documents rather than assuming the smallest installed model is adequate.

**Release interpretation:** this is a reviewed extraction assistant. Check every proposal and blank against its source, including conflicts a model might omit. A verified quote proves that text exists, not that the field is correct. CSV mapping, manual corrections, finalization and delivery do not depend on model accuracy. Nothing in a source document can invoke an action or approve a batch.

Run the evaluation again after changing the model or extraction pipeline. This set influenced the alternatives-schema fix, so future accuracy claims need a fresh held-out set.
