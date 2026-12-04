// The counter behind Jungle Box: junglebox.aaronmorais.com/api/e
//
// The game and its front page tell it what happens (see web/src/game/stats.ts) and it
// writes each note down in a D1 database, next to where in the world the request came
// from and what kind of browser sent it.
//
// It never stores an address. To count how many different visitors came in a day, it
// mixes the address with a random number that is made fresh each day and thrown away
// the day after, and keeps only the first part of the result. That is the same for one
// visitor for one day, and cannot be turned back into an address or followed from one
// day to the next.
//
// Deployed by hand through the Cloudflare API: script junglebox-stats, bound to the D1
// database junglebox as DB, on the route junglebox.aaronmorais.com/api/*. See README.md.

const EVENTS = new Set(["open", "run_start", "run_end", "run_quit", "rank_up", "screen", "error", "view", "cta"]);
const PLATFORMS = new Set(["site", "web", "ios", "android"]);
const KEEP_DAYS = 400;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};

const text = (v, max) => (typeof v === "string" && v.length > 0 ? v.slice(0, max) : null);

/** Today's random number, remembered while this copy of the worker is alive. */
let salt = { day: "", value: "" };

async function saltFor(db, day) {
  if (salt.day === day) return salt.value;
  const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)").bind(day, fresh).run();
  const row = await db.prepare("SELECT salt FROM salts WHERE day = ?").bind(day).first();
  // Yesterday's is no use to anyone now.
  await db.prepare("DELETE FROM salts WHERE day < ?").bind(day).run();
  salt = { day, value: row ? row.salt : fresh };
  return salt.value;
}

async function visitorFor(db, day, request) {
  const address = request.headers.get("cf-connecting-ip") || "";
  const agent = request.headers.get("user-agent") || "";
  const data = new TextEncoder().encode((await saltFor(db, day)) + "|" + address + "|" + agent);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...hash.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The details of one note: a few short values and nothing else. */
function tidy(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(d)) {
    if (n >= 24 || k.length > 24) break;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(v * 1000) / 1000;
    else if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, 160);
    else continue;
    n++;
  }
  return n > 0 ? JSON.stringify(out) : null;
}

async function store(db, request, body) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const cf = request.cf || {};
  const visitor = await visitorFor(db, day, request);
  const common = [
    PLATFORMS.has(body.p) ? body.p : "web",
    text(body.b, 24),
    visitor,
    text(body.s, 16),
    text(cf.country, 4),
    text(cf.region, 60),
    text(cf.city, 60),
    text(cf.asOrganization, 80),
    text(request.headers.get("user-agent"), 220),
    text(body.lang, 16),
    text(body.scr, 24),
    text(body.in, 8),
    text(body.ref, 80),
  ];
  const insert = db.prepare(
    "INSERT INTO events (ts, day, event, platform, build, visitor, session, country, region, city, network, ua, lang, screen, input, ref, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const rows = [];
  for (const e of Array.isArray(body.e) ? body.e.slice(0, 30) : []) {
    if (!e || !EVENTS.has(e.n)) continue;
    rows.push(insert.bind(now, day, e.n, ...common, tidy(e.d)));
  }
  if (rows.length > 0) await db.batch(rows);
  // Notes are kept for about a year. One call in a few hundred does the sweeping.
  if (Math.random() < 0.004) await db.prepare("DELETE FROM events WHERE ts < ?").bind(now - KEEP_DAYS * 86400000).run();
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (url.pathname !== "/api/e" || request.method !== "POST") return new Response("Not here.", { status: 404, headers: CORS });
    try {
      const raw = await request.text();
      if (raw.length <= 12000) {
        const body = JSON.parse(raw);
        if (body && typeof body === "object") ctx.waitUntil(store(env.DB, request, body).catch((err) => console.log("not stored:", String(err))));
      }
    } catch {
      // Not a note we can read. Nothing to say about it.
    }
    return new Response(null, { status: 204, headers: CORS });
  },
};
