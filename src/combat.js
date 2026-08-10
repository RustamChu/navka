/* One fight: the healer's hand against a spirit's read-ahead intent.
 *
 * Pure logic, no canvas, no DOM - the headless test drives this class
 * directly. The renderer only *watches*: everything visual is driven by
 * the `events` queue this class emits (hits, blocks, deaths, summons),
 * so animations can never disagree with the rules.
 */

class Combat {
  constructor(run, spiritIds, rng) {
    this.run = run;
    this.rng = rng;
    this.turn = 0;
    this.over = false;
    this.victory = false;
    this.events = [];

    this.spirits = spiritIds.map((id, i) => this._spawn(id, i));
    this.summonsLeft = 1;

    this.energy = 0;
    this.block = 0;
    this.statuses = { morok: 0, stuzha: 0, zhar: 0 };
    this.powers = { kora: 0, polynAll: false, vereteno: 0 };
    this.reflect = 0;
    this.firstWord = true;
    this.firstHitTaken = false;

    this.draw = run.deck.slice();
    rng.shuffle(this.draw);
    this.hand = [];
    this.discard = [];
    this.exhaust = [];

    if (this._has("nit")) this.block += 5;
    this.startTurn();
  }

  _spawn(id, slot) {
    const def = SPIRITS[id];
    return { id, def, slot, hp: def.hp, maxHp: def.hp, block: 0,
      statuses: { morok: 0, stuzha: 0, polyn: 0, zhar: 0 },
      step: 0, alive: true };
  }

  _has(obereg) { return this.run.player.oberegi.includes(obereg); }
  _emit(e) { this.events.push(e); }

  alive() { return this.spirits.filter(s => s.alive); }
  intentOf(s) { return s.def.intents[s.step % s.def.intents.length]; }

  /* ------------------------------------------------------------- turns */
  startTurn() {
    this.turn += 1;
    this.energy = ENERGY_PER_TURN
      + (this.turn === 1 && this._has("svecha") ? 1 : 0);
    this.block = this.turn === 1 ? this.block : 0;
    if (this.statuses.morok > 0) this.statuses.morok -= 1;
    if (this.statuses.stuzha > 0) this.statuses.stuzha -= 1;
    const n = DRAW_PER_TURN + this.powers.vereteno;
    for (let i = 0; i < n; i++) this.drawCard();
  }

  drawCard() {
    if (this.hand.length >= HAND_LIMIT) return;
    if (!this.draw.length) {
      if (!this.discard.length) return;
      this.draw = this.discard;
      this.discard = [];
      this.rng.shuffle(this.draw);
      this._emit({ t: "reshuffle" });
    }
    this.hand.push(this.draw.pop());
    this._emit({ t: "draw" });
  }

  /* --------------------------------------------------------- play a card */
  canPlay(handIdx) {
    const view = cardView(this.hand[handIdx]);
    return !this.over && view.cost <= this.energy;
  }

  playCard(handIdx, targetSlot) {
    if (!this.canPlay(handIdx)) return false;
    const ref = this.hand[handIdx];
    const view = cardView(ref);
    const fx = view.fx;
    let target = this.alive().find(s => s.slot === targetSlot)
      || this.alive()[0];
    if (!target && (fx.dmg || fx.enemy || fx.dmgFromDiscard)) return false;

    this.hand.splice(handIdx, 1);
    this.energy -= view.cost;

    /* damage */
    if (fx.dmg || fx.dmgFromDiscard) {
      let base = fx.dmg || 0;
      if (fx.dmgFromDiscard) {
        base = Math.min(22, this.discard.length
          + (fx.dmgFromDiscardBonus || 0));
      }
      base += this.statuses.zhar + (this._has("zub") ? 1 : 0);
      if (this.firstWord && this._has("gromznak")) base += 6;
      if (this.statuses.morok > 0) {
        base = Math.floor(base * (1 - MOROK_PENALTY));
      }
      this.firstWord = false;
      const hits = fx.hits || 1;
      const targets = fx.allTargets ? this.alive() : [target];
      for (const s of targets) {
        for (let h = 0; h < hits && s.alive; h++) {
          this._hitSpirit(s, base);
          if (this.powers.polynAll && s.alive) {
            s.statuses.polyn += 1;
            this._emit({ t: "status", who: s.slot, k: "polyn", n: 1 });
          }
        }
      }
    }
    if (fx.enemy && target && target.alive) {
      for (const k in fx.enemy) {
        target.statuses[k] += fx.enemy[k];
        this._emit({ t: "status", who: target.slot, k, n: fx.enemy[k] });
      }
    }

    /* self effects */
    if (fx.block) {
      let b = fx.block;
      if (this.statuses.stuzha > 0) {
        b = Math.floor(b * (1 - STUZHA_PENALTY));
      }
      this.block += b;
      this._emit({ t: "block", n: b });
    }
    if (fx.heal) {
      let h = fx.heal;
      if (this._has("poyas") && (view.id === "otvar"
          || view.id === "zhivaya")) h *= 2;
      this._heal(h);
    }
    if (fx.selfDmg) this._hurtPlayer(fx.selfDmg, true);
    if (fx.energy) this.energy += fx.energy;
    if (fx.reflect) this.reflect = Math.max(this.reflect, fx.reflect);
    if (fx.self) {
      for (const k in fx.self) this.statuses[k] += fx.self[k];
    }
    if (fx.power === "kora") this.powers.kora += 3;
    if (fx.power === "polynAll") this.powers.polynAll = true;
    if (fx.power === "vereteno") this.powers.vereteno += 1;
    if (fx.draw) for (let i = 0; i < fx.draw; i++) this.drawCard();

    (fx.exhaust ? this.exhaust : this.discard).push(ref);
    this._emit({ t: "played", ref, exhaust: !!fx.exhaust });
    this._checkVictory();
    return true;
  }

  _hitSpirit(s, amount) {
    const absorbed = Math.min(s.block, amount);
    s.block -= absorbed;
    const through = amount - absorbed;
    s.hp -= through;
    this._emit({ t: "hit", who: s.slot, n: through, blocked: absorbed });
    if (s.def.quirk === "lifesteal" && through > 0) {
      /* he drinks when he bites, not when he is bitten - no-op here */
    }
    if (s.hp <= 0) {
      s.alive = false;
      s.hp = 0;
      this._emit({ t: "spiritDie", who: s.slot });
    }
  }

  _heal(n) {
    const p = this.run.player;
    const real = Math.min(n, p.maxHp - p.hp);
    p.hp += real;
    if (real > 0) this._emit({ t: "heal", n: real });
  }

  _hurtPlayer(n, pierce) {
    let left = n;
    if (!pierce) {
      const absorbed = Math.min(this.block, left);
      this.block -= absorbed;
      left -= absorbed;
      if (absorbed) this._emit({ t: "playerBlock", n: absorbed });
    }
    if (left > 0) {
      this.run.player.hp -= left;
      this._emit({ t: "playerHit", n: left });
      if (this.run.player.hp <= 0) {
        this.run.player.hp = 0;
        this.over = true;
        this.victory = false;
        this._emit({ t: "defeat" });
      }
    }
    return left;
  }

  _checkVictory() {
    if (!this.over && this.alive().length === 0) {
      this.over = true;
      this.victory = true;
      this._emit({ t: "victory" });
    }
  }

  /* ------------------------------------------------------- the dark half */
  endTurn() {
    if (this.over) return;
    this.discard.push(...this.hand);
    this.hand = [];
    if (this.powers.kora) {
      this.block += this.powers.kora;
      this._emit({ t: "block", n: this.powers.kora });
    }

    for (const s of this.alive()) {
      /* wormwood gnaws first, straight through any shell */
      if (s.statuses.polyn > 0) {
        s.hp -= s.statuses.polyn;
        this._emit({ t: "poison", who: s.slot, n: s.statuses.polyn });
        s.statuses.polyn -= 1;
        if (s.hp <= 0) {
          s.alive = false; s.hp = 0;
          this._emit({ t: "spiritDie", who: s.slot });
          continue;
        }
      }
      s.block = 0;
      this._act(s);
      if (this.over) return;
      if (s.statuses.morok > 0) s.statuses.morok -= 1;
      if (s.statuses.stuzha > 0) s.statuses.stuzha -= 1;
      s.step += 1;
    }
    this._checkVictory();
    if (!this.over) this.startTurn();
  }

  _act(s) {
    const intent = this.intentOf(s);
    if (intent.a !== undefined) {
      let dmg = intent.a + s.statuses.zhar;
      if (s.statuses.morok > 0) dmg = Math.floor(dmg * (1 - MOROK_PENALTY));
      const hits = intent.hits || 1;
      for (let h = 0; h < hits; h++) {
        let final = dmg;
        if (!this.firstHitTaken && this._has("oskolok")) {
          final = Math.max(0, final - 6);
        }
        this.firstHitTaken = true;
        this._emit({ t: "spiritAttack", who: s.slot, n: final });
        this._hurtPlayer(final, false);
        if (this.over) return;
        if (this.reflect > 0) {
          const r = this.reflect;
          this.reflect = 0;
          this._hitSpirit(s, r);
          this._emit({ t: "reflect", who: s.slot, n: r });
          if (!s.alive) return;
        }
      }
      if (s.def.quirk === "ramp") {
        s.statuses.zhar += 2;
        this._emit({ t: "status", who: s.slot, k: "zhar", n: 2 });
      }
      if (s.def.quirk === "lifesteal") {
        s.hp = Math.min(s.maxHp, s.hp + Math.floor(dmg * hits / 2));
        this._emit({ t: "spiritHeal", who: s.slot });
      }
    } else if (intent.block !== undefined) {
      s.block += intent.block;
      this._emit({ t: "spiritBlock", who: s.slot, n: intent.block });
    } else if (intent.enemy) {
      for (const k in intent.enemy) {
        this.statuses[k] += intent.enemy[k];
        this._emit({ t: "playerStatus", k, n: intent.enemy[k] });
      }
    } else if (intent.heal !== undefined) {
      s.hp = Math.min(s.maxHp, s.hp + intent.heal);
      this._emit({ t: "spiritHeal", who: s.slot });
    } else if (intent.rage !== undefined) {
      s.statuses.zhar += intent.rage;
      this._emit({ t: "status", who: s.slot, k: "zhar", n: intent.rage });
    } else if (intent.summon) {
      if (this.summonsLeft > 0 && this.alive().length < 3) {
        this.summonsLeft -= 1;
        const slot = Math.max(...this.spirits.map(x => x.slot)) + 1;
        this.spirits.push(this._spawn(intent.summon, slot));
        this._emit({ t: "summon", who: slot });
      } else {
        this._emit({ t: "spiritAttack", who: s.slot, n: 6 });
        this._hurtPlayer(6, false);
      }
    } else if (intent.curse) {
      this.discard.push(intent.curse);
      this._emit({ t: "curse" });
    }
  }
}
