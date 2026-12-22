import { DurableObject } from "cloudflare:workers";
import { makePuzzle } from "./sudoku.js";
import { BOTS, botChoose } from "./bot.js";

const TURN_MS = 30000;
const GRACE_MS = 300; // small allowance for network delay
const GIVENS = 30;    // number of pre-filled cells (medium)
const PREP_MS = 45000;  // grace period before the game: notes only, no numbers
const DRAW_MS = 7500;   // slot-machine draw that picks who starts
// One power-up square is on the board at a time (the same square for both players). Whoever answers it
// correctly gets the effect. `every` = how many turns it stays before it jumps to a new square (and a
// new random kind is rolled); `weight` = how likely that kind is to appear.
// To add a new one: list it here, handle it in move(), and give it an icon in public/index.html.
const BOARD_POWERUPS = {
  steal:   { every: 3, weight: 30 }, // Steal Stars: take STEAL_AMOUNT stars from the opponent
  mystery: { every: 5, weight: 30 }, // Mystery Box: spins and gives a random power-up (see MYSTERY_ODDS)
  chance:  { every: 4, weight: 30 }, // Second Chance: your next wrong answer does not cost you the turn
  stars2:  { every: 2, weight: 10 }, // Double Stars: this answer is worth twice the stars (rare)
};
// What the Mystery Box can give. Double Turn (the opponent skips, you play again) is the rarest prize
// and only comes from here.
const MYSTERY_ODDS = { steal: 30, chance: 30, stars2: 25, double: 15 };
const STEAL_AMOUNT = 15;
function roll(table, key = "weight") {
  const entries = Object.entries(table).map(([k, v]) => [k, typeof v === "number" ? v : v[key]]);
  let r = Math.random() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) { if ((r -= w) < 0) return k; }
  return entries[0][0];
}
const MAX_MISSES = 3; // consecutive missed turns before a silent player is treated as gone

// Static files (public/) are served by Cloudflare automatically.
// Only requests that don't match a file reach this Worker.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Za-z0-9]{4,12})$/);
    if (m) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket connection", { status: 426 });
      }
      const id = env.ROOM.idFromName(m[1].toUpperCase());
      return env.ROOM.get(id).fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};

function cleanName(n) {
  return String(n || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 14);
}

// One Room = one match between two players. The server is the referee:
// it holds the solution, the timer and the scores.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = [null, null]; // { token, name, ws }
    this.slotOf = new Map();     // ws -> slot
    this.phase = "waiting";      // waiting | grace | draw | playing | over
    this.game = null;
    this.over = null;
    this.rematch = [false, false];
    this.round = 0;
    this.timer = null;
    this.misses = [0, 0];        // consecutive timeouts per player
    this.bot = null;             // { level } when the opponent is the computer
    this.botTimers = [];
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    server.addEventListener("message", (e) => this.onMessage(server, e.data));
    server.addEventListener("close", () => this.onClose(server));
    server.addEventListener("error", () => this.onClose(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  onMessage(ws, data) {
    if (typeof data !== "string" || data.length > 300) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || m.t === "ping") return;
    if (m.t === "hello") return this.hello(ws, m);

    const slot = this.slotOf.get(ws);
    if (slot === undefined) return;

    switch (m.t) {
      case "sel": {
        // Let the opponent see which cell you are looking at.
        if (this.phase === "playing" && this.game.turn === slot && Number.isInteger(m.i) && m.i >= -1 && m.i < 81) {
          this.sendTo(1 - slot, { t: "sel", i: m.i });
        }
        break;
      }
      case "move":
        this.move(slot, m.i, m.n);
        break;
      case "resign":
        if (this.phase === "playing" || this.phase === "grace") this.finish(slot, "resigned");
        break;
      case "rematch":
        if (this.phase === "over") {
          this.rematch[slot] = true;
          if (this.rematch[0] && this.rematch[1]) this.startGame();
          else this.broadcast();
        }
        break;
    }
  }

  hello(ws, m) {
    const token = String(m.token || "").slice(0, 64);
    if (!token) return;
    const name = cleanName(m.name);

    let slot = this.players.findIndex((p) => p && p.token === token);
    if (slot >= 0) {
      // Same player coming back (page refresh or lost connection).
      const p = this.players[slot];
      if (p.ws && p.ws !== ws) {
        this.slotOf.delete(p.ws);
        try { p.ws.close(4000, "replaced"); } catch {}
      }
      p.ws = ws;
      if (name) p.name = name;
      this.misses[slot] = 0;
    } else {
      slot = this.players.findIndex((p) => !p);
      if (slot < 0) {
        try { ws.send(JSON.stringify({ t: "full" })); ws.close(1000, "full"); } catch {}
        return;
      }
      this.players[slot] = { token, name: name || `Player ${slot + 1}`, ws };
      // A brand-new room can be created as a game against the computer.
      if (slot === 0 && !this.players[1] && this.phase === "waiting" && BOTS[m.bot]) {
        this.bot = { level: m.bot };
        this.players[1] = { token: "bot-" + crypto.randomUUID(), name: BOTS[m.bot].name, ws: null, bot: true };
      }
    }
    this.slotOf.set(ws, slot);

    const ready = (p) => p && (p.ws || p.bot);
    if (this.phase === "waiting" && ready(this.players[0]) && ready(this.players[1])) this.startGame();
    else if (this.phase === "playing" && !this.timer) this.beginTurn(); // resume a paused game
    else if ((this.phase === "grace" || this.phase === "draw") && !this.timer) {
      this.startPhase(this.phase, this.phase === "grace" ? PREP_MS : DRAW_MS); // resume a paused start
    }
    else this.broadcast();
  }

  onClose(ws) {
    const slot = this.slotOf.get(ws);
    this.slotOf.delete(ws);
    if (slot === undefined) return;
    const p = this.players[slot];
    if (p && p.ws === ws) {
      p.ws = null;
      // Against the computer, pause everything while the human is away.
      if (this.bot && this.phase !== "waiting" && this.phase !== "over" && !this.anyConnected()) {
        clearTimeout(this.timer);
        this.timer = null;
        this.clearBot();
      }
      this.broadcast();
    }
  }

  startGame() {
    const { sol, puz } = makePuzzle(GIVENS);
    this.game = {
      sol,
      pu: puz.map(() => 0), // the single power-up square (same for both players)
      puLeft: 0,
      shield: [false, false], // Second Chance charges
      board: puz.slice(),
      given: puz.map((v) => v > 0),
      owner: puz.map(() => -1),
      scores: [0, 0],
      turn: Math.random() < 0.5 ? 0 : 1, // decided now, revealed by the slot-machine draw
      deadline: 0,
      seq: 0,
      last: null,
      log: [], // every turn so far: { slot, pts, why, i }
    };
    this.placePowerUp();
    this.round++;
    this.misses = [0, 0];
    this.over = null;
    this.rematch = [false, false];
    this.startPhase("grace", PREP_MS);
  }

  // Put the power-up on a random empty square (never the one it is leaving) and restart the countdown.
  placePowerUp() {
    const g = this.game;
    const old = g.pu.findIndex((v) => v);
    g.pu.fill(0);
    const kind = roll(BOARD_POWERUPS);
    g.puLeft = BOARD_POWERUPS[kind].every;
    const free = [];
    g.board.forEach((v, i) => { if (!v && i !== old) free.push(i); });
    if (!free.length && old >= 0 && !g.board[old]) free.push(old); // only one square left
    if (!free.length) return;
    g.pu[free[Math.floor(Math.random() * free.length)]] = kind;
  }

  // Called after every finished turn (correct, wrong or timed out): every few turns the square moves.
  turnDone() {
    const g = this.game;
    if (--g.puLeft <= 0) this.placePowerUp();
  }

  // grace -> draw -> playing. Each phase has its own countdown.
  startPhase(phase, ms) {
    clearTimeout(this.timer);
    this.timer = null;
    this.clearBot();
    const g = this.game;
    this.phase = phase;
    g.seq++;
    g.deadline = Date.now() + ms;
    // If both players are gone, pause instead of running the clock.
    if (this.anyConnected()) {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (phase === "grace") this.startPhase("draw", DRAW_MS);
        else this.beginTurn();
      }, ms);
    }
    this.broadcast();
  }

  anyConnected() {
    return this.players.some((p) => p && p.ws);
  }

  beginTurn() {
    clearTimeout(this.timer);
    this.timer = null;
    this.clearBot();
    const g = this.game;
    this.phase = "playing";
    g.seq++;
    g.deadline = Date.now() + TURN_MS;
    // If both players are gone, pause instead of passing turns forever.
    if (this.anyConnected()) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pass(g.turn, "timeout");
      }, TURN_MS + GRACE_MS);
      if (this.bot && g.turn === 1) this.scheduleBot();
    }
    this.broadcast();
  }

  clearBot() {
    this.botTimers.forEach(clearTimeout);
    this.botTimers = [];
  }

  // The bot picks its cell now, "looks" at it for a while, then answers.
  scheduleBot() {
    const g = this.game;
    const cfg = BOTS[this.bot.level];
    const choice = botChoose(this.bot.level, g.board, g.pu);
    if (!choice) return;
    const delay = cfg.min + Math.random() * (cfg.max - cfg.min);
    this.botTimers.push(setTimeout(() => this.sendTo(0, { t: "sel", i: choice.i }), delay * 0.35));
    this.botTimers.push(setTimeout(() => {
      if (this.phase === "playing" && this.game === g && g.turn === 1) this.move(1, choice.i, choice.n);
    }, delay));
  }

  // A wrong number or a timeout: 0 points, and it is the other player's turn.
  pass(slot, why, cell) {
    const g = this.game;
    g.last = { slot, pts: 0, why, i: -1 };
    if (cell !== undefined) g.last.cell = cell; // the square that was guessed wrong (the number is never sent)
    g.log.push(g.last);
    if (why === "timeout") {
      this.misses[slot]++;
      if (this.misses[slot] >= MAX_MISSES) return this.finish(slot, "afk");
    } else {
      this.misses[slot] = 0;
    }
    g.turn = 1 - slot;
    this.turnDone();
    this.beginTurn();
  }

  move(slot, i, n) {
    if (this.phase !== "playing" || this.game.turn !== slot) return;
    if (!Number.isInteger(i) || i < 0 || i > 80) return;
    if (!Number.isInteger(n) || n < 1 || n > 9) return;
    const g = this.game;
    if (g.board[i]) return;

    if (g.sol[i] !== n) {
      if (g.shield[slot]) {
        // Second Chance: the wrong answer is forgiven, the player keeps the turn (with a fresh timer).
        g.shield[slot] = false;
        g.last = { slot, pts: 0, why: "wrong", i: -1, saved: true, cell: i };
        g.log.push(g.last);
        this.misses[slot] = 0;
        return this.beginTurn();
      }
      return this.pass(slot, "wrong", i);
    }

    const rem = Math.max(0, g.deadline - Date.now());
    let pts = Math.round(10 + (90 * rem) / TURN_MS);
    const kind = g.pu[i] || null;                          // the power-up on this square, if any
    const effect = kind === "mystery" ? roll(MYSTERY_ODDS) : kind; // what it actually does
    if (effect === "stars2") pts *= 2;
    g.board[i] = n;
    g.owner[i] = slot;
    g.scores[slot] += pts;
    g.last = { slot, pts, why: "ok", i };
    if (kind) {
      g.last.pu = kind;
      if (effect !== kind) g.last.got = effect; // what the Mystery Box gave
      g.pu[i] = 0;
    }
    if (effect === "steal") {
      const take = Math.min(STEAL_AMOUNT, g.scores[1 - slot]);
      g.scores[1 - slot] -= take;
      g.scores[slot] += take;
      g.last.steal = take;
    }
    if (effect === "chance") g.shield[slot] = true;
    g.log.push(g.last);
    this.misses[slot] = 0;

    if (g.board.every((v) => v)) return this.finish(-1, "solved");
    // Double Turn: the opponent's turn is skipped, so the same player goes again.
    if (effect !== "double") g.turn = 1 - slot;
    if (kind) this.placePowerUp(); // collected: a new one appears somewhere else right away
    else this.turnDone();
    this.beginTurn();
  }

  finish(failer, why) {
    clearTimeout(this.timer);
    this.timer = null;
    this.clearBot();
    const s = this.game.scores;
    let winner;
    if (why === "resigned" || why === "afk") winner = 1 - failer;
    else winner = s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : -1;
    this.phase = "over";
    this.over = { failer, why, winner };
    this.rematch = [false, false];
    if (this.bot) this.rematch[1] = true; // the bot always accepts a rematch
    this.broadcast();
  }

  sendTo(slot, obj) {
    const p = this.players[slot];
    if (p && p.ws) { try { p.ws.send(JSON.stringify(obj)); } catch {} }
  }

  broadcast() {
    for (let s = 0; s < 2; s++) {
      const g = this.game;
      const msg = {
        t: "state",
        you: s,
        phase: this.phase,
        names: this.players.map((p) => (p ? p.name : null)),
        connected: this.players.map((p) => !!(p && (p.ws || p.bot))),
        rematch: this.rematch,
        over: this.over,
        seq: g ? g.seq : 0,
      };
      if (g) {
        Object.assign(msg, {
          gid: this.round,
          board: g.board,
          given: g.given,
          owner: g.owner,
          pu: g.pu,
          puLeft: g.puLeft,
          shield: g.shield,
          scores: g.scores,
          turn: this.phase === "grace" ? -1 : g.turn, // hidden until the draw
          last: g.last,
          log: g.log,
          remaining: this.phase === "playing" || this.phase === "grace" || this.phase === "draw" ? Math.max(0, g.deadline - Date.now()) : 0,
        });
      }
      this.sendTo(s, msg);
    }
  }
}