import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ROUTE_TABLE, OUTSIDE_TABLE, routeIndex } from "./routes.mjs";

// every /api group, and the file that answers it: plugin.mjs (the route table itself) and each route file in server/routes/
const groupsIn = (file) => [...new Set([...fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(/parts\[0\] === "([a-z0-9-]+)"/g)].map((m) => m[1]))];
const routeFiles = fs.readdirSync(new URL("./routes/", import.meta.url)).filter((f) => f.endsWith(".mjs") && f !== "index.mjs" && f !== "run.mjs").map((f) => `server/routes/${f}`);
const answered = routeFiles.flatMap((file) => groupsIn(file).map((group) => ({ group, file })));
const groupOf = (r) => r.path.split("/")[2];

test("every /api group has a row in the route table", () => {
  const listed = new Set(ROUTE_TABLE.map(groupOf));
  const missing = [...answered.map((a) => a.group), ...groupsIn("server/plugin.mjs")].filter((g) => !listed.has(g));
  assert.deepEqual(missing, [], `add rows to server/routes.mjs for: ${missing.join(", ")}`);
});
test("every row names the route file that answers its group", () => {
  for (const { group, file } of answered)
    for (const r of ROUTE_TABLE.filter((row) => groupOf(row) === group)) assert.equal(r.routes, file, `${r.path} is answered in ${file}`);
});
test("each group is answered in one route file", () => {
  const where = new Map();
  for (const { group, file } of answered) {
    assert.ok(!where.has(group) || where.get(group) === file, `${group} is in ${where.get(group)} and ${file}`);
    where.set(group, file);
  }
});
test("plugin.mjs asks every route file", () => {
  const index = fs.readFileSync(new URL("./routes/index.mjs", import.meta.url), "utf8");
  for (const file of routeFiles) assert.match(index, new RegExp(`from "\\./${file.split("/").pop().replace(".", "\\.")}"`), `${file} isn't in server/routes/index.mjs`);
});
test("plugin.mjs stays the wiring: its own /api routes are only the table", () => {
  assert.deepEqual(groupsIn("server/plugin.mjs"), []);
});
test("every module and route file the table names exists", () => {
  for (const r of [...ROUTE_TABLE, ...OUTSIDE_TABLE]) {
    assert.ok(fs.existsSync(new URL(`../${r.module}`, import.meta.url)), `${r.path}: ${r.module} is missing`);
    assert.ok(r.routes && fs.existsSync(new URL(`../${r.routes}`, import.meta.url)), `${r.path}: routes ${r.routes} is missing`);
  }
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
