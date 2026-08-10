/* The whole walk: a path of thirteen nodes from the forest edge to Likho.
 *
 * Everything a run is - the map, the deck, the charms, the choices - lives
 * here and serializes to plain JSON (localStorage in the browser, а string
 * in the test). No functions in the save, nothing executable: a save file
 * must never be able to cast spells of its own.
 */

const NODE_FIGHT = "fight", NODE_ELITE = "elite", NODE_BOSS = "boss",
  NODE_CAMP = "camp", NODE_EVENT = "event";

class Run {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.rng = new RNG(this.seed);
    this.player = { hp: PLAYER_HP, maxHp: PLAYER_HP, oberegi: [] };
    this.deck = STARTING_DECK.slice();
    this.pos = -1;
    this.state = "path";            /* path|combat|reward|camp|event|
                                       removing|upgrading|dead|won */
    this.combat = null;
    this.rewardCards = null;
    this.rewardObereg = null;
    this.currentEvent = null;
    this.banyaResult = null;
    this.path = this._buildPath();
    this.fightsWon = 0;
  }

  /* ------------------------------------------------------------ the path */
  _buildPath() {
    const rng = this.rng.fork(101);
    const events = rng.shuffle(EVENTS.map(e => e.id)).slice(0, 3);
    let eventIdx = 0;
    const nodes = [];
    const campAt = [rng.int(3, 5), rng.int(8, 10)];
    for (let i = 0; i < PATH_LENGTH; i++) {
      if (i === 0) {
        nodes.push({ options: [this._fightOpt(i, rng)] });
      } else if (i === PATH_LENGTH - 1) {
        nodes.push({ options: [{ type: NODE_BOSS,
          encounter: rng.pick(ENCOUNTERS.boss) }] });
      } else if (i === ELITE_AT) {
        nodes.push({ options: [{ type: NODE_ELITE,
          encounter: rng.pick(ENCOUNTERS.elite) }] });
      } else {
        const opts = [];
        if (campAt.includes(i)) opts.push({ type: NODE_CAMP });
        if (eventIdx < events.length && rng.chance(0.4)
            && opts.length < 2) {
          opts.push({ type: NODE_EVENT, eventId: events[eventIdx++] });
        }
        while (opts.length < 2) opts.push(this._fightOpt(i, rng));
        nodes.push({ options: rng.shuffle(opts) });
      }
    }
    return nodes;
  }

  _fightOpt(i, rng) {
    const table = i <= 3 ? ENCOUNTERS.early
      : i <= 7 ? ENCOUNTERS.mid : ENCOUNTERS.late;
    return { type: NODE_FIGHT, encounter: rng.pick(table).slice() };
  }

  nextNode() { return this.path[this.pos + 1] || null; }

  choose(optIdx) {
    if (this.state !== "path") return false;
    const node = this.nextNode();
    if (!node || !node.options[optIdx]) return false;
    this.pos += 1;
    const opt = node.options[optIdx];
    node.taken = optIdx;
    if (opt.type === NODE_CAMP) {
      this.state = "camp";
    } else if (opt.type === NODE_EVENT) {
      this.currentEvent = EVENTS.find(e => e.id === opt.eventId);
      this.state = "event";
    } else {
      this.combat = new Combat(this, opt.encounter,
        this.rng.fork(500 + this.pos));
      this.combatKind = opt.type;
      this.state = "combat";
    }
    return true;
  }

  /* ------------------------------------------------------------- combat */
  combatEnded() {
    if (!this.combat || !this.combat.over) return;
    if (!this.combat.victory) {
      this.state = "dead";
      return;
    }
    this.fightsWon += 1;
    if (this.player.oberegi.includes("ryabina")) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 5);
    }
    if (this.combatKind === NODE_BOSS) {
      this.state = "won";
      return;
    }
    const rng = this.rng.fork(900 + this.pos);
    this.rewardCards = [];
    const pool = REWARD_POOL.slice();
    for (let i = 0; i < REWARD_CHOICES; i++) {
      const rare = rng.chance(RARE_CHANCE);
      const subset = pool.filter(id => !!CARDS[id].rare === rare);
      const from = subset.length ? subset : pool;
      const id = rng.pick(from);
      pool.splice(pool.indexOf(id), 1);
      this.rewardCards.push(id);
    }
    if (this.combatKind === NODE_ELITE) {
      const free = OBEREG_POOL.filter(o =>
        !this.player.oberegi.includes(o));
      this.rewardObereg = free.length ? rng.pick(free) : null;
    }
    this.combat = null;
    this.state = "reward";
  }

  takeReward(cardIdx) {
    if (this.state !== "reward") return false;
    if (cardIdx !== null && this.rewardCards[cardIdx] !== undefined) {
      this.deck.push(this.rewardCards[cardIdx]);
    }
    if (this.rewardObereg) {
      this.player.oberegi.push(this.rewardObereg);
      if (this.rewardObereg === "kurbog") {
        this.player.maxHp += 10;
        this.player.hp += 10;
      }
      this.rewardObereg = null;
    }
    this.rewardCards = null;
    this.state = "path";
    return true;
  }

  /* -------------------------------------------------------------- camp */
  campRest() {
    if (this.state !== "camp") return false;
    const heal = Math.floor(this.player.maxHp * CAMP_HEAL_FRAC);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    this.state = "path";
    return true;
  }

  campForge() {                       /* choose to upgrade instead */
    if (this.state !== "camp") return false;
    this.state = "upgrading";
    return true;
  }

  upgradeCard(deckIdx) {
    if (this.state !== "upgrading") return false;
    const ref = this.deck[deckIdx];
    if (ref === undefined || ref.endsWith("+")
        || CARDS[ref] && CARDS[ref].curse) return false;
    this.deck[deckIdx] = ref + "+";
    this.state = "path";
    return true;
  }

  /* ------------------------------------------------------------- events */
  resolveEvent(choiceIdx) {
    if (this.state !== "event") return false;
    const fx = this.currentEvent.choices[choiceIdx].fx;
    const rng = this.rng.fork(1300 + this.pos);
    if (fx.hp && !fx.removeCard) {
      this.player.hp = Math.max(1, Math.min(this.player.maxHp,
        this.player.hp + fx.hp));
    }
    if (fx.addCard) this.deck.push(fx.addCard);
    if (fx.obereg) {
      const free = OBEREG_POOL.filter(o =>
        !this.player.oberegi.includes(o));
      if (free.length) {
        const o = rng.pick(free);
        this.player.oberegi.push(o);
        if (o === "kurbog") { this.player.maxHp += 10; this.player.hp += 10; }
      }
    }
    if (fx.rareCard) {
      const rares = REWARD_POOL.filter(id => CARDS[id].rare);
      this.deck.push(rng.pick(rares));
    }
    if (fx.banya) {
      if (rng.chance(0.5)) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 22);
        this.banyaResult = "лёгкий пар: +22 жизни";
      } else {
        this.player.maxHp = Math.max(10, this.player.maxHp - 3);
        this.player.hp = Math.min(this.player.hp, this.player.maxHp);
        this.banyaResult = "угорели: −3 к пределу жизни";
      }
    }
    this.currentEvent = null;
    if (fx.removeCard) {
      this.state = "removing";
      this.pendingHeal = fx.hp || 0;      /* старуха heals after the trade */
      return true;
    }
    this.state = "path";
    return true;
  }

  removeCard(deckIdx) {
    if (this.state !== "removing") return false;
    if (this.deck.length <= 5 || this.deck[deckIdx] === undefined) {
      return false;
    }
    this.deck.splice(deckIdx, 1);
    if (this.pendingHeal) {
      this.player.hp = Math.min(this.player.maxHp,
        this.player.hp + this.pendingHeal);
      this.pendingHeal = 0;
    }
    this.state = "path";
    return true;
  }

  get finished() { return this.state === "dead" || this.state === "won"; }

  /* --------------------------------------------------------- save/load */
  toJSON() {
    return { v: 1, seed: this.seed, pos: this.pos,
      hp: this.player.hp, maxHp: this.player.maxHp,
      oberegi: this.player.oberegi.slice(), deck: this.deck.slice(),
      taken: this.path.map(n => n.taken === undefined ? null : n.taken),
      fightsWon: this.fightsWon };
  }

  static fromJSON(data) {
    if (!data || data.v !== 1) throw new Error("чужое сохранение");
    const run = new Run(data.seed);
    run.pos = data.pos;
    run.player.hp = data.hp;
    run.player.maxHp = data.maxHp;
    run.player.oberegi = data.oberegi.slice();
    run.deck = data.deck.slice();
    run.fightsWon = data.fightsWon || 0;
    data.taken.forEach((t, i) => {
      if (t !== null) run.path[i].taken = t;
    });
    run.state = "path";
    return run;
  }
}
