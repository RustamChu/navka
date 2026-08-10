/* Headless test run.
 *
 * Part 1 (plain Node): loads the game's classic scripts into one vm
 * context - exactly how the browser shares their scope - and checks the
 * rules: every card, every status, every spirit quirk, the path's shape,
 * events, save/load determinism, and a greedy bot walking whole runs to
 * the boss (winning some seeds, dying to Likho on others - both facts
 * are asserted, that's the difficulty curve).
 *
 * Part 2 (needs `npm i playwright`, auto-skips without it): boots the
 * real index.html in headless Chromium, checks it throws nothing, drives
 * a run through the UI hooks, and captures docs/screenshot.png.
 *
 *     node tests/smoke_test.mjs
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
let CHECKS = 0;

function check(label, cond) {
  CHECKS++;
  if (!cond) throw new Error("FAILED: " + label);
}

function freshContext() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of ["settings", "rng", "cards", "spirits", "combat",
    "run"]) {
    vm.runInContext(fs.readFileSync(
      path.join(ROOT, "src", f + ".js"), "utf8"), ctx, { filename: f });
  }
  vm.runInContext(fs.readFileSync(
    path.join(HERE, "bot.js"), "utf8"), ctx, { filename: "bot" });
  return ctx;
}

const C = freshContext();
const g = name => vm.runInContext(name, C);

/* ---------------------------------------------------------------- 1: rng */
{
  const mk = seed => vm.runInContext(`(new RNG(${seed}))`, C);
  const a = mk(7), b = mk(7), c = mk(8);
  let same = true, diff = false;
  for (let i = 0; i < 50; i++) {
    const x = a.next(), y = b.next(), z = c.next();
    same = same && x === y;
    diff = diff || x !== z;
    check("rng stays in [0,1)", x >= 0 && x < 1);
  }
  check("same seed, same stream", same);
  check("different seed, different stream", diff);
  const p = mk(7);
  p.fork(3);
  const q = mk(7);
  check("fork does not disturb the parent", p.next() === q.next());
  console.log("ok  rng");
}

/* -------------------------------------------------------------- 2: cards */
{
  const CARDS = g("CARDS");
  const ids = Object.keys(CARDS);
  check("a real deckbuilder's worth of cards", ids.length >= 26);
  for (const id of ids) {
    const v = vm.runInContext(`cardView(${JSON.stringify(id)})`, C);
    check(id + " has cost 0..3", v.cost >= 0 && v.cost <= 3);
    check(id + " has a type", ["word", "ward", "charm"].includes(v.type));
    const txt = vm.runInContext(
      `cardText(cardView(${JSON.stringify(id)}))`, C);
    check(id + " describes itself", typeof txt === "string"
      && txt.length > 2);
    const up = vm.runInContext(`cardView(${JSON.stringify(id + "+")})`, C);
    check(id + "+ is marked upgraded", up.upgraded && up.name.endsWith("+"));
  }
  const base = vm.runInContext('cardView("nagovor")', C);
  const plus = vm.runInContext('cardView("nagovor+")', C);
  check("the whetstone matters", plus.fx.dmg > base.fx.dmg);
  console.log("ok  cards (" + ids.length + ")");
}

/* ------------------------------------------------- 3: every card resolves */
{
  const ids = Object.keys(g("CARDS"));
  for (const id of ids) {
    for (const ref of [id, id + "+"]) {
      const changed = vm.runInContext(`(() => {
        const run = new Run(11);
        const c = new Combat(run, ["leshij"], new RNG(5));
        const s = c.spirits[0];
        const before = {
          hp: s.hp, block: c.block, php: run.player.hp,
          hand: c.hand.length, energy: 0, powers: 0,
        };
        c.hand = [${JSON.stringify(ref)}];
        c.energy = 9;
        const played = c.playCard(0, 0);
        const powersNow = c.powers.kora + (c.powers.polynAll ? 1 : 0)
          + c.powers.vereteno;
        const stNow = s.statuses.morok + s.statuses.polyn
          + s.statuses.stuzha + c.statuses.zhar + c.statuses.stuzha;
        return played && (s.hp < before.hp || c.block > 0
          || run.player.hp !== before.php || c.hand.length > 0
          || c.energy > 9 - cardView(${JSON.stringify(ref)}).cost
          || powersNow > 0 || stNow > 0 || c.reflect > 0
          || c.exhaust.length + c.discard.length > 0);
      })()`, C);
      check(ref + " plays and does something", changed);
    }
  }
  console.log("ok  every card resolves (both versions)");
}

/* -------------------------------------------------- 4: statuses and math */
{
  const r = vm.runInContext(`(() => {
    const out = {};
    let run = new Run(3);
    let c = new Combat(run, ["leshij"], new RNG(1));
    let s = c.spirits[0];
    /* morok on the player weakens words: 6 -> 4 */
    c.statuses.morok = 1;
    c.hand = ["nagovor"]; c.energy = 3;
    const hp0 = s.hp;
    c.playCard(0, 0);
    out.morok = (hp0 - s.hp) === Math.floor(6 * 0.75);
    /* stuzha weakens wards: 5 -> 3 */
    c.statuses.stuzha = 1;
    c.hand = ["obereg"]; const b0 = c.block;
    c.playCard(0, 0);
    out.stuzha = (c.block - b0) === Math.floor(5 * 0.75);
    /* zhar adds to words */
    c.statuses.morok = 0; c.statuses.zhar = 3;
    c.hand = ["nagovor"]; c.energy = 3;
    const hp1 = s.hp;
    c.playCard(0, 0);
    out.zhar = (hp1 - s.hp) === 9;
    /* polyn gnaws through block at the spirit's turn */
    run = new Run(3);
    c = new Combat(run, ["solomennyj"], new RNG(2));
    s = c.spirits[0];
    s.statuses.polyn = 3;
    const hp2 = s.hp;
    c.hand = []; c.endTurn();
    out.polyn = s.hp === hp2 - 3 && s.statuses.polyn === 2;
    /* reflect answers exactly once */
    run = new Run(3);
    c = new Combat(run, ["ogonyok"], new RNG(3));
    s = c.spirits[0];
    c.hand = ["zerkalce"]; c.energy = 3;
    c.playCard(0, 0);
    const hp3 = s.hp;
    c.hand = []; c.endTurn();          /* огонёк bites for 5 */
    out.reflect = s.hp === hp3 - 6 && c.reflect === 0;
    /* последнее слово scales with the discard pile */
    run = new Run(3);
    c = new Combat(run, ["leshij"], new RNG(4));
    s = c.spirits[0];
    c.discard = ["zola", "zola", "zola", "zola", "zola", "zola"];
    c.hand = ["posl_slovo"]; c.energy = 3;
    const hp4 = s.hp;
    c.playCard(0, 0);
    out.poslSlovo = (hp4 - s.hp) === 6;
    return out;
  })()`, C);
  for (const k in r) check("status math: " + k, r[k]);
  console.log("ok  status math");
}

/* -------------------------------------------------------- 5: spirit ways */
{
  const r = vm.runInContext(`(() => {
    const out = {};
    /* ramp: волколак hits harder every swing */
    let run = new Run(5);
    let c = new Combat(run, ["volkolak"], new RNG(1));
    c.hand = [];
    const hpA = run.player.hp;
    c.endTurn();                       /* he attacks 6 */
    const first = hpA - run.player.hp;
    c.hand = []; c.endTurn();          /* now 7 + 2 rage */
    const second = (hpA - first) - run.player.hp;
    out.ramp = second > first;
    /* lifesteal: упырь heals himself on the bite */
    run = new Run(6);
    c = new Combat(run, ["upyr"], new RNG(2));
    const s = c.spirits[0];
    s.hp = 20;
    c.hand = []; c.block = 0; c.endTurn();
    out.lifesteal = s.hp > 20;
    /* summon: полуночница calls a second shadow, once */
    run = new Run(7);
    c = new Combat(run, ["polunochnica"], new RNG(3));
    c.hand = []; c.endTurn();          /* intent 1: attack */
    c.hand = []; c.endTurn();          /* intent 2: summon */
    out.summon = c.alive().length === 2;
    /* Лихо seeds the deck with trash */
    run = new Run(8);
    c = new Combat(run, ["likho"], new RNG(4));
    c.hand = []; c.endTurn();          /* intent 1: curse */
    out.curse = c.discard.includes("likho_curse")
      || c.draw.includes("likho_curse");
    return out;
  })()`, C);
  for (const k in r) check("spirit quirk: " + k, r[k]);
  console.log("ok  spirit quirks");
}

/* ---------------------------------------------------------- 6: the path */
{
  for (const seed of [1, 7, 13, 2026, 424242]) {
    const shape = vm.runInContext(`(() => {
      const run = new Run(${seed});
      const p = run.path;
      const flat = p.flatMap(n => n.options);
      return {
        len: p.length,
        bossLast: p[p.length - 1].options[0].type === "boss",
        eliteAt: p[${g("ELITE_AT")}].options[0].type === "elite",
        camps: flat.filter(o => o.type === "camp").length,
        events: flat.filter(o => o.type === "event").length,
        badEnc: flat.some(o => o.encounter
          && o.encounter.some(id => !SPIRITS[id])),
        choices: p.filter(n => n.options.length === 2).length,
      };
    })()`, C);
    check("seed " + seed + ": thirteen steps", shape.len === 13);
    check("seed " + seed + ": Likho waits at the end", shape.bossLast);
    check("seed " + seed + ": a warden mid-path", shape.eliteAt);
    check("seed " + seed + ": two campfires", shape.camps === 2);
    check("seed " + seed + ": events are rationed",
      shape.events <= 3);
    check("seed " + seed + ": all spirits exist", !shape.badEnc);
    check("seed " + seed + ": real forks exist", shape.choices >= 6);
  }
  const det = vm.runInContext(`(() => {
    const a = new Run(99), b = new Run(99);
    return JSON.stringify(a.path) === JSON.stringify(b.path);
  })()`, C);
  check("same seed, same thicket", det);
  console.log("ok  path shape");
}

/* -------------------------------------------------- 7: run flow + events */
{
  const r = vm.runInContext(`(() => {
    const out = {};
    let run = new Run(21);
    run.choose(0);
    out.fightStarts = run.state === "combat" && run.combat !== null;
    /* butcher the first fight instantly */
    run.combat.spirits.forEach(s => { s.hp = 0; s.alive = false; });
    run.combat._checkVictory();
    run.combatEnded();
    out.reward = run.state === "reward"
      && run.rewardCards.length === 3
      && new Set(run.rewardCards).size === 3;
    const deck0 = run.deck.length;
    run.takeReward(1);
    out.taken = run.deck.length === deck0 + 1 && run.state === "path";

    /* every event choice resolves on a fresh run */
    for (const ev of EVENTS) {
      for (let ci = 0; ci < ev.choices.length; ci++) {
        const r2 = new Run(33);
        r2.pos = 3;
        r2.currentEvent = ev;
        r2.state = "event";
        r2.resolveEvent(ci);
        if (r2.state === "removing") {
          r2.removeCard(0);
        }
        if (!["path"].includes(r2.state)) return { evFail: ev.id };
      }
    }
    out.events = true;

    /* the crone's trade: forget a word, be knitted whole */
    const r3 = new Run(44);
    r3.player.hp = 20;
    r3.pos = 2;
    r3.currentEvent = EVENTS.find(e => e.id === "starukha");
    r3.state = "event";
    r3.resolveEvent(0);
    const before = r3.deck.length;
    r3.removeCard(0);
    out.starukha = r3.deck.length === before - 1
      && r3.player.hp === 38;

    /* campfire: rest heals a third, the whetstone upgrades */
    const r4 = new Run(55);
    r4.player.hp = 10;
    r4.state = "camp";
    r4.campRest();
    out.rest = r4.player.hp === 10
      + Math.floor(r4.player.maxHp * ${g("CAMP_HEAL_FRAC")});
    const r5 = new Run(56);
    r5.state = "camp";
    r5.campForge();
    r5.upgradeCard(0);
    out.forge = r5.deck.some(ref => ref.endsWith("+"));
    return out;
  })()`, C);
  for (const k in r) check("run flow: " + k, r[k] === true);
  console.log("ok  run flow and events");
}

/* -------------------------------------------------------- 8: save / load */
{
  const r = vm.runInContext(`(() => {
    const out = {};
    const a = new Run(77);
    a.choose(0);
    a.combat.spirits.forEach(s => { s.hp = 0; s.alive = false; });
    a.combat._checkVictory();
    a.combatEnded();
    a.takeReward(0);
    a.player.hp = 31;
    const saved = JSON.stringify(a.toJSON());
    const b = Run.fromJSON(JSON.parse(saved));
    out.fields = b.seed === a.seed && b.pos === a.pos
      && b.player.hp === 31 && b.deck.join() === a.deck.join();
    /* the resumed run must see the same future */
    const nextA = JSON.stringify(a.path[a.pos + 1].options);
    const nextB = JSON.stringify(b.path[b.pos + 1].options);
    out.future = nextA === nextB;
    let threw = false;
    try { Run.fromJSON({ v: 999 }); } catch (e) { threw = true; }
    out.rejectsAlien = threw;
    return out;
  })()`, C);
  for (const k in r) check("save: " + k, r[k] === true);
  console.log("ok  save/load");
}

/* ------------------------------------------------------ 9: the bot walks */
{
  const res = vm.runInContext(`(() => {
    const out = { wins: [], deaths: [] };
    for (const seed of [1, 2, 3, 5, 7]) {
      const run = botPlayRun(seed);
      if (run.state === "won") out.wins.push(seed);
    }
    for (let seed = 1; seed <= 60; seed++) {
      const run = botPlayRun(seed);
      if (run.state === "dead") out.deaths.push(seed);
    }
    const twice = [botPlayRun(7).player.hp, botPlayRun(7).player.hp];
    out.deterministic = twice[0] === twice[1];
    return out;
  })()`, C);
  check("the greedy bot buys the soul back on the tested seeds",
    res.wins.length === 5);
  check("but Likho still takes the careless (deaths in 1..60)",
    res.deaths.length >= 3);
  check("bot runs are deterministic", res.deterministic);
  console.log("ok  bot: wins " + res.wins.join(",")
    + " / deaths " + res.deaths.length + " of 60");
}

/* ------------------------------------------------ 10: browser + screenshot */
let playwright = null;
try { playwright = await import("playwright"); }
catch {
  try {
    const { createRequire } = await import("node:module");
    playwright = createRequire(import.meta.url)("playwright");
  } catch {
    console.log("--  playwright не установлен, пропускаю "
      + "браузерную часть (npm i playwright)");
  }
}

if (playwright) {
  const browser = await playwright.chromium.launch();
  const page = await browser.newPage(
    { viewport: { width: 1300, height: 740 } });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => {
    if (m.type() === "error") errors.push(m.text());
  });
  const url = "file://" + path.join(ROOT, "index.html");

  await page.goto(url);
  await page.waitForTimeout(700);
  check("the page boots clean", errors.length === 0);
  check("the game exposes its handles",
    await page.evaluate(() => !!window.NAVKA));

  await page.evaluate(() => {
    window.NAVKA.newRun(7);
    const run = window.NAVKA.getRun();
    run.choose(0);
    window.NAVKA.setState("combat");
  });
  await page.waitForTimeout(600);
  check("a fight renders without exceptions", errors.length === 0);
  const combatState = await page.evaluate(() => ({
    state: window.NAVKA.getState(),
    hand: window.NAVKA.getRun().combat.hand.length,
    spirits: window.NAVKA.getRun().combat.alive().length,
  }));
  check("the hand is dealt", combatState.hand === 5);
  check("spirits stand in the clearing", combatState.spirits >= 1);

  /* the staged frame for the readme */
  await page.goto(url + "?auto=shot&seed=7");
  await page.waitForTimeout(1400);
  check("the staged frame renders clean", errors.length === 0);
  fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
  await page.locator("#game").screenshot(
    { path: path.join(ROOT, "docs", "screenshot.png") });
  console.log("ok  browser boots, fight renders, screenshot -> "
    + "docs/screenshot.png");
  await browser.close();
}

console.log("\n" + CHECKS + " checks passed");
