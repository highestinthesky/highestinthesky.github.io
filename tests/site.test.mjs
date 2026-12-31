import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = async f => JSON.parse(await readFile(new URL(`../data/${f}.json`, import.meta.url)));
const [graph, map, me] = await Promise.all(["graph", "connections", "intro"].map(read)), ids = new Set(graph.nodes.map(n => n.id));

test("private repos appear only if approved, and never show code", () => {
  for (const n of graph.nodes.filter(n => n.private)) {
    assert.ok(map.privateOk[n.id], `${n.id} is private and not approved`);
    assert.equal(n.files.length, 0); assert.equal(n.sha, null); assert.equal(n.description, map.privateOk[n.id].description);
  }
});
test("repos on the leave-out list stay out", () => { for (const id of map.leaveOut) assert.ok(!ids.has(id), id); });
test("every link joins two repos on the graph", () => { for (const l of graph.links) { assert.ok(ids.has(l.a) && ids.has(l.b)); assert.ok(l.why && graph.kinds[l.kind]); } });
test("the update didn't come back empty", () => { assert.ok(graph.nodes.length >= 20); assert.ok(Object.keys(graph.calendar).length > 350); assert.ok(me.name && me.email); });
