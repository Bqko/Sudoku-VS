import { verifyGoogle } from "./auth.js";
export { Ladder } from "./ladder.js";
import { DurableObject } from "cloudflare:workers";
import { makePuzzle } from "./sudoku.js";
import { BOTS, botChoose } from "./bot.js";

const TURN_MS = 45000;
const GRACE_MS = 300; // small allowance for network delay
const GIVENS = 30;    // number of pre-filled cells (medium)
const INTRO_MS = 5000;  // the "grace period started" message; the grace timer starts after it
const PREP_MS = 40000;  // grace period before the game: notes only, no numbers
const DRAW_MS = 7500;   // slot-machine draw that picks who starts
const CLOUD_PICK_MS = 5000; // time to choose the 3x3 box to cover, then the game chooses
const CLOUD_LEAD = { square: 2700, mystery: 7200 };
const COMBO_SHOW_MS = 1200; // extra wait when a combo plays before the star // animations play out before the 5 seconds start
const boxOf = (i, N) => { const B = Math.sqrt(N); return Math.floor(i / (N * B)) * B + Math.floor((i % N) / B); };
// 16x16 "Super Sudoku": 60 empty squares (so a game stays short), cover 2 boxes with clouds, 10 s to choose.
const SUPER = { givens: 196, clouds: 2, pickMs: 10000 };
const COMBO_MS = 3000;  // a right answer faster than this builds a combo (visual only, no extra stars)
// The game pauses while a Mystery Box opens. Longer for prizes that move stars afterwards.
const MYSTERY_MS = { stars2: 9400, steal: 8800, chance: 7400, double: 7400 };
// Bonus squares are on the board for both players (same squares for everyone). Whoever answers one
// correctly gets the effect. How many are on the board depends on the empty squares left (bonusTarget).
// Every bonus has its own timer: `every` = how many turns it stays before it jumps to a new square (and a
// new random kind is rolled); `weight` = how likely that kind is to appear.
// To add a new one: list it here, handle it in move(), and give it an icon in public/index.html.
const BOARD_POWERUPS = {
  steal:   { every: 3, weight: 30 }, // Steal Stars: take STEAL_AMOUNT stars from the opponent
  mystery: { every: 5, weight: 30 }, // Mystery Box: spins and gives a random power-up (see MYSTERY_ODDS)
  chance:  { every: 4, weight: 30 }, // Second Chance: your next wrong answer does not cost you the turn
  stars2:  { every: 2, weight: 10 }, // Double Stars: this answer is worth twice the stars (rare)
  cloud:   { every: 4, weight: 25 }, // Cloud: cover a 3x3 box so the opponent can't use it for one turn
};
// What the Mystery Box can give. Double Turn (the opponent skips, you play again) is the rarest prize
// and only comes from here.
const MYSTERY_ODDS = { steal: 30, chance: 30, stars2: 25, cloud: 25, double: 15 };
const STEAL_AMOUNT = 15;
// How many bonus squares the board shows: more than 40 empty squares -> 3, 20 to 40 -> 2, fewer than 20 -> 1.
// Super Sudoku starts with 6 and drops by one for every 10 squares filled: 6, 5, 4, 3, 2, 1.
function bonusTarget(empty, size) {
  if (size === 16) return Math.max(1, Math.min(6, Math.ceil(empty / 10)));
  return empty > 40 ? 3 : empty >= 20 ? 2 : 1;
}
// For playtesting only. Leave both as null for the real game.
//   bonusTypes:   e.g. ["mystery"] makes only Mystery Boxes appear
//   mysteryPrize: e.g. "double" makes every Mystery Box give a Double Turn
const TEST = { bonusTypes: null, mysteryPrize: null };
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
    if (url.pathname === "/ranked") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket connection", { status: 426 });
      return env.LADDER.get(env.LADDER.idFromName("global")).fetch(request);
    }
    if (url.pathname === "/leaderboard") {
      return env.LADDER.get(env.LADDER.idFromName("global")).fetch(request);
    }
    if (url.pathname === "/config") {
      return Response.json({ googleClientId: env.GOOGLE_CLIENT_ID || "" });
    }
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
// End-of-game awards. The higher value wins (for speed, the lower one); a tie gives it to both.
const AWARDS = [
  { key: "stolen",  name: "Thief Master",    text: (v) => `${v} stars stolen` },
  { key: "fast",    name: "Lightning Hands", text: (v) => `fastest answer: ${(v / 1000).toFixed(1)}s`, low: true },
  { key: "combo",   name: "Combo King",      text: (v) => `${v}x combo`, min: 2 },
  { key: "right",   name: "Sharp Mind",      text: (v) => `${v} correct answer${v === 1 ? "" : "s"}` },
  { key: "bonus",   name: "Bonus Hunter",    text: (v) => `${v} bonus${v === 1 ? "" : "es"} collected` },
  { key: "missed",  name: "Oops Champion",   text: (v) => `${v} wrong or missed turn${v === 1 ? "" : "s"}` },
];
function awards(stats) {
  return AWARDS.flatMap(({ key, name, text, low, min = 1 }) => {
    const v = stats.map((s) => s[key]);
    const best = low ? Math.min(...v) : Math.max(...v);
    if (low ? best === Infinity : best < min) return []; // nobody did it
    return [{ name, text: text(best), who: [0, 1].filter((p) => v[p] === best) }];
  });
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = [null, null]; // { token, name, ws }
    this.slotOf = new Map();     // ws -> slot
    this.phase = "waiting";      // waiting | intro | grace | draw | playing | over
    this.game = null;
    this.over = null;
    this.rematch = [false, false];
    this.round = 0;
    this.timer = null;
    this.mysteryMs = 0;          // length of the current Mystery Box pause
    this.misses = [0, 0];        // consecutive timeouts per player
    this.bot = null;             // { level } when the opponent is the computer
    this.ranked = null;          // { id, players: [{ sub, elo }], result } for a ranked match
    this.size = 9;               // 9, or 16 for Super Sudoku (chosen by whoever creates the room)
    this.botTimers = [];
    this.wantRanked = false;     // the host of a friend room asked for a ranked battle
    this.invited = new Set();    // friends looking at a ranked invite, not seated yet
    this.accepted = null;        // a friend who accepted while the host was away
  }

  async fetch(request) {
    // Sent by the Ladder only (the public route is /ws/...): reserve this room for two ranked players.
    if (new URL(request.url).pathname === "/setup") {
      this.ranked = await request.json();
      setTimeout(() => this.cancelIfEmpty(), 30000);
      return new Response("ok");
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    server.addEventListener("message", (e) => this.onMessage(server, e.data));
    server.addEventListener("close", () => this.onClose(server));
    server.addEventListener("error", () => this.onClose(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  onMessage(ws, data) {
    if (typeof data !== "string" || data.length > 4000) return; // a Google token is about 1,200 characters
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || m.t === "ping") return;
    if (m.t === "hello") {
      const clientId = this.env && this.env.GOOGLE_CLIENT_ID;
      if (!m.google || !clientId) return this.hello(ws, m, null);
      return verifyGoogle(m.google, clientId).then((user) => {
        if (!(ws.readyState > 1)) this.hello(ws, m, user); // skip if they left while we checked
      });
    }

    const slot = this.slotOf.get(ws);
    if (slot === undefined) return;

    switch (m.t) {
      case "sel": {
        // Let the opponent see which cell you are looking at.
        if (this.phase === "playing" && this.game.turn === slot && Number.isInteger(m.i) && m.i >= -1 && m.i < this.size * this.size) {
          this.sendTo(1 - slot, { t: "sel", i: m.i });
        }
        break;
      }
      case "react": {
        // quick reactions: 4 pictures, at most one every 2 seconds per player
        const p = this.players[slot];
        if (![0, 1, 2, 3].includes(m.e) || !p || Date.now() - (p.reacted || 0) < 2000) break;
        p.reacted = Date.now();
        for (let s = 0; s < 2; s++) this.sendTo(s, { t: "react", slot, e: m.e });
        break;
      }
      case "move":
        this.move(slot, m.i, m.n);
        break;
      case "resign":
        if (this.phase === "playing" || this.phase === "grace" || this.phase === "intro" || this.phase === "mystery" || this.phase === "cloudpick") this.finish(slot, "resigned");
        break;
      case "cloud":
        if (this.phase === "cloudpick" && this.game.cloudPick.by === slot && this.game.cloudPick.boxes.includes(m.b) && !this.game.cloudPick.chosen.includes(m.b)) {
          const p = this.game.cloudPick;
          p.chosen.push(m.b);
          if (p.chosen.length >= p.need) this.placeCloud(); else this.broadcast();
        }
        break;
      case "setup": // the host changes the game while waiting for the friend
        if (slot === 0 && this.canSetup()) {
          this.applySetup(m);
          this.broadcast();
          for (const other of this.invited) this.sendInvite(other);
        }
        break;
      case "rematch":
        if (this.phase === "over" && (!this.ranked || (this.ranked.friend && this.ranked.result))) {
          this.rematch[slot] = true;
          if (this.rematch[0] && this.rematch[1]) {
            // a friendly ranked rematch is a new match on the ladder
            const r = this.ranked;
            if (r) this.ranked = this.friendMatch(r.players.map((p) => p.sub), r.result.map((x) => x.elo));
            this.startGame();
          }
          else this.broadcast();
        }
        break;
    }
  }

  // ---- friend rooms: the host picks the board and casual / ranked ----
  canSetup() { return this.phase === "waiting" && !this.ranked && !this.bot; }

  applySetup(m) {
    this.size = m.size === 16 ? 16 : 9;
    this.wantRanked = !!m.rank && !!this.players[0].sub; // ranked needs a signed-in host
  }

  // Tell a friend what they are about to join. If it is no longer ranked, their page joins right away.
  sendInvite(ws) {
    try { ws.send(JSON.stringify({ t: "invite", host: this.players[0].name, size: this.size, ranked: this.wantRanked })); } catch {}
  }

  friendMatch(subs, elos) {
    return { id: crypto.randomUUID(), friend: true, players: subs.map((sub, s) => ({ sub, elo: elos[s] })) };
  }

  // The friend accepted a ranked battle: check both accounts, then seat them and start.
  async joinRanked(ws, m, user) {
    const host = this.players[0];
    const reply = (t) => { try { ws.send(JSON.stringify({ t })); } catch {} };
    if (!user) return reply("signin");
    if (user.sub === host.sub) return reply("selfplay");
    // the ranked clock never pauses, so wait until the host is really there
    if (!host.ws) { this.accepted = { ws, m, user }; return reply("hostaway"); }
    const ladder = this.env.LADDER.get(this.env.LADDER.idFromName("global"));
    const subs = [host.sub, user.sub];
    const elos = await (await ladder.fetch("https://ladder/ratings", { method: "POST", body: JSON.stringify({ subs }) })).json();
    // things may have changed while we asked
    if (ws.readyState > 1) return;
    if (this.players[1]) return reply("full");
    if (!this.wantRanked || m.accept !== this.size) return this.sendInvite(ws);
    if (!host.ws) { this.accepted = { ws, m, user }; return reply("hostaway"); }
    this.invited.delete(ws);
    this.players[1] = { token: String(m.token).slice(0, 64), name: cleanName(user.name), ws, sub: user.sub };
    this.slotOf.set(ws, 1);
    this.ranked = this.friendMatch(subs, elos);
    this.startGame();
  }

  // A ranked opponent who never shows up: nobody gains or loses anything.
  cancelIfEmpty() {
    if (this.phase !== "waiting") return;
    for (const p of this.players) {
      if (p && p.ws) { try { p.ws.send(JSON.stringify({ t: "cancelled" })); } catch {} }
    }
  }

  // Tell the Ladder who won, then show the new ratings.
  async report(winner) {
    const ranked = this.ranked;
    const ladder = this.env.LADDER.get(this.env.LADDER.idFromName("global"));
    const res = await ladder.fetch("https://ladder/result", {
      method: "POST",
      body: JSON.stringify({ id: ranked.id, winner, subs: ranked.players.map((p) => p.sub), names: this.players.map((p) => p.name) }),
    });
    ranked.result = await res.json();
    this.broadcast();
  }

  hello(ws, m, user) {
    const token = String(m.token || "").slice(0, 64);
    if (!token) return;
    // a verified Google name wins over whatever the browser says
    const name = cleanName(user ? user.name : m.name);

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
      if (user) p.sub = user.sub;
      this.misses[slot] = 0;
      if (slot === 0 && this.canSetup() && m.size) this.applySetup(m);
    } else {
      slot = this.players.findIndex((p) => !p);
      if (slot === 1 && this.wantRanked && this.canSetup()) {
        this.invited.add(ws);
        return m.accept ? this.joinRanked(ws, m, user) : this.sendInvite(ws);
      }
      // ranked rooms only let in the two matched accounts, each in its own seat
      if (this.ranked) slot = this.ranked.players.findIndex((p, s) => user && p.sub === user.sub && !this.players[s]);
      if (slot < 0) {
        try { ws.send(JSON.stringify({ t: "full" })); ws.close(1000, "full"); } catch {}
        return;
      }
      // `sub` identifies a signed-in player (for a leaderboard later); guests have none
      this.players[slot] = { token, name: name || `Guest${1000 + Math.floor(Math.random() * 9000)}`, ws, sub: user ? user.sub : null };
      if (slot === 0 && this.phase === "waiting" && !this.ranked) this.applySetup(m);
      // A brand-new room can be created as a game against the computer.
      if (slot === 0 && !this.players[1] && this.phase === "waiting" && !this.ranked && BOTS[m.bot]) {
        this.bot = { level: m.bot };
        this.players[1] = { token: "bot-" + crypto.randomUUID(), name: BOTS[m.bot].name, ws: null, bot: true };
      }
    }
    this.slotOf.set(ws, slot);
    this.invited.delete(ws);

    // a friend accepted while the host was away
    const waiting = slot === 0 && this.accepted;
    if (waiting && this.canSetup() && waiting.ws.readyState <= 1) {
      this.accepted = null;
      this.broadcast();
      return this.joinRanked(waiting.ws, waiting.m, waiting.user);
    }

    const ready = (p) => p && (p.ws || p.bot);
    if (this.phase === "waiting" && ready(this.players[0]) && ready(this.players[1])) this.startGame();
    else if (this.phase === "playing" && !this.timer) this.beginTurn(); // resume a paused game
    else if ((this.phase === "intro" || this.phase === "grace" || this.phase === "draw" || this.phase === "mystery" || this.phase === "cloudpick") && !this.timer) {
      this.startPhase(this.phase, { intro: INTRO_MS, grace: PREP_MS, draw: DRAW_MS, mystery: this.mysteryMs, cloudpick: this.pickMs() }[this.phase]); // resume a paused countdown
    }
    else this.broadcast();
  }

  onClose(ws) {
    this.invited.delete(ws);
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
    const { sol, puz } = makePuzzle(this.size === 16 ? SUPER.givens : GIVENS, this.size);
    this.game = {
      sol,
      pu: puz.map(() => 0), // square -> bonus kind (derived from `bonus`, used by the bot and the client)
      bonus: [],            // [{ cell, type, left }] every bonus on the board with its own countdown
      shield: [false, false], // Second Chance charges
      stats: [0, 1].map(() => ({ fast: Infinity, combo: 0, stolen: 0, right: 0, missed: 0, bonus: 0 })), // for the awards
      combo: [0, 0],          // fast right answers in a row, per player
      cloud: null,            // { box, by, id }: a covered 3x3 box; `by` can still use it
      cloudPick: null,        // { by, boxes } while a player is choosing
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
    this.fixBonuses();
    this.round++;
    this.misses = [0, 0];
    this.over = null;
    this.rematch = [false, false];
    this.startPhase("intro", INTRO_MS);
  }

  // ---- bonus squares ----
  syncPu() {
    const g = this.game;
    g.pu.fill(0);
    g.bonus.forEach((b) => { g.pu[b.cell] = b.type; });
  }

  // A random kind that is not already on the board (so the squares are easy to tell apart).
  rollType() {
    const g = this.game;
    const pool = TEST.bonusTypes
      ? Object.fromEntries(TEST.bonusTypes.map((k) => [k, BOARD_POWERUPS[k]]))
      : BOARD_POWERUPS;
    const used = new Set(g.bonus.map((b) => b.type));
    let avail = Object.fromEntries(Object.entries(pool).filter(([k]) => !used.has(k)));
    if (!Object.keys(avail).length) avail = pool;
    return roll(avail);
  }

  // Put a new bonus on a random empty square that has no bonus yet (not `avoid`, if there is any other choice).
  addBonus(avoid = -1) {
    const g = this.game;
    const taken = new Set(g.bonus.map((b) => b.cell));
    const free = [];
    g.board.forEach((v, i) => { if (!v && !taken.has(i) && i !== avoid) free.push(i); });
    if (!free.length && avoid >= 0 && !g.board[avoid] && !taken.has(avoid)) free.push(avoid);
    if (!free.length) return false;
    const type = this.rollType();
    g.bonus.push({ cell: free[Math.floor(Math.random() * free.length)], type, left: BOARD_POWERUPS[type].every });
    return true;
  }

  // Keep the number of bonuses in line with how many squares are still empty.
  fixBonuses() {
    const g = this.game;
    const want = bonusTarget(g.board.filter((v) => !v).length, this.size);
    while (g.bonus.length > want) {
      let k = 0; // drop the one that was about to move anyway
      g.bonus.forEach((b, j) => { if (b.left < g.bonus[k].left) k = j; });
      g.bonus.splice(k, 1);
    }
    while (g.bonus.length < want && this.addBonus()) { /* fill up */ }
    this.syncPu();
  }

  // Called after every finished turn (correct, wrong or timed out): each bonus counts down on its own
  // and jumps to a new square (with a new random kind) when its time is up.
  turnDone() {
    const g = this.game;
    for (const b of [...g.bonus]) {
      if (--b.left > 0) continue;
      g.bonus.splice(g.bonus.indexOf(b), 1);
      this.addBonus(b.cell);
    }
    this.syncPu();
  }

  // intro -> grace -> draw -> playing, plus "mystery" (a pause between two turns).
  // Each phase has its own countdown.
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
        if (phase === "intro") this.startPhase("grace", PREP_MS);
        else if (phase === "grace") this.startPhase("draw", DRAW_MS);
        else if (phase === "cloudpick") {
          this.placeCloud(); // too slow: the game chooses the rest
        } else this.beginTurn();
      }, ms);
    }
    this.broadcast();
  }

  // Boxes that still have empty squares. If only one is left, covering it would leave the opponent
  // with no move at all, so then there is nothing to choose.
  cloudBoxes() {
    const open = new Set();
    this.game.board.forEach((v, i) => { if (!v) open.add(boxOf(i, this.size)); });
    return open.size > 1 ? [...open] : [];
  }

  pickMs() { return this.size === 16 ? SUPER.pickMs : CLOUD_PICK_MS; }

  startCloudPick(by, boxes, lead) {
    // at least one unfinished box always stays uncovered
    const need = Math.min(this.size === 16 ? SUPER.clouds : 1, boxes.length - 1);
    this.game.cloudPick = { by, boxes, need, chosen: [], ms: this.pickMs() };
    this.startPhase("cloudpick", lead + this.pickMs());
    if (this.bot && by === 1) this.botTimers.push(setTimeout(() => this.placeCloud(), lead + 1200));
  }

  // Fill in any boxes not chosen yet, cover them and start the opponent's turn.
  placeCloud() {
    const g = this.game;
    if (this.phase !== "cloudpick" || !g.cloudPick) return;
    const { chosen, boxes, need, by } = g.cloudPick;
    while (chosen.length < need) {
      const rest = boxes.filter((b) => !chosen.includes(b));
      chosen.push(rest[Math.floor(Math.random() * rest.length)]);
    }
    g.cloud = { boxes: chosen, by, id: g.seq };
    g.cloudPick = null;
    this.beginTurn();
  }

  anyConnected() {
    // a ranked clock never pauses, so leaving cannot be used to dodge a loss
    return !!this.ranked || this.players.some((p) => p && p.ws);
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
    const choice = botChoose(this.bot.level, g.board, g.pu,
      (i) => g.cloud && g.cloud.by !== 1 && g.cloud.boxes.includes(boxOf(i, this.size)));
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
    g.combo[slot] = 0;
    g.stats[slot].missed++;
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
    g.cloud = null; // clouds last one turn
    this.turnDone();
    this.beginTurn();
  }

  move(slot, i, n) {
    if (this.phase !== "playing" || this.game.turn !== slot) return;
    if (!Number.isInteger(i) || i < 0 || i >= this.size * this.size) return;
    if (!Number.isInteger(n) || n < 1 || n > this.size) return;
    const g = this.game;
    if (g.board[i]) return;
    if (g.cloud && g.cloud.by !== slot && g.cloud.boxes.includes(boxOf(i, this.size))) return; // hidden under the clouds

    if (g.sol[i] !== n) {
      if (g.shield[slot]) {
        // Second Chance: the wrong answer is forgiven, the player keeps the turn (with a fresh timer).
        g.shield[slot] = false;
        g.combo[slot] = 0;
        g.stats[slot].missed++;
        g.last = { slot, pts: 0, why: "wrong", i: -1, saved: true, cell: i };
        g.log.push(g.last);
        this.misses[slot] = 0;
        return this.beginTurn();
      }
      return this.pass(slot, "wrong", i);
    }

    const rem = Math.max(0, g.deadline - Date.now());
    // 90 stars if you answer within the first second, then 2 fewer for every full second that passes
    let pts = Math.min(90, Math.max(2, 2 * Math.ceil(rem / 1000)));
    const kind = g.pu[i] || null;                          // the power-up on this square, if any
    const effect = kind === "mystery" ? (TEST.mysteryPrize || roll(MYSTERY_ODDS)) : kind; // what it actually does
    if (effect === "stars2") pts *= 2;
    g.board[i] = n;
    g.owner[i] = slot;
    g.scores[slot] += pts;
    g.last = { slot, pts, why: "ok", i };
    // Each player has their own streak; the opponent's turns do not break it.
    g.combo[slot] = TURN_MS - rem < COMBO_MS ? g.combo[slot] + 1 : 0;
    if (g.combo[slot] >= 2) g.last.combo = g.combo[slot];
    const st = g.stats[slot];
    st.right++;
    st.fast = Math.min(st.fast, TURN_MS - rem);
    st.combo = Math.max(st.combo, g.combo[slot]);
    if (kind) st.bonus++;
    if (kind) {
      g.last.pu = kind;
      if (effect !== kind) g.last.got = effect; // what the Mystery Box gave
      g.bonus = g.bonus.filter((b) => b.cell !== i); // collected
    }
    if (effect === "steal") {
      const take = Math.min(STEAL_AMOUNT, g.scores[1 - slot]);
      g.scores[1 - slot] -= take;
      g.scores[slot] += take;
      g.last.steal = take;
      g.stats[slot].stolen += take;
    }
    if (effect === "chance") g.shield[slot] = true;
    g.log.push(g.last);
    this.misses[slot] = 0;

    if (g.board.every((v) => v)) return this.finish(-1, "solved");
    // Double Turn: the opponent's turn is skipped, so the same player goes again.
    if (effect !== "double") g.turn = 1 - slot;
    this.turnDone();   // the other bonuses count down (the collected one is already gone)
    this.fixBonuses(); // a new one appears right away, unless fewer squares are left
    g.cloud = null;    // clouds last one turn
    if (effect === "cloud") {
      const boxes = this.cloudBoxes();
      if (boxes.length) return this.startCloudPick(slot, boxes,
        (kind === "mystery" ? CLOUD_LEAD.mystery : CLOUD_LEAD.square) + (g.last.combo ? COMBO_SHOW_MS : 0));
      g.last.noroom = true;
      this.mysteryMs = MYSTERY_MS.double;
      if (kind === "mystery") return this.startPhase("mystery", this.mysteryMs);
    }
    if (kind === "mystery") {
      // Stop the game: no turn clock and no moves until the box has finished opening.
      this.mysteryMs = MYSTERY_MS[effect] + (g.last.combo ? COMBO_SHOW_MS : 0);
      return this.startPhase("mystery", this.mysteryMs);
    }
    this.beginTurn();
  }

  finish(failer, why) {
    // (awards are worked out below, from what happened during the game)
    clearTimeout(this.timer);
    this.timer = null;
    this.clearBot();
    const s = this.game.scores;
    let winner;
    if (why === "resigned" || why === "afk") winner = 1 - failer;
    else winner = s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : -1;
    this.game.awards = awards(this.game.stats);
    this.phase = "over";
    this.over = { failer, why, winner };
    this.rematch = [false, false];
    if (this.bot) this.rematch[1] = true; // the bot always accepts a rematch
    this.broadcast();
    if (this.ranked) this.report(winner).catch((e) => console.error("could not save the result", e));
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
        ranked: this.ranked ? { elo: this.ranked.players.map((p) => p.elo), result: this.ranked.result || null, friend: !!this.ranked.friend } : null,
        setup: { size: this.size, ranked: this.wantRanked, canRank: !!(this.players[0] && this.players[0].sub) },
        seq: g ? g.seq : 0,
      };
      if (g) {
        Object.assign(msg, {
          gid: this.round,
          board: g.board,
          given: g.given,
          owner: g.owner,
          pu: g.pu,
          bonus: g.bonus,
          shield: g.shield,
          scores: g.scores,
          turn: this.phase === "grace" || this.phase === "intro" ? -1 : g.turn, // hidden until the draw
          last: g.last,
          awards: g.awards,
          cloud: g.cloud,
          cloudPick: g.cloudPick,
          size: this.size,
          log: g.log,
          remaining: ["playing", "intro", "grace", "draw", "mystery", "cloudpick"].includes(this.phase) ? Math.max(0, g.deadline - Date.now()) : 0,
        });
      }
      this.sendTo(s, msg);
    }
  }
}