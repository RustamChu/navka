/* The healer's phrasebook. A card is data; combat.js interprets `fx`.
 *
 * fx fields (all optional):
 *   dmg, hits        damage per hit, number of hits (default 1)
 *   allTargets       hit every spirit on the field
 *   block, heal      shield / restore life
 *   selfDmg          price paid in blood
 *   draw, energy     cards drawn / candles gained now
 *   enemy: {morok, polyn, stuzha}   statuses put on the target
 *   self:  {zhar, stuzha}           statuses put on yourself
 *   power: "kora" | "polynAll" | "vereteno"   lasting charms
 *   dmgFromDiscard   damage equals cards in the discard pile (capped 22)
 *   reflect          next attack this turn is answered with N
 *   exhaust          the card burns after one use
 *
 * upg: fields that replace fx fields in the upgraded version (name+).
 */

const CARDS = {
  /* --- слова (attacks) --------------------------------------------------- */
  nagovor: { name: "Наговор", cost: 1, type: "word",
    text: "6 урона.", fx: { dmg: 6 }, upg: { dmg: 9 } },
  rezkoe: { name: "Резкое слово", cost: 0, type: "word",
    text: "3 урона.", fx: { dmg: 3 }, upg: { dmg: 5 } },
  kol: { name: "Осиновый кол", cost: 2, type: "word",
    text: "13 урона.", fx: { dmg: 13 }, upg: { dmg: 18 } },
  grom: { name: "Гром небесный", cost: 2, type: "word",
    text: "8 урона всем духам.", fx: { dmg: 8, allTargets: true },
    upg: { dmg: 11 } },
  pravda: { name: "Правда-матка", cost: 1, type: "word",
    text: "9 урона. Себе 2 раны.", fx: { dmg: 9, selfDmg: 2 },
    upg: { dmg: 12 } },
  krapiva: { name: "Крапива", cost: 1, type: "word",
    text: "4 урона, 2 полыни.", fx: { dmg: 4, enemy: { polyn: 2 } },
    upg: { dmg: 5, enemy: { polyn: 3 } } },
  skorogovorka: { name: "Скороговорка", cost: 1, type: "word",
    text: "2 урона трижды.", fx: { dmg: 2, hits: 3 }, upg: { dmg: 3 } },
  posl_slovo: { name: "Последнее слово", cost: 1, type: "word",
    text: "Урон — по числу карт в сбросе.", fx: { dmgFromDiscard: true },
    upg: { dmgFromDiscardBonus: 4 } },
  ubayukat: { name: "Убаюкать", cost: 1, type: "word",
    text: "5 урона, 2 морока.", fx: { dmg: 5, enemy: { morok: 2 } },
    upg: { dmg: 7, enemy: { morok: 2 } } },
  ognivo: { name: "Огниво", cost: 2, type: "word", rare: true,
    text: "20 урона. Сгорает.", fx: { dmg: 20, exhaust: true },
    upg: { dmg: 27 } },
  chernoe: { name: "Чёрное слово", cost: 3, type: "word", rare: true,
    text: "26 урона. Себе 1 стужа.",
    fx: { dmg: 26, self: { stuzha: 1 } }, upg: { dmg: 34, self: {} } },

  /* --- обереги (skills) -------------------------------------------------- */
  obereg: { name: "Оберег", cost: 1, type: "ward",
    text: "5 защиты.", fx: { block: 5 }, upg: { block: 8 } },
  uzel: { name: "Красный узел", cost: 1, type: "ward",
    text: "8 защиты.", fx: { block: 8 }, upg: { block: 11 } },
  zola: { name: "Зола", cost: 0, type: "ward",
    text: "3 защиты.", fx: { block: 3 }, upg: { block: 5 } },
  plevok: { name: "Через плечо", cost: 1, type: "ward",
    text: "5 защиты, 1 морок духу.",
    fx: { block: 5, enemy: { morok: 1 } },
    upg: { block: 7, enemy: { morok: 2 } } },
  sol: { name: "Соль по кругу", cost: 2, type: "ward",
    text: "12 защиты.", fx: { block: 12 }, upg: { block: 16 } },
  otvar: { name: "Отвар", cost: 1, type: "ward",
    text: "Лечит 4. Сгорает.", fx: { heal: 4, exhaust: true },
    upg: { heal: 7 } },
  tishe: { name: "Тише воды", cost: 1, type: "ward",
    text: "4 защиты, тяни карту.", fx: { block: 4, draw: 1 },
    upg: { block: 6, draw: 1 } },
  svechka: { name: "Свечка", cost: 0, type: "ward",
    text: "+1 свеча. Сгорает.", fx: { energy: 1, exhaust: true },
    upg: { energy: 1, draw: 1 } },
  vdokh: { name: "Вдох", cost: 1, type: "ward",
    text: "Тяни 2 карты.", fx: { draw: 2 }, upg: { draw: 3 } },
  zerkalce: { name: "Зеркальце", cost: 2, type: "ward", rare: true,
    text: "9 защиты; первый удар в ответ получает 6.",
    fx: { block: 9, reflect: 6 }, upg: { block: 12, reflect: 9 } },
  zhivaya: { name: "Живая вода", cost: 2, type: "ward", rare: true,
    text: "Лечит 12. Сгорает.", fx: { heal: 12, exhaust: true },
    upg: { heal: 17 } },

  /* --- заговоры (powers) ------------------------------------------------- */
  zharcvet: { name: "Жар-цвет", cost: 1, type: "charm",
    text: "+2 жара: слова бьют сильнее.", fx: { self: { zhar: 2 } },
    upg: { self: { zhar: 3 } } },
  polyntrava: { name: "Полынь-трава", cost: 1, type: "charm",
    text: "Слова вешают +1 полыни.", fx: { power: "polynAll" },
    upg: { power: "polynAll", self: { zhar: 1 } } },
  kora: { name: "Кожа-кора", cost: 2, type: "charm",
    text: "Каждый ход +3 защиты.", fx: { power: "kora" },
    upg: { power: "kora", block: 6 } },
  vereteno: { name: "Веретено", cost: 1, type: "charm", rare: true,
    text: "Каждый ход лишняя карта.", fx: { power: "vereteno" },
    upg: { power: "vereteno", draw: 2 } },

  /* --- дрянь (curses) ----------------------------------------------------- */
  likho_curse: { name: "Лихо", cost: 1, type: "ward", curse: true,
    text: "Мусор. Сыграй, чтобы сжечь.", fx: { exhaust: true }, upg: {} },
};

const STARTING_DECK = ["nagovor", "nagovor", "nagovor", "nagovor", "nagovor",
  "obereg", "obereg", "obereg", "obereg", "svechka"];

/* reward pool: every non-curse card except the basics */
const REWARD_POOL = Object.keys(CARDS).filter(function (id) {
  return !CARDS[id].curse && id !== "nagovor" && id !== "obereg";
});

/* "id" or "id+" -> resolved view {id, name, cost, type, fx, upgraded} */
function cardView(ref) {
  const upgraded = ref.endsWith("+");
  const id = upgraded ? ref.slice(0, -1) : ref;
  const base = CARDS[id];
  const fx = {};
  for (const k in base.fx) fx[k] = base.fx[k];
  let cost = base.cost;
  if (upgraded) {
    for (const k in base.upg) {
      if (k === "cost") cost = base.upg[k];
      else fx[k] = base.upg[k];
    }
  }
  return { ref, id, upgraded, name: base.name + (upgraded ? "+" : ""),
    cost, type: base.type, rare: !!base.rare, curse: !!base.curse,
    text: base.text, fx };
}

function cardText(view) {
  /* regenerate rules text from fx so upgrades describe themselves */
  const fx = view.fx, bits = [];
  if (fx.dmg) bits.push(fx.hits ? fx.dmg + " урона ×" + fx.hits
    : fx.dmg + " урона" + (fx.allTargets ? " всем" : ""));
  if (fx.dmgFromDiscard) bits.push("урон — по сбросу"
    + (fx.dmgFromDiscardBonus ? " +" + fx.dmgFromDiscardBonus : ""));
  if (fx.block) bits.push(fx.block + " защиты");
  if (fx.reflect) bits.push("ответ " + fx.reflect);
  if (fx.heal) bits.push("лечит " + fx.heal);
  if (fx.selfDmg) bits.push("себе " + fx.selfDmg);
  if (fx.energy) bits.push("+" + fx.energy + " свеча");
  if (fx.draw) bits.push("тяни " + fx.draw);
  if (fx.enemy) {
    if (fx.enemy.morok) bits.push(fx.enemy.morok + " морока");
    if (fx.enemy.polyn) bits.push(fx.enemy.polyn + " полыни");
    if (fx.enemy.stuzha) bits.push(fx.enemy.stuzha + " стужи");
  }
  if (fx.self && fx.self.zhar) bits.push("+" + fx.self.zhar + " жара");
  if (fx.self && fx.self.stuzha) bits.push("себе стужа");
  if (fx.power === "kora") bits.push("каждый ход +3 защиты");
  if (fx.power === "polynAll") bits.push("слова вешают полынь");
  if (fx.power === "vereteno") bits.push("каждый ход лишняя карта");
  if (fx.exhaust) bits.push("сгорает");
  return bits.join(", ") + ".";
}
