// Servidor local con nube de prueba: npm run dev, y abre http://localhost:5174
// /credencial?u=nombre da una credencial inventada para probar (solo vale aquí): calGoogle({ credential })
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize } from "node:path";
import { testApi } from "./helpers.mjs";

const PORT = 5174, ROOT = new URL("..", import.meta.url);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const srv = await testApi();
http.createServer(async (q, s) => {
  const url = new URL(q.url, `http://${q.headers.host}`);
  if (url.pathname.startsWith("/api/")) {
    const body = []; for await (const c of q) body.push(c);
    const r = await srv.handle(new Request(url, { method: q.method, headers: q.headers, body: body.length ? Buffer.concat(body) : undefined }));
    s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text());
  }
  if (url.pathname === "/credencial") { s.writeHead(200); return s.end(await srv.credential(url.searchParams.get("u") || "marc")); }
  const p = normalize(url.pathname === "/" ? "/index.html" : url.pathname);
  try {
    const f = await readFile(new URL("." + p.replaceAll("\\", "/"), ROOT));
    s.writeHead(200, { "content-type": TYPES[extname(p)] || "text/plain", "cache-control": "no-store" }); s.end(f);
  } catch { s.writeHead(404); s.end(); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
