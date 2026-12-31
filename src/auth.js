// Checks a "Sign in with Google" token on the server, so nobody can fake a name.
// The browser sends a signed token; we verify the signature with Google's public keys.
let keys = null, keysUntil = 0;

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

async function googleKey(kid) {
  if (!keys || Date.now() > keysUntil || !keys.some((k) => k.kid === kid)) {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if (!res.ok) throw new Error("could not load Google keys");
    keys = (await res.json()).keys;
    keysUntil = Date.now() + 60 * 60 * 1000;
  }
  return keys.find((k) => k.kid === kid);
}

// Returns { sub, name } for a valid token, otherwise null. `sub` is the account's permanent id.
export async function verifyGoogle(token, clientId) {
  try {
    const [head, body, sig] = String(token).split(".");
    const h = json(head), p = json(body);
    if (h.alg !== "RS256" || p.aud !== clientId || !p.sub || p.exp * 1000 < Date.now()) return null;
    if (p.iss !== "https://accounts.google.com" && p.iss !== "accounts.google.com") return null;
    const jwk = await googleKey(h.kid);
    if (!jwk) return null;
    const algo = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", jwk, algo, false, ["verify"]);
    const ok = await crypto.subtle.verify(algo, key, bytes(sig), new TextEncoder().encode(`${head}.${body}`));
    return ok ? { sub: p.sub, name: p.name || p.given_name || "Player" } : null;
  } catch {
    return null;
  }
}