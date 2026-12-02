import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

const root = resolve("out");
const basePath = process.env.BASE_PATH ?? "";
// Mirror GitHub Pages content types; Next.js static export only performs client-side
// (RSC) navigations when its .txt payloads are served as text/plain.
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
  ".map": "application/json",
};

async function notFound(response) {
  const page = await readFile(join(root, "404.html")).catch(() => null);
  if (page) response.writeHead(404, { "content-type": mime[".html"], "cache-control": "no-store" }).end(page);
  else response.writeHead(404).end("Not Found");
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    if (basePath && pathname !== basePath && !pathname.startsWith(`${basePath}/`)) {
      response.writeHead(404).end("Not Found");
      return;
    }
    const relative = basePath ? pathname.slice(basePath.length) || "/" : pathname;
    const path = resolve(root, `.${relative}`);
    if (path !== root && !path.startsWith(`${root}${sep}`)) {
      response.writeHead(400).end("Bad Request");
      return;
    }
    // GitHub Pages redirects directory URLs that lack a trailing slash.
    if (!relative.endsWith("/") && await stat(path).then((entry) => entry.isDirectory()).catch(() => false)) {
      response.writeHead(301, { location: `${url.pathname}/${url.search}` }).end();
      return;
    }
    const selected = relative.endsWith("/") ? resolve(path, "index.html") : path;
    const body = await readFile(selected).catch(() => null);
    if (!body) { await notFound(response); return; }
    response.writeHead(200, { "content-type": mime[extname(selected)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
  } catch {
    response.writeHead(400).end("Bad Request");
  }
}).listen(4173, "127.0.0.1");
