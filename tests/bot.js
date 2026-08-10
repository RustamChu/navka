/* A greedy baseline player used by the headless test.
 *
 * It is deliberately unclever: guard when the intents threaten more than
 * the shield holds, otherwise hit the weakest spirit, grab sensible
 * rewards, rest when hurt. The game is balanced so THIS bot survives the
 * whole path on the tested seeds but arrives at Likho breathing hard -
 * a human who reads intents better should do better.
 */

function botTurn(c) {
  let guard = 60;
  while (!c.over && guard-- > 0) {
    const views = c.hand.map((r, i) => ({ i, v: cardView(r) }));
    const incoming = c.alive().reduce((sum, s) => {
      const it = c.intentOf(s);
      return sum + (it.a !== undefined
        ? (it.a + s.statuses.zhar) * (it.hits || 1) : 0);
    }, 0);
    const playable = views.filter(x => x.v.cost <= c.energy);
    if (!playable.length) break;
    const pick = pred => playable.find(pred);
    const choice =
      pick(x => x.v.fx.energy) ||
      pick(x => x.v.fx.power) ||
      (incoming > c.block + 4 ? pick(x => x.v.fx.block) : null) ||
      pick(x => x.v.fx.dmg || x.v.fx.dmgFromDiscard) ||
      pick(x => x.v.fx.block) ||
      pick(x => x.v.fx.heal
        && c.run.player.hp < c.run.player.maxHp - 6) ||
      pick(x => x.v.curse) ||
      null;
    if (!choice) break;
    const target = c.alive().slice().sort((a, b) => a.hp - b.hp)[0];
    if (!c.playCard(choice.i, target ? target.slot : 0)) break;
  }
  if (!c.over) c.endTurn();
}

function botPlayRun(seed) {
  const run = new Run(seed);
  let guard = 400;
  while (!run.finished && guard-- > 0) {
    if (run.state === "path") {
      const node = run.nextNode();
      let idx = 0;
      node.options.forEach((o, i) => {
        if (o.type === "camp"
            && run.player.hp < run.player.maxHp * 0.7) idx = i;
      });
      run.choose(idx);
    } else if (run.state === "combat") {
      let g2 = 200;
      while (!run.combat.over && g2-- > 0) botTurn(run.combat);
      run.combatEnded();
    } else if (run.state === "reward") {
      const prefs = ["sol", "uzel", "kol", "zhivaya", "grom", "tishe"];
      let best = null;
      run.rewardCards.forEach((id, i) => {
        const p = prefs.indexOf(id);
        if (p >= 0 && (best === null
            || p < prefs.indexOf(run.rewardCards[best]))) best = i;
      });
      run.takeReward(best !== null ? best : 0);
    } else if (run.state === "camp") {
      if (run.player.hp < run.player.maxHp * 0.65) run.campRest();
      else {
        run.campForge();
        const i = run.deck.findIndex(r => !r.endsWith("+")
          && (r === "nagovor" || r === "obereg"));
        if (!run.upgradeCard(i >= 0 ? i : 0)) run.campRest();
      }
    } else if (run.state === "event") {
      run.resolveEvent(run.currentEvent.choices.length - 1);
    } else if (run.state === "removing") {
      const i = run.deck.findIndex(r => r === "obereg" || r === "nagovor");
      run.removeCard(i >= 0 ? i : 0);
    } else if (run.state === "upgrading") {
      run.upgradeCard(0);
    }
  }
  return run;
}
