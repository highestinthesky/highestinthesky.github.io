// Local preview that can also save. Shows the site and lets you type your intro and notes on the page.
// Run from the repo root: npm start
// Only this computer can reach it. The published site has no editing.
import { createServer } from "node:http";
import { readFile, writeFile, rename, stat, mkdir } from "node:fs/promises";
import { resolve, join, extname, sep } from "node:path";

const root = resolve("."), data = join(root, "data"), port = +process.argv[2] || 8383;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

// Write beside the file, then swap it in, so a crash never leaves half a file.
async function put(file, text) { await writeFile(file + ".tmp", text); await rename(file + ".tmp", file); }

async function save({ id, text }) {
  if (typeof id !== "string" || typeof text !== "string") return 400;
  text = text.replace(/\r\n/g, "\n").trim();
  if (id === "intro") {
    const file = join(data, "intro.json"), me = JSON.parse(await readFile(file, "utf8"));
    me.lines = text ? text.split(/\n\s*\n/) : []; me.placeholder = !text;
    await put(file, JSON.stringify(me, null, 2) + "\n");
    return 204;
  }
  const file = join(data, "graph.json"), graph = JSON.parse(await readFile(file, "utf8")), node = graph.nodes.find(n => n.id === id);
  if (!node) return 404;
  await mkdir(join(data, "notes"), { recursive: true });
  await put(join(data, "notes", id.replace("/", "__") + ".md"), text ? text + "\n" : "");
  node.notes = text; await put(file, JSON.stringify(graph));
  return 204;
}

let queue = Promise.resolve();
createServer(async (req, res) => {
  const end = (code, body, head) => { res.writeHead(code, { "cache-control": "no-store", ...head }); res.end(body); };
  try {
    // Refuse other sites that try to reach this server through the browser.
    if (!hosts.has(req.headers.host)) return end(403);
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/edit") {
      if (req.method === "GET") return end(204);
      if (req.method !== "POST" || !hosts.has((req.headers.origin || "").replace("http://", "")) || req.headers["content-type"] !== "application/json") return end(403);
      let body = ""; for await (const part of req) { body += part; if (body.length > 1e5) return end(413); }
      const job = queue.then(() => save(JSON.parse(body))); queue = job.catch(() => {});
      return end(await job);
    }
    if (req.method !== "GET" && req.method !== "HEAD") return end(405);
    const path = decodeURIComponent(url.pathname); let file = resolve(root, "." + path);
    if ((file !== root && !file.startsWith(root + sep)) || path.split("/").some(p => p.startsWith("."))) return end(404);
    if ((await stat(file)).isDirectory()) { if (!path.endsWith("/")) return end(301, "", { location: url.pathname + "/" + url.search }); file = join(file, "index.html"); }
    const body = await readFile(file); end(200, req.method === "HEAD" ? "" : body, { "content-type": types[extname(file)] || "application/octet-stream" });
  } catch (e) {
    if (e.code === "ENOENT") return end(404, "Not found");
    console.error(e); end(500);
  }
}).listen(port, "localhost", () => console.log(`http://localhost:${port}/`));
