# diff-speed-frey

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/testheroku000012-hub/diff-speed-frey/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/testheroku000012-hub/diff-speed-frey/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, built for make.fun's
"Diff two texts faster, 27 November 2026" bounty.

`solve.js` returns exactly the patch makefun-diff 1.0.0 returns for every
input (`{ old, new }`): same line splitting, same Myers greedy search with
make.fun's deletion tie-break, same hunk layout. It is faster because it
hashes lines to integer ids once and runs the search on typed arrays with no
allocation in the hot loop. `main.ts` is the house baseline's driver, kept
verbatim: it reads `/input/cases.json` and writes `/output/answers.json`.

Run locally with Node 22+:

```sh
MAKEFUN_INPUT_DIR=<dir with cases.json> MAKEFUN_OUTPUT_DIR=<out dir> node main.ts
```

No dependencies, no network, deterministic output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=rcae6s1a&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
