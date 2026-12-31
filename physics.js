// The commits in an open bubble, as small balls that push each other around in the plane facing the viewer.
// Distances are in scene units and measured from the bubble's middle. Times are in seconds.
const GA = Math.PI * (3 - Math.sqrt(5)), STEP = 1 / 120;
const BOUNCE = .45, WALL_BOUNCE = .3, DRAG = 1.7, HOMING = 1.7, CLEARING = 9;

// Evenly spaced resting places. Closed, they fill a disc like a sunflower. Open, they are the outer rings of a bigger sunflower.
// Every stage in between is a sunflower too, so commits never cross on the way out.
export function restingPlace(j, count, open, { disc, wall, size, turn }) {
  const angle = GA * j + turn, share = count === 1 ? open : (j + .5) / count;
  const band = Math.min(wall * wall * .75, Math.max(count * (size * .64) ** 2, wall * wall * .27)), hole = Math.sqrt(wall * wall - band);
  const r = Math.sqrt((hole * open) ** 2 + share * (disc * disc + (band - disc * disc) * open));
  return [r, angle];
}
export const holeOf = (count, wall, size) => Math.sqrt(wall * wall - Math.min(wall * wall * .75, Math.max(count * (size * .64) ** 2, wall * wall * .27)));

export function balls(count, size, disc, turn) {
  const x = new Float64Array(count), y = new Float64Array(count), vx = new Float64Array(count), vy = new Float64Array(count), hx = new Float64Array(count), hy = new Float64Array(count), nx = new Float64Array(count), ny = new Float64Array(count);
  const sway = { x: 0, y: 0, vx: 0, vy: 0 }, swing = { x: 0, y: 0 }; const seat = Int32Array.from({ length: count }, (_, j) => j); let started = false, shut = true, last = null, pairs = [];
  const place = (open, wall, wallAt) => { for (let j = 0; j < count; j++) { const [r, a] = restingPlace(seat[j], count, open, { disc, wall, size, turn }), k = 1 + (wallAt(a) / wall - 1) * open; nx[j] = Math.cos(a) * r * k; ny[j] = Math.sin(a) * r * k; } };
  const rest = (open, wall, wallAt = () => wall) => { for (let j = 0; j < count; j++) seat[j] = j; place(open, wall, wallAt); x.set(nx); y.set(ny); hx.set(nx); hy.set(ny); vx.fill(0); vy.fill(0); swing.x = swing.y = sway.x = sway.y = sway.vx = sway.vy = 0; started = true; last = null; };

  let pick = 48271 + count;
  const trade = (a, b) => {
    const now = (x[a] - hx[a]) ** 2 + (y[a] - hy[a]) ** 2 + (x[b] - hx[b]) ** 2 + (y[b] - hy[b]) ** 2, then = (x[a] - hx[b]) ** 2 + (y[a] - hy[b]) ** 2 + (x[b] - hx[a]) ** 2 + (y[b] - hy[a]) ** 2;
    if (then >= now - size * size * .05) return; const s = seat[a], u = hx[a], v = hy[a]; seat[a] = seat[b]; hx[a] = hx[b]; hy[a] = hy[b]; seat[b] = s; hx[b] = u; hy[b] = v;
  };
  // open: 0 to 1. wall: how far a ball's middle can go on average. wallAt(angle): the same, following the rippling skin.
  // pointer: { x, y, r } or null. reach: how far the big bubble itself may be nudged.
  function step(dt, { open, closing, wall, wallAt, pointer, reach }) {
    if (!started) rest(open, wall, wallAt);
    // On the way back in, every commit heads for its own spot in the spiral again.
    if (closing && !shut) { for (let j = 0; j < count; j++) seat[j] = j; place(open, wall, wallAt); hx.set(nx); hy.set(ny); } shut = closing;
    // The skin and the opening move the resting places, and the balls ride along.
    place(open, wall, wallAt); for (let j = 0; j < count; j++) { x[j] += nx[j] - hx[j]; y[j] += ny[j] - hy[j]; } hx.set(nx); hy.set(ny);
    const n = Math.max(1, Math.ceil(dt / STEP - .01)), s = dt / n, solid = !closing, hole = holeOf(count, wall, size) * open, top = wall * 5;
    if (!pointer) last = null; const from = last || pointer; last = pointer && { x: pointer.x, y: pointer.y };
    const pvx = pointer ? Math.max(-top, Math.min(top, (pointer.x - from.x) / dt)) : 0, pvy = pointer ? Math.max(-top, Math.min(top, (pointer.y - from.y) / dt)) : 0;
    if (solid) {
      let fast = pointer ? Math.hypot(pvx, pvy) : 0; for (let j = 0; j < count; j++) fast = Math.max(fast, Math.hypot(vx[j], vy[j]));
      const near = (size * 1.3 + 2 * Math.min(fast, top) * dt) ** 2; pairs = []; for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) { const dx = x[b] - x[a], dy = y[b] - y[a]; if (dx * dx + dy * dy < near) pairs.push(a, b); }
      // A ball takes whichever free place is handy: neighbours trade when that leaves both closer.
      for (let k = 0; k < pairs.length; k += 2) trade(pairs[k], pairs[k + 1]);
      for (let k = 0; k < count; k++) { const a = k, b = Math.floor((pick = (pick * 16807) % 2147483647) / 2147483647 * count); if (a !== b) trade(a, b); }
    }
    for (let i = 0; i < n; i++) {
      const homing = HOMING + (1 - open) * 90, drag = Math.exp(-(DRAG + (1 - open) * 18) * s);
      // The big bubble swings back to its place. What's inside lags behind until the skin catches it.
      sway.vx += (-swing.x * 48 - sway.vx * 6.5) * s; sway.vy += (-swing.y * 48 - sway.vy * 6.5) * s;
      swing.x += sway.vx * s; swing.y += sway.vy * s; const far = Math.hypot(swing.x, swing.y), soft = far > 1e-9 ? reach * Math.tanh(far / reach) / far : 0; // Softer the further it goes.
      const sx = swing.x * soft - sway.x, sy = swing.y * soft - sway.y; sway.x += sx; sway.y += sy;
      for (let j = 0; j < count; j++) {
        let ax = (hx[j] - x[j]) * homing, ay = (hy[j] - y[j]) * homing; const r = Math.hypot(x[j], y[j]);
        if (solid && r < hole * .97) { const out = CLEARING * (hole - r) * open; ax += (r > 1e-4 ? x[j] / r : Math.cos(GA * j)) * out; ay += (r > 1e-4 ? y[j] / r : Math.sin(GA * j)) * out; }
        vx[j] = (vx[j] + ax * s) * drag; vy[j] = (vy[j] + ay * s) * drag; const v = Math.hypot(vx[j], vy[j]); if (v > top) { vx[j] *= top / v; vy[j] *= top / v; }
        x[j] += vx[j] * s - sx * open; y[j] += vy[j] * s - sy * open;
      }
      if (!solid && open < .02) continue;
      // The pointer sweeps along the line it travelled, so a quick flick can't jump over a ball.
      const ax = pointer ? from.x + (pointer.x - from.x) * i / n : 0, ay = pointer ? from.y + (pointer.y - from.y) * i / n : 0, bx = pointer ? (pointer.x - from.x) / n : 0, by = pointer ? (pointer.y - from.y) / n : 0, bb = bx * bx + by * by;
      for (let round = 0; round < 5; round++) {
        if (solid) for (let k = 0; k < pairs.length; k += 2) {
          const a = pairs[k], b = pairs[k + 1], dx = x[b] - x[a], dy = y[b] - y[a], q = dx * dx + dy * dy; if (q >= size * size) continue;
          const d = Math.sqrt(q) || 1e-6, ux = dx / d, uy = dy / d, push = (size - d) * .5; x[a] -= ux * push; y[a] -= uy * push; x[b] += ux * push; y[b] += uy * push;
          const hit = (vx[a] - vx[b]) * ux + (vy[a] - vy[b]) * uy; if (hit > 0) { const p = hit * (1 + (hit > wall * .08 ? BOUNCE : 0)) * .5; vx[a] -= ux * p; vy[a] -= uy * p; vx[b] += ux * p; vy[b] += uy * p; }
        }
        if (pointer && solid) for (let j = 0; j < count; j++) {
          const t = bb ? Math.max(0, Math.min(1, ((x[j] - ax) * bx + (y[j] - ay) * by) / bb)) : 1, cx = ax + bx * t, cy = ay + by * t, room = pointer.r + size / 2; let dx = x[j] - cx, dy = y[j] - cy; const d = Math.hypot(dx, dy); if (d >= room) continue;
          if (d < 1e-4) { dx = Math.cos(GA * j); dy = Math.sin(GA * j); } else { dx /= d; dy /= d; }
          x[j] = cx + dx * room; y[j] = cy + dy * room; const hit = (pvx - vx[j]) * dx + (pvy - vy[j]) * dy; if (hit > 0) { vx[j] += dx * hit * .85; vy[j] += dy * hit * .85; }
        }
        // The skin comes last, so nothing ever ends a step outside it.
        for (let j = 0; j < count; j++) {
          const r = Math.hypot(x[j], y[j]); if (r < wall * .9) continue; const w = wallAt(Math.atan2(y[j], x[j])); if (r <= w) continue; const ux = x[j] / r, uy = y[j] / r; x[j] = ux * w; y[j] = uy * w;
          const hit = vx[j] * ux + vy[j] * uy; if (hit > 0) { const p = hit * (1 + (hit > wall * .08 ? WALL_BOUNCE : 0)), m = 14 + count * .5; vx[j] -= ux * p; vy[j] -= uy * p; sway.vx += ux * p / m; sway.vy += uy * p / m; }
        }
      }
      // Pushing on the skin from inside moves the whole bubble a little.
      if (pointer && solid) { const px = ax + bx, py = ay + by, r = Math.hypot(px, py), press = r + pointer.r - wall; if (press > 0 && r < wall * 1.05) { sway.vx += px / r * press * 12 * s; sway.vy += py / r * press * 12 * s; } }
    }
  }
  return { x, y, vx, vy, hx, hy, sway, rest, step };
}
