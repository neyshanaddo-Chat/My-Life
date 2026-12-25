# Mini Me

A companion app. How he's doing follows how you're doing.

**Live:** https://neyshanaddo-chat.github.io/My-Life/mini-me/

- `mini-me/`: the app. To release, raise the version in `mini-me/index.html` and `mini-me/version.json`.
- `server/`: private server that hosts Mini Me, Calendar, Rostering, Project manager and Tick Clock together, keeps encrypted backups, and sends nudges when the app is closed. Set up or update it with `sudo bash server/install.sh`. Reached only through Tailscale.
  - The apps are copied from the `main` branch of each repo and refreshed every two minutes. To host another one, add it to `APPS` in `server/apps.js`.
  - `server/lock.js` is the shared PIN lock, added to every page the server sends.

This repo is public and only holds code. Never put personal data, passwords or keys in it.
