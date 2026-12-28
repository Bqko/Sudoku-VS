// Sudoku generator. Runs on the server so the solution never reaches the browsers.

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Works for 9x9 (3x3 boxes) and 16x16 (4x4 boxes). Values are 1..size; 16x16 shows them as hex 0-F.
export function cands(g, i) {
  const N = Math.sqrt(g.length), B = Math.sqrt(N);
  const r = Math.floor(i / N), c = i % N, used = new Set();
  for (let k = 0; k < N; k++) { used.add(g[r * N + k]); used.add(g[k * N + c]); }
  const br = r - (r % B), bc = c - (c % B);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) used.add(g[(br + y) * N + bc + x]);
  const out = [];
  for (let k = 1; k <= N; k++) if (!used.has(k)) out.push(k);
  return out;
}

// Counts solutions, stopping at `limit`. Always restores the grid.
function countSolutions(g, limit) {
  let best = -1, bc = null;
  for (let i = 0; i < g.length; i++) {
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
  for (let i = 0; i < g.length; i++) {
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

// A full 16x16 grid: a fixed valid pattern with rows, columns and digits shuffled (searching would be too slow).
function pattern16() {
  const four = () => shuffle([0, 1, 2, 3]);
  const lines = () => four().flatMap((band) => four().map((x) => band * 4 + x));
  const rows = lines(), cols = lines(), d = shuffle([...Array(16).keys()]);
  return rows.flatMap((r) => cols.map((c) => d[((r % 4) * 4 + Math.floor(r / 4) + c) % 16] + 1));
}

// Returns { sol, puz }: the full solution and a puzzle with a unique solution.
export function makePuzzle(givens, size = 9) {
  const total = size * size;
  let sol;
  if (size === 16) sol = pattern16();
  else { sol = new Array(total).fill(0); fill(sol); }
  const puz = sol.slice();
  const order = shuffle([...Array(total).keys()]);
  let left = total;
  for (const i of order) {
    if (left <= givens) break;
    const v = puz[i];
    puz[i] = 0;
    if (countSolutions(puz.slice(), 2) !== 1) puz[i] = v; else left--;
  }
  return { sol, puz };
}