/* All balance numbers and the palette in one place.
 *
 * Plain top-level consts: the browser loads these as classic scripts that
 * share one global scope; the headless test loads the same files into one
 * vm context. No modules, no build step, double-click and play.
 */

const GAME_TITLE = "НАВЬ";
const W = 1280, H = 720;

/* --- the healer ---------------------------------------------------------- */
const PLAYER_HP = 62;
const ENERGY_PER_TURN = 3;
const DRAW_PER_TURN = 5;
const HAND_LIMIT = 9;

/* --- statuses ------------------------------------------------------------ */
const MOROK_PENALTY = 0.25;     /* weak: attacks deal 25% less   */
const STUZHA_PENALTY = 0.25;    /* frail: block gives 25% less   */

/* --- the path ------------------------------------------------------------ */
const PATH_LENGTH = 13;         /* nodes, boss included          */
const ELITE_AT = 6;             /* elite ambush position         */
const REWARD_CHOICES = 3;
const RARE_CHANCE = 0.14;
const CAMP_HEAL_FRAC = 0.34;    /* resting heals a third         */

/* --- palette: ink, bone and ember ---------------------------------------- */
const C_BG_TOP = "#0b0d12";
const C_BG_BOT = "#05060a";
const C_FOREST = ["#11141c", "#0c0f16", "#080a10"];
const C_FOG = "rgba(150,170,200,0.045)";
const C_BONE = "#d8d3c4";       /* main text                     */
const C_DIM = "#7a7668";
const C_EMBER = "#e8a03c";      /* fire, candles, accents        */
const C_EMBER_DEEP = "#b0561e";
const C_BLOOD = "#c24438";
const C_WARD = "#7fae6a";       /* block, wards                  */
const C_CHARM = "#9a7fd0";      /* charms (powers)               */
const C_SPIRIT_EYE = "#ffcf6e";
const C_CARD_PAPER = "#1a1712";
const C_CARD_EDGE = "#3a332a";
const C_MOON = "#c7d2e0";

/* card frame colors by type */
const TYPE_COLORS = { word: "#b06a4a", ward: "#6a8a5a", charm: "#7a6aa0" };
const TYPE_NAMES = { word: "слово", ward: "оберег", charm: "заговор" };
