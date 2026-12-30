import { cands } from "./sudoku.js";

// Think time is in milliseconds. A move must arrive before the 30 s turn limit,
// and the longer the bot waits the fewer points it earns.
export const BOTS = {
  easy:   { name: "Easy Bot",   min: 9000, max: 20000 },
  // slip: chance of typing a wrong number. spot: chance of noticing a "only place left" answer.
  medium: { name: "Normal Bot", min: 5000, max: 12500, slip: 0.06, spot: 0.75 },
  hard:   { name: "Hard Bot",   min: 3500, max: 9500,  slip: 0.02, spot: 1 },
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const otherDigit = (n, N) => { let d; do { d = 1 + Math.floor(Math.random() * N); } while (d === n); return d; };

// All rows, columns and boxes, as lists of cell indexes.
function unitsFor(N) {
  const B = Math.sqrt(N), u = [], line = [...Array(N).keys()];
  for (let k = 0; k < N; k++) {
    u.push(line.map((c) => k * N + c));
    u.push(line.map((r) => r * N + k));
    const br = Math.floor(k / B) * B, bc = (k % B) * B;
    u.push(line.map((j) => (br + Math.floor(j / B)) * N + bc + (j % B)));
  }
  return u;
}

// A digit that can only go in one cell of a row, column or box.
function hiddenSingle(board, cand, blocked) {
  const found = [];
  const N = Math.sqrt(board.length);
  for (const unit of unitsFor(N)) {
    for (let d = 1; d <= N; d++) {
      if (unit.some((i) => board[i] === d)) continue;
      const spots = unit.filter((i) => !board[i] && cand[i].includes(d));
      if (spots.length === 1 && !blocked(spots[0])) found.push({ i: spots[0], n: d });
    }
  }
  return found.length ? pick(found) : null;
}

// Chooses a cell and a number using only what is visible on the board
// (it never looks at the solution). Guessing can be wrong, like a human.
export function botChoose(level, board, pu, blocked = () => false) {
  const empty = [], cand = new Array(board.length).fill(null);
  for (let i = 0; i < board.length; i++) if (!board[i]) { empty.push(i); cand[i] = cands(board, i); }
  const open = empty.filter((i) => !blocked(i)); // squares not hidden under clouds
  if (!open.length) return null;
  const singles = open.filter((i) => cand[i].length === 1);

  if (level === "easy") {
    // Sometimes spots the obvious cell, otherwise tries a random one.
    const i = singles.length && Math.random() < 0.65 ? pick(singles) : pick(open);
    let n = cand[i].length ? pick(cand[i]) : 1;
    if (Math.random() < 0.08) n = otherDigit(n, Math.sqrt(board.length)); // careless slip
    return { i, n };
  }

  // Normal and Hard: naked singles, then hidden singles, then an educated guess.
  let i, n;
  if (singles.length) {
    // a sure answer on a power-up square is worth taking first
    const prize = pu ? singles.filter((j) => pu[j]) : [];
    i = pick(prize.length ? prize : singles); n = cand[i][0];
  } else {
    const h = Math.random() < BOTS[level].spot ? hiddenSingle(board, cand, blocked) : null;
    if (h) { i = h.i; n = h.n; }
    else {
      const fewest = Math.min(...open.map((j) => cand[j].length));
      i = pick(open.filter((j) => cand[j].length === fewest));
      n = cand[i].length ? pick(cand[i]) : 1;
    }
  }
  if (Math.random() < BOTS[level].slip) n = otherDigit(n, Math.sqrt(board.length));
  return { i, n };
}