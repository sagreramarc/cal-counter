// Lógica del servidor: sesión con Google y sincronización por registros.
// Recibe la base de datos y las claves de Google desde fuera, para poder probarla sin internet.
import { createHash, randomBytes } from "node:crypto";
import { jwtVerify } from "jose";

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, email text, name text, rev bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sessions (hash text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL)`,
  // v es el JSON tal cual lo manda la app (null = borrado); rev ordena los cambios de cada usuario.
  `CREATE TABLE IF NOT EXISTS items (user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, k text NOT NULL, v text, rev bigint NOT NULL, PRIMARY KEY (user_id, k))`,
  `CREATE INDEX IF NOT EXISTS items_rev ON items (user_id, rev)`,
];

const DAYS = 180;
const MAX_ITEMS = 1000, MAX_VALUE = 60_000, MAX_USER_ITEMS = 100_000;
const sha = (t) => createHash("sha256").update(t).digest("hex");
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const cookie = (req, value, days) =>
  `cc_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${days * 86400}${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;
const token = (req) => (req.headers.get("cookie") || "").match(/(?:^|;\s*)cc_session=([\w-]{20,})/)?.[1];

// db: { query(text, params) -> filas, transaction([[text, params], …]) -> [filas, …] }
export function createApi({ db, clientId, keys }) {
  async function session(req) {
    const t = token(req);
    if (!t) return null;
    const [u] = await db.query(
      `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = $1 AND s.expires_at > now()`, [sha(t)]);
    return u || null;
  }
  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

  // Solo se aceptan cambios pedidos desde la propia app (evita que otra web use tu sesión).
  function sameOrigin(req) {
    const o = req.headers.get("origin");
    if (!o) return false;
    try { return new URL(o).host === (req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host); } catch { return false; }
  }
  const guard = (fn) => async (req) => {
    try {
      if (req.method !== "GET" && !sameOrigin(req)) return json({ error: "origin" }, 403);
      return await fn(req);
    } catch (e) {
      console.error(e);
      return json({ error: "server" }, 500);
    }
  };
  const body = async (req) => { try { return (await req.json()) || {}; } catch { return {}; } };

  return {
    me: guard(async (req) => {
      const u = token(req) ? await session(req) : null;
      return json({ clientId: clientId || null, user: u && publicUser(u) });
    }),

    login: guard(async (req) => {
      if (!clientId) return json({ error: "not_configured" }, 503);
      const { credential } = await body(req);
      let p;
      try {
        ({ payload: p } = await jwtVerify(String(credential || ""), keys, {
          audience: clientId, issuer: ["https://accounts.google.com", "accounts.google.com"], algorithms: ["RS256"],
        }));
      } catch (e) {
        if (e?.code === "ERR_JWKS_TIMEOUT") throw e;
        return json({ error: "bad_credential" }, 401);
      }
      const [u] = await db.query(
        `INSERT INTO users (id, email, name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET email = excluded.email, name = excluded.name RETURNING id, email, name`,
        [p.sub, p.email || "", p.given_name || p.name || ""]);
      const t = randomBytes(32).toString("base64url");
      await db.transaction([
        [`DELETE FROM sessions WHERE expires_at < now()`, []],
        [`INSERT INTO sessions (hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${DAYS} days')`, [sha(t), u.id]],
      ]);
      return json({ user: publicUser(u) }, 200, { "set-cookie": cookie(req, t, DAYS) });
    }),

    logout: guard(async (req) => {
      const t = token(req);
      if (t) await db.query(`DELETE FROM sessions WHERE hash = $1`, [sha(t)]);
      return json({ ok: true }, 200, { "set-cookie": cookie(req, "", 0) });
    }),

    deleteAccount: guard(async (req) => {
      const u = await session(req);
      if (!u) return json({ error: "login" }, 401);
      await db.query(`DELETE FROM users WHERE id = $1`, [u.id]);
      return json({ ok: true }, 200, { "set-cookie": cookie(req, "", 0) });
    }),

    // { uid, since, changes: [{ k, v, soft }] } -> { rev, items: [{ k, v }] }
    // Guarda los cambios y devuelve todo lo posterior a `since`. Con soft, lo que ya
    // hay en la nube manda (también si es un borrado).
    sync: guard(async (req) => {
      const u = await session(req);
      if (!u) return json({ error: "login" }, 401);
      const { uid, since = 0, changes = [] } = await body(req);
      if (uid !== u.id) return json({ error: "other_account" }, 409);
      const ok = Number.isSafeInteger(since) && since >= 0 && Array.isArray(changes) && changes.length <= MAX_ITEMS &&
        changes.every((c) => c && typeof c.k === "string" && c.k.length <= 200 && (c.v === null || (typeof c.v === "string" && c.v.length <= MAX_VALUE)));
      if (!ok || new Set(changes.map((c) => c.k)).size !== changes.length) return json({ error: "bad_request" }, 400);

      const steps = [];
      if (changes.length) {
        const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM items WHERE user_id = $1`, [u.id]);
        if (n + changes.length > MAX_USER_ITEMS) return json({ error: "full" }, 413);
        // El UPDATE bloquea la fila del usuario: dos dispositivos a la vez se guardan uno detrás de otro.
        steps.push([`UPDATE users SET rev = rev + 1 WHERE id = $1`, [u.id]]);
        steps.push([
          `INSERT INTO items (user_id, k, v, rev)
           SELECT u.id, c.k, c.v, u.rev FROM users u, json_to_recordset($2::json) AS c(k text, v text, soft boolean) WHERE u.id = $1
           ON CONFLICT (user_id, k) DO UPDATE SET v = excluded.v, rev = excluded.rev
           WHERE NOT (items.k = ANY($3::text[]))`,
          [u.id, JSON.stringify(changes), changes.filter((c) => c.soft).map((c) => c.k)]]);
      }
      steps.push([`SELECT u.rev::text AS rev, i.k, i.v FROM users u LEFT JOIN items i ON i.user_id = u.id AND i.rev > $2 WHERE u.id = $1 ORDER BY i.rev`, [u.id, since]]);
      const rows = (await db.transaction(steps)).at(-1);
      return json({ rev: +(rows[0]?.rev || 0), items: rows.filter((r) => r.k != null).map((r) => ({ k: r.k, v: r.v })) });
    }),
  };
}
