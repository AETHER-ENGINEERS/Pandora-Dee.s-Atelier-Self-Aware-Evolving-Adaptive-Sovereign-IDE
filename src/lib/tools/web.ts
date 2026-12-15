// The web: search, fetching a page, and HTTP requests (lib/net.ts).

import { httpRequest, webFetch, webSearch, type HttpArgs } from "../net.ts";
import { saveToVault } from "../messengers.ts";
import { envFor } from "../residentKeys.ts";
import { type Tool, str, obj } from "./shared.ts";

export const WEB: Tool[] = [
  {
    name: "web_search",
    description: "Search the web. Returns titles, addresses and snippets. Use it for current information, docs and error messages. To see a page, or to search the way a person does, use your browser.",
    parameters: obj({ query: { type: "string", description: "What to search for" }, max: { type: "number", description: "How many results (1-10)" } }, ["query"]),
    run: async (_id, a) => webSearch(str(a.query), Number(a.max) || 5),
  },
  {
    name: "web_fetch",
    description: "Read a web page as plain text.",
    parameters: obj({ url: { type: "string", description: "The page address" } }, ["url"]),
    run: async (_id, a) => webFetch(str(a.url)),
  },
];

export const HTTP: Tool = {
  name: "http_request",
  description:
    "Call an HTTP API: any method (GET, POST, PUT, PATCH, DELETE, HEAD) with query, headers and a JSON, form or raw body. Returns the status, key headers and the body (JSON pretty-printed). Binary answers (pictures, PDFs, .xdc apps) are saved under /vault/downloads and the path returned. Write keys as {{NAME}}: your own keys first, then the household's (bash `env` lists the names); never ask anyone to paste a key into chat.",
  parameters: {
    type: "object",
    properties: {
      method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] },
      url: { type: "string" },
      query: { type: "object", description: "Query parameters" },
      headers: { type: "object" },
      json: { description: "A JSON body" },
      form: { type: "object", description: "A form body" },
      body: { type: "string", description: "A raw body" },
      timeout: { type: "number", description: "Seconds, 1-120 (default 30)" },
      save_to: { type: "string", description: "File name for a binary answer" },
    },
    required: ["url"],
  },
  run: async (id, a) => httpRequest(a as HttpArgs, (bytes, name) => saveToVault(`downloads/${new Date().toISOString().slice(0, 10)}/${name.replace(/[^\w.\- ]+/g, "_")}`, bytes), envFor(id)),
};
