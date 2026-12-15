// MCP tools: searching for deferred tools, codemode, resources, and the tools of each connected server (lib/mcptools.ts).

import { allMcp, callMcp, listResources, readResource, runCodemode, searchMcp, specOf } from "../mcptools.ts";
import { type TurnCtx, type Tool, str, obj } from "./shared.ts";

// ---------- MCP ----------

const TOOL_SEARCH: Tool = {
  name: "tool_search",
  description: "Find MCP tools that aren't loaded yet and load them, so you can call them directly on your next step.",
  parameters: obj({ query: { type: "string", description: "What you need the tool to do" } }, ["query"]),
  run: async (charId, a, ctx) => {
    const found = searchMcp(str(a.query), allMcp(charId).filter((e) => e.exposure === "deferred"));
    for (const e of found) ctx.loaded.add(e.name);
    return found.length ? `Loaded:\n${found.map((e) => `- ${e.name}: ${(e.tool.description ?? "").slice(0, 160)}`).join("\n")}` : "Nothing matched.";
  },
};

const CODEMODE: Tool = {
  name: "codemode",
  description:
    "Run JavaScript in a sandbox that can call MCP tools (no network of its own). Call a tool with await tools.mcp__server__tool({...}); find tools with searchTools('words'), inspect one with describeTool(name), list them with describeNamespace() or ALL_TOOLS. store(k, v) / load(k) keep values between steps. Only what you console.log or return reaches you.",
  parameters: obj({ code: { type: "string", description: "The script (top-level await works)" }, timeout: { type: "number", description: "Seconds (default 60)" } }, ["code"]),
  run: async (charId, a) => runCodemode(str(a.code), Number(a.timeout) || 60, charId),
};

const RESOURCES: Tool[] = [
  {
    name: "list_mcp_resources",
    description: "List resources (files, records, documents) offered by MCP servers.",
    parameters: obj({}),
    run: async () => listResources(false),
  },
  {
    name: "list_mcp_resource_templates",
    description: "List resource templates offered by MCP servers.",
    parameters: obj({}),
    run: async () => listResources(true),
  },
  {
    name: "read_mcp_resource",
    description: "Read one MCP resource by server and uri.",
    parameters: obj({ server: { type: "string", description: "Server name" }, uri: { type: "string", description: "Resource uri" } }, ["server", "uri"]),
    run: async (_id, a) => readResource(str(a.server), str(a.uri)),
  },
];

export function mcpTools(ctx: TurnCtx): Tool[] {
  const all = allMcp(ctx.charId);
  if (!all.length) return [];
  const out: Tool[] = [];
  for (const e of all) {
    if (e.exposure === "direct" || (e.exposure === "deferred" && ctx.loaded.has(e.name))) out.push({ ...specOf(e), run: async (_id, a) => callMcp(e, a) });
  }
  if (all.some((e) => e.exposure === "deferred")) out.push(TOOL_SEARCH);
  if (all.some((e) => e.exposure === "codemode")) out.push(CODEMODE);
  out.push(...RESOURCES);
  return out;
}
