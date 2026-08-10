/* Boot, screens, input, animation. The rules live in combat.js/run.js;
 * this file only shows them and asks the player what they want.
 *
 * Immediate-mode UI on one canvas: every frame draws buttons and reads
 * one possibly-consumed click. State is a single string; transitions are
 * plain assignments next to the click that caused them.
 */

let canvas, g;
let run = null;
let state = "menu";                /* menu|map|combat|reward|camp|event|
                                      deck|dead|won|help */
let deckMode = "view";             /* view|remove|upgrade */
let deckBack = "map";
let t = 0, lastTs = 0;
let mouse = { x: 0, y: 0, down: false, clicked: false };
let floats = [];                   /* {x,y,text,color,age,delay,vy} */
let shake = 0;
let spiritFlash = {};
let healerFlash = 0;
let handXY = {};                   /* ref+idx -> smoothed positions */
let hoverIdx = -1, dragIdx = -1;
let toast = null;
let autoMode = null;

const SAVE_KEY = "navka_save", WINS_KEY = "navka_wins";

/* ------------------------------------------------------------------ boot */
function boot() {
  canvas = document.getElementById("game");
  g = canvas.getContext("2d");
  const fit = () => {
    const k = Math.min(innerWidth / W, innerHeight / H);
    canvas.style.width = Math.floor(W * k) + "px";
    canvas.style.height = Math.floor(H * k) + "px";
  };
  addEventListener("resize", fit);
  fit();

  canvas.addEventListener("mousemove", e => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * W / r.width;
    mouse.y = (e.clientY - r.top) * H / r.height;
  });
  canvas.addEventListener("mousedown", () => {
    mouse.down = true;
    sfxResume();
    droneStart();
    onDown();
  });
  canvas.addEventListener("mouseup", () => {
    mouse.down = false;
    onUp();
  });
  canvas.addEventListener("click", () => { mouse.clicked = true; });

  const q = new URLSearchParams(location.search);
  if (q.get("seed") || q.get("auto")) {
    const seed = parseInt(q.get("seed") || "7", 36) >>> 0;
    autoMode = q.get("auto");
    if (autoMode === "shot") stageScreenshot(seed);
    else if (autoMode === "combat") {
      newRun(seed);
      run.choose(0);
      state = "combat";
    }
  }
  window.NAVKA = {                  /* the headless test's handles */
    getRun: () => run, getState: () => state,
    newRun, setState: s => { state = s; },
  };
  requestAnimationFrame(loop);
}

function newRun(seed) {
  run = new Run(seed !== undefined ? seed
    : (Math.random() * 0xffffffff) >>> 0);
  state = "map";
  floats = [];
  toast = null;
}

function saveRun() {
  try {
    if (run && !run.finished && run.state === "path") {
      localStorage.setItem(SAVE_KEY, JSON.stringify(run.toJSON()));
    }
  } catch (err) { /* приватный режим — ну и ладно */ }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (err) {}
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    run = Run.fromJSON(JSON.parse(raw));
    state = "map";
    return true;
  } catch (err) { return false; }
}

function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); }
  catch (err) { return false; }
}

function winsCount() {
  try { return parseInt(localStorage.getItem(WINS_KEY) || "0", 10); }
  catch (err) { return 0; }
}

/* ------------------------------------------------------------- utilities */
function seedCode(n) {
  return (n >>> 0).toString(36).toUpperCase().padStart(5, "0").slice(-5);
}

function inRect(x, y, w, h) {
  return mouse.x >= x && mouse.x <= x + w
    && mouse.y >= y && mouse.y <= y + h;
}

function button(x, y, w, h, label, opts) {
  opts = opts || {};
  const hov = inRect(x, y, w, h) && !opts.disabled;
  g.save();
  g.fillStyle = opts.disabled ? "rgba(30,30,34,0.6)"
    : hov ? "rgba(60,52,40,0.9)" : "rgba(28,26,22,0.9)";
  roundRect(g, x, y, w, h, 8); g.fill();
  g.strokeStyle = opts.disabled ? "#3a3834"
    : hov ? C_EMBER : C_CARD_EDGE;
  g.lineWidth = hov ? 2 : 1.2;
  roundRect(g, x, y, w, h, 8); g.stroke();
  g.fillStyle = opts.disabled ? C_DIM : hov ? C_BONE : "#b8b3a4";
  g.font = (opts.font || "17px") + " Georgia, serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label, x + w / 2, y + h / 2 + 1);
  g.restore();
  if (hov) canvas.style.cursor = "pointer";
  if (hov && mouse.clicked && !opts.disabled) {
    mouse.clicked = false;
    sfx.click();
    return true;
  }
  return false;
}

function addFloat(x, y, text, color, delay) {
  floats.push({ x: x + (Math.random() - 0.5) * 26, y, text, color,
    age: 0, delay: delay || 0, vy: -34 });
}

function drawFloats(dt) {
  for (const f of floats) {
    if (f.delay > 0) { f.delay -= dt; continue; }
    f.age += dt;
    f.y += f.vy * dt;
    f.vy *= 0.95;
    const a = Math.max(0, 1 - f.age / 1.4);
    g.globalAlpha = a;
    g.fillStyle = "#000";
    g.font = "bold 24px Georgia, serif";
    g.textAlign = "center";
    g.fillText(f.text, f.x + 1, f.y + 1);
    g.fillStyle = f.color;
    g.fillText(f.text, f.x, f.y);
    g.globalAlpha = 1;
  }
  floats = floats.filter(f => f.age < 1.4);
}

/* -------------------------------------------------- combat event -> show */
function drainEvents() {
  if (!run || !run.combat) return;
  const c = run.combat;
  let delay = 0;
  for (const e of c.events) {
    const s = e.who !== undefined
      ? c.spirits.find(x => x.slot === e.who) : null;
    const sx = s ? spiritX(s) : 250;
    const sy = H * 0.52;
    if (e.t === "hit") {
      addFloat(sx, sy - 60, String(e.n), C_BONE, delay);
      spiritFlash[e.who] = 0.18;
      sfx.hit();
      delay += 0.1;
    } else if (e.t === "poison") {
      addFloat(sx, sy - 60, e.n + " полынь", C_WARD, delay);
      sfx.poison(); delay += 0.12;
    } else if (e.t === "reflect") {
      addFloat(sx, sy - 80, "ответ " + e.n, C_MOON, delay);
    } else if (e.t === "spiritDie") {
      addFloat(sx, sy - 90, "развеян", C_EMBER, delay);
      sfx.spiritDie(); delay += 0.15;
    } else if (e.t === "spiritAttack") {
      healerFlash = 0.2;
      delay += 0.14;
    } else if (e.t === "playerHit") {
      addFloat(250, H * 0.45, "−" + e.n, C_BLOOD, delay);
      shake = Math.min(1, 0.3 + e.n * 0.03);
      sfx.playerHurt();
    } else if (e.t === "playerBlock") {
      addFloat(250, H * 0.48, "щит " + e.n, C_MOON, delay);
      sfx.blocked();
    } else if (e.t === "block") {
      addFloat(250, H * 0.5, "+" + e.n + " защиты", C_WARD, delay);
      sfx.blockGain();
    } else if (e.t === "heal") {
      addFloat(250, H * 0.47, "+" + e.n, C_WARD, delay);
      sfx.heal();
    } else if (e.t === "playerStatus") {
      addFloat(250, H * 0.44, statusName(e.k) + " " + e.n, C_CHARM, delay);
      sfx.curse();
    } else if (e.t === "status") {
      addFloat(sx, sy - 74, statusName(e.k) + " " + e.n, C_CHARM, delay);
    } else if (e.t === "summon") {
      sfx.summon();
    } else if (e.t === "curse") {
      addFloat(W / 2, H * 0.35, "Лихо в колоде!", "#8a6a7a", delay);
      sfx.curse();
    } else if (e.t === "reshuffle") {
      sfx.reshuffle();
    } else if (e.t === "victory") {
      sfx.victory();
    } else if (e.t === "defeat") {
      sfx.defeat();
    }
  }
  c.events = [];
}

function statusName(k) {
  return { morok: "морок", polyn: "полынь", stuzha: "стужа",
    zhar: "жар" }[k] || k;
}

/* --------------------------------------------------------------- screens */
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  t += dt;
  canvas.style.cursor = "default";

  g.save();
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 2.4);
    g.translate((Math.random() - 0.5) * 10 * shake,
      (Math.random() - 0.5) * 10 * shake);
  }

  if (state === "menu") drawMenu();
  else if (state === "map") drawMap(dt);
  else if (state === "combat" || state === "reward") drawCombat(dt);
  else if (state === "camp") drawCamp();
  else if (state === "event") drawEvent();
  else if (state === "deck") drawDeck();
  else if (state === "dead") drawEnd(false);
  else if (state === "won") drawEnd(true);
  else if (state === "help") drawHelp();

  drawFloats(dt);
  g.restore();
  drawVignette(g);
  mouse.clicked = false;
  requestAnimationFrame(loop);
}

/* ------------------------------------------------------------------ menu */
function drawMenu() {
  drawSky(g, t);
  drawForest(g, t, H * 0.82);
  drawFireflies(g, t, 12);
  g.textAlign = "center";
  g.fillStyle = C_BONE;
  g.font = "bold 92px Georgia, serif";
  g.shadowColor = C_EMBER; g.shadowBlur = 26;
  g.fillText("Н А В Ь", W / 2, 178);
  g.shadowBlur = 0;
  g.fillStyle = C_DIM;
  g.font = "italic 21px Georgia, serif";
  g.fillText("за душой — в самую чащу", W / 2, 224);

  g.font = "17px Georgia, serif";
  g.fillStyle = "#9a958a";
  const intro = "Вы — знахарь. Ночью из деревни унесли душу, и вы пошли " +
    "следом с колодой заговоров да связкой оберегов. Тринадцать " +
    "перелесков до логова Лиха. Слова бьют, обереги держат, свечей " +
    "на ход — три.";
  wrapText(g, intro, W / 2, 286, 620, 25);

  if (button(W / 2 - 130, 420, 260, 52, "В чащу", { font: "22px" })) {
    clearSave();
    newRun();
  }
  if (hasSave()
      && button(W / 2 - 130, 486, 260, 44, "Продолжить путь")) {
    if (!loadSave()) newRun();
  }
  if (button(W / 2 - 130, hasSave() ? 544 : 486, 260, 44, "Как играть")) {
    state = "help";
  }
  const wins = winsCount();
  if (wins > 0) {
    g.fillStyle = C_DIM;
    g.font = "15px Georgia, serif";
    g.fillText("выкуплено душ: " + wins, W / 2, H - 66);
  }
  g.fillStyle = "#57534a";
  g.font = "13px Georgia, serif";
  g.fillText("звук включится после первого клика — так положено духам " +
    "браузера", W / 2, H - 36);
}

/* ------------------------------------------------------------------- map */
function pathPoint(i) {
  const k = i / (PATH_LENGTH - 1);
  const y = H * 0.82 - k * (H * 0.62);
  const x = W * 0.5 + Math.sin(k * Math.PI * 2.6 + 0.6) * W * 0.2;
  return { x, y };
}

function drawMap(dt) {
  drawSky(g, t);
  drawForest(g, t, H * 0.9);
  drawFireflies(g, t, 8);

  /* the trail */
  g.strokeStyle = "rgba(216,211,196,0.22)";
  g.lineWidth = 3;
  g.setLineDash([2, 9]);
  g.beginPath();
  for (let i = 0; i < PATH_LENGTH; i++) {
    const p = pathPoint(i);
    i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y);
  }
  g.stroke();
  g.setLineDash([]);

  for (let i = 0; i < PATH_LENGTH; i++) {
    const p = pathPoint(i);
    const node = run.path[i];
    const passed = i <= run.pos;
    const isNext = i === run.pos + 1;
    if (isNext) {
      /* options fan out as clickable talismans */
      node.options.forEach((opt, oi) => {
        const ox = p.x + (node.options.length === 1 ? 0
          : (oi === 0 ? -74 : 74));
        drawNodeMedallion(ox, p.y, opt, true, i);
        if (inRect(ox - 30, p.y - 30, 60, 60)) {
          canvas.style.cursor = "pointer";
          drawNodeTip(ox, p.y - 46, opt);
          if (mouse.clicked) {
            mouse.clicked = false;
            sfx.step();
            run.choose(oi);
            syncState();
          }
        }
      });
    } else {
      const opt = node.taken !== undefined
        ? node.options[node.taken] : node.options[0];
      g.globalAlpha = passed ? 0.4 : 0.72;
      drawNodeMedallion(p.x, p.y, opt, false, i);
      g.globalAlpha = 1;
    }
  }
  /* you are here: a walking ember */
  if (run.pos >= 0) {
    const p = pathPoint(run.pos);
    const glow = 0.6 + 0.4 * Math.sin(t * 3);
    g.fillStyle = "rgba(232,160,60," + 0.25 * glow + ")";
    g.beginPath(); g.arc(p.x, p.y, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = C_EMBER;
    g.beginPath(); g.arc(p.x, p.y, 5, 0, Math.PI * 2); g.fill();
  }
  drawHeader();
  if (toast) {
    g.fillStyle = C_BONE;
    g.font = "italic 19px Georgia, serif";
    g.textAlign = "center";
    g.fillText(toast, W / 2, H - 40);
  }
  if (button(W - 150, H - 62, 120, 40, "колода")) {
    deckMode = "view"; deckBack = "map"; state = "deck";
  }
  if (button(30, H - 62, 120, 40, "в меню")) {
    saveRun();
    state = "menu";
  }
}

function drawNodeMedallion(x, y, opt, active, idx) {
  g.save();
  g.translate(x, y);
  g.fillStyle = active ? "rgba(40,34,26,0.95)" : "rgba(24,22,20,0.9)";
  g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.fill();
  g.strokeStyle = active
    ? (Math.sin(t * 4) > 0 ? C_EMBER : "#8a6a3a") : C_CARD_EDGE;
  g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = active ? C_BONE : C_DIM;
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 2.4;
  const type = opt.type;
  if (type === "fight") {
    g.beginPath(); g.moveTo(-9, 9); g.lineTo(9, -9); g.stroke();
    g.beginPath(); g.moveTo(-9, -9); g.lineTo(9, 9); g.stroke();
  } else if (type === "elite") {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 4, 8);
      g.quadraticCurveTo(s * 12, 0, s * 7, -10);
      g.stroke();
    }
    g.beginPath(); g.arc(0, 4, 3, 0, Math.PI * 2); g.fill();
  } else if (type === "boss") {
    g.beginPath(); g.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = C_EMBER;
    g.beginPath(); g.arc(0, 0, 3.4, 0, Math.PI * 2); g.fill();
  } else if (type === "camp") {
    g.beginPath();
    g.moveTo(-8, 8); g.lineTo(8, 8); g.stroke();
    g.beginPath();
    g.moveTo(0, -10);
    g.quadraticCurveTo(6, -2, 3, 5);
    g.quadraticCurveTo(-4, 8, -4, 0);
    g.quadraticCurveTo(-4, -5, 0, -10);
    g.fill();
  } else {                          /* event */
    g.font = "bold 22px Georgia, serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("?", 0, 2);
  }
  g.restore();
}

function drawNodeTip(x, y, opt) {
  const label = opt.type === "fight"
    ? "духи: " + opt.encounter.map(id => SPIRITS[id].name).join(", ")
    : opt.type === "elite" ? "сильный дух сторожит тропу"
    : opt.type === "boss" ? "логово Лиха"
    : opt.type === "camp" ? "костёр: отдых или точило"
    : "что-то ждёт";
  g.font = "14px Georgia, serif";
  const w = g.measureText(label).width + 22;
  g.fillStyle = "rgba(10,10,12,0.92)";
  roundRect(g, x - w / 2, y - 24, w, 26, 6); g.fill();
  g.strokeStyle = C_CARD_EDGE;
  roundRect(g, x - w / 2, y - 24, w, 26, 6); g.stroke();
  g.fillStyle = C_BONE;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label, x, y - 11);
}

function drawHeader() {
  g.fillStyle = "rgba(8,8,10,0.72)";
  g.fillRect(0, 0, W, 54);
  g.strokeStyle = "rgba(216,211,196,0.12)";
  g.beginPath(); g.moveTo(0, 54); g.lineTo(W, 54); g.stroke();
  /* heart */
  g.fillStyle = C_BLOOD;
  g.font = "bold 20px Georgia, serif";
  g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText("жизнь " + run.player.hp + "/" + run.player.maxHp, 28, 28);
  g.fillStyle = C_DIM;
  g.font = "16px Georgia, serif";
  g.fillText("колода: " + run.deck.length, 250, 28);
  g.fillText("тропа " + seedCode(run.seed) + " · шаг "
    + (run.pos + 1) + "/" + PATH_LENGTH, 400, 28);
  /* obereg row */
  let ox = W - 40;
  for (const o of run.player.oberegi) {
    g.fillStyle = "rgba(40,34,26,0.9)";
    g.beginPath(); g.arc(ox, 27, 15, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C_EMBER_DEEP;
    g.beginPath(); g.arc(ox, 27, 15, 0, Math.PI * 2); g.stroke();
    g.fillStyle = C_EMBER;
    g.font = "bold 13px Georgia, serif";
    g.textAlign = "center";
    g.fillText(OBEREGI[o].name[0], ox, 28);
    if (inRect(ox - 15, 12, 30, 30)) {
      drawNodeTipText(ox, 66, OBEREGI[o].name + " — " + OBEREGI[o].text);
    }
    ox -= 38;
  }
  g.textAlign = "left";
}

function drawNodeTipText(x, y, label) {
  g.font = "14px Georgia, serif";
  const w = Math.min(420, g.measureText(label).width + 22);
  g.fillStyle = "rgba(10,10,12,0.94)";
  roundRect(g, x - w / 2, y - 6, w, 30, 6); g.fill();
  g.fillStyle = C_BONE;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(label, x, y + 9, w - 16);
}

function syncState() {
  if (!run) return;
  if (run.state === "combat") state = "combat";
  else if (run.state === "camp") state = "camp";
  else if (run.state === "event") state = "event";
  else if (run.state === "reward") state = "reward";
  else if (run.state === "removing") {
    deckMode = "remove"; deckBack = "map"; state = "deck";
  } else if (run.state === "upgrading") {
    deckMode = "upgrade"; deckBack = "map"; state = "deck";
  } else if (run.state === "dead") { onDeath(); }
  else if (run.state === "won") { onWin(); }
  else state = "map";
  if (run.state === "path") saveRun();
}

function onDeath() { clearSave(); state = "dead"; }
function onWin() {
  clearSave();
  try {
    localStorage.setItem(WINS_KEY, String(winsCount() + 1));
  } catch (err) {}
  sfx.bigWin();
  state = "won";
}

/* ---------------------------------------------------------------- combat */
function spiritX(s) {
  const alive = run.combat.alive();
  const i = alive.indexOf(s);
  const n = alive.length;
  const base = W * 0.72;
  return base - (n - 1) * 105 + i * 210;
}

function drawCombat(dt) {
  const c = run.combat;
  drawSky(g, t);
  drawForest(g, t, H * 0.52);
  /* the clearing: pale fog the silhouettes stand against */
  const clearing = g.createRadialGradient(W * 0.62, H * 0.66, 40,
    W * 0.62, H * 0.66, 520);
  clearing.addColorStop(0, "rgba(120,140,180,0.13)");
  clearing.addColorStop(0.6, "rgba(90,110,150,0.05)");
  clearing.addColorStop(1, "rgba(90,110,150,0)");
  g.fillStyle = clearing;
  g.fillRect(0, H * 0.2, W, H * 0.7);
  /* ground: cold mist floor */
  const grad = g.createLinearGradient(0, H * 0.58, 0, H);
  grad.addColorStop(0, "rgba(16,20,30,0)");
  grad.addColorStop(1, "rgba(6,8,14,0.9)");
  g.fillStyle = grad;
  g.fillRect(0, H * 0.5, W, H * 0.5);
  drawFireflies(g, t, 5, H * 0.52);

  drawHealerSide(dt);
  if (c) drawSpirits(dt);
  if (c) drainEvents();
  drawHandAndHud(dt);

  if (state === "reward") drawReward();
  else if (c && c.over) {
    run.combatEnded();
    syncState();
  }
}

function drawHealerSide(dt) {
  const c = run.combat;
  healerFlash = Math.max(0, healerFlash - dt);
  g.fillStyle = "rgba(0,0,0,0.5)";
  g.beginPath();
  g.ellipse(250, H * 0.62 + 78, 52, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(215, H * 0.62);
  g.scale(1.35, 1.35);
  g.translate(-215, -H * 0.62);
  drawHealer(g, 215, H * 0.62, t, healerFlash > 0);
  g.restore();
  /* hp + block, to the healer's left where the hand can't cover them */
  const p = run.player;
  g.textAlign = "left";
  g.fillStyle = C_BLOOD;
  g.font = "bold 24px Georgia, serif";
  g.fillText(p.hp + "/" + p.maxHp, 52, H * 0.62 - 6);
  if (c && c.block > 0) {
    g.fillStyle = C_MOON;
    g.font = "bold 19px Georgia, serif";
    g.fillText("защита " + c.block, 52, H * 0.62 + 24);
  }
  if (c) {
    let sy = H * 0.62 - 40;
    for (const k of ["morok", "stuzha", "zhar"]) {
      if (c.statuses[k] > 0) {
        g.fillStyle = k === "zhar" ? C_EMBER : C_CHARM;
        g.font = "15px Georgia, serif";
        g.fillText(statusName(k) + " " + c.statuses[k], 52, sy);
        sy -= 20;
      }
    }
  }
  g.textAlign = "center";
}

function drawSpirits(dt) {
  const c = run.combat;
  const base = H * 0.63;
  for (const s of c.alive()) {
    const x = spiritX(s);
    spiritFlash[s.slot] = Math.max(0, (spiritFlash[s.slot] || 0) - dt);
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.beginPath();
    g.ellipse(x, base + 4, 62, 14, 0, 0, Math.PI * 2);
    g.fill();
    drawSpirit(g, s.id, x, base, t, { flash: spiritFlash[s.slot] > 0 });
    /* name + hp under the feet, above the hand */
    g.textAlign = "center";
    g.fillStyle = C_DIM;
    g.font = "15px Georgia, serif";
    g.fillText(s.def.name, x, base + 28);
    const bw = 110;
    g.fillStyle = "#22201c";
    g.fillRect(x - bw / 2, base + 38, bw, 8);
    g.fillStyle = C_BLOOD;
    g.fillRect(x - bw / 2, base + 38, bw * s.hp / s.maxHp, 8);
    g.strokeStyle = "#000";
    g.strokeRect(x - bw / 2 + 0.5, base + 38.5, bw, 8);
    g.fillStyle = C_BONE;
    g.font = "13px Georgia, serif";
    g.fillText(s.hp + "/" + s.maxHp
      + (s.block ? "  щит " + s.block : ""), x, base + 60);
    const st = [];
    for (const k of ["morok", "stuzha", "polyn", "zhar"]) {
      if (s.statuses[k] > 0) st.push(statusName(k) + " " + s.statuses[k]);
    }
    if (st.length) {
      g.fillStyle = C_CHARM;
      g.font = "13px Georgia, serif";
      g.fillText(st.join(" · "), x, base + 78);
    }
    /* intent, hanging just over the horns */
    const p = spiritPainter(s.id);
    drawIntent(g, c.intentOf(s), x,
      base - p.h * 0.92 - p.hornLen - 26, s);
    /* drop target glow while dragging an offensive card */
    if (dragIdx >= 0) {
      const v = cardView(c.hand[dragIdx]);
      if (v.fx.dmg || v.fx.enemy || v.fx.dmgFromDiscard) {
        g.strokeStyle = "rgba(232,160,60,"
          + (0.4 + 0.3 * Math.sin(t * 6)) + ")";
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(x, base - p.h * 0.45, p.w * 0.85, p.h * 0.62,
          0, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }
}

function handLayout() {
  const c = run.combat;
  const n = c.hand.length;
  const spread = Math.min(118, 660 / Math.max(1, n - 1));
  const cx = W * 0.46;
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i - (n - 1) / 2;
    out.push({
      x: cx + k * spread,
      y: H - 96 + Math.abs(k) * 8,
      rot: k * 0.045,
    });
  }
  return out;
}

function drawHandAndHud(dt) {
  const c = run.combat;
  if (!c) return;
  /* candles = energy */
  for (let i = 0; i < Math.max(ENERGY_PER_TURN, c.energy); i++) {
    const x = 56 + i * 34, y = H - 60;
    const lit = i < c.energy;
    g.strokeStyle = "#3a352c";
    g.fillStyle = "#28241e";
    g.fillRect(x - 5, y - 12, 10, 26);
    if (lit) {
      const fl = Math.sin(t * 9 + i * 2) * 1.6;
      g.fillStyle = "rgba(232,160,60,0.28)";
      g.beginPath(); g.arc(x, y - 20, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffe096";
      g.beginPath();
      g.ellipse(x + fl * 0.4, y - 20, 3.4, 7, fl * 0.06, 0,
        Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = C_DIM;
  g.font = "14px Georgia, serif";
  g.textAlign = "left";
  g.fillText("свечи " + c.energy, 34, H - 18);
  g.fillText("колода " + c.draw.length + " · сброс "
    + c.discard.length
    + (c.exhaust.length ? " · сгорело " + c.exhaust.length : ""),
    150, H - 18);

  /* end turn */
  if (button(W - 178, H - 156, 148, 48, "конец хода",
      { disabled: c.over })) {
    c.endTurn();
    drainEvents();
  }

  /* the hand */
  const lay = handLayout();
  hoverIdx = -1;
  if (dragIdx >= c.hand.length) dragIdx = -1;
  for (let i = c.hand.length - 1; i >= 0; i--) {
    if (i === dragIdx) continue;
    const L = lay[i];
    if (inRect(L.x - CARD_W / 2, L.y - CARD_H / 2 - 30, CARD_W,
        CARD_H)) { hoverIdx = i; break; }
  }
  for (let i = 0; i < c.hand.length; i++) {
    if (i === dragIdx) continue;
    const v = cardView(c.hand[i]);
    const L = lay[i];
    const hov = i === hoverIdx;
    const key = c.hand[i] + ":" + i;
    const target = {
      x: L.x, y: hov ? H - 178 : L.y,
      s: hov ? 1.34 : 1, r: hov ? 0 : L.rot,
    };
    const cur = handXY[key] || { x: L.x, y: H + 120, s: 1, r: 0 };
    for (const k in target) {
      cur[k] += (target[k] - cur[k]) * Math.min(1, dt * 12);
    }
    handXY[key] = cur;
    drawCardAt(v, cur.x, cur.y, cur.s, cur.r,
      v.cost > c.energy && !hov);
    if (hov) canvas.style.cursor = "pointer";
  }
  /* dragged card + aiming arc */
  if (dragIdx >= 0) {
    const v = cardView(c.hand[dragIdx]);
    drawCardAt(v, mouse.x, mouse.y - 30, 1.1, 0, false);
    if (v.fx.dmg || v.fx.enemy || v.fx.dmgFromDiscard) {
      g.fillStyle = C_EMBER;
      const lay0 = handLayout()[dragIdx] || { x: W / 2, y: H };
      for (let k = 0; k < 14; k++) {
        const q = k / 13;
        const px = lay0.x + (mouse.x - lay0.x) * q;
        const py = lay0.y + (mouse.y - 60 - lay0.y) * q
          - Math.sin(q * Math.PI) * 90;
        g.globalAlpha = 0.25 + q * 0.6;
        g.beginPath(); g.arc(px, py, 3.4, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    }
    canvas.style.cursor = "grabbing";
  }
  /* turn banner */
  g.fillStyle = C_DIM;
  g.font = "15px Georgia, serif";
  g.textAlign = "center";
  g.fillText("ход " + c.turn + " · "
    + (run.combatKind === "boss" ? "ЛОГОВО"
      : run.combatKind === "elite" ? "сторож тропы" : "перелесок"),
    W / 2, 30);
}

function drawCardAt(v, x, y, scale, rot, dim) {
  g.save();
  g.translate(x, y);
  g.rotate(rot || 0);
  g.scale(scale, scale);
  g.shadowColor = "rgba(0,0,0,0.7)";
  g.shadowBlur = 12; g.shadowOffsetY = 5;
  g.drawImage(cardFace(v), -CARD_W / 2, -CARD_H / 2);
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  if (dim) {
    g.fillStyle = "rgba(6,6,8,0.55)";
    roundRect(g, -CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 9);
    g.fill();
  }
  g.restore();
}

function onDown() {
  if (state !== "combat" || !run.combat || run.combat.over) return;
  if (hoverIdx >= 0) dragIdx = hoverIdx;
}

function onUp() {
  if (dragIdx < 0) return;
  const c = run.combat;
  const i = dragIdx;
  dragIdx = -1;
  if (!c || c.over || i >= c.hand.length) return;
  if (mouse.y > H - 130) return;              /* dropped back in hand */
  const v = cardView(c.hand[i]);
  let targetSlot = null;
  if (v.fx.dmg || v.fx.enemy || v.fx.dmgFromDiscard) {
    for (const s of c.alive()) {
      const x = spiritX(s);
      if (Math.abs(mouse.x - x) < 100
          && Math.abs(mouse.y - (H * 0.63 - 80)) < 175) {
        targetSlot = s.slot;
      }
    }
    if (targetSlot === null) return;          /* needs a живая цель */
  }
  if (c.playCard(i, targetSlot === null ? 0 : targetSlot)) {
    const type = v.type;
    if (type === "word") sfx.playWord();
    else if (type === "charm") sfx.playCharm();
    else sfx.playWard();
    handXY = {};
    drainEvents();
  }
}

/* ---------------------------------------------------------------- reward */
function drawReward() {
  g.fillStyle = "rgba(4,5,8,0.82)";
  g.fillRect(0, 0, W, H);
  g.textAlign = "center";
  g.fillStyle = C_EMBER;
  g.font = "bold 34px Georgia, serif";
  g.fillText("Дух развеян", W / 2, 130);
  if (run.rewardObereg) {
    g.fillStyle = C_BONE;
    g.font = "19px Georgia, serif";
    g.fillText("оберег с тела: " + OBEREGI[run.rewardObereg].name
      + " — " + OBEREGI[run.rewardObereg].text, W / 2, 172);
  }
  g.fillStyle = C_DIM;
  g.font = "17px Georgia, serif";
  g.fillText("взять одно слово в колоду:", W / 2, 214);
  const n = run.rewardCards.length;
  for (let i = 0; i < n; i++) {
    const v = cardView(run.rewardCards[i]);
    const x = W / 2 + (i - (n - 1) / 2) * 190;
    const hov = inRect(x - CARD_W * 0.7, 250, CARD_W * 1.4,
      CARD_H * 1.4);
    drawCardAt(v, x, 250 + CARD_H * 0.7, hov ? 1.5 : 1.35, 0, false);
    if (hov) {
      canvas.style.cursor = "pointer";
      if (mouse.clicked) {
        mouse.clicked = false;
        sfx.click();
        run.takeReward(i);
        syncState();
        return;
      }
    }
  }
  if (button(W / 2 - 90, 520, 180, 42, "ничего не брать")) {
    run.takeReward(null);
    syncState();
  }
}

/* ------------------------------------------------------------------ camp */
function drawCamp() {
  drawSky(g, t);
  drawForest(g, t, H * 0.68);
  crackleStart();
  g.fillStyle = "rgba(232,160,60,0.10)";
  g.beginPath(); g.arc(W / 2, H * 0.6, 210, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(232,160,60,0.07)";
  g.beginPath(); g.arc(W / 2, H * 0.6, 330, 0, Math.PI * 2); g.fill();
  drawFire(g, W / 2, H * 0.62, t, 1.7);
  g.textAlign = "center";
  g.fillStyle = C_BONE;
  g.font = "bold 30px Georgia, serif";
  g.fillText("Костёр на прогалине", W / 2, 130);
  g.fillStyle = C_DIM;
  g.font = "17px Georgia, serif";
  g.fillText("Огонь свой, домашний — духи такого не любят. Можно " +
    "перевести дух.", W / 2, 168);
  const heal = Math.floor(run.player.maxHp * CAMP_HEAL_FRAC);
  if (button(W / 2 - 250, H - 130, 230, 52,
      "отдохнуть (+" + heal + " жизни)")) {
    crackleStop();
    run.campRest();
    sfx.heal();
    syncState();
  }
  if (button(W / 2 + 20, H - 130, 230, 52, "наточить слово (+)")) {
    run.campForge();
    syncState();
  }
  drawHeader();
}

/* ----------------------------------------------------------------- event */
function drawEvent() {
  drawSky(g, t);
  drawForest(g, t, H * 0.75);
  drawFireflies(g, t, 6);
  const ev = run.currentEvent;
  if (!ev) { syncState(); return; }
  const px = W / 2 - 320, py = 120, pw = 640, ph = 420;
  g.fillStyle = "rgba(18,16,12,0.96)";
  roundRect(g, px, py, pw, ph, 12); g.fill();
  g.strokeStyle = C_CARD_EDGE; g.lineWidth = 2;
  roundRect(g, px, py, pw, ph, 12); g.stroke();
  g.textAlign = "center";
  g.fillStyle = C_EMBER;
  g.font = "bold 27px Georgia, serif";
  g.fillText(ev.title, W / 2, py + 56);
  g.fillStyle = C_BONE;
  g.font = "18px Georgia, serif";
  wrapText(g, ev.text, W / 2, py + 110, pw - 90, 27);
  ev.choices.forEach((ch, i) => {
    if (button(px + 60, py + 210 + i * 62, pw - 120, 48, ch.label,
        { font: "16px" })) {
      run.resolveEvent(i);
      if (run.banyaResult) {
        toast = run.banyaResult;
        run.banyaResult = null;
      }
      syncState();
    }
  });
  drawHeader();
}

/* ------------------------------------------------------------- deck view */
function drawDeck() {
  drawSky(g, t);
  g.fillStyle = "rgba(4,5,8,0.9)";
  g.fillRect(0, 0, W, H);
  g.textAlign = "center";
  g.fillStyle = C_BONE;
  g.font = "bold 26px Georgia, serif";
  g.fillText(deckMode === "remove" ? "Какое слово забыть?"
    : deckMode === "upgrade" ? "Какое слово наточить?"
    : "Колода — " + run.deck.length, W / 2, 54);
  const perRow = 8;
  run.deck.forEach((ref, i) => {
    const v = cardView(ref);
    const col = i % perRow, row = Math.floor(i / perRow);
    const x = W / 2 + (col - (perRow - 1) / 2) * 150;
    const y = 180 + row * 200;
    const can = deckMode === "view"
      || (deckMode === "upgrade" && !ref.endsWith("+") && !v.curse)
      || (deckMode === "remove" && run.deck.length > 5);
    const hov = can && deckMode !== "view"
      && inRect(x - CARD_W / 2, y - CARD_H / 2, CARD_W, CARD_H);
    drawCardAt(v, x, y, hov ? 1.12 : 0.95, 0,
      deckMode !== "view" && !can);
    if (hov) {
      canvas.style.cursor = "pointer";
      if (mouse.clicked) {
        mouse.clicked = false;
        sfx.click();
        if (deckMode === "remove") run.removeCard(i);
        else if (deckMode === "upgrade") run.upgradeCard(i);
        syncState();
      }
    }
  });
  const label = deckMode === "view" ? "закрыть" : "передумать";
  if (button(W / 2 - 80, H - 64, 160, 42, label)) {
    if (deckMode !== "view") { run.state = "path"; }
    state = deckBack;
    syncState();
  }
}

/* -------------------------------------------------------------- endings */
function drawEnd(won) {
  drawSky(g, t);
  drawForest(g, t, won ? H * 0.86 : H * 0.7);
  if (!won) {
    g.fillStyle = "rgba(2,2,4,0.6)";
    g.fillRect(0, 0, W, H);
  } else {
    drawFireflies(g, t, 18);
  }
  g.textAlign = "center";
  g.fillStyle = won ? C_EMBER : C_BLOOD;
  g.font = "bold 54px Georgia, serif";
  g.shadowColor = g.fillStyle; g.shadowBlur = 18;
  g.fillText(won ? "ДУША ВЫКУПЛЕНА" : "ЧАЩА ЗАБРАЛА ВАС", W / 2, 210);
  g.shadowBlur = 0;
  g.fillStyle = C_BONE;
  g.font = "20px Georgia, serif";
  g.fillText(won
    ? "Домой — до света. Не оглядывайтесь: за спиной будут звать."
    : "Кто-то в деревне повесит на калитку вторую красную нить.",
    W / 2, 268);
  g.fillStyle = C_DIM;
  g.font = "17px Georgia, serif";
  g.fillText("тропа " + seedCode(run.seed) + " · шагов "
    + (run.pos + 1) + " · духов развеяно " + run.fightsWon
    + " · слов в колоде " + run.deck.length, W / 2, 320);
  if (button(W / 2 - 130, 420, 260, 52,
      won ? "новая тропа" : "попробовать снова")) {
    newRun();
  }
  if (button(W / 2 - 130, 486, 260, 44, "в меню")) state = "menu";
}

/* ------------------------------------------------------------------ help */
function drawHelp() {
  drawSky(g, t);
  drawForest(g, t, H * 0.85);
  g.fillStyle = "rgba(4,5,8,0.85)";
  g.fillRect(0, 0, W, H);
  g.textAlign = "center";
  g.fillStyle = C_EMBER;
  g.font = "bold 30px Georgia, serif";
  g.fillText("Как играть", W / 2, 84);
  const tips = [
    "Каждый ход — пять карт с руки и три свечи. Карта стоит свечей; что не сыграно, уходит в сброс.",
    "Слова бьют духа, обереги держат удар, заговоры остаются до конца боя.",
    "Над духом видно, что он задумал: столько-то урона, щит или порчу. Решайте, что страшнее.",
    "Морок ослабляет удары, стужа — защиту, полынь грызёт каждый ход, жар — злит.",
    "Перетащите карту на духа, чтобы ударить; защитные просто бросьте перед собой.",
    "На костре либо лечатся, либо точат одно слово навсегда — жадничать не выйдет.",
    "После боя дают одно слово из трёх. Толстая колода тянется медленно: иногда лучше ничего не брать.",
    "Смерть окончательна, тропа сгорает. Но код тропы один — по нему чаща растёт одинаково.",
  ];
  g.textAlign = "left";
  let y = 140;
  for (const tip of tips) {
    g.fillStyle = C_EMBER; g.font = "18px Georgia, serif";
    g.fillText("—", W / 2 - 460, y);
    g.fillStyle = C_BONE; g.font = "17px Georgia, serif";
    wrapText2(g, tip, W / 2 - 430, y, 880, 24);
    y += tipHeight(tip, 880, 24) + 18;
  }
  g.textAlign = "center";
  if (button(W / 2 - 80, H - 76, 160, 44, "понятно")) state = "menu";
}

function wrapText2(g2, text, x, y, maxW, lineH) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const probe = line ? line + " " + w : w;
    if (g2.measureText(probe).width > maxW && line) {
      g2.fillText(line, x, y); line = w; y += lineH;
    } else line = probe;
  }
  if (line) g2.fillText(line, x, y);
}

function tipHeight(text, maxW, lineH) {
  g.font = "17px Georgia, serif";
  const words = text.split(" ");
  let line = "", rows = 1;
  for (const w of words) {
    const probe = line ? line + " " + w : w;
    if (g.measureText(probe).width > maxW && line) {
      line = w; rows++;
    } else line = probe;
  }
  return rows * lineH;
}

/* -------------------------------------------------- screenshot staging */
function stageScreenshot(seed) {
  newRun(seed);
  /* walk to a mid-path fight against Леший и огонёк, mid-battle */
  run.pos = 6;
  run.player.hp = 41;
  run.player.oberegi = ["nit", "zub"];
  run.deck.push("krapiva", "sol", "kol");
  run.combat = new Combat(run, ["leshij", "ogonyok"], run.rng.fork(999));
  run.combatKind = "fight";
  run.state = "combat";
  state = "combat";
  const c = run.combat;
  c.hand = ["nagovor+", "krapiva", "sol", "uzel", "vdokh"];
  c.energy = 2;
  c.block = 5;
  c.spirits[0].hp = 24;
  c.spirits[0].statuses.polyn = 2;
  c.spirits[1].statuses.morok = 1;
  c.turn = 3;
  c.events = [];
  addFloat(spiritX(c.spirits[0]), H * 0.4, "9", C_BONE, 1.1);
  addFloat(spiritX(c.spirits[1]), H * 0.44, "полынь 1", C_WARD, 1.2);
  spiritFlash[0] = 1.5;
  mouse.x = W * 0.62; mouse.y = H * 0.4;
  hoverIdx = 1;
}

if (typeof document !== "undefined") {
  addEventListener("DOMContentLoaded", boot);
}
