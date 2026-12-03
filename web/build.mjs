// Build script for Jungle Box. No bundler config beyond this file.
//   node build.mjs           production build into dist/
//   node build.mjs --serve   build, then serve dist/ on http://localhost:8123
//   node build.mjs --test    compile test/*.test.ts into dist-test/ for `node --test`
import { build } from "esbuild";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const args = new Set(process.argv.slice(2));

if (args.has("--test")) {
  await rm("dist-test", { recursive: true, force: true });
  const tests = (await readdir("test")).filter((f) => f.endsWith(".test.ts")).map((f) => join("test", f));
  await build({
    entryPoints: tests,
    outdir: "dist-test",
    bundle: true,
    platform: "node",
    format: "esm",
    outExtension: { ".js": ".mjs" },
    logLevel: "warning",
  });
  process.exit(0);
}

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("static", "dist", { recursive: true });
await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/game.js",
  bundle: true,
  format: "iife",
  target: ["es2019", "safari14"],
  minify: !args.has("--debug"),
  sourcemap: args.has("--debug") ? "inline" : false,
  logLevel: "warning",
});

// Stamp the bundle hash into index.html so browsers never serve a stale game.js.
const js = await readFile("dist/game.js");
const hash = createHash("sha256").update(js).digest("hex").slice(0, 10);
let html = await readFile("dist/index.html", "utf8");
html = html.replaceAll("__BUILD__", hash);
await writeFile("dist/index.html", html);
console.log(`built dist/ (game.js ${(js.length / 1024).toFixed(0)} KB, build ${hash})`);

if (args.has("--serve")) {
  const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".woff2": "font/woff2",
    ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
  };
  createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (path.endsWith("/")) path += "index.html";
      const data = await readFile(join("dist", path));
      res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  }).listen(8123, () => console.log("serving on http://localhost:8123"));
}
