import { cands } from "./sudoku.js";

// Think time is in milliseconds. A move must arrive before the 30 s turn limit,
// and the longer the bot waits the fewer points it earns.
export const BOTS = {
  easy:   { name: "Easy Bot",   min: 9000, max: 20000 },
  medium: { name: "Medium Bot", min: 4000, max: 11000 },
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const otherDigit = (n) => { let d; do { d = 1 + Math.floor(Math.random() * 9); } while (d === n); return d; };

// All 27 rows, columns and boxes, as lists of cell indexes.
const UNITS = (() => {
  const u = [], r9 = [...Array(9).keys()];
  for (let k = 0; k < 9; k++) {
    u.push(r9.map((c) => k * 9 + c));
    u.push(r9.map((r) => r * 9 + k));
    const br = Math.floor(k / 3) * 3, bc = (k % 3) * 3;
    u.push(r9.map((j) => (br + Math.floor(j / 3)) * 9 + bc + (j % 3)));
  }
  return u;
})();

// A digit that can only go in one cell of a row, column or box.
function hiddenSingle(board, cand) {
  const found = [];
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d++) {
      if (unit.some((i) => board[i] === d)) continue;
      const spots = unit.filter((i) => !board[i] && cand[i].includes(d));
      if (spots.length === 1) found.push({ i: spots[0], n: d });
    }
  }
  return found.length ? pick(found) : null;
}

// Chooses a cell and a number using only what is visible on the board
// (it never looks at the solution). Guessing can be wrong, like a human.
export function botChoose(level, board, pu) {
  const empty = [], cand = new Array(81).fill(null);
  for (let i = 0; i < 81; i++) if (!board[i]) { empty.push(i); cand[i] = cands(board, i); }
  if (!empty.length) return null;
  const singles = empty.filter((i) => cand[i].length === 1);

  if (level === "easy") {
    // Sometimes spots the obvious cell, otherwise tries a random one.
    const i = singles.length && Math.random() < 0.65 ? pick(singles) : pick(empty);
    let n = cand[i].length ? pick(cand[i]) : 1;
    if (Math.random() < 0.08) n = otherDigit(n); // careless slip
    return { i, n };
  }

  // Medium: naked singles, then hidden singles, then an educated guess.
  let i, n;
  if (singles.length) {
    // a sure answer on a power-up square is worth taking first
    const prize = pu ? singles.filter((j) => pu[j]) : [];
    i = pick(prize.length ? prize : singles); n = cand[i][0];
  } else {
    const h = hiddenSingle(board, cand);
    if (h) { i = h.i; n = h.n; }
    else {
      const fewest = Math.min(...empty.map((j) => cand[j].length));
      i = pick(empty.filter((j) => cand[j].length === fewest));
      n = cand[i].length ? pick(cand[i]) : 1;
    }
  }
  if (Math.random() < 0.03) n = otherDigit(n);
  return { i, n };
}