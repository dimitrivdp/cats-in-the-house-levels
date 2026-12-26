# Cats in the House — Levels

Level editor and level files for the iOS game **Cats in the House** (a SpriteKit
port of the original Ruby/Gosu game by Dimitri & Milo).

**Editor:** https://dimitrivdp.github.io/cats-in-the-house-levels/

## How it works

- Levels are plain text files in [`levels/`](levels/): `#` wall, `T` table,
  `x` vase, `.` empty. Rooms are 18 tiles tall and at least 22 wide, with
  closed borders.
- [`levels/levels.json`](levels/levels.json) lists the levels in play order,
  with each room's display name and the cat's spawn point (in model pixels,
  one tile = 50 px).
- The editor paints rooms in the browser and checks them with the game's real
  jump physics (4 tiles up, ~4 across) so every vase stays reachable.
- Levels ship **inside the app**: edit here, export, and the next app build
  bundles the updated files. The website never serves levels to the game.

## Publishing a room

1. Open the editor, paint, and wait for "✓ Level is playable".
2. Click **💾 Save to GitHub** — it commits the room and `levels.json` to this
   repo. The first time it asks for a GitHub token: create a fine-grained
   personal access token limited to this repository with "Contents: read and
   write", and paste it in (it is stored only in that browser).
3. Ask Claude to rebuild the app — levels ship inside the app bundle.

**⟳ Get latest from GitHub** in the sidebar pulls freshly saved levels onto
another device (the site's own copies update only when Pages redeploys).
Export/Import `.txt` still works as a manual fallback.
