// Ranked play: keeps every signed-in player's Elo and pairs up players who are waiting.
// There is one Ladder for the whole game.
import { DurableObject } from "cloudflare:workers";
import { verifyGoogle } from "./auth.js";

export const START_ELO = 1000;
const K = 32;          // the biggest swing in one match
const MIN_ELO = 100;

// The rating system. Winning points get smaller the higher you are; losing points do not.
//   gain multiplier: 1000 Elo = 100%, 1500 = 67%, 2000 = 50%
export function eloChange(mine, theirs, score) { // score: 1 win, 0.5 draw, 0 loss
  const expected = 1 / (1 + 10 ** ((theirs - mine) / 400));
  let d = K * (score - expected);
  if (d > 0) d *= 1 / (1 + Math.max(0, mine - START_ELO) / 1000);
  d = Math.round(d);
  if (score === 1) return Math.max(1, d);
  if (score === 0) return Math.min(-1, d);
  return d;
}

export class Ladder extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.queue = new Map(); // ws -> { sub, name, elo, since }
    this.timer = null;
  }

  async player(sub) {
    return (await this.ctx.storage.get("p:" + sub)) || { elo: START_ELO, wins: 0, losses: 0, draws: 0, name: "" };
  }

  async fetch(request) {
    if (new URL(request.url).pathname === "/leaderboard") return this.leaderboard(request);
    // Also room-only: current ratings, for a ranked battle between friends.
    if (new URL(request.url).pathname === "/ratings") {
      const { subs } = await request.json();
      return Response.json(await Promise.all(subs.map(async (s) => (await this.player(s)).elo)));
    }
    // Only a game room can call this: outside requests never reach this path.
    if (new URL(request.url).pathname === "/result") return Response.json(await this.result(await request.json()));
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.addEventListener("message", (e) => this.join(server, e.data));
    const leave = () => this.queue.delete(server);
    server.addEventListener("close", leave);
    server.addEventListener("error", leave);
    return new Response(null, { status: 101, webSocket: client });
  }

  // The top 50 by Elo, plus your own place if you are signed in. Account ids are never sent out.
  async leaderboard(request) {
    const token = (request.headers.get("Authorization") || "").replace("Bearer ", "");
    const user = token ? await verifyGoogle(token, this.env.GOOGLE_CLIENT_ID) : null;
    const all = [...(await this.ctx.storage.list({ prefix: "p:" }))]
      .sort(([, a], [, b]) => b.elo - a.elo || b.wins - a.wins);
    const rows = all.map(([key, p], i) => ({
      rank: i + 1, name: p.name, elo: p.elo, wins: p.wins, losses: p.losses, draws: p.draws,
      you: !!user && key === "p:" + user.sub,
    }));
    const me = rows.find((r) => r.you);
    return Response.json({ rows: rows.slice(0, 50), me: me && me.rank > 50 ? me : null });
  }

  async join(ws, data) {
    if (typeof data !== "string" || data.length > 4000) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || m.t !== "queue") return;
    const user = await verifyGoogle(m.google, this.env.GOOGLE_CLIENT_ID);
    if (!user) return this.send(ws, { t: "signin" });
    const p = await this.player(user.sub);
    // one place in the queue per account (a second tab replaces the first)
    for (const [other, q] of this.queue) if (q.sub === user.sub && other !== ws) this.queue.delete(other);
    this.queue.set(ws, { sub: user.sub, name: user.name, elo: p.elo, since: Date.now() });
    this.send(ws, { t: "queued", elo: p.elo });
    await this.pair();
  }

  // Closest ratings first. The allowed gap starts at 100 and grows while you wait.
  async pair() {
    clearTimeout(this.timer);
    const waiting = [...this.queue].sort((a, b) => a[1].since - b[1].since);
    for (const [wsA, a] of waiting) {
      if (!this.queue.has(wsA)) continue;
      const gap = 100 + 25 * ((Date.now() - a.since) / 1000);
      const best = [...this.queue]
        .filter(([ws, q]) => ws !== wsA && Math.abs(q.elo - a.elo) <= gap)
        .sort((x, y) => Math.abs(x[1].elo - a.elo) - Math.abs(y[1].elo - a.elo))[0];
      if (!best) continue;
      const [wsB, b] = best;
      this.queue.delete(wsA);
      this.queue.delete(wsB);
      const room = crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
      await this.env.ROOM.get(this.env.ROOM.idFromName(room)).fetch("https://room/setup", {
        method: "POST",
        body: JSON.stringify({ id: room, players: [a, b].map((q) => ({ sub: q.sub, elo: q.elo })) }),
      });
      this.send(wsA, { t: "match", room });
      this.send(wsB, { t: "match", room });
    }
    if (this.queue.size > 1) this.timer = setTimeout(() => this.pair(), 2000);
  }

  // A finished ranked match: update both players, once only.
  async result({ id, subs, names, winner }) {
    const done = await this.ctx.storage.get("m:" + id);
    if (done) return done;
    const players = [await this.player(subs[0]), await this.player(subs[1])];
    const out = players.map((p, s) => {
      const score = winner === -1 ? 0.5 : winner === s ? 1 : 0;
      const change = eloChange(p.elo, players[1 - s].elo, score);
      return { change, elo: Math.max(MIN_ELO, p.elo + change), key: score === 1 ? "wins" : score === 0 ? "losses" : "draws" };
    });
    const save = { ["m:" + id]: out.map(({ change, elo }) => ({ change, elo })) };
    out.forEach((o, s) => {
      save["p:" + subs[s]] = { ...players[s], name: names[s], elo: o.elo, [o.key]: players[s][o.key] + 1 };
    });
    await this.ctx.storage.put(save);
    return save["m:" + id];
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch {}
  }
}