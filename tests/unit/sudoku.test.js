import test from "node:test";
import assert from "node:assert/strict";
import { makePuzzle, cands } from "../../src/sudoku.js";

function assertSolved(g, N) {
  const B = Math.sqrt(N), all = [...Array(N)].map((_, i) => i + 1);
  const check = (cells) => assert.deepEqual(cells.map((i) => g[i]).sort((a, b) => a - b), all);
  for (let u = 0; u < N; u++) {
    check(all.map((_, k) => u * N + k)); // row
    check(all.map((_, k) => k * N + u)); // column
    check(all.map((_, k) => (Math.floor(u / B) * B + Math.floor(k / B)) * N + (u % B) * B + (k % B))); // box
  }
}
// independent of the generator's own solver
function solutions(g, limit = 2) {
  let best = -1, options;
  g.forEach((v, i) => { if (!v) { const c = cands(g, i); if (best < 0 || c.length < options.length) { best = i; options = c; } } });
  if (best < 0) return 1;
  let n = 0;
  for (const v of options) { g[best] = v; n += solutions(g, limit - n); g[best] = 0; if (n >= limit) break; }
  return n;
}

test("cands removes row, column and box values", () => {
  const g = new Array(81).fill(0);
  g[1] = 1; g[9] = 2; g[10] = 3; g[8] = 4; g[72] = 5;
  assert.deepEqual(cands(g, 0), [6, 7, 8, 9]);
});

for (const [size, givens] of [[9, 30], [16, 196]]) {
  test(`${size}x${size} puzzles are valid, match their solution and have one answer`, () => {
    for (let round = 0; round < 3; round++) {
      const { sol, puz } = makePuzzle(givens, size);
      assertSolved(sol, size);
      puz.forEach((v, i) => v && assert.equal(v, sol[i]));
      assert.ok(puz.filter(Boolean).length >= givens);
      assert.equal(solutions(puz.slice()), 1);
    }
  });
}