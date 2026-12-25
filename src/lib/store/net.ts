// The network: web search, how requests leave the desktop, the inbound API, backups, SSH hosts. Handed on by src/lib/store.ts.

import type { Via } from "../outbound.ts";

export type WebPrefs = { search: "auto" | "ollama" | "searxng" | "ddg" | "wikipedia"; searx: string };

/** How requests leave the desktop by default (web search, page reading, http_request, backups, bridges). */
export type NetPrefs = {
  via: Via;
  /** Python for the relay: an executable or its folder; empty = find it. */ python?: string;
  /** Local addresses (this computer, the home network, a tailnet) a character's own requests may reach (lib/netGuard.ts). */
  localHosts?: string;
  /** The hosts each key may be sent to by a character's requests, by its name; a key not listed goes anywhere public. */
  keyHosts?: Record<string, string>;
};

/** The inbound API: other programs can talk to the characters. */
export type ApiPrefs = {
  on: boolean;
  port: number;
  lan: boolean;
  keyName: string;
  /** Voice keys given out (lib/voices.ts): card id -> the key's sha256 and when it was made. The key itself isn't kept. */
  voices?: Record<string, { hash: string; made: number }>;
};
/** Cards that belong to someone who lives elsewhere: hidden here until invited (lib/voices.ts). */
export const VOICE_CARDS = ["fae", "noe"];

export type BackupPrefs = {
  url: string;
  keyName: string;
  everyHours: number;
  what: "full" | "config";
  encrypt: boolean;
  /** Name of the key in Keys holding the passphrase. */
  passName: string;
  includeKeys: boolean;
  on: boolean;
  last: number;
  lastError: string;
  retryAt: number;
};

export type SshHost = {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  password: string;
  key: string;
  /** Approved host key; a different one is refused. */
  fingerprint: string;
  /** Ask before each command. */
  confirm: boolean;
};
