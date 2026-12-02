import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const coreRequire = createRequire(resolve("../../packages/core/package.json"));

const worker = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
const sqlWasm = coreRequire.resolve("sql.js/dist/sql-wasm-browser.wasm");

await mkdir(resolve("public"), { recursive: true });
await copyFile(worker, resolve("public/pdf.worker.min.mjs"));
await copyFile(sqlWasm, resolve("public/sql-wasm.wasm"));
