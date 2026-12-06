# Security: PDA SEASIDE

## Reporting a problem, privately

If you think something in SEASIDE could expose someone's keys, sign-ins, conversations or computer, please **don't open
a public issue**. Use GitHub's private report:

**[Report a vulnerability](https://github.com/AETHER-ENGINEERS/Pandora-Dee.s-Atelier-Self-Aware-Evolving-Adaptive-Sovereign-IDE/security/advisories/new)**
(the repository's **Security** tab → **Report a vulnerability**).

You don't need to know any technical terms. Say what you saw, what you were doing, and how to make it happen again if
you can. Never include a real key, token or password in a report.

We're a small project: we'll answer as soon as we can, and tell you what we find.

## If your computer or browser was broken into

SEASIDE runs on your own computer, so we can't see your installation or do this for you. Assume every key it held is
known to someone else:

1. On a clean device, **revoke or replace** each key and sign-in at the service it belongs to (for AICord: revoke
   SEASIDE's access in your account settings and make a new API key; the same for model providers, Discord, Vector,
   Jellyfin and any other service you connected).
2. Change passwords you typed on the affected computer.
3. Clean or reinstall that computer, update SEASIDE, then sign in again with the new keys.

## What we do when we learn of an incident

If we learn of a flaw in SEASIDE that could expose tokens or personal data, or of our repository being tampered with,
we fix it, publish a security advisory here saying what to do, and notify affected services, AICord included where its
users' tokens or data could be involved.

See also [PRIVACY.md](PRIVACY.md).
