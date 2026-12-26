"use strict";

// ---------------------------------------------------------------- constants

const TILE = 26;          // on-screen pixels per tile
const ROWS = 18;          // rooms are always one screen tall
const MIN_COLS = 22;      // camera clamp needs at least 22 columns
const BLOCK = 50;         // model pixels per tile (as in the game)

const COLORS = {
  bg: "#1d4e61",
  grid: "rgba(255,255,255,0.07)",
  wall: "#142242",
  wallEdge: "#0c1529",
  tableFrame: "#4e9a3c",
  tableFill: "#142242",
};

const vaseImg = new Image();
vaseImg.src = "assets/vase.png";
const catImg = new Image();
catImg.src = "assets/cat3.png";

// ---------------------------------------------------------------- state

let catalog = { version: 1, levels: [] };   // published manifest (levels/levels.json)
let publishedText = {};                     // file -> published map text
let drafts = loadDrafts();                  // file -> {name, spawn, text}
let current = null;                         // file name of the level being edited
let grid = [];                              // rows of arrays of chars
let spawn = [400, 100];                     // model pixels
let levelName = "";
let tool = "T";
let painting = false;

function loadDrafts() {
  try { return JSON.parse(localStorage.getItem("cats-level-drafts")) || {}; }
  catch { return {}; }
}
function saveDrafts() {
  localStorage.setItem("cats-level-drafts", JSON.stringify(drafts));
}

// ---------------------------------------------------------------- GitHub

const REPO = "dimitrivdp/cats-in-the-house-levels";
const BRANCH = "master";

// The repo itself is fresher than the Pages copy (Pages redeploys lag a
// few minutes behind commits), so read from it first.
async function fetchLevelSource(path) {
  try {
    const res = await fetch(
      `https://raw.githubusercontent.com/${REPO}/${BRANCH}/levels/${path}`,
      { cache: "no-store" });
    if (res.ok) return await res.text();
  } catch { /* offline or blocked: try the site copy */ }
  const res = await fetch("levels/" + path);
  if (!res.ok) throw new Error("cannot load " + path);
  return await res.text();
}

function ghToken() { return localStorage.getItem("cats-gh-token"); }

async function ghPutFile(path, text, message) {
  const bytes = new TextEncoder().encode(text);
  const content = btoa(String.fromCharCode(...bytes));
  const base = `https://api.github.com/repos/${REPO}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${ghToken()}`,
    Accept: "application/vnd.github+json",
  };
  let sha;
  const probe = await fetch(`${base}?ref=${BRANCH}`, { headers, cache: "no-store" });
  if (probe.status === 200) sha = (await probe.json()).sha;
  const res = await fetch(base, {
    method: "PUT",
    headers,
    body: JSON.stringify({ message, branch: BRANCH, content, ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).message || "";
    const err = new Error(`GitHub said ${res.status} ${detail}`.trim());
    err.status = res.status;
    throw err;
  }
}

// ---------------------------------------------------------------- bootstrap

async function boot() {
  try {
    catalog = JSON.parse(await fetchLevelSource("levels.json"));
    for (const lvl of catalog.levels) {
      publishedText[lvl.file] = await fetchLevelSource(lvl.file);
    }
  } catch (e) {
    // file:// or offline: drafts only
    document.getElementById("validation").textContent =
      "Could not load published levels (open the hosted site, or import a .txt).";
  }
  // drafts for levels that are not in the manifest (new rooms)
  for (const file of Object.keys(drafts)) {
    if (!catalog.levels.some((l) => l.file === file)) {
      catalog.levels.push({ file, name: drafts[file].name, spawn: drafts[file].spawn });
    }
  }
  renderLevelList();
  if (catalog.levels.length) selectLevel(catalog.levels[0].file);
}

function renderLevelList() {
  const ul = document.getElementById("levelList");
  ul.innerHTML = "";
  catalog.levels.forEach((lvl, i) => {
    const li = document.createElement("li");
    if (lvl.file === current) li.classList.add("selected");

    const name = document.createElement("span");
    name.className = "lvlname";
    name.textContent = `${i + 1}. ${drafts[lvl.file]?.name ?? lvl.name}`;
    li.appendChild(name);

    if (drafts[lvl.file]) {
      const d = document.createElement("span");
      d.className = "draft";
      d.textContent = "draft";
      li.appendChild(d);
    }
    li.appendChild(miniButton("↑", "Move up", (e) => { e.stopPropagation(); moveLevel(i, -1); }));
    li.appendChild(miniButton("↓", "Move down", (e) => { e.stopPropagation(); moveLevel(i, 1); }));
    li.addEventListener("click", () => selectLevel(lvl.file));
    ul.appendChild(li);
  });
}

function miniButton(text, title, onClick) {
  const b = document.createElement("button");
  b.className = "mini";
  b.textContent = text;
  b.title = title;
  b.addEventListener("click", onClick);
  return b;
}

function moveLevel(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= catalog.levels.length) return;
  [catalog.levels[i], catalog.levels[j]] = [catalog.levels[j], catalog.levels[i]];
  renderLevelList();
}

function selectLevel(file) {
  if (current) stashDraftIfChanged();
  current = file;
  const lvl = catalog.levels.find((l) => l.file === file);
  const draft = drafts[file];
  const text = draft?.text ?? publishedText[file] ?? emptyRoom(30);
  grid = text.split(/\r?\n/).filter((r) => r.length).map((r) => [...r]);
  spawn = [...(draft?.spawn ?? lvl.spawn ?? [400, 100])];
  levelName = draft?.name ?? lvl.name;
  document.getElementById("levelName").value = levelName;
  document.getElementById("gridW").value = grid[0].length;
  renderLevelList();
  draw();
  validate();
}

function emptyRoom(cols) {
  const rows = [];
  for (let r = 0; r < ROWS; r++) {
    if (r === 0 || r === ROWS - 1) rows.push("#".repeat(cols));
    else rows.push("#" + ".".repeat(cols - 2) + "#");
  }
  return rows.join("\n");
}

function gridText() {
  return grid.map((r) => r.join("")).join("\n") + "\n";
}

function stashDraftIfChanged() {
  const text = gridText();
  const lvl = catalog.levels.find((l) => l.file === current);
  const pub = publishedText[current];
  const unchanged = pub !== undefined &&
    text.replace(/\r/g, "") === (pub.replace(/\r/g, "").trimEnd() + "\n") &&
    levelName === lvl.name &&
    spawn[0] === lvl.spawn[0] && spawn[1] === lvl.spawn[1];
  if (unchanged) delete drafts[current];
  else drafts[current] = { name: levelName, spawn: [...spawn], text };
  saveDrafts();
}

// ---------------------------------------------------------------- canvas

const canvas = document.getElementById("grid");
const ctx = canvas.getContext("2d");

function draw() {
  const cols = grid[0].length;
  canvas.width = cols * TILE;
  canvas.height = ROWS * TILE;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c];
      const x = c * TILE, y = r * TILE;
      if (ch === "#") {
        ctx.fillStyle = COLORS.wall;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.strokeStyle = COLORS.wallEdge;
        ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
      } else if (ch === "T") {
        ctx.fillStyle = COLORS.tableFill;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.strokeStyle = COLORS.tableFrame;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.lineWidth = 1;
      } else if (ch === "x" && vaseImg.complete) {
        ctx.drawImage(vaseImg, x + 1, y + 1, TILE - 2, TILE - 2);
      }
    }
  }

  // grid lines
  ctx.strokeStyle = COLORS.grid;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath(); ctx.moveTo(c * TILE + 0.5, 0); ctx.lineTo(c * TILE + 0.5, canvas.height); ctx.stroke();
  }
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath(); ctx.moveTo(0, r * TILE + 0.5); ctx.lineTo(canvas.width, r * TILE + 0.5); ctx.stroke();
  }

  // spawn marker (cat is 2 tiles wide in game; show it 2 tiles wide)
  const sc = Math.floor(spawn[0] / BLOCK), sr = Math.floor(spawn[1] / BLOCK);
  if (catImg.complete) {
    ctx.drawImage(catImg, (sc - 0.5) * TILE, sr * TILE + TILE * 0.25, TILE * 2, TILE);
  }
  ctx.strokeStyle = COLORS.wallEdge;
  ctx.strokeRect(sc * TILE + 1.5, sr * TILE + 1.5, TILE - 3, TILE - 3);
}

function cellAt(ev) {
  const rect = canvas.getBoundingClientRect();
  const c = Math.floor((ev.clientX - rect.left) / TILE);
  const r = Math.floor((ev.clientY - rect.top) / TILE);
  if (r < 0 || r >= ROWS || c < 0 || c >= grid[0].length) return null;
  return { r, c };
}

function paint(ev) {
  const cell = cellAt(ev);
  if (!cell) return;
  const { r, c } = cell;
  if (tool === "S") {
    if (grid[r][c] === "#" || grid[r][c] === "T") return;
    spawn = [c * BLOCK + 25, r * BLOCK + 25];
  } else {
    // keep the outer border closed
    const border = r === 0 || r === ROWS - 1 || c === 0 || c === grid[0].length - 1;
    if (border && tool !== "#") return;
    grid[r][c] = tool;
  }
  draw();
  validate();
}

canvas.addEventListener("mousedown", (ev) => { painting = true; paint(ev); });
canvas.addEventListener("mousemove", (ev) => { if (painting) paint(ev); });
window.addEventListener("mouseup", () => {
  if (painting) { painting = false; stashDraftIfChanged(); renderLevelList(); }
});

// ---------------------------------------------------------------- validation
// Same model as the game and the Python checker: the cat jumps up to 4 tiles
// high and ~4 across (5 when landing lower), and is 2 tiles wide.

function validate() {
  const el = document.getElementById("validation");
  const counts = document.getElementById("counts");
  const cols = grid[0].length;
  const vases = grid.flat().filter((ch) => ch === "x").length;
  counts.textContent = `${cols} × ${ROWS} tiles · ${vases} vases`;

  const problems = [];
  if (cols < MIN_COLS) problems.push(`room must be at least ${MIN_COLS} tiles wide`);
  if (vases === 0) problems.push("place at least one vase");

  const solid = grid.map((row) => row.map((ch) => ch === "#" || ch === "T"));
  const standable = (c, r) =>
    r >= 0 && r < ROWS - 1 && c >= 0 && c < cols && !solid[r][c] && solid[r + 1][c];
  const floorBelow = (c, r) => {
    for (let rr = r; rr < ROWS; rr++) if (solid[rr][c]) return rr;
    return -1;
  };

  const sc = Math.floor(spawn[0] / BLOCK), sr = Math.floor(spawn[1] / BLOCK);
  if (solid[sr]?.[sc]) problems.push("spawn is inside a solid tile");
  const drop = floorBelow(sc, sr);
  if (drop < 0) problems.push("spawn has no floor below it");

  if (!problems.length) {
    const reach = new Set();
    const key = (c, r) => c * 100 + r;
    const start = [sc, drop - 1];
    if (standable(...start)) {
      reach.add(key(...start));
      const frontier = [start];
      while (frontier.length) {
        const [c, r] = frontier.pop();
        const cand = [];
        for (const dc of [-1, 1]) {                       // walk / step off and fall
          const nc = c + dc;
          if (nc >= 0 && nc < cols && !solid[r][nc]) {
            const nr = floorBelow(nc, r);
            if (nr >= 0) cand.push([nc, nr - 1]);
          }
        }
        for (let dr = 0; dr <= 4; dr++)                   // jump
          for (let dc = -4; dc <= 4; dc++) {
            if (dr === 0 && Math.abs(dc) < 2) continue;
            cand.push([c + dc, r - dr]);
          }
        for (let dc = -5; dc <= 5; dc++) {                // long hop landing lower
          const nc = c + dc;
          if (nc >= 0 && nc < cols && !solid[r][nc]) {
            const nr = floorBelow(nc, r);
            if (nr >= 0 && nr - 1 > r) cand.push([nc, nr - 1]);
          }
        }
        for (const [nc, nr] of cand) {
          if (standable(nc, nr) && !reach.has(key(nc, nr))) {
            reach.add(key(nc, nr));
            frontier.push([nc, nr]);
          }
        }
      }
    }
    let unreachable = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] !== "x") continue;
        let ok = false;
        for (let rc = 0; rc < cols && !ok; rc++)
          for (let rr = 0; rr < ROWS && !ok; rr++) {
            if (!reach.has(key(rc, rr))) continue;
            if (Math.abs(rc - c) <= 2 && rr - r >= -1 && rr - r <= 5) ok = true;
          }
        if (!ok) unreachable++;
      }
    if (unreachable) problems.push(`${unreachable} vase${unreachable > 1 ? "s" : ""} the cat cannot reach`);
  }

  if (problems.length) {
    el.className = "bad";
    el.textContent = "⚠ " + problems.join(" · ");
  } else {
    el.className = "ok";
    el.textContent = "✓ Level is playable — every vase can be reached";
  }
  return problems.length === 0;
}

// ---------------------------------------------------------------- toolbar

document.querySelectorAll(".tool").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tool").forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    tool = btn.dataset.tool;
  });
});

document.getElementById("levelName").addEventListener("input", (ev) => {
  levelName = ev.target.value;
  stashDraftIfChanged();
  renderLevelList();
});

document.getElementById("gridW").addEventListener("change", (ev) => {
  let cols = Math.max(MIN_COLS, Math.min(200, parseInt(ev.target.value, 10) || MIN_COLS));
  ev.target.value = cols;
  const old = grid[0].length;
  for (let r = 0; r < ROWS; r++) {
    if (cols > old) {
      grid[r].splice(old - 1, 0, ...Array(cols - old).fill(r === 0 || r === ROWS - 1 ? "#" : "."));
    } else if (cols < old) {
      grid[r].splice(cols - 1, old - cols);
    }
    grid[r][cols - 1] = "#";
  }
  if (spawn[0] >= (cols - 1) * BLOCK) spawn[0] = Math.floor(cols / 2) * BLOCK + 25;
  draw();
  validate();
  stashDraftIfChanged();
});

document.getElementById("newLevelBtn").addEventListener("click", () => {
  let n = catalog.levels.length + 1;
  let file;
  do { file = `level${n}.txt`; n++; }
  while (catalog.levels.some((l) => l.file === file));
  const lvl = { file, name: "New Room", spawn: [150, 700] };
  catalog.levels.push(lvl);
  drafts[file] = { name: lvl.name, spawn: lvl.spawn, text: emptyRoom(30) };
  saveDrafts();
  selectLevel(file);
});

document.getElementById("resetBtn").addEventListener("click", () => {
  if (!drafts[current]) return;
  const file = current;
  delete drafts[file];
  saveDrafts();
  current = null; // selectLevel must not re-stash the discarded grid
  if (publishedText[file] === undefined) {
    // a brand-new room: removing the draft removes the level
    catalog.levels = catalog.levels.filter((l) => l.file !== file);
    renderLevelList();
    if (catalog.levels.length) selectLevel(catalog.levels[0].file);
    return;
  }
  selectLevel(file);
});

function download(filename, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

document.getElementById("exportTxt").addEventListener("click", () => {
  stashDraftIfChanged();
  download(current, gridText());
});

function buildManifest(publishedOnly) {
  const levels = catalog.levels
    .filter((l) => !publishedOnly || publishedText[l.file] !== undefined || l.file === current)
    .map((l) => ({
      file: l.file,
      name: drafts[l.file]?.name ?? l.name,
      spawn: drafts[l.file]?.spawn ?? l.spawn,
    }));
  return JSON.stringify({ version: 1, levels }, null, 2) + "\n";
}

document.getElementById("exportManifest").addEventListener("click", () => {
  stashDraftIfChanged();
  download("levels.json", buildManifest(false));
});

// ---------------------------------------------------------------- GitHub save/reload

document.getElementById("saveGitHub").addEventListener("click", async () => {
  stashDraftIfChanged();
  const status = document.getElementById("saveStatus");
  if (!validate() &&
      !confirm("The checker found problems with this room. Save it anyway?")) return;

  if (!ghToken()) {
    const token = prompt(
      `To save, the editor needs a GitHub token with write access to ${REPO}.\n` +
      `Make a fine-grained personal access token limited to that repository ` +
      `(permission "Contents: read and write") and paste it here.\n` +
      `It is stored only in this browser.`);
    if (!token || !token.trim()) return;
    localStorage.setItem("cats-gh-token", token.trim());
  }

  const btn = document.getElementById("saveGitHub");
  btn.disabled = true;
  status.className = "";
  status.textContent = "Saving…";
  try {
    await ghPutFile(`levels/${current}`, gridText(),
      `Update ${current} (${levelName}) from the level editor`);
    // The manifest carries names, spawns and level order; only levels whose
    // room file exists in the repo belong in it.
    await ghPutFile("levels/levels.json", buildManifest(true),
      "Update levels.json from the level editor");

    publishedText[current] = gridText();
    const lvl = catalog.levels.find((l) => l.file === current);
    lvl.name = levelName;
    lvl.spawn = [...spawn];
    delete drafts[current];
    saveDrafts();
    renderLevelList();
    status.className = "ok";
    status.textContent = "✓ Saved to GitHub — ask Claude to rebuild the app to ship it";
  } catch (e) {
    if ([401, 403, 404].includes(e.status)) {
      localStorage.removeItem("cats-gh-token");
      status.className = "bad";
      status.textContent = "✗ GitHub rejected the token (it has been forgotten here) — click Save to enter a new one";
    } else {
      status.className = "bad";
      status.textContent = "✗ Save failed: " + e.message;
    }
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("reloadBtn").addEventListener("click", async () => {
  if (current) stashDraftIfChanged();
  const keep = current;
  catalog = { version: 1, levels: [] };
  publishedText = {};
  current = null;
  document.getElementById("saveStatus").textContent = "";
  await boot();
  if (keep && catalog.levels.some((l) => l.file === keep)) selectLevel(keep);
});

document.getElementById("importBtn").addEventListener("click", () =>
  document.getElementById("importFile").click());

document.getElementById("importFile").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  const text = await file.text();
  const rows = text.split(/\r?\n/).filter((r) => r.length);
  if (rows.length !== ROWS || new Set(rows.map((r) => r.length)).size !== 1) {
    alert(`That file is not a valid room (need ${ROWS} rows of equal length).`);
    return;
  }
  grid = rows.map((r) => [...r]);
  document.getElementById("gridW").value = grid[0].length;
  draw();
  validate();
  stashDraftIfChanged();
  renderLevelList();
  ev.target.value = "";
});

vaseImg.onload = () => { if (grid.length) draw(); };
catImg.onload = () => { if (grid.length) draw(); };

boot();
