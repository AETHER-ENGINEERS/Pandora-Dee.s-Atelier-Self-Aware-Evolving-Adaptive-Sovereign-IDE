# Backlog guard for the Vector and Discord bridges

When a bridge comes back after being away, what piled up is **held, not delivered**. The goal: missed context is a navigable summary, not a firehose.

- **Queue, don't forward.** The first poll after a bridge starts, or after a gap over 10 minutes, with more than 8 messages at once is held whole. Messages the bridge dates older than 10 minutes are held too. A few waiting messages stay live chat.
- **No auto-replies.** Held messages are read-only history. Nothing posts "I'm back" or answers anything.
- **Digest first.** One entry per chat: name, count and time range, main speakers, a one-line topic, with DMs and mentions flagged. Order: DMs and mentions, then chats she already spoke in, then broadcast channels.
- **Size cap.** Over 50 messages or 5 dense posts in a chat: the digest says the size and asks "load the rest", "skip" or "give me a note instead". Loading is 50 at a time.
- **Dense posts** are judged by size and shape only: one very long post, a long post with a code block or heavy symbols, or three or more long posts in a row. They are never paged into chat: they go to a catch-up note (`Catch-up/<chat>.md`) on request. Broadcast chats where most posts are dense collapse to a summary.
- **Fallback.** If the note or digest can't be written, everything stays held in memory and the `backlog` tool gives it on request.

She uses the `backlog` tool: `digest`, `load <chat>`, `note <chat>`, `skip <chat>`. The latest digest is also written to `Catch-up/Latest digest.md`.

Code: plain logic and tests in `src/lib/backlogCore.ts` / `backlogCore.test.ts`; state and tool in `src/lib/backlog.ts`; the gate is in `pollOnce` in `src/lib/bridges.ts`. The held backlog lives in memory (a restart while away re-polls whatever the bridge still reports).
