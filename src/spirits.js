/* The spirits of the thicket. Each has an intent cycle the player can
 * read one step ahead - the whole game is deciding what to do about it.
 *
 * intent kinds:
 *   {a: N}            attack for N
 *   {a: N, hits: k}   attack k times
 *   {block: N}        gain block
 *   {enemy:{...}}     statuses onto the player (morok/stuzha/polyn)
 *   {heal: N}         heal itself
 *   {rage: N}         permanently gain N attack (zhar)
 *   {summon: id}      call another spirit (once; then reroll step)
 *   {curse: id}       shuffle a curse card into the player's deck
 *
 * quirk: "lifesteal" (heals for damage dealt), "ramp" (every attack +2).
 */

const SPIRITS = {
  ogonyok: { name: "Блуждающий огонёк", hp: 15,
    intents: [{ a: 5 }, { enemy: { morok: 1 } }, { a: 7 }] },
  igosha: { name: "Игоша", hp: 18,
    intents: [{ a: 3, hits: 2 }, { enemy: { polyn: 2 } }, { a: 5 }] },
  solomennyj: { name: "Соломенный дед", hp: 22,
    intents: [{ block: 8 }, { a: 6 }, { a: 8 }] },
  kikimora: { name: "Кикимора", hp: 25,
    intents: [{ enemy: { polyn: 3 } }, { a: 5 }, { a: 6 },
      { enemy: { stuzha: 2 } }] },
  nochnica: { name: "Ночница", hp: 26,
    intents: [{ enemy: { morok: 1 } }, { a: 6 }, { a: 4, hits: 2 }] },
  mavka: { name: "Мавка", hp: 28,
    intents: [{ a: 4 }, { enemy: { morok: 2 } }, { a: 8 }, { heal: 6 }] },
  bannik: { name: "Банник", hp: 30,
    intents: [{ rage: 3 }, { a: 6 }, { a: 6 }, { block: 6 }] },
  volkolak: { name: "Волколак", hp: 34, quirk: "ramp",
    intents: [{ a: 6 }, { a: 7 }, { block: 5 }] },
  upyr: { name: "Упырь", hp: 37, quirk: "lifesteal",
    intents: [{ a: 7 }, { a: 7 }, { enemy: { stuzha: 1 } }] },
  leshij: { name: "Леший", hp: 42,
    intents: [{ block: 8 }, { a: 11 }, { a: 14 }] },

  /* elites and the boss */
  polunochnica: { name: "Полуночница", hp: 56, elite: true,
    intents: [{ a: 11 }, { summon: "ogonyok" }, { enemy: { stuzha: 2 } },
      { a: 14 }] },
  likho: { name: "Лихо Одноглазое", hp: 96, boss: true,
    intents: [{ curse: "likho_curse" }, { a: 17 },
      { enemy: { stuzha: 1, morok: 1 } }, { a: 11, hits: 2 }, { rage: 3 }] },
};

/* what walks the path: encounter tables by difficulty step */
const ENCOUNTERS = {
  early: [["ogonyok"], ["igosha"], ["solomennyj"], ["ogonyok", "igosha"]],
  mid: [["kikimora"], ["nochnica"], ["mavka"], ["solomennyj", "ogonyok"],
    ["bannik"], ["igosha", "igosha"]],
  late: [["volkolak"], ["upyr"], ["leshij"], ["kikimora", "nochnica"],
    ["mavka", "igosha"], ["upyr", "ogonyok"]],
  elite: [["polunochnica"], ["volkolak", "upyr"]],
  boss: [["likho"]],
};

/* --- обереги: passive charms carried between fights ----------------------- */
const OBEREGI = {
  nit: { name: "Красная нить", text: "+5 защиты в начале боя." },
  kurbog: { name: "Куриный бог", text: "+10 к пределу жизни." },
  gromznak: { name: "Громовой знак", text: "Первое слово в бою бьёт +6." },
  ryabina: { name: "Сушёная рябина", text: "После боя лечит 5." },
  zub: { name: "Волчий зуб", text: "Слова бьют +1." },
  svecha: { name: "Заговорённая свеча", text: "+1 свеча в первый ход боя." },
  oskolok: { name: "Зеркальный осколок", text: "Первый удар по вам слабее на 6." },
  poyas: { name: "Пояс травника", text: "Отвары лечат вдвое." },
};
const OBEREG_POOL = Object.keys(OBEREGI);

/* --- встречи: чему быть на тёмной тропе ----------------------------------- */
const EVENTS = [
  { id: "kamen", title: "Камень на распутье",
    text: "Стёртые буквы: «Налево пойдёшь — себя потеряешь, направо — найдёшь, чего не искал».",
    choices: [
      { label: "Налево (потерять 12 жизни, найти оберег)",
        fx: { hp: -12, obereg: true } },
      { label: "Направо (взять редкую карту)", fx: { rareCard: true } },
      { label: "Мимо", fx: {} }] },
  { id: "starukha", title: "Старуха с клубком",
    text: "«Отдай слово, какое не жалко, — довяжу тебе жизни».",
    choices: [
      { label: "Отдать карту (забыть; лечит 18)",
        fx: { removeCard: true, hp: 18 } },
      { label: "Не отдавать", fx: {} }] },
  { id: "kot", title: "Чёрный кот",
    text: "Сидит на пне и смотрит. В зубах — сложенная бумажка.",
    choices: [
      { label: "Взять бумажку (Чёрное слово в колоду)",
        fx: { addCard: "chernoe" } },
      { label: "Погладить и уйти (лечит 4)", fx: { hp: 4 } }] },
  { id: "banya", title: "Заброшенная банька",
    text: "Тёплый пар из чёрной двери. Кто-то топил. Для кого?",
    choices: [
      { label: "Париться (как лягут камни: лечит 22 или −3 к пределу жизни)",
        fx: { banya: true } },
      { label: "Не искушать судьбу", fx: {} }] },
  { id: "kostyanika", title: "Кустик костяники",
    text: "Ягода в ягоду, как капли крови на снегу. Дурная примета — и верная.",
    choices: [
      { label: "Собрать (Живая вода в колоду, потерять 8 жизни)",
        fx: { addCard: "zhivaya", hp: -8 } },
      { label: "Пройти мимо", fx: {} }] },
];
