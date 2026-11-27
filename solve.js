// Fast drop-in for makefun-diff 1.0.0 (make.fun's own line diff).
//
// Returns exactly the patch makefun-diff 1.0.0 returns for every input:
// same line splitting, same Myers greedy search with make.fun's deletion
// tie-break, same hunk layout. Only the implementation is faster:
// lines are hashed to integer ids once, and the search runs on typed
// arrays with no allocation in the hot loop.

/** The patch's first word. */
export const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
export const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** Split a text into lines, each keeping its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const idx = text.indexOf('\n', start);
    if (idx === -1) break;
    lines.push(text.slice(start, idx + 1));
    start = idx + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

/** Map each line string to a small integer id, shared by both texts of one case. */
function toIds(lines, map) {
  const ids = new Int32Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i];
    let id = map.get(s);
    if (id === undefined) {
      id = map.size;
      map.set(s, id);
    }
    ids[i] = id;
  }
  return ids;
}

/** V rows reused across cases: row d is always fully written before it is read, so reuse is safe. */
const rowPool = [];

/**
 * Myers's greedy search on the id arrays a[0..n), b[0..m), storing every
 * depth's V row (row d is an Int32Array of length 2d+1, diagonal k at index
 * k+d; an entry holds x+1, lines consumed in the old text after the snake,
 * 0 for an unreachable diagonal). Returns the edit distance D and the rows
 * for the backtrack. The tie-break is make.fun's: a deletion wins when its
 * reached x is >= the insertion's reached x.
 *
 * The inner loop carries the previous diagonal's value forward (the insertion
 * read of one k is the deletion read of k+2), so it does one table read per
 * diagonal and no range checks, and only the end diagonal can finish.
 */
function forwardV(a, n, b, m) {
  const endK = n - m;
  const rows = [];
  // Depth 0: the opening snake (the sentinels end the arrays, so no bounds checks).
  let row = rowPool[0] ?? (rowPool[0] = new Int32Array(1));
  let x = 0;
  let y = 0;
  while (a[x] === b[y]) {
    x++;
    y++;
  }
  row[0] = x + 1;
  rows.push(row);
  if (x === n && y === m) return { rows, dist: 0 };

  const maxD = n + m;
  for (let d = 1; d <= maxD; d++) {
    const prev = rows[d - 1];
    row = rowPool[d] ?? (rowPool[d] = new Int32Array(2 * d + 1));
    let delS = 0; // stored value of diagonal k-1 (0 = none/unreachable)
    let pi = 0; // read pointer into the previous row (diagonal k+1)
    let si = 0; // write pointer into this row (diagonal k)
    for (let k = -d; k < d; k += 2) {
      const insS = prev[pi];
      pi += 2;
      const delX = delS !== 0 && delS - 1 < n ? delS : -1;
      let insX = -1;
      if (insS !== 0) {
        const py = insS - 1 - (k + 1); // new lines consumed on diagonal k+1
        if (py < m) insX = insS - 1;
      }
      if (delX === -1 && insX === -1) {
        row[si] = 0;
      } else {
        x = delX >= insX ? delX : insX;
        y = x - k;
        while (a[x] === b[y]) {
          x++;
          y++;
        }
        row[si] = x + 1;
      }
      si += 2;
      delS = insS;
    }
    // k = d: only a deletion, from diagonal d-1 (carried in delS).
    const delX = delS !== 0 && delS - 1 < n ? delS : -1;
    if (delX !== -1) {
      x = delX;
      y = x - d;
      while (a[x] === b[y]) {
        x++;
        y++;
      }
      row[si] = x + 1;
    } else {
      row[si] = 0;
    }
    // Only the end diagonal can finish: its entry holds n+1 when the search
    // reaches both ends at this depth. (Row d itself is never backtracked
    // through, so completing it before checking changes nothing.)
    if (row[endK + d] === n + 1) {
      rows.push(row);
      return { rows, dist: d };
    }
    rows.push(row);
  }
  throw new Error('makefun-diff: the search ended without reaching both ends');
}

/**
 * Backtrack through the stored V rows to the edit script, as ops in forward
 * order (KEEP / DELETE / INSERT per line). Uses the same tie-break as the
 * forward search, so it recovers the same first path.
 */
function backtrack(a, n, b, m, rows, dist) {
  const ops = [];
  let x = n;
  let y = m;
  let d = dist;
  let k = n - m;
  while (d > 0) {
    const prev = rows[d - 1];
    const prevOff = d - 1;
    let delX = -1;
    if (k - 1 >= -prevOff && k - 1 <= prevOff) {
      const v = prev[k - 1 + prevOff];
      if (v !== 0 && v - 1 < n) delX = v;
    }
    let insX = -1;
    if (k + 1 >= -prevOff && k + 1 <= prevOff) {
      const v = prev[k + 1 + prevOff];
      if (v !== 0) {
        const py = v - 1 - (k + 1);
        if (py < m) insX = v - 1;
      }
    }
    const deletion = delX >= insX;
    const prevX = deletion ? delX : insX;
    const prevY = prevX - k;
    while (x > prevX) {
      ops.push(KEEP);
      x--;
      y--;
    }
    if (deletion) {
      ops.push(DELETE);
      x--;
    } else {
      ops.push(INSERT);
      y--;
    }
    k = deletion ? k - 1 : k + 1;
    d--;
  }
  while (x > 0) {
    ops.push(KEEP);
    x--;
    y--;
  }
  ops.reverse();
  return ops;
}

/** Merge a per-line op list into runs [{ kind, count }]. */
function toRuns(ops) {
  const runs = [];
  for (const op of ops) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === op) last.count++;
    else runs.push({ kind: op, count: 1 });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** make.fun's own patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = splitLines(input.old);
  const bLines = splitLines(input.new);
  const n = aLines.length;
  const m = bLines.length;

  const map = new Map();
  const a = toIds(aLines, map);
  const b = toIds(bLines, map);

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  // The edit script of the middle.
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const midN = n - prefix - suffix;
  const midM = m - prefix - suffix;
  if (midN === 0 && midM === 0) {
    // Identical in the middle: nothing to add.
  } else if (midN === 0) {
    runs.push({ kind: INSERT, count: midM });
  } else if (midM === 0) {
    runs.push({ kind: DELETE, count: midN });
  } else {
    // Padded id arrays: a sentinel that never equals a real id (ids are >= 0)
    // ends each array, and the two sentinels differ, so the snake loop needs
    // no bounds checks: it stops at either end, and at both ends at once.
    const aMid = new Int32Array(midN + 1);
    aMid.set(a.subarray(prefix, n - suffix));
    aMid[midN] = -1;
    const bMid = new Int32Array(midM + 1);
    bMid.set(b.subarray(prefix, m - suffix));
    bMid[midM] = -2;
    const { rows, dist } = forwardV(aMid, midN, bMid, midM);
    const ops = backtrack(aMid, midN, bMid, midM, rows, dist);
    for (const r of toRuns(ops)) {
      const last = runs[runs.length - 1];
      if (last !== undefined && last.kind === r.kind) last.count += r.count;
      else runs.push(r);
    }
  }
  if (suffix > 0) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === KEEP) last.count += suffix;
    else runs.push({ kind: KEEP, count: suffix });
  }

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aLines[at]));
  }
  return out.join('');
}
