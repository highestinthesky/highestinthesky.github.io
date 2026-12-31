// Page content, scroll-to-graph hand-off, camera, picking and the repo view.
// A look (theme) supplies build(), pose(), and optional update() and highlight().
import * as T from "./vendor/three.module.min.js";

export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
};
const $ = s => document.querySelector(s);
const plural = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
const day = d => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const month = d => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
// Zero speed and zero acceleration at both ends, so nothing starts or stops with a jolt.
export const smooth = k => k * k * k * (k * (k * 6 - 15) + 10);
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function calendar(days, label, from, to, unit = "commit") {
  const start = new Date(from + "T12:00"); start.setDate(start.getDate() - start.getDay());
  const end = new Date(to + "T12:00"), counts = Object.values(days), top = Math.max(...counts, 1);
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  let col = 0, last = -1;
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 && +d !== +start) col++;
    const key = iso(d), n = days[key] || 0, r = document.createElementNS(NS, "rect");
    const level = n ? clamp(Math.ceil(4 * Math.log(n + 1) / Math.log(top + 1)), 1, 4) : 0;
    for (const [k, v] of Object.entries({ x: col * 13, y: 18 + d.getDay() * 13, width: 11, height: 11, class: "c" + level })) r.setAttribute(k, v);
    r.dataset.tip = `${n ? plural(n, unit) : `No ${unit}s`} on ${day(key)}`; svg.append(r);
    if (d.getMonth() !== last && d.getDay() === 0 && d.getDate() < 15) {
      last = d.getMonth();
      const m = document.createElementNS(NS, "text"); m.setAttribute("x", col * 13); m.setAttribute("y", 11);
      m.textContent = d.toLocaleDateString("en-US", { month: "short" }); svg.append(m);
    }
  }
  svg.setAttribute("viewBox", `0 0 ${(col + 1) * 13 + 14} 110`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label);
  svg.style.maxWidth = (col + 1) * 13 * 1.6 + 14 + "px";
  return h("div", { class: "cal", tabindex: 0, role: "group", "aria-label": label }, svg);
}

// The year strip, folded into two rows of six months on narrow screens so it always fits.
function fold(svg, two) {
  const at = e => { e.at ??= [+e.getAttribute("x") / 13, +e.getAttribute("y")]; return e.at; }, all = [...svg.children], cols = Math.max(...all.map(e => at(e)[0])) + 1, half = two ? Math.ceil(cols / 2) : cols;
  for (const e of all) { const [c, y] = at(e), low = c >= half; e.setAttribute("x", (low ? c - half : c) * 13); e.setAttribute("y", y + (low ? 122 : 0)); }
  svg.setAttribute("viewBox", `0 0 ${half * 13 + (two ? 0 : 14)} ${two ? 232 : 110}`);
}

// Small deterministic force layout. The hub stays at the origin.
export function layout(nodes, links, o = {}) {
  const { spread = 60, hub = 9, link = 4.5, flat = 1, group = .02, steps = 420 } = o;
  const order = [...nodes].sort((a, b) => a.group.localeCompare(b.group)), g = Math.PI * (3 - Math.sqrt(5));
  order.forEach((n, i) => {
    const y = 1 - 2 * (i + .5) / order.length, r = Math.sqrt(1 - y * y);
    n.pos = new T.Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r).multiplyScalar(hub); n.v = new T.Vector3();
  });
  const by = new Map(nodes.map(n => [n.id, n])), d = new T.Vector3();
  for (let s = 0; s < steps; s++) {
    const heat = 1 - s / steps;
    for (const a of nodes) {
      for (const b of nodes) if (a !== b) {
        d.subVectors(a.pos, b.pos); const q = Math.max(d.lengthSq(), .5);
        a.v.addScaledVector(d, (a.group === b.group ? 2.4 : 1) * spread * .0025 * (1 + a.r + b.r) / q);
        if (a.group === b.group) a.v.addScaledVector(d, -group * .1);
      }
      const len = a.pos.length() || 1; a.v.addScaledVector(a.pos, (hub - len) / len * .06);
    }
    for (const l of links) {
      const a = by.get(l.a), b = by.get(l.b); d.subVectors(b.pos, a.pos);
      const len = d.length() || 1, f = (len - link - a.r - b.r) / len * .05; a.v.addScaledVector(d, f); b.v.addScaledVector(d, -f);
    }
    for (const n of nodes) { n.pos.addScaledVector(n.v, heat); n.v.multiplyScalar(.6); }
  }
  for (const n of nodes) n.pos.y *= flat;
}

// Bubbles sit all around the center. Care sets the distance; links and crowding only decide the direction.
// Each pair is also kept apart as seen from the opening view, and nothing opens in front of the center.
export function shells(nodes, links, { near, far, hub, view }) {
  const g = Math.PI * (3 - Math.sqrt(5)), by = new Map(nodes.map(n => [n.id, n])), d = new T.Vector3(), D = far * 3;
  const out = new T.Vector3(Math.sin(view.theta) * Math.sin(view.phi), Math.cos(view.phi), Math.cos(view.theta) * Math.sin(view.phi));
  const right = new T.Vector3(0, 1, 0).cross(out).normalize(), up = out.clone().cross(right);
  // Repos joined by links are a family. The big families each start on their own side and pairs start next to each other, so lines don't tangle.
  const joined = new Map(nodes.map(n => [n.id, n.id])), root = id => { while (joined.get(id) !== id) id = joined.get(id); return id; };
  for (const l of links) joined.set(root(l.a), root(l.b));
  const count = {}; for (const n of nodes) { n.family = root(n.id); count[n.family] = (count[n.family] || 0) + 1; }
  const big = Object.keys(count).filter(f => count[f] > 2).sort((a, b) => count[b] - count[a]);
  const side = new Map(big.map((f, i) => { const t = 5.4 + i * 2 * Math.PI / big.length; return [f, right.clone().multiplyScalar(Math.cos(t)).addScaledVector(up, Math.sin(t))]; }));
  [...nodes].sort((a, b) => b.care - a.care).forEach((n, i) => {
    const y = 1 - 2 * (i + .5) / nodes.length, r = Math.sqrt(1 - y * y), to = side.get(n.family);
    n.shell = Math.max(near + (far - near) * (1 - n.care / 10) ** .85, hub + n.r + .7); n.v = new T.Vector3(); n.s = [0, 0, 1];
    n.pos = new T.Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r); if (to) n.pos.multiplyScalar(count[n.family] > 2 ? 1.1 : .3).add(to); else if (count[n.family] === 2) side.set(n.family, n.pos.clone());
    n.pos.setLength(n.shell);
  });
  const STEPS = 900;
  for (let s = 0; s < STEPS; s++) {
    const heat = 1 - .85 * s / STEPS;
    for (const n of nodes) { const k = D / (D - n.pos.dot(out)); n.s = [n.pos.dot(right) * k, n.pos.dot(up) * k, k]; }
    for (const a of nodes) {
      for (const b of nodes) if (a !== b) {
        d.subVectors(a.pos, b.pos); const q = Math.max(d.length(), .3), gap = a.r + b.r + .8;
        a.v.addScaledVector(d, .12 / q ** 2 + (q < gap ? (gap - q) / q * .12 : 0));
        // Names sit under the bubbles, so leave more room above and below than at the sides.
        const x = a.s[0] - b.s[0], y = (a.s[1] - b.s[1]) * .8, w = Math.max(Math.hypot(x, y), .15), room = a.r * a.s[2] + b.r * b.s[2] + .75;
        if (w < room) a.v.addScaledVector(right, x / w * (room - w) * .18).addScaledVector(up, y / w * (room - w) * .18);
      }
      const w = Math.max(Math.hypot(a.s[0], a.s[1]), .15), clear = hub + a.r * a.s[2] + .35;
      if (w < clear) a.v.addScaledVector(right, a.s[0] / w * (clear - w) * .3).addScaledVector(up, a.s[1] / w * (clear - w) * .3);
    }
    for (const l of links) { const a = by.get(l.a), b = by.get(l.b); d.subVectors(b.pos, a.pos); const q = d.length() || 1, f = Math.max(0, q - 2 - a.r - b.r) / q * .035; a.v.addScaledVector(d, f); b.v.addScaledVector(d, -f); }
    for (const n of nodes) { n.pos.addScaledVector(n.v, heat).setLength(n.shell); n.v.multiplyScalar(.55); }
  }
}

// On this computer, through serve.mjs, the intro and notes can be typed on the page. They save as you type.
const unsaved = new Map(); let sending = Promise.resolve();
const send = (id, text) => fetch("/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, text }), keepalive: true }).then(r => { if (!r.ok) throw new Error(r.status); });
addEventListener("pagehide", () => { for (const [id, text] of unsaved) send(id, text).catch(() => {}); unsaved.clear(); });
function writer(id, text, props, onsave) {
  let timer = 0; const said = h("p", { class: "said", role: "status" });
  const save = () => {
    clearTimeout(timer); if (!unsaved.has(id)) return; const now = unsaved.get(id);
    sending = sending.then(() => send(id, now)).then(() => { if (unsaved.get(id) === now) { unsaved.delete(id); said.textContent = "Saved"; } onsave(now.trim()); },
      () => { said.textContent = "Couldn't save. Check that the local server is running, then type again."; });
  };
  const box = h("textarea", { rows: 1, spellcheck: "true", ...props, class: "write todo " + (props.class || ""), oninput: () => { unsaved.set(id, box.value); said.textContent = ""; clearTimeout(timer); timer = setTimeout(save, 600); }, onblur: save });
  box.value = unsaved.get(id) ?? text; return [box, said];
}

// Hovering or tapping a day on any commit chart says how many there were.
function dayTips() {
  const tip = h("div", { id: "tip", "aria-hidden": "true" }); document.body.append(tip); let on = null;
  const show = r => {
    if (on === r) return; on?.classList.remove("on"); on = r; tip.classList.toggle("show", !!r); if (!r) return;
    r.classList.add("on"); tip.textContent = r.dataset.tip; const b = r.getBoundingClientRect(), w = tip.offsetWidth, up = b.top - tip.offsetHeight - 8;
    tip.style.transform = `translate(${clamp(b.left + b.width / 2 - w / 2, 8, innerWidth - w - 8)}px,${up < 8 ? b.bottom + 8 : up}px)`;
  };
  const cell = e => e.target.closest?.(".cal rect") || null;
  addEventListener("pointerover", e => { if (e.pointerType !== "touch") show(cell(e)); });
  addEventListener("pointerdown", e => { if (e.pointerType === "touch") show(cell(e)); });
  addEventListener("scroll", () => show(null), { capture: true, passive: true }); addEventListener("hashchange", () => show(null));
  document.documentElement.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") show(null); });
}

export async function start(theme) {
  let data, me;
  try {
    [data, me] = await Promise.all(["data/graph.json", "data/intro.json"].map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); }));
  } catch {
    document.body.append(h("p", { class: "fail" }, "The project data didn't load. ", h("a", { href: "" }, "Reload the page"), " or see ", h("a", { href: "https://github.com/highestinthesky" }, "GitHub"), "."));
    return;
  }
  const editable = ["localhost", "127.0.0.1"].includes(location.hostname) && await fetch("/edit").then(r => r.status === 204, () => false);
  const { nodes, links } = data, byId = new Map(nodes.map(n => [n.id, n]));
  const recent = [...nodes].sort((a, b) => b.pushed.localeCompare(a.pushed));
  const calDates = Object.keys(data.calendar).sort(), total = Object.values(data.calendar).reduce((a, b) => a + b, 0);
  const near = id => links.filter(l => l.a === id || l.b === id).map(l => ({ node: byId.get(l.a === id ? l.b : l.a), why: l.why, kind: l.kind }));
  const go = id => { location.hash = "#/" + id; };

  // ---------- page ----------
  const canvas = h("canvas", { id: "stage", "aria-hidden": "true" });
  const year = h("section", { class: "year" },
    h("h2", {}, `I made ${total.toLocaleString("en-US")} contributions in the last year`),
    calendar(data.calendar, `Contribution calendar, ${total} contributions from ${day(calDates[0])} to ${day(calDates.at(-1))}`, calDates[0], calDates.at(-1), "contribution"));
  const intro = h("main", { id: "intro" },
    h("section", { class: "hello" },
      h("img", { class: "pfp", src: "data/avatar.jpg", width: 400, height: 400, alt: "" }),
      h("h1", {}, me.name), editable ? writer("intro", me.placeholder ? "" : me.lines.join("\n\n"), { class: "bio", "aria-label": "Your intro", placeholder: "Write your intro here..." }, () => { ctx.dirty = true; }) : me.placeholder ? null : me.lines.map(l => h("p", { class: "bio" }, l)),
      h("p", { class: "out" }, h("a", { href: me.github }, "GitHub"), h("a", { href: "mailto:" + me.email }, "Email"))),
    year,
    h("section", { class: "lately" }, h("h2", {}, "Lately"),
      h("ul", {}, recent.slice(0, 4).map(n => h("li", {}, h("a", { href: "#/" + n.id }, h("b", {}, n.name), h("span", {}, n.description || n.language || ""))))),
      h("p", {}, h("a", { class: "btn", href: "#/graph" }, `See all ${nodes.length} projects`))),
    h("div", { class: "runway", "aria-hidden": "true" }));
  const labels = h("div", { id: "labels" });
  const tags = nodes.map(n => { const b = h("button", { type: "button", class: "tag g-" + n.group, onclick: () => go(n.id), onfocus: () => hover(n), onblur: () => hover(null) }, n.name); labels.append(b); n.tag = b; return b; });
  const meTag = h("button", { type: "button", class: "tag me", onclick: () => { location.hash = ""; } }, me.name); labels.append(meTag);
  const listRows = () => Object.entries(data.groups).map(([k, name]) => h("section", {}, h("h3", {}, name),
    h("ul", {}, nodes.filter(n => n.group === k).reverse().map(n => h("li", {}, h("a", { href: "#/" + n.id, onclick: () => list.close() }, h("b", {}, n.name), h("span", {}, n.description || "", n.abandoned && h("b", {}, n.description ? " Abandoned" : "Abandoned"))))))));
  const list = h("dialog", { id: "list", "aria-label": "All projects" }, h("header", {}, h("h2", {}, "All projects"), h("button", { type: "button", class: "btn", onclick: () => list.close() }, "Close")), listRows());
  list.addEventListener("click", e => { if (e.target === list) list.close(); });
  const minus = h("button", { type: "button", class: "btn", "aria-label": "Zoom out", onclick: () => zoom(1.25) }, "−");
  const hud = h("nav", { id: "hud", tabindex: -1, "aria-label": "Graph" },
    h("a", { class: "btn", href: "#" }, "Back to intro"), h("button", { type: "button", class: "btn", onclick: () => list.showModal() }, "List"),
    h("span", { class: "zoom" }, minus, h("button", { type: "button", class: "btn", "aria-label": "Zoom in", onclick: () => zoom(.8) }, "+"), h("button", { type: "button", class: "btn", onclick: () => frame() }, "Reset view")));
  // The key opens on hover, on keyboard focus, or on a tap.
  const openKey = on => { key.classList.toggle("open", on); keyBtn.setAttribute("aria-expanded", on); };
  const keyBtn = h("button", { type: "button", class: "btn", "aria-expanded": "false", "aria-controls": "key-list", onfocus: () => { if (keyBtn.matches(":focus-visible")) openKey(true); }, onblur: () => openKey(false), onclick: e => { if (e.pointerType !== "mouse") openKey(!key.classList.contains("open")); } }, "Key");
  const key = h("div", { id: "key", onpointerenter: e => { if (e.pointerType === "mouse") openKey(true); }, onpointerleave: e => { if (e.pointerType === "mouse") openKey(false); } },
    h("ul", { id: "key-list", "aria-label": "Bubble colors" }, Object.entries(data.groups).filter(([k]) => k !== "other").map(([k, v]) => h("li", { class: "g-" + k }, v))), keyBtn);
  addEventListener("pointerdown", e => { if (!key.contains(e.target)) openKey(false); });
  const panel = h("section", { id: "panel", "aria-labelledby": "panel-title" });
  document.body.prepend(canvas, intro, labels, hud, key, panel, list);
  document.body.style.setProperty("--n", nodes.length); dayTips();

  const strip = year.querySelector(".cal svg"), narrow = matchMedia("(max-width: 44rem)"); strip.parentNode.removeAttribute("tabindex"); fold(strip, narrow.matches);
  narrow.addEventListener("change", () => { fold(strip, narrow.matches); theme.folded?.(); ctx.dirty = true; });
  // ---------- scene ----------
  let gl = null; const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, .1, 400);
  try { gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" }); } catch { /* handled below */ }
  const hub = { id: "me", r: theme.hub, pos: new T.Vector3() };
  for (const n of nodes) n.r = theme.size(n);
  theme.place(nodes, links);
  const ctx = { T, scene, camera, gl, nodes, links, byId, hub, data, state: "intro", mix: 0, dirty: true, calm: calm.matches };
  if (!gl) { document.documentElement.classList.add("nogl"); intro.append(h("section", { class: "plain" }, h("h2", {}, "All projects"), listRows())); }
  else await theme.build(ctx);

  const cam = { target: new T.Vector3(), theta: 0, phi: Math.PI / 2, dist: 10, ox: 0, oy: 0 }, goal = { ...cam, target: new T.Vector3() };
  let state = "intro", current = null, fly = null, lastFocus = null, overview = null, W = 1, H = 1;
  const small = () => W < 820;
  // Snug looks: the closest distance that still shows every bubble from the opening angle, clear of the buttons and names.
  const edge = { top: 70, foot: 44, side: 14 };
  const snugOy = () => -(edge.top - edge.foot) / 2 / H;
  const fitDist = () => {
    if (theme.snug) {
      const { theta, phi } = theme.view, s = Math.sin(phi), back = new T.Vector3(Math.sin(theta) * s, Math.cos(phi), Math.cos(theta) * s), right = new T.Vector3(Math.cos(theta), 0, -Math.sin(theta)), up = back.clone().cross(right);
      const t = Math.tan(camera.fov * Math.PI / 360), tx = t * camera.aspect * (1 - 2 * edge.side / W), ty = t * (1 - (edge.top + edge.foot) / H);
      return Math.max(...nodes.map(n => n.pos.dot(back) + Math.max((Math.abs(n.pos.dot(right)) + n.r * 1.08) / tx, (Math.abs(n.pos.dot(up)) + n.r * 1.08) / ty)));
    }
    const R = Math.max(...nodes.map(n => n.pos.length() + n.r)) * (camera.aspect < 1 ? theme.fitSmall ?? Math.max(theme.fit, 1.15) : theme.fit), t = Math.tan(camera.fov * Math.PI / 360);
    return R / (t * Math.min(1, camera.aspect * 1.2));
  };
  const calK = () => { const b = year.getBoundingClientRect(); return clamp(1 - Math.abs(b.top + b.height / 2 - H / 2) / (H * .62), 0, 1); };
  const introPose = () => ({ target: hub.pos, ...theme.pose(clamp(scrollY / Math.max(1, intro.offsetHeight - H), 0, 1), calK(), { W, H, small: small(), camera }) });
  const reach = Math.max(...nodes.map(n => n.pos.length() + n.r));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function setGoal(p) { const { target, ...rest } = p; if (target) goal.target.copy(target); Object.assign(goal, rest); ctx.dirty = true; }
  function flyTo(p, ms, wait = 0) {
    setGoal(p);
    if (calm.matches || !ms) { fly = null; cam.target.copy(goal.target); for (const k of ["theta", "phi", "dist", "ox", "oy"]) cam[k] = goal[k]; return; }
    cam.theta = goal.theta - wrap(goal.theta - cam.theta);
    const from = { ...cam, target: cam.target.clone() };
    // Between two distant bubbles, back away in the middle of the trip.
    fly = { t: -wait / ms, ms, from, hop: state === "repo" ? Math.max(0, from.target.distanceTo(goal.target) - Math.abs(from.dist - goal.dist) * 2) * .7 : 0 };
  }
  const frame = (ms = 1500, wait = 0) => flyTo({ target: hub.pos, theta: theme.view?.theta ?? .5, phi: theme.view?.phi ?? 1.25, dist: fitDist(), ox: 0, oy: theme.snug ? snugOy() : small() ? .03 : theme.view?.oy ?? 0 }, ms, wait);
  const farthest = () => fitDist() * (theme.snug ? 1 : 1.12);
  function zoom(f) { fly = null; goal.dist = clamp(goal.dist * f, theme.hub * 1.6, farthest()); ctx.dirty = true; }

  let hot = null;
  function hover(n) {
    if (hot === n) return; hot = n; ctx.dirty = true; canvas.style.cursor = n ? "pointer" : "";
    const lit = n ? new Set([n.id, ...near(n.id).map(x => x.node.id)]) : null;
    for (const m of nodes) m.tag.classList.toggle("lit", !!lit?.has(m.id)), m.tag.classList.toggle("dim", !!lit && !lit.has(m.id));
    theme.highlight?.(n, lit);
  }

  // ---------- routing: the address holds the state, so Back works ----------
  let queued = 0, armed = false;
  const staged = () => theme.staged && gl && !calm.matches;
  function tell() {
    armed = false; document.documentElement.classList.add("told"); panel.inert = false; ctx.dirty = true;
    $("#panel-title").focus({ preventScroll: true });
  }
  function hush() { clearTimeout(queued); armed = false; ctx.parted = false; document.documentElement.classList.remove("told"); panel.inert = true; }
  function route() {
    const id = decodeURIComponent(location.hash.replace(/^#\/?/, "")), was = state;
    const node = byId.get(id); state = ctx.state = node ? "repo" : id === "graph" ? "graph" : "intro";
    const root = document.documentElement; root.dataset.state = state;
    if (list.open) list.close();
    const out = state !== "intro"; root.classList.remove("held"); openKey(false);
    intro.inert = out && !!gl; labels.inert = state !== "graph"; hud.inert = state !== "graph"; hush(); hover(null);
    if (node) {
      if (was === "graph") { overview = { target: goal.target.clone(), theta: goal.theta, phi: goal.phi, dist: goal.dist, ox: goal.ox, oy: goal.oy }; lastFocus = node; }
      const open = () => {
        current = node; ctx.open = node.id; fill(node);
        const f = theme.focus({ node, W, H, small: small(), camera });
        // A staged look keeps the viewing angle, so the zoom is one straight glide.
        const at = theme.staged ? { theta: goal.theta, phi: clamp(goal.phi, .9, 1.9) } : { theta: Math.atan2(node.pos.x, node.pos.z), phi: clamp(Math.acos(node.pos.y / (node.pos.length() || 1)), .9, 1.9) };
        flyTo({ target: node.pos, ...at, ...f }, theme.staged ? (was === "intro" ? 3200 : 2600) : was === "intro" ? 2000 : 1100);
        if (staged()) armed = true; else { ctx.parted = true; tell(); }
      };
      if (was === "repo" && staged()) queued = setTimeout(open, 420); else open();
    } else if (state === "graph") {
      panel.querySelector("iframe")?.remove();
      const wait = was === "repo" && staged() ? 250 : 0, back = theme.staged ? 2300 : 900;
      if (was === "repo" && overview) flyTo(overview, back, wait); else frame(was === "intro" ? 3200 : back, wait);
      if (was === "repo") (lastFocus || current)?.tag.focus({ preventScroll: true });
      else if (document.activeElement === document.body || intro.contains(document.activeElement)) hud.focus({ preventScroll: true });
    } else {
      if (was !== "intro") { scrollTo({ top: 0, behavior: "instant" }); overview = null; flyTo(introPose(), 2600); if (fly) root.classList.add("held"); }
    }
    ctx.dirty = true;
  }
  addEventListener("hashchange", route);
  addEventListener("scroll", () => {
    if (state !== "intro" || !gl) return;
    if (!fly) setGoal(introPose());
    // The end of the intro has left the lower half of the screen: pull the camera out.
    if ($(".lately").getBoundingClientRect().bottom < H * .5) location.hash = "#/graph";
  }, { passive: true });
  panel.addEventListener("scroll", () => { ctx.dirty = true; }, { passive: true });
  addEventListener("keydown", e => { if (e.key === "Escape" && state === "repo" && !list.open) location.hash = "#/graph"; });

  // ---------- drag, pinch, pick ----------
  const pts = new Map(); let moved = 0, pinch = null, swing = [0, 0, 0];
  const ray = new T.Raycaster(), sph = new T.Sphere(), hit = new T.Vector3();
  const pick = e => {
    const all = [hub, ...nodes]; ray.setFromCamera(new T.Vector2(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2), camera);
    let best = null, d = Infinity;
    for (const n of all) { sph.set(n.pos, Math.max(n.r * 1.12, .75)); if (ray.ray.intersectSphere(sph, hit)) { const q = hit.distanceTo(camera.position); if (q < d) d = q, best = n; } }
    // Names never block a bubble. A name only counts when there is no bubble under the pointer.
    return best || boxes.find(b => e.clientX >= b[0] && e.clientX <= b[2] && e.clientY >= b[1] && e.clientY <= b[3])?.n || null;
  };
  const pan = (dx, dy) => {
    const s = 2 * goal.dist * Math.tan(camera.fov * Math.PI / 360) / H, e = camera.matrixWorld.elements;
    goal.target.x += (-dx * e[0] + dy * e[4]) * s; goal.target.y += (-dx * e[1] + dy * e[5]) * s; goal.target.z += (-dx * e[2] + dy * e[6]) * s;
    goal.target.clampLength(0, reach * .7);
  };
  canvas.addEventListener("pointerdown", e => { if (state !== "graph") return; canvas.setPointerCapture(e.pointerId); if (!pts.size) moved = 0; pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = null; fly && (fly = null, setGoal({ ...cam, target: cam.target.clone() })); });
  canvas.addEventListener("pointermove", e => {
    if (state !== "graph") return;
    const p = pts.get(e.pointerId);
    if (!p) { if (e.pointerType === "mouse") { const n = pick(e); hover(n === hub ? null : n); } return; }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], len = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(pinch / len); pinch = len; pan(dx / 2, dy / 2);
    } else if (e.buttons & 2 || e.shiftKey) pan(dx, dy);
    else { goal.theta -= dx * .0055; goal.phi = clamp(goal.phi - dy * .0055, .15, Math.PI - .15); const gone = Math.max(8, e.timeStamp - swing[2]); swing = [swing[0] * .6 + dx / gone * .4, swing[1] * .6 + dy / gone * .4, e.timeStamp]; }
    ctx.dirty = true;
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; pinch = null;
    // Let a flick glide to a stop.
    if (!pts.size && !calm.matches && e.timeStamp - swing[2] < 60) { goal.theta -= clamp(swing[0], -2, 2) * .0055 * 260; goal.phi = clamp(goal.phi - clamp(swing[1], -2, 2) * .0055 * 260, .15, Math.PI - .15); ctx.dirty = true; } swing = [0, 0, 0];
    if (e.type === "pointerup" && moved < 8 && e.button === 0 && !pts.size) { const n = pick(e); if (n === hub) location.hash = ""; else if (n) go(n.id); }
  };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", () => hover(null));
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("wheel", e => { if (state === "graph") { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -60, 60) * .0016)); } }, { passive: false });

  // ---------- repo view ----------
  function fill(n) {
    const near_ = near(n.id), tabs = [["about", "About"], n.live && ["site", "Live site"], !n.private && ["code", "Code"]].filter(Boolean);
    const kept = Object.keys(n.days).sort(), panes = {};
    let from = n.started; const min = new Date(data.built + "T12:00"); min.setDate(min.getDate() - 7 * 26); if (from > iso(min)) from = iso(min);
    panes.about = h("div", {},
      h("div", { class: "cols" },
        h("section", {}, h("h3", {}, "My notes"), editable ? writer(n.id, n.notes, { "aria-label": `My notes on ${n.name}`, placeholder: "No notes, add them here..." }, t => { n.notes = t; }) : n.notes ? n.notes.split(/\n\s*\n/).map(p => h("p", {}, p)) : h("p", {}, "No notes")),
        h("section", {}, h("h3", {}, "Connected to"), near_.length ? h("ul", { class: "near" }, near_.map(x => h("li", { class: "k-" + x.kind }, h("a", { href: "#/" + x.node.id }, x.node.name), h("p", {}, x.why)))) : h("p", {}, "Only to me. It stands on its own."))),
      h("section", {}, h("h3", {}, n.commits ? plural(n.commits, "commit") + " by me" : "No commits under my name"),
        n.commits ? [calendar(n.days, `${n.commits} commits from ${day(kept[0])} to ${day(kept.at(-1))}`, from, data.built),
          h("p", {}, kept.length === 1 ? `All on ${day(kept[0])}.` : `${day(kept[0])} to ${day(kept.at(-1))}.`)] : h("p", {}, n.fork ? `This is a fork of ${n.fork}, which other people wrote.` : n.group === "hawk-2" ? "Built by others on the hawk² team." : "Published by the team, not by me directly.")));
    if (n.live) {
      const box = h("div", { class: "site" });
      const load = h("button", { type: "button", class: "btn", onclick: () => {
        const f = h("iframe", { src: n.live, title: `${n.name}, live site`, sandbox: "allow-scripts allow-same-origin allow-forms allow-popups", referrerpolicy: "no-referrer" });
        box.replaceChildren(f); load.remove(); f.focus();
      } }, "Use it here");
      box.append(n.shot ? h("img", { src: `data/shots/${n.id.replace("/", "__")}.jpg`, alt: `Screenshot of ${n.name}`, width: 1200, height: 750, onerror: e => e.target.replaceWith(h("p", {}, "The screenshot didn't load.")) }) : h("p", {}, "No screenshot yet."));
      panes.site = h("div", {}, h("p", { class: "row" }, n.embeds && load, h("a", { class: "btn", href: n.live, target: "_blank", rel: "noopener" }, "Open in a new tab")), box);
    }
    if (!n.private) panes.code = code(n);
    const bar = h("div", { class: "tabs", role: "tablist", "aria-label": n.name }), body = h("div", { class: "panes" });
    const show = (k, focus) => { for (const [id] of tabs) { const t = bar.querySelector("#t-" + id), on = id === k; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; panes[id].hidden = !on; if (on && focus) t.focus(); } };
    tabs.forEach(([id, name], i) => {
      bar.append(h("button", { type: "button", role: "tab", id: "t-" + id, "aria-controls": "p-" + id, onclick: () => show(id), onkeydown: e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) show(tabs[(i + d + tabs.length) % tabs.length][0], true); } }, name));
      Object.assign(panes[id], { id: "p-" + id }); panes[id].setAttribute("role", "tabpanel"); panes[id].setAttribute("aria-labelledby", "t-" + id); body.append(panes[id]);
    });
    panel.replaceChildren(h("div", { class: "inner" },
      h("header", {}, h("a", { class: "btn back", href: "#/graph" }, "Back to graph"),
        h("p", { class: "where" }, [n.owner === "highestinthesky" ? null : n.owner, n.language, `started ${month(n.started)}`].filter(Boolean).join(", ")),
        h("h2", { id: "panel-title", tabindex: -1 }, n.name),
        h("p", { class: "desc" }, n.description || "No description on GitHub yet.", n.abandoned && [/[.!?]$/.test(n.description || ".") ? " " : ". ", h("b", {}, "This project is abandoned.")]),
        h("p", { class: "row" }, n.live && h("a", { class: "btn main", href: n.live, target: "_blank", rel: "noopener" }, "Open live site"), n.private ? h("span", { class: "shut" }, "Private repo, so the code isn't shown.") : h("a", { class: "btn", href: `https://github.com/${n.id}`, target: "_blank", rel: "noopener" }, "View on GitHub"))),
      bar, body));
    panel.scrollTop = 0; show("about"); for (const c of panel.querySelectorAll(".cal")) c.scrollLeft = c.scrollWidth;
  }
  function code(n) {
    const view = h("div", { class: "view", tabindex: 0, role: "region", "aria-label": "File contents" }, h("p", {}, "Choose a file to read it here."));
    let token = 0;
    async function open(path, size, btn) {
      const mine = ++token, url = `https://raw.githubusercontent.com/${n.id}/${n.sha}/${path.split("/").map(encodeURIComponent).join("/")}`, web = `https://github.com/${n.id}/blob/${n.sha}/${path.split("/").map(encodeURIComponent).join("/")}`;
      tree.querySelector("[aria-current]")?.removeAttribute("aria-current"); btn.setAttribute("aria-current", "true");
      const top = h("p", { class: "path" }, path, " ", h("a", { href: web, target: "_blank", rel: "noopener" }, "On GitHub"));
      const say = t => view.replaceChildren(top, h("p", {}, t)); view.scrollTop = 0;
      if (small()) view.scrollIntoView({ block: "nearest" });
      if (/\.(png|jpe?g|gif|webp|svg|ico)$/i.test(path)) return view.replaceChildren(top, h("img", { src: url, alt: path, onerror: () => say("That image didn't load. Use the GitHub link instead.") }));
      if (size > 300000) return say("This file is too big to show here. Use the GitHub link instead.");
      say("Loading…");
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw 0; const text = await r.text();
        if (mine !== token) return;
        if (text.includes("\0")) return say("This file isn't text, so it can't be shown here.");
        view.replaceChildren(top, h("pre", {}, h("code", {}, text || "This file is empty.")));
      } catch { if (mine === token) say("That file didn't load. Try again, or use the GitHub link."); }
    }
    const root = { dirs: new Map(), files: [] };
    for (const [path, size] of n.files) { const bits = path.split("/"), name = bits.pop(); let at = root; for (const b of bits) { if (!at.dirs.has(b)) at.dirs.set(b, { dirs: new Map(), files: [] }); at = at.dirs.get(b); } at.files.push([name, path, size]); }
    const draw = d => h("ul", {},
      [...d.dirs].map(([name, sub]) => { const det = h("details", {}, h("summary", {}, name)); det.addEventListener("toggle", () => { if (det.open && det.children.length === 1) det.append(draw(sub)); }); return h("li", {}, det); }),
      d.files.map(([name, path, size]) => { const b = h("button", { type: "button", onclick: () => open(path, size, b) }, name); b.dataset.path = path; return h("li", {}, b); }));
    const tree = h("div", { class: "tree" }, draw(root));
    return h("div", {}, h("p", {}, n.truncated ? "Part of the codebase. GitHub has the rest." : plural(n.files.length, "file")), h("div", { class: "code" }, tree, view));
  }

  // ---------- loop ----------
  function size() {
    W = innerWidth; H = innerHeight; camera.aspect = W / H;
    if (gl) { gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(W, H, false); }
    if (state === "intro") flyTo(introPose(), 0); else if (state === "graph") frame(0); else flyTo(theme.focus({ node: current, W, H, small: small(), camera }), 0);
    theme.resize?.(ctx, W, H); ctx.dirty = true;
  }
  const v = new T.Vector3(), boxes = [];
  function place() {
    const show = state === "graph" ? 1 : 0; boxes.length = 0;
    const all = [[hub, meTag], ...nodes.map(n => [n, n.tag])].map(([n, tag]) => { v.copy(n.pos).project(camera); const d = camera.position.distanceTo(n.pos); return { n, tag, x: (v.x + 1) * W / 2, y: (1 - v.y) * H / 2, d, px: n.r / (d * Math.tan(camera.fov * Math.PI / 360)) * H / 2, ok: v.z < 1 }; }).sort((a, b) => (b.n === hub) - (a.n === hub) || (b.n === hot) - (a.n === hot) || (b.n.care ?? 0) - (a.n.care ?? 0) || a.d - b.d);
    for (const o of all) {
      o.tag.w ||= o.tag.offsetWidth; const w = o.tag.w, top = o.y + o.px + 5, on = o.x > -20 && o.x < W + 20; if (on) o.x = clamp(o.x, w / 2 + 4, W - w / 2 - 4); const b = [o.x - w / 2, top, o.x + w / 2, top + 22];
      const clash = !o.ok || (o.n !== hot && boxes.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]));
      o.tag.classList.toggle("tucked", clash); if (!clash) { b.n = o.n; boxes.push(b); }
      o.tag.style.transform = `translate(${(o.x - w / 2).toFixed(1)}px,${top.toFixed(1)}px)`;
    }
    labels.style.opacity = show;
  }
  let then = performance.now();
  function tick(now) {
    requestAnimationFrame(tick); const dt = Math.min(now - then, 50); then = now;
    let busy = false;
    if (fly) {
      fly.t += dt / fly.ms; const k = smooth(clamp(fly.t, 0, 1)), d0 = fly.from.dist, d1 = goal.dist;
      cam.dist = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * k);
      // Slide the target in step with the zoom, so the chosen bubble never drifts out of view.
      const near1 = smooth(clamp(Math.abs(d1 / d0 - 1) * 1.4 - .3, 0, 1)), slide = d0 === d1 ? k : 1 - (cam.dist - d1) / (d0 - d1);
      cam.target.lerpVectors(fly.from.target, goal.target, k + (slide - k) * near1); cam.dist += fly.hop * Math.sin(Math.PI * k) ** 2;
      for (const p of ["theta", "phi", "ox", "oy"]) cam[p] = fly.from[p] + (goal[p] - fly.from[p]) * k;
      if (fly.t >= 1) fly = null; busy = true;
    } else {
      const by = ms => calm.matches ? 1 : 1 - Math.exp(-dt / ms), turn = by(pts.size ? 70 : 300), move = by(pts.size ? 70 : 240), z = by(230); let gap = cam.target.distanceTo(goal.target); cam.target.lerp(goal.target, move);
      for (const p of ["theta", "phi", "dist", "ox", "oy"]) { gap += Math.abs(goal[p] - cam[p]); cam[p] += (goal[p] - cam[p]) * (p === "dist" ? z : p === "ox" || p === "oy" ? move : turn); }
      busy = gap > .0004;
    }
    const want = state === "intro" ? 0 : 1; if (ctx.mix !== want) { ctx.mix = calm.matches ? want : clamp(ctx.mix + Math.sign(want - ctx.mix) * dt / 2200, 0, 1); busy = true; }
    // Coming back to the intro, the words wait until the big bubble has settled.
    if (state === "intro" && (!fly || fly.t > .96)) document.documentElement.classList.remove("held");
    minus.setAttribute("aria-disabled", state === "graph" && goal.dist >= farthest() * .999);
    if (!busy && !ctx.dirty && !(theme.live && !calm.matches)) return;
    ctx.dirty = false; ctx.calK = state === "intro" ? calK() : 0; ctx.dist = cam.dist; ctx.W = W; ctx.H = H;
    const s = Math.sin(cam.phi); camera.position.set(Math.sin(cam.theta) * s, Math.cos(cam.phi), Math.cos(cam.theta) * s).multiplyScalar(cam.dist).add(cam.target);
    camera.lookAt(cam.target); camera.setViewOffset(W, H, cam.ox * W, cam.oy * H, W, H); camera.updateMatrixWorld();
    if (theme.update?.(ctx, dt, now) === true) ctx.dirty = true;
    gl.render(scene, camera); if (ctx.mix > 0) place(); else labels.style.opacity = 0;
    // The commits part while the camera is still gliding in. The text waits for both.
    if (armed && (!fly || fly.t > .3)) ctx.parted = true;
    if (armed && ctx.parted && (ctx.partK ?? 1) > .8 && (!fly || fly.t > .9)) tell();
  }
  addEventListener("resize", size); calm.addEventListener("change", () => { ctx.calm = calm.matches; ctx.dirty = true; });
  document.fonts?.ready.then(() => { [meTag, ...tags].forEach(t => { t.w = 0; }); ctx.dirty = true; });
  canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); if (!list.open && state === "graph") list.showModal(); });
  history.scrollRestoration = "manual";
  if (gl) {
    size();
    // Draw everything once, out of sight, so the first pull-out doesn't stall while the graphics card catches up.
    const culled = []; scene.traverse(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    camera.position.set(0, 0, 60); camera.lookAt(0, 0, 0); gl.render(scene, camera); for (const o of culled) o.frustumCulled = true;
    requestAnimationFrame(tick);
  } else { W = innerWidth; H = innerHeight; }
  route(); if (state === "intro" && gl) flyTo(introPose(), 0);
  window.__graph = { ctx, cam, goal, get state() { return state; }, get flying() { return !!fly; } };
  for (const c of document.querySelectorAll(".cal")) c.scrollLeft = c.scrollWidth;
  document.documentElement.classList.add("ready");
}
