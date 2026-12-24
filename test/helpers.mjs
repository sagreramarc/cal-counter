// Servidor de prueba: la misma lógica de api/, con Postgres en memoria y claves propias en lugar de las de Google.
import { PGlite } from "@electric-sql/pglite";
import { generateKeyPair, SignJWT } from "jose";
import { createApi, SCHEMA } from "../api/_core.js";

export const CLIENT = "test-client";
let shared;
export async function testApi() {
  const pg = await (shared ||= (async () => { const p = new PGlite(); for (const s of SCHEMA) await p.query(s); return p; })());
  await pg.query("TRUNCATE users CASCADE");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const api = createApi({
    clientId: CLIENT, keys: publicKey,
    db: {
      query: async (t, p) => (await pg.query(t, p)).rows,
      transaction: (list) => pg.transaction(async (tx) => { const out = []; for (const [t, p] of list) out.push((await tx.query(t, p)).rows); return out; }),
    },
  });
  const credential = (sub, over = {}) =>
    new SignJWT({ email: `${sub}@example.com`, given_name: sub, ...over.claims }).setProtectedHeader({ alg: "RS256" }).setSubject(sub)
      .setIssuer(over.iss || "https://accounts.google.com").setAudience(over.aud || CLIENT).setIssuedAt().setExpirationTime(over.exp || "1h").sign(over.key || privateKey);
  const routes = { "GET me": api.me, "DELETE me": api.deleteAccount, "POST login": api.login, "POST logout": api.logout, "POST sync": api.sync };
  return { pg, credential, handle: (req) => (routes[`${req.method} ${new URL(req.url).pathname.replace("/api/", "")}`] || (() => new Response("", { status: 404 })))(req) };
}
