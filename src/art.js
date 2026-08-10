/* Procedural art - the project ships no image files.
 *
 * The thicket is layered silhouettes; the spirits are seeded ink blobs
 * with ember eyes; every card face and sigil is drawn once into an
 * offscreen canvas and cached. Nothing here affects the rules - art.js
 * may only read the game, never write it.
 */

/* eslint-disable no-unused-vars */

const ART = { cardFaces: {}, sigils: {}, spirits: {}, forest: null };

function makeCanvas(w, h) {
  const c = typeof document !== "undefined"
    ? document.createElement("canvas") : null;
  if (c) { c.width = w; c.height = h; }
  return c;
}

/* ------------------------------------------------------------- the forest */
function bakeForest() {
  const layers = [];
  for (let li = 0; li < 3; li++) {
    const c = makeCanvas(W + 240, 300);
    const g = c.getContext("2d");
    const rng = new RNG(strSeed("forest" + li));
    g.fillStyle = C_FOREST[li];
    let x = -20;
    while (x < W + 240) {
      const th = rng.float(90, 240) * (1 - li * 0.18);
      const tw = th * rng.float(0.34, 0.46);
      /* a pine: stacked jagged tiers */
      const tiers = 5;
      for (let t = 0; t < tiers; t++) {
        const k = t / tiers;
        const y0 = 300 - th * (0.16 + 0.84 * k);
        const w0 = tw * (1 - k * 0.72);
        g.beginPath();
        g.moveTo(x - w0 / 2, 300 - (300 - y0) * 0.92 + 6);
        g.lineTo(x + w0 / 2, 300 - (300 - y0) * 0.92 + 6);
        g.lineTo(x + rng.float(-3, 3), y0 - th * 0.14);
        g.closePath();
        g.fill();
      }
      x += rng.float(26, 68);
    }
    layers.push(c);
  }
  ART.forest = layers;
}

function drawSky(g, t) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, C_BG_TOP);
  grad.addColorStop(1, C_BG_BOT);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  /* stars */
  const rng = new RNG(11);
  for (let i = 0; i < 70; i++) {
    const x = rng.float(0, W), y = rng.float(0, H * 0.55);
    const tw = 0.5 + 0.5 * Math.sin(t * rng.float(0.3, 1.2) + i);
    g.fillStyle = "rgba(200,210,230," + (0.10 + 0.16 * tw) + ")";
    g.fillRect(x, y, 1.6, 1.6);
  }
  /* a thin, wrong moon */
  g.save();
  g.translate(W * 0.82, H * 0.16);
  g.fillStyle = "rgba(199,210,224,0.85)";
  g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = C_BG_TOP;
  g.beginPath(); g.arc(-13, -6, 31, 0, Math.PI * 2); g.fill();
  g.restore();
}

function drawForest(g, t, horizon) {
  horizon = horizon === undefined ? H * 0.78 : horizon;
  if (!ART.forest) bakeForest();
  for (let li = 2; li >= 0; li--) {
    const sway = Math.sin(t * 0.14 + li * 2.1) * (6 - li * 2);
    const y = horizon - 300 + (2 - li) * 34;
    g.drawImage(ART.forest[li], -120 + sway, y);
  }
  /* fog bands breathing between the layers */
  for (let i = 0; i < 3; i++) {
    const fy = horizon - 90 + i * 34
      + Math.sin(t * 0.23 + i * 1.7) * 8;
    const grad = g.createLinearGradient(0, fy - 26, 0, fy + 26);
    grad.addColorStop(0, "rgba(150,170,200,0)");
    grad.addColorStop(0.5, C_FOG);
    grad.addColorStop(1, "rgba(150,170,200,0)");
    g.fillStyle = grad;
    g.fillRect(0, fy - 26, W, 52);
  }
}

function drawFireflies(g, t, count, yMax) {
  const rng = new RNG(77);
  for (let i = 0; i < (count || 10); i++) {
    const bx = rng.float(40, W - 40),
      by = rng.float(H * 0.4, yMax || H * 0.8);
    const x = bx + Math.sin(t * rng.float(0.2, 0.5) + i * 2.4) * 30;
    const y = by + Math.cos(t * rng.float(0.15, 0.4) + i) * 18;
    const a = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 2.9));
    g.fillStyle = "rgba(232,160,60," + (a * 0.5) + ")";
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,220,150," + a + ")";
    g.fillRect(x - 1, y - 1, 2, 2);
  }
}

function drawVignette(g) {
  const grad = g.createRadialGradient(W / 2, H / 2, H * 0.44,
    W / 2, H / 2, H * 0.85);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
}

/* --------------------------------------------------------------- the fire */
function drawFire(g, x, y, t, scale) {
  scale = scale || 1;
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  /* logs */
  g.strokeStyle = "#2b2019";
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(-26, 8); g.lineTo(26, 16); g.stroke();
  g.beginPath(); g.moveTo(-24, 16); g.lineTo(28, 6); g.stroke();
  /* flames: layered wobbling teardrops */
  for (let i = 0; i < 3; i++) {
    const hgt = 46 - i * 12;
    const wob = Math.sin(t * (5 + i * 1.7) + i * 2) * (5 - i);
    const colors = ["rgba(176,86,30,0.8)", "rgba(232,160,60,0.85)",
      "rgba(255,224,150,0.9)"];
    g.fillStyle = colors[i];
    g.beginPath();
    g.moveTo(-14 + i * 4, 6);
    g.quadraticCurveTo(-16 + wob, -hgt * 0.5, wob * 1.4, -hgt);
    g.quadraticCurveTo(15 + wob, -hgt * 0.5, 13 - i * 4, 6);
    g.closePath();
    g.fill();
  }
  /* sparks */
  const rng = new RNG(Math.floor(t * 9) % 997);
  for (let i = 0; i < 5; i++) {
    const sx = rng.float(-10, 12), sy = -rng.float(30, 78);
    g.fillStyle = "rgba(255,200,120," + rng.float(0.2, 0.8) + ")";
    g.fillRect(sx, sy, 2, 2);
  }
  g.restore();
}

/* ------------------------------------------------------------ the healer */
function drawHealer(g, x, y, t, hurt) {
  g.save();
  g.translate(x, y);
  const breathe = Math.sin(t * 1.1) * 2;
  g.fillStyle = hurt ? "#3a1f1c" : "#14161d";
  /* cloak */
  g.beginPath();
  g.moveTo(-30, 78);
  g.quadraticCurveTo(-38, 10 + breathe, -12, -34 + breathe);
  g.quadraticCurveTo(0, -46 + breathe, 12, -34 + breathe);
  g.quadraticCurveTo(38, 10 + breathe, 30, 78);
  g.closePath();
  g.fill();
  /* hood hollow + two pale eyes of our own */
  g.fillStyle = "#07080c";
  g.beginPath();
  g.ellipse(0, -26 + breathe, 13, 15, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(216,211,196,0.7)";
  g.fillRect(-6, -28 + breathe, 3, 2);
  g.fillRect(3, -28 + breathe, 3, 2);
  /* the satchel of herbs */
  g.fillStyle = "#241c14";
  g.beginPath();
  g.ellipse(20, 34, 10, 12, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/* ------------------------------------------------------------ the spirits */
function spiritPainter(id) {
  if (ART.spirits[id]) return ART.spirits[id];
  const rng = new RNG(strSeed("spirit:" + id));
  const def = SPIRITS[id];
  const big = (def.boss ? 1.65 : def.elite ? 1.3 : 1.0) * 1.55;
  const p = {
    w: rng.float(46, 64) * big,
    h: rng.float(70, 100) * big,
    lean: rng.float(-0.12, 0.12),
    horns: rng.int(0, 2) + (def.elite ? 1 : 0),
    hornLen: rng.float(14, 30) * big,
    arms: rng.chance(0.75),
    armDroop: rng.float(20, 44) * big,
    eyes: def.boss ? 1 : 2,
    eyeGap: rng.float(7, 13) * big,
    eyeY: rng.float(-0.62, -0.5),
    blobs: rng.int(3, 5),
    seedN: rng.int(1, 9999),
  };
  ART.spirits[id] = p;
  return p;
}

function drawSpirit(g, id, x, y, t, opts) {
  opts = opts || {};
  const p = spiritPainter(id);
  const sway = Math.sin(t * 0.9 + p.seedN) * 3;
  const breathe = 1 + Math.sin(t * 1.4 + p.seedN) * 0.02;
  g.save();
  g.translate(x + sway, y);
  g.rotate(p.lean * Math.sin(t * 0.5 + p.seedN));
  if (opts.flash) g.fillStyle = "#5a2a24";
  else g.fillStyle = "#0d0f15";
  /* smoke rising off the shoulders */
  const rng = new RNG(p.seedN + Math.floor(t * 2));
  g.save();
  g.globalAlpha = 0.16;
  for (let i = 0; i < 3; i++) {
    const wx = rng.float(-p.w * 0.4, p.w * 0.4);
    const wy = -p.h * rng.float(0.7, 1.15) - (t * 14 + i * 20) % 44;
    g.beginPath();
    g.ellipse(wx, wy, rng.float(6, 14), rng.float(10, 22), 0,
      0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  /* the body: stacked blobs, wider at the base */
  const bl = new RNG(p.seedN);
  for (let i = 0; i < p.blobs; i++) {
    const k = i / (p.blobs - 1);
    const bw = p.w * (1 - k * 0.45) * breathe
      * bl.float(0.85, 1.1);
    const bh = p.h * 0.36 * bl.float(0.9, 1.15);
    const by = -p.h * k * 0.82;
    g.beginPath();
    g.ellipse(bl.float(-4, 4), by, bw / 2, bh / 2, 0, 0, Math.PI * 2);
    g.fill();
  }
  /* horns */
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 4;
  for (let hh = 0; hh < p.horns; hh++) {
    const side = hh % 2 === 0 ? -1 : 1;
    const hx = side * p.w * 0.22;
    g.beginPath();
    g.moveTo(hx, -p.h * 0.86);
    g.quadraticCurveTo(hx + side * p.hornLen * 0.7,
      -p.h * 0.86 - p.hornLen * 0.8,
      hx + side * p.hornLen * 0.4,
      -p.h * 0.86 - p.hornLen);
    g.stroke();
  }
  /* arms: drooping curves */
  if (p.arms) {
    g.lineWidth = 6;
    for (const side of [-1, 1]) {
      const ax = side * p.w * 0.42;
      const swing = Math.sin(t * 0.8 + p.seedN + side) * 4;
      g.beginPath();
      g.moveTo(ax, -p.h * 0.52);
      g.quadraticCurveTo(ax + side * 16, -p.h * 0.52 + p.armDroop * 0.5,
        ax + side * 8 + swing, -p.h * 0.52 + p.armDroop);
      g.stroke();
    }
  }
  /* ember eyes, flickering */
  const flick = 0.7 + 0.3 * Math.sin(t * 7 + p.seedN);
  for (let e = 0; e < p.eyes; e++) {
    const ex = p.eyes === 1 ? 0
      : (e === 0 ? -p.eyeGap / 2 : p.eyeGap / 2);
    const ey = p.h * p.eyeY;
    const r = p.eyes === 1 ? 5 : 2.6;
    const glow = g.createRadialGradient(ex, ey, 0, ex, ey, r * 4);
    glow.addColorStop(0, "rgba(255,207,110," + 0.55 * flick + ")");
    glow.addColorStop(1, "rgba(255,207,110,0)");
    g.fillStyle = glow;
    g.beginPath(); g.arc(ex, ey, r * 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,215,130," + (0.75 + 0.25 * flick) + ")";
    g.beginPath(); g.arc(ex, ey, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/* -------------------------------------------------------------- the cards */
function sigilFor(id) {
  if (ART.sigils[id]) return ART.sigils[id];
  const c = makeCanvas(84, 84);
  const g = c.getContext("2d");
  const rng = new RNG(strSeed("sigil:" + id));
  g.strokeStyle = "rgba(216,211,196,0.85)";
  g.fillStyle = "rgba(216,211,196,0.85)";
  g.lineWidth = 1.6;
  g.translate(42, 42);
  g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.stroke();
  const marks = rng.int(4, 7);
  for (let i = 0; i < marks; i++) {
    const kind = rng.int(0, 3);
    const x1 = rng.float(4, 26), y1 = rng.float(-24, 24);
    const x2 = rng.float(4, 26), y2 = rng.float(-24, 24);
    if (kind === 0) {                 /* mirrored strokes */
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.beginPath(); g.moveTo(-x1, y1); g.lineTo(-x2, y2); g.stroke();
    } else if (kind === 1) {          /* arc */
      g.beginPath();
      g.arc(0, 0, rng.float(8, 24), rng.float(0, 6),
        rng.float(0, 6) + rng.float(0.6, 2.4));
      g.stroke();
    } else if (kind === 2) {          /* dots */
      g.beginPath(); g.arc(x1, y1, 2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(-x1, y1, 2, 0, Math.PI * 2); g.fill();
    } else {                          /* center line */
      g.beginPath(); g.moveTo(0, y1); g.lineTo(0, y2); g.stroke();
    }
  }
  ART.sigils[id] = c;
  return c;
}

const CARD_W = 128, CARD_H = 180;

function cardFace(view) {
  const key = view.ref;
  if (ART.cardFaces[key]) return ART.cardFaces[key];
  const c = makeCanvas(CARD_W, CARD_H);
  const g = c.getContext("2d");
  const frame = view.curse ? "#4a3a44" : TYPE_COLORS[view.type];

  /* paper */
  g.fillStyle = view.curse ? "#12080e" : C_CARD_PAPER;
  g.beginPath();
  roundRect(g, 0, 0, CARD_W, CARD_H, 9);
  g.fill();
  const rng = new RNG(strSeed("paper:" + key));
  g.strokeStyle = "rgba(255,240,210,0.04)";
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    const y = rng.float(6, CARD_H - 6);
    g.moveTo(rng.float(4, 30), y);
    g.lineTo(rng.float(CARD_W - 30, CARD_W - 4), y + rng.float(-4, 4));
    g.stroke();
  }
  /* frame */
  g.strokeStyle = frame;
  g.lineWidth = 2;
  roundRect(g, 2.5, 2.5, CARD_W - 5, CARD_H - 5, 8); g.stroke();
  g.strokeStyle = "rgba(216,211,196,0.22)";
  g.lineWidth = 1;
  roundRect(g, 6.5, 6.5, CARD_W - 13, CARD_H - 13, 6); g.stroke();

  /* cost candle */
  g.fillStyle = "#0d0a08";
  g.beginPath(); g.arc(20, 20, 13, 0, Math.PI * 2); g.fill();
  g.strokeStyle = frame; g.lineWidth = 1.5;
  g.beginPath(); g.arc(20, 20, 13, 0, Math.PI * 2); g.stroke();
  g.fillStyle = C_EMBER;
  g.font = "bold 16px Georgia, serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(view.cost), 20, 21);

  /* name */
  g.fillStyle = view.curse ? "#8a6a7a" : C_BONE;
  g.font = (view.name.length > 12 ? "bold 10px" : "bold 13px")
    + " Georgia, serif";
  g.fillText(view.name, CARD_W / 2 + 7, 22, CARD_W - 46);

  /* sigil */
  g.globalAlpha = view.curse ? 0.5 : 0.9;
  g.drawImage(sigilFor(view.id), (CARD_W - 84) / 2, 34);
  g.globalAlpha = 1;

  /* type strip + rules text */
  g.fillStyle = "rgba(216,211,196,0.5)";
  g.font = "italic 10px Georgia, serif";
  g.fillText(TYPE_NAMES[view.type] + (view.rare ? " · редкая" : ""),
    CARD_W / 2, 124);
  g.fillStyle = C_BONE;
  g.font = "11px Georgia, serif";
  wrapText(g, cardText(view), CARD_W / 2, 140, CARD_W - 18, 13);
  ART.cardFaces[key] = c;
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapText(g, text, cx, y, maxW, lineH) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const probe = line ? line + " " + w : w;
    if (g.measureText(probe).width > maxW && line) {
      g.fillText(line, cx, y);
      line = w; y += lineH;
    } else line = probe;
  }
  if (line) g.fillText(line, cx, y);
}

/* -------------------------------------------------------- intent pictures */
function drawIntent(g, intent, x, y, spirit) {
  g.save();
  g.translate(x, y);
  g.textAlign = "center"; g.textBaseline = "middle";
  const n = intent.a !== undefined
    ? intent.a + (spirit ? spirit.statuses.zhar : 0) : 0;
  if (intent.a !== undefined) {
    g.strokeStyle = C_BLOOD; g.fillStyle = C_BLOOD; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-14, 8); g.lineTo(2, -8); g.stroke();
    g.beginPath(); g.moveTo(-10, 12); g.lineTo(-4, 6); g.stroke();
    g.beginPath();
    g.moveTo(2, -8); g.lineTo(8, -14); g.lineTo(4, -2); g.closePath();
    g.fill();
    g.font = "bold 15px Georgia, serif";
    g.fillText(String(n) + (intent.hits ? "×" + intent.hits : ""), 18, 2);
  } else if (intent.block !== undefined) {
    g.strokeStyle = C_WARD; g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(0, -12); g.lineTo(10, -7); g.lineTo(10, 3);
    g.quadraticCurveTo(10, 12, 0, 14);
    g.quadraticCurveTo(-10, 12, -10, 3); g.lineTo(-10, -7);
    g.closePath(); g.stroke();
    g.fillStyle = C_WARD; g.font = "bold 13px Georgia, serif";
    g.fillText(String(intent.block), 0, 1);
  } else if (intent.enemy) {
    g.strokeStyle = C_CHARM; g.lineWidth = 2.5;
    g.beginPath();
    for (let a = 0; a < 5; a += 0.2) {
      const r = 2 + a * 3.4;
      const px = Math.cos(a * 2.4) * r, py = Math.sin(a * 2.4) * r;
      a === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.stroke();
  } else if (intent.heal !== undefined) {
    g.fillStyle = C_WARD; g.font = "bold 20px Georgia, serif";
    g.fillText("✚", 0, 1);
  } else if (intent.rage !== undefined) {
    g.fillStyle = C_EMBER;
    g.beginPath();
    g.moveTo(0, -14);
    g.quadraticCurveTo(9, -4, 5, 6);
    g.quadraticCurveTo(10, 4, 8, 12);
    g.quadraticCurveTo(0, 18, -6, 10);
    g.quadraticCurveTo(-10, 0, -3, -6);
    g.quadraticCurveTo(-2, -10, 0, -14);
    g.fill();
  } else if (intent.summon) {
    g.strokeStyle = C_SPIRIT_EYE; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(0, -13); g.lineTo(0, 13); g.stroke();
    g.beginPath(); g.moveTo(-13, 0); g.lineTo(13, 0); g.stroke();
  } else if (intent.curse) {
    g.strokeStyle = "#8a6a7a"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-9, -9); g.lineTo(9, 9); g.stroke();
    g.beginPath(); g.moveTo(9, -9); g.lineTo(-9, 9); g.stroke();
  }
  g.restore();
}
