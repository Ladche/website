import { createServer } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { chromium } from "@playwright/test";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const outDir = resolve("out");
const cvPublicDir = resolve("public", "cv");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const rel = decodeURIComponent(url.pathname);
  const path = resolve(outDir, `.${rel}`);
  if (path !== outDir && !path.startsWith(`${outDir}${sep}`)) {
    res.writeHead(400).end("Bad Request");
    return;
  }
  const selected = rel.endsWith("/") ? join(path, "index.html") : path;
  const body = await readFile(selected).catch(() => null);
  if (!body) {
    res.writeHead(404).end("Not Found");
    return;
  }
  res.writeHead(200, { "content-type": mime[extname(selected)] ?? "application/octet-stream" }).end(body);
});

await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const port = typeof address === "object" && address ? address.port : 4179;
await mkdir(cvPublicDir, { recursive: true });

let browser;
try {
  await stat(join(outDir, "en/cv/index.html"));
  browser = await chromium.launch();
  const context = await browser.newContext();
  for (const locale of ["en", "cs"]) {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/${locale}/cv/`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    const targetPath = join(cvPublicDir, `Ladislav-Vavra-CV-${locale}.pdf`);
    await page.pdf({
      path: targetPath,
      format: "A4",
      preferCSSPageSize: true,
      printBackground: true,
    });
    const bytes = new Uint8Array(await readFile(targetPath));
    const byteLength = bytes.byteLength;
    const doc = await pdfjsLib.getDocument({ data: bytes, useWorkerFetch: false, isEvalSupported: false }).promise;
    console.log(`Generated ${targetPath} (${doc.numPages} page(s), ${byteLength} bytes)`);
    if (doc.numPages < 1) {
      throw new Error(`Expected at least one page for ${locale}, got ${doc.numPages} pages.`);
    }
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
