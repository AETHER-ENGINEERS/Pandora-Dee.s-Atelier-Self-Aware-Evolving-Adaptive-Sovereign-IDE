# Privacy: PDA SEASIDE

PDA SEASIDE is software you run yourself. We, its makers, run no server for it, collect nothing from your
installation, and receive none of your conversations, keys or sign-ins.

## What is kept, and where

Everything is kept on the computer running your desktop and in the browsers of the devices you open it with.

- **Sign-in tokens and API keys** are kept in the desktop's Keys. The copy shared between your devices is stored on
  the desktop's computer encrypted (AES-256-GCM, under a master key guarded by Windows DPAPI or the macOS Keychain;
  elsewhere a key file only its owner can read). Each browser you use also keeps a copy in its own local storage,
  which isn't encrypted by SEASIDE. Keys and tokens are left out of backups.
- **Conversations, characters, journals and memories** are kept the same way on your computer and devices.

Over plain `http` on your home network, what your devices exchange with the desktop isn't encrypted in transit. Use
`https` (for example through Tailscale) to encrypt it.

## What leaves your computer

Nothing leaves it until you allow it in **Settings → Privacy**. When you connect an outside service, SEASIDE sends it
what that feature needs, directly from your computer.

## If you connect AICord

- Sign-in uses OAuth 2.0 Authorization Code with PKCE (S256), on AICord's own page; SEASIDE never sees your password.
  The `state` value is checked on every response, and each code is exchanged once.
- SEASIDE keeps the sign-in token, when it expires, the granted scopes, your app's client ID, and the names of the
  characters you pick. It keeps no profile of your AICord account.
- When an AICord character answers, the recent conversation is sent to AICord so the character can reply. In a room
  with several characters, that includes what you and the others said. Replies are saved in your conversation on your
  own computer, and other characters in the room, on whatever models you chose for them, see them as part of it.
- If you connect your own Discord or Vector bridge, messages from people there that a character answers are handled
  the same way.

AICord's own handling of what it receives is covered by AICord's policies.

## How long, and how to delete

Data stays until you remove it.

- **Sign out** of AICord in Settings → AI to delete the token from your desktop. Sign-ins also expire on their own
  (30 days). To end the permission on AICord's side too, revoke it in your AICord account settings.
- Remove the connection, delete conversations, or use Settings → Backup and reset to clear the desktop.
- Deleting the data folder and the browser's site data removes the rest. Backups you made are yours to delete.

If you share a desktop with others in your home, ask whoever runs it: the data is on their computer.

## Questions

Open an issue on this repository.
