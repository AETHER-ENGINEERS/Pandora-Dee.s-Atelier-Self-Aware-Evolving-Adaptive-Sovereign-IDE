// Messengers: Vector, Discord and its history, and passing a message on to the locksmith (lib/messengers.ts).

import { discordHistory, discordTool, notifyLocksmith, vectorTool } from "../messengers.ts";
import { type Tool, obj } from "./shared.ts";

export const VECTOR_TOOL: Tool = {
  name: "vector",
  description:
    'Vector messenger, where you are a bot account. Message people and channels, reply, react, show typing, send or download files, read chats, see profiles, manage communities (join with an invite link, accept invites, leave, invite, moderate) and play Mini Apps (xdc_apps → xdc_join → xdc_read / xdc_send → xdc_leave). "to" takes an npub, a channel id, "partner" ({{PERSON_NAME}}), or "here" (the chat you are answering). raw calls any vector-agent tool (locksmith only).',
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["send", "reply", "react", "typing", "edit", "delete", "send_file", "download", "read", "chats", "profile", "set_profile", "communities", "join", "invites", "accept_invite", "leave", "invite", "invite_link", "members", "kick", "ban", "block", "sync", "create_community", "xdc_apps", "xdc_join", "xdc_read", "xdc_send", "xdc_leave", "raw"] },
      to: { type: "string" },
      text: { type: "string" },
      message_id: { type: "string" },
      emoji: { type: "string" },
      path: { type: "string", description: "A file: one of yours, or /vault/…" },
      index: { type: "number" },
      limit: { type: "number" },
      npub: { type: "string" },
      community_id: { type: "string" },
      invite_url: { type: "string" },
      name: { type: "string" },
      about: { type: "string" },
      topic: { type: "string" },
      frame: { description: "A Mini App frame in the app's own format" },
      wait_ms: { type: "number" },
      tool: { type: "string" },
      args: { type: "object" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => vectorTool(a, ctx),
};

export const DISCORD_TOOL: Tool = {
  name: "discord",
  description:
    'Discord, where you are a bot account. Message people (DM by user id) and channels, reply, react, show typing, send or download files, read channels, look people up, list servers and channels, and (for admins) kick, ban, unban or leave servers. A plain answer in a Discord chat is already sent as a reply: use this for anything else. "to" takes a channel id, "partner" ({{PERSON_NAME}}) or "here". Messages never ping @everyone, @here or roles.',
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["send", "reply", "react", "typing", "edit", "delete", "send_file", "download", "read", "profile", "guilds", "channels", "members", "leave", "kick", "ban", "unban"] },
      to: { type: "string" },
      user_id: { type: "string" },
      guild_id: { type: "string" },
      text: { type: "string" },
      message_id: { type: "string" },
      emoji: { type: "string" },
      path: { type: "string" },
      index: { type: "number" },
      limit: { type: "number" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => discordTool(a, ctx),
};

export const DISCORD_HISTORY: Tool = {
  name: "discord_history",
  description:
    "Search the server's Discord archive without reading channels page by page. action: search (query in FTS5 syntax: words, \"a phrase\", OR, NOT, prefix*; optional channel, author, since, until as YYYY-MM-DD, limit), context (message_id, before, after), timeline (channel, since, until), channels, status.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["search", "context", "timeline", "channels", "status"] },
      query: { type: "string" },
      channel: { type: "string" },
      author: { type: "string" },
      since: { type: "string" },
      until: { type: "string" },
      message_id: { type: "string" },
      before: { type: "number" },
      after: { type: "number" },
      limit: { type: "number" },
      include_noise: { type: "boolean" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => discordHistory(a, ctx),
};

export const NOTIFY: Tool = {
  name: "notify_locksmith",
  description: "Pass a message on to {{PERSON_NAME}}. It goes into their inbox and, depending on their setting, straight to them on Vector or Discord. Use it whenever someone asks you to tell them something, or something needs their attention.",
  parameters: obj({ message: { type: "string", description: "A clear summary: who, and what they want" }, urgent: { type: "boolean", description: "Only when it truly is" } }, ["message"]),
  run: async (_id, a, ctx) => notifyLocksmith(a, ctx),
};
