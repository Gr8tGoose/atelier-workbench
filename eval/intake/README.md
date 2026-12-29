# Intake extraction evaluation

Six made-up documents, seven sections. `cases.json` holds what the app sees.
`expected.json` holds the answers and is never sent to it.

    ATELIER_DATA_DIR="$(mktemp -d)" PORT=4799 node server/index.js
    node scripts/evaluate-intake.mjs --base-url http://127.0.0.1:4799 --model MODEL

Results are saved in `eval/intake/results/`. Exit code 0 means every field in
every case was right; 1 means something was not; 2 means the run did not start.

- **wrong**: a value was proposed where it should not be, or a different one, or
  one side of a disagreement.
- **missed**: a stated value or disagreement was left blank.
- **blank**: correctly left empty.

`same-section` tests whether alternatives in a single section survive as
source-backed candidates. See [the measured results](RESULTS.md), including the
failed case and earlier model limitations.

A small set like this finds failures. It does not measure accuracy, and once it
has been used to tune a prompt it is no longer held out.
