import { createHash } from "node:crypto";
import { readdir, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";

const outDir = join(process.cwd(), "out");
const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "";
const owner = process.env.GITHUB_REPOSITORY?.split("/")[0] ?? "";
const defaultBasePath =
  process.env.GITHUB_PAGES === "true" && repository !== "" && repository !== `${owner}.github.io`
    ? `/${repository}`
    : "";
const rawBasePath = process.env.GITHUB_PAGES_BASE_PATH !== undefined ? process.env.GITHUB_PAGES_BASE_PATH : defaultBasePath;
const basePath = rawBasePath.replace(/\/+$/, "");

// Precache core offline-first routes, static JS/CSS chunks, and manifest without flooding initial connections;
// remaining pages, fonts, and WASM/PDF workers are cached on first visit.
const CORE_HTML = new Set([
  "index.html",
  "en/index.html",
  "cs/index.html",
  "en/tools/loyalty/index.html",
  "cs/tools/loyalty/index.html",
  "en/tools/lists/index.html",
  "cs/tools/lists/index.html",
  "en/tools/scratchpad/index.html",
  "cs/tools/scratchpad/index.html",
]);

async function collectFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? posix.join(prefix, entry.name) : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(full, rel)));
    } else if (
      CORE_HTML.has(rel) ||
      rel === "manifest.webmanifest" ||
      rel === "icons/icon-192.png" ||
      (rel.startsWith("_next/static/chunks/") && /\.(?:js|css)$/i.test(entry.name))
    ) {
      files.push(rel);
    }
  }
  return files;
}

const files = (await collectFiles(outDir)).sort();
const urls = new Set();
for (const file of files) {
  if (file === "index.html") {
    urls.add(`${basePath}/`);
  } else if (file.endsWith("/index.html")) {
    urls.add(`${basePath}/${file.slice(0, -"index.html".length)}`);
  } else {
    urls.add(`${basePath}/${file}`);
  }
}

const precacheList = [...urls].sort();
const digest = createHash("sha256").update(precacheList.join("\n")).digest("hex").slice(0, 12);
const cacheName = `personal-web-static-${digest}`;

const swSource = `// Generated at static build time for offline PWA support (no user uploads or external origins cached).
const CACHE_NAME = ${JSON.stringify(cacheName)};
const CACHE_PREFIX = "personal-web-static-";
const BASE_PATH = ${JSON.stringify(basePath)};
const PRECACHE_URLS = ${JSON.stringify(precacheList, null, 2)};

async function precacheInBatches(cache, urls, batchSize) {
  for (let i = 0; i < urls.length; i += batchSize) {
    const slice = urls.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (url) => {
        try {
          const response = await fetch(url);
          if (response.ok) await cache.put(url, response);
        } catch {
          // Skip transient errors so remaining assets still precache.
        }
      }),
    );
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await precacheInBatches(cache, PRECACHE_URLS, 2);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

function isImmutableAsset(pathname) {
  return (
    pathname.startsWith(BASE_PATH + "/_next/static/") ||
    pathname.startsWith(BASE_PATH + "/icons/") ||
    pathname === BASE_PATH + "/pdf.worker.min.mjs" ||
    pathname === BASE_PATH + "/sql-wasm.wasm"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === BASE_PATH + "/sw.js") return;

  if (isImmutableAsset(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response("Offline", { status: 503, statusText: "Offline" });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === "navigate") {
        const fallback =
          (await caches.match(BASE_PATH + "/en/", { ignoreSearch: true })) ||
          (await caches.match(BASE_PATH + "/", { ignoreSearch: true })) ||
          (await caches.match(BASE_PATH + "/404.html", { ignoreSearch: true }));
        if (fallback) return fallback;
      }
      return new Response("Offline", { status: 503, statusText: "Offline" });
    }
  })());
});
`;

await writeFile(join(outDir, "sw.js"), swSource, "utf8");
console.log(`Generated sw.js (${precacheList.length} precached URLs, cache="${cacheName}", basePath="${basePath}").`);
