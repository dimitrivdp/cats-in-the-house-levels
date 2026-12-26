# Cats in the House — Level Editor

Level editor for the iOS game **Cats in the House** (a SpriteKit port of the
original Ruby/Gosu game by Dimitri & Milo). This repo holds only the editor;
the level files live in the private repo `cats-levels-data`, which the editor
reads and writes through the GitHub API with a fine-grained token.

**Editor:** https://dimitrivdp.github.io/cats-in-the-house-levels/

## How it works

- Levels are plain text files in the data repo's `levels/`: `#` wall, `T`
  table, `x` vase, `D` door, `.` empty. Rooms are 18 tiles tall and at least
  22 wide, with closed borders.
- `levels/levels.json` lists the levels in play order, with each room's
  display name and the cat's spawn point (in model pixels, one tile = 50 px).
- The editor paints rooms in the browser and checks them with the game's real
  jump physics (4 tiles up, ~4 across) so every vase stays reachable.
- Levels ship **inside the app**: edit here, export, and the next app build
  bundles the updated files. The website never serves levels to the game.

## Publishing a room

1. Open the editor, paint, and wait for "✓ Level is playable".
2. Click **💾 Save to GitHub** — it commits the room and `levels.json` to the
   private data repo. The first time it asks for a GitHub token: create a
   fine-grained personal access token limited to `cats-levels-data` with
   "Contents: read and write", and paste it in (it is stored only in that
   browser; loading uses the same token, since the data repo is private).
3. Ask Claude to rebuild the app — levels ship inside the app bundle.

**⟳ Get latest from GitHub** in the sidebar pulls the live level files, so a
room saved on one device appears immediately on another.
Export/Import `.txt` still works as a manual fallback.
