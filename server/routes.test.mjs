import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ROUTE_TABLE, OUTSIDE_TABLE, routeIndex } from "./routes.mjs";

const plugin = fs.readFileSync(new URL("./plugin.mjs", import.meta.url), "utf8");
const groups = [...new Set([...plugin.matchAll(/parts\[0\] === "([a-z0-9-]+)"/g)].map((m) => m[1]))];

test("every /api group in plugin.mjs has a row in the route table", () => {
  const listed = new Set(ROUTE_TABLE.map((r) => r.path.split("/")[2]));
  const missing = groups.filter((g) => !listed.has(g));
  assert.deepEqual(missing, [], `add rows to server/routes.mjs for: ${missing.join(", ")}`);
});
test("every module the table names exists", () => {
  for (const r of [...ROUTE_TABLE, ...OUTSIDE_TABLE]) assert.ok(fs.existsSync(new URL(`../${r.module}`, import.meta.url)), `${r.path}: ${r.module} is missing`);
});
test("every row says what it is", () => {
  for (const r of [...ROUTE_TABLE, ...OUTSIDE_TABLE]) {
    assert.ok(["local", "proxy", "stream", "relay"].includes(r.kind), `${r.path}: kind ${r.kind}`);
    assert.ok(r.methods.length && r.about.length > 5, `${r.path}: methods and about`);
  }
});
test("GET /api/ answers the table, and points engines at the relay", () => {
  const i = routeIndex();
  assert.ok(i.api.some((r) => r.path === "/api/relay" && r.kind === "relay"));
  assert.match(i.engines, /\/api\/relay/);
});
