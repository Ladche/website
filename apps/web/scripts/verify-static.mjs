import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { getVisiblePageSlugs, siteFeatures } from "../src/config/visibility.mjs";

const output = join(process.cwd(), "out");
const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");
const routes = getVisiblePageSlugs();
const failures = [];
const nextAssetPattern = new RegExp(`(?:href|src)="${basePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\/_next\/`);

for (const locale of ["en", "cs"]) {
  if (!siteFeatures.resources) {
    const hidden = await stat(join(output, locale, "resources", "index.html")).then(() => true).catch(() => false);
    if (hidden) failures.push(`${locale}/resources: hidden route leaked into public static output`);
  }
  for (const route of routes) {
    const file = join(output, locale, route, "index.html");
    try {
      const html = await readFile(file, "utf8");
      if (!html.includes(`<html lang="${locale}"`)) failures.push(`${locale}/${route}: incorrect lang metadata`);
      if ((html.match(/<h1(?:\s|>)/g) ?? []).length !== 1) failures.push(`${locale}/${route}: expected exactly one page heading`);
      if (!html.includes(`href="${basePath}/${locale}/`)) failures.push(`${locale}/${route}: locale links missing expected base path`);
      if (!nextAssetPattern.test(html)) failures.push(`${locale}/${route}: Next.js assets missing expected base path`);
    } catch {
      failures.push(`${locale}/${route}: missing static HTML file`);
    }
  }
}

try {
  const rootHtml = await readFile(join(output, "index.html"), "utf8");
  if (!rootHtml.includes('<html lang="en"')) failures.push("root: English default missing");
  if ((rootHtml.match(/<h1(?:\s|>)/g) ?? []).length !== 1) failures.push("root: expected exactly one page heading");
  if (!rootHtml.includes(`href="${basePath}/en/"`)) failures.push("root: English entry link missing expected base path");
  if (!rootHtml.includes(`href="${basePath}/cs/"`)) failures.push("root: Czech entry link missing expected base path");
  if (!nextAssetPattern.test(rootHtml)) failures.push("root: Next.js assets missing expected base path");
} catch { failures.push("root: missing index.html"); }

try {
  const manifest = JSON.parse(await readFile(join(output, "manifest.webmanifest"), "utf8"));
  if (manifest.display !== "standalone" || !manifest.icons?.length) failures.push("manifest.webmanifest: not standalone or has no icons");
  for (const icon of manifest.icons ?? []) await stat(join(output, icon.src)).catch(() => failures.push(`manifest icon missing: ${icon.src}`));
  const rootHtml = await readFile(join(output, "index.html"), "utf8");
  if (!rootHtml.includes(`href="${basePath}/manifest.webmanifest"`)) failures.push("root: manifest link missing expected base path");
  if (/choose your language/i.test(rootHtml)) failures.push("root: language chooser must not exist");
} catch { failures.push("manifest.webmanifest: missing or invalid"); }
try {
  const notFoundHtml = await readFile(join(output, "404.html"), "utf8");
  if (!notFoundHtml.includes('<html lang="en"')) failures.push("404.html: missing lang attribute");
  if (!notFoundHtml.includes(`href="${basePath}/en/"`) || !notFoundHtml.includes(`href="${basePath}/cs/"`)) failures.push("404.html: missing localized home links with expected base path");
} catch { failures.push("404.html: missing"); }
try {
  const robot = await readFile(join(output, "robots.txt"), "utf8");
  if (!robot.includes("User-Agent: *")) failures.push("robots.txt: missing crawler rules");
} catch { failures.push("robots.txt: missing"); }
try {
  const sitemap = await readFile(join(output, "sitemap.xml"), "utf8");
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    const origin = process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
    if (!sitemap.includes(`${origin}/en/`) || !sitemap.includes(`${origin}/cs/`)) failures.push("sitemap.xml: missing configured locale URLs");
  }
} catch { failures.push("sitemap.xml: missing"); }

try {
  const sw = await readFile(join(output, "sw.js"), "utf8");
  if (!sw.includes("personal-web-static-") || !sw.includes(`${basePath}/en/tools/loyalty/`)) {
    failures.push("sw.js: missing expected cache or base-path precache entries");
  }
  await stat(join(output, "sql-wasm.wasm"));
  await stat(join(output, "cv/Ladislav-Vavra-CV-en.pdf"));
  await stat(join(output, "cv/Ladislav-Vavra-CV-cs.pdf"));
} catch { failures.push("sw.js, sql-wasm.wasm or static CV PDFs: missing"); }

async function walk(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const file = join(path, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (/\.(?:env|sqlite|db|pem|key)$/i.test(entry.name)) failures.push(`forbidden artifact file: ${file.slice(output.length + 1)}`);
  }
}
await walk(output);
if (!await stat(output).then((result) => result.isDirectory()).catch(() => false)) failures.push("static output directory missing");
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Verified ${routes.length * 2} localized routes, single page headings, English root without a language chooser, 404 page, manifest, base-path assets, robots, and artifact policy (basePath="${basePath}").`);
}
