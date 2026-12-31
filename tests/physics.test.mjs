import test from "node:test";
import assert from "node:assert/strict";
import { balls, restingPlace, holeOf } from "../physics.js";
const wall = 1.4, frame = 1 / 60, setup = count => { const size = Math.min(.28, 1.4 * 1.1 / Math.sqrt(count)), b = balls(count, size, 1.05, .7); b.rest(1, wall); return { b, size }; };
const o = { open: 1, closing: false, wall, wallAt: () => wall, reach: .05 };
const closest = b => { let m = Infinity; for (let i = 0; i < b.x.length; i++) for (let j = 0; j < i; j++) m = Math.min(m, Math.hypot(b.x[i] - b.x[j], b.y[i] - b.y[j])); return m; };
const off = b => Math.max(...b.x.map((v, j) => Math.hypot(v - b.hx[j], b.y[j] - b.hy[j])));
const stir = (b, frames, each = () => {}) => { for (let f = 0; f < frames; f++) { const a = f * .09, r = wall * (.88 + .2 * Math.sin(f * .37)); b.step(frame, { ...o, pointer: { x: Math.cos(a) * r, y: Math.sin(a) * r, r: .12 } }); each(); } };

test("commits don't overlap while parting", () => { for (const count of [1, 2, 7, 40, 165, 400]) { const { size } = setup(count); for (let u = 0; u <= 1; u += .1) { const p = Array.from({ length: count }, (_, j) => { const [r, a] = restingPlace(j, count, u, { disc: 1.05, wall, size, turn: 0 }); return [Math.cos(a) * r, Math.sin(a) * r]; }); let m = Infinity; for (let i = 0; i < count; i++) for (let j = 0; j < i; j++) m = Math.min(m, Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])); assert.ok(m >= size * .98, `${count} at ${u.toFixed(1)}: ${(m / size).toFixed(2)}`); } } });
test("nothing leaves the bubble, however hard it's stirred", () => { for (const count of [7, 165, 400]) { const { b } = setup(count); stir(b, 400, () => { for (let j = 0; j < count; j++) assert.ok(Math.hypot(b.x[j], b.y[j]) <= wall + 1e-9); }); } });
test("a commit that is hit knocks its neighbours", () => { const { b, size } = setup(2); b.x.set([0, size * 1.5]); b.y.set([1, 1]); b.vx.set([3, 0]); b.vy.fill(0); for (let f = 0; f < 6; f++) b.step(frame, o); assert.ok(b.vx[1] > 1 && b.vx[0] < b.vx[1]); });
test("commits keep moving after the pointer leaves, then settle", () => { const { b, size } = setup(40); stir(b, 60); const speed = () => Math.max(...b.vx.map((v, j) => Math.hypot(v, b.vy[j]))); for (let f = 0; f < 20; f++) b.step(frame, o); assert.ok(speed() > .1); assert.ok(off(b) > size * .5, "not snapped back"); for (let f = 0; f < 900; f++) b.step(frame, o); assert.ok(speed() < .02, `still ${speed()}`); assert.ok(closest(b) > size * .97); });
test("the middle clears again for the words", () => { const { b, size } = setup(165); stir(b, 200); for (let f = 0; f < 420; f++) b.step(frame, o); const hole = holeOf(165, wall, size); assert.ok(Math.min(...b.x.map((v, j) => Math.hypot(v, b.y[j]))) > hole * .85); });
