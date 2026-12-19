// Sudoku generator. Runs on the server so the solution never reaches the browsers.

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cands(g, i) {
  const r = Math.floor(i / 9), c = i % 9, used = new Set();
  for (let k = 0; k < 9; k++) { used.add(g[r * 9 + k]); used.add(g[k * 9 + c]); }
  const br = r - (r % 3), bc = c - (c % 3);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) used.add(g[(br + y) * 9 + bc + x]);
  const out = [];
  for (let k = 1; k <= 9; k++) if (!used.has(k)) out.push(k);
  return out;
}

// Counts solutions, stopping at `limit`. Always restores the grid.
function countSolutions(g, limit) {
  let best = -1, bc = null;
  for (let i = 0; i < 81; i++) {
    if (g[i]) continue;
    const cs = cands(g, i);
    if (!cs.length) return 0;
    if (!bc || cs.length < bc.length) { bc = cs; best = i; if (cs.length === 1) break; }
  }
  if (best < 0) return 1;
  let n = 0;
  for (const v of bc) {
    g[best] = v;
    n += countSolutions(g, limit - n);
    g[best] = 0;
    if (n >= limit) return n;
  }
  return n;
}

function fill(g) {
  let best = -1, bc = null;
  for (let i = 0; i < 81; i++) {
    if (g[i]) continue;
    const cs = cands(g, i);
    if (!bc || cs.length < bc.length) { bc = cs; best = i; }
  }
  if (best < 0) return true;
  shuffle(bc);
  for (const v of bc) { g[best] = v; if (fill(g)) return true; }
  g[best] = 0;
  return false;
}

// Returns { sol, puz }: the full solution and a puzzle with a unique solution.
export function makePuzzle(givens) {
  const sol = new Array(81).fill(0);
  fill(sol);
  const puz = sol.slice();
  const order = shuffle([...Array(81).keys()]);
  let left = 81;
  for (const i of order) {
    if (left <= givens) break;
    const v = puz[i];
    puz[i] = 0;
    if (countSolutions(puz.slice(), 2) !== 1) puz[i] = v; else left--;
  }
  return { sol, puz };
}