# diff-speed-frey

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
