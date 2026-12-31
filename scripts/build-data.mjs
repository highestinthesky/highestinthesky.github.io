// Rebuilds data/graph.json from GitHub. Run: npm run update
// Hand-kept inputs: data/connections.json (links, groups) and data/notes/<owner>__<repo>.md
// A private repo is skipped unless it is listed in privateOk. Even then its files, commit id and own description stay out. Needs the gh CLI, signed in.
// The daily job on GitHub can only see public repos. There, private repos and private contributions keep their last known numbers.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, access } from "node:fs/promises";
const run = promisify(execFile), USER = "highestinthesky";
const here = new URL("../data/", import.meta.url);
const gh = async (path, ...extra) => JSON.parse((await run("gh", ["api", path, ...extra], { maxBuffer: 1 << 28 })).stdout);
const map = JSON.parse(await readFile(new URL("connections.json", here)));
const before = await readFile(new URL("graph.json", here), "utf8").then(JSON.parse, () => ({ nodes: [], calendar: {} })), today = new Date().toISOString().slice(0, 10);
// Every commit counts for less as it ages: half after 30 days. This sets the bubble size.
const heatOf = days => +Object.entries(days).reduce((s, [d, n]) => s + n * 2 ** (-Math.max(0, new Date(today) - new Date(d)) / 864e5 / 30), 0).toFixed(2);
// Some commits are not linked to the GitHub account, so match the author name as well.
const isMine = c => c.author?.login === USER || /^(haolun( zhang)?|highestinthesky)$/i.test(c.commit.author.name);
// Settings and notes for AI coding tools are left out of the code view.
const toolFile = /(^|\/)(\.claude[^\/]*|\.agents|\.codex|\.hallmark|\.superpowers|CLAUDE\.md|AGENTS\.md)(\/|$)/i;
const fileKey = id => id.replace("/", "__");

const own = (await gh(`users/${USER}/repos?per_page=100`)).map(r => r.full_name);
const outside = new Map(map.outside.map(o => [o.repo, o.group]));
const ids = [...own, ...outside.keys(), ...Object.keys(map.privateOk)].filter(id => !map.leaveOut.includes(id));

async function repo(id) {
  const r = await gh(`repos/${id}`);
  const ok = map.privateOk[id];
  if (r.private && !ok) return null;
  const branch = r.default_branch;
  const [commits, head, tree] = await Promise.all([
    gh(`repos/${id}/commits?per_page=100`, "--paginate", "--slurp").then(p => p.flat().filter(isMine)),
    gh(`repos/${id}/commits/${encodeURIComponent(branch)}`),
    r.private ? { tree: [] } : gh(`repos/${id}/git/trees/${encodeURIComponent(branch)}?recursive=1`),
  ]);
  const days = {};
  for (const c of commits) { const d = c.commit.author.date.slice(0, 10); days[d] = (days[d] || 0) + 1; }
  if (!(id in map.care)) console.warn("No care score for", id, "- using 4");
  const [owner, name] = id.split("/");
  const home = (r.homepage || "").trim();
  let live = ok?.hideLive ? null : home ? (/^https?:/.test(home) ? home : `https://${home}`) : r.has_pages ? `https://${owner}.github.io/${name}/` : null;
  let embeds = false;
  if (live) {
    const look = () => fetch(live, { signal: AbortSignal.timeout(12000) }).catch(() => null);
    let res = await look(); if (!res?.ok) res = await look();
    if (!res?.ok) live = null;
    else embeds = !res.headers.get("x-frame-options") && !/frame-ancestors/.test(res.headers.get("content-security-policy") || "");
  }
  const notes = await readFile(new URL(`notes/${fileKey(id)}.md`, here), "utf8").catch(() => "");
  const shot = await access(new URL(`shots/${fileKey(id)}.jpg`, here)).then(() => true, () => false);
  return {
    id, name, owner, group: ok?.group || map.groupOverrides[id] || outside.get(id) || (r.fork ? "other" : "mine"),
    private: r.private, description: ok?.description || map.descriptions[id] || r.description, language: r.language, fork: r.fork ? r.parent?.full_name : null,
    started: Object.keys(days).sort()[0] || r.created_at.slice(0, 10), pushed: r.pushed_at.slice(0, 10),
    commits: commits.length, heat: heatOf(days), care: map.care[id] ?? 4, abandoned: map.abandoned.includes(id) || undefined, days, live, embeds, shot: shot && !!live, notes: notes.trim(),
    sha: r.private ? null : head.sha, truncated: tree.truncated,
    files: tree.tree.filter(f => f.type === "blob" && !toolFile.test(f.path)).map(f => [f.path, f.size]),
  };
}
async function calendar() {
  const q = `{user(login:"${USER}"){contributionsCollection{contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const { data } = await gh("graphql", "-f", `query=${q}`);
  return Object.fromEntries(data.user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays.map(d => [d.date, d.contributionCount])));
}
const [cal, ...repos] = await Promise.all([calendar(), ...ids.map(id => repo(id).catch(e => {
  if (/HTTP 409/.test(e.stderr)) return null; // an empty repo
  if (!/HTTP 404/.test(e.stderr)) throw e;
  // Out of sight: keep an approved private repo as it was, and drop anything else.
  const old = map.privateOk[id] && before.nodes.find(n => n.id === id && n.private);
  return old ? { ...old, heat: heatOf(old.days) } : null;
}))]);
if (process.env.CI) for (const d in cal) cal[d] = Math.max(cal[d], before.calendar[d] || 0);
const nodes = repos.filter(Boolean).sort((a, b) => a.started.localeCompare(b.started));
const known = new Set(nodes.map(n => n.id));
const links = map.links.filter(l => known.has(l.a) && known.has(l.b));
if (links.length < map.links.length) console.warn(`${map.links.length - links.length} link(s) skipped: repo missing or private`);
await writeFile(new URL("graph.json", here), JSON.stringify({ built: today, groups: map.groups, kinds: map.kinds, calendar: cal, nodes, links }));
for (const n of nodes) console.log(n.group.padEnd(9), n.id.padEnd(48), String(n.commits).padStart(4), n.files.length, n.live || "", n.embeds ? "embeds" : "");
console.log("contributions", Object.values(cal).reduce((a, b) => a + b, 0), "days", Object.keys(cal).length);
