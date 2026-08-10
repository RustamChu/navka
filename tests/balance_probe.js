/* Quick balance sweep: how does the greedy bot fare across seeds? */
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
const ctx = vm.createContext({ console, Math, JSON });
for (const f of ["settings", "rng", "cards", "spirits", "combat", "run"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "src", f + ".js"),
    "utf8"), ctx, { filename: f });
}
vm.runInContext(fs.readFileSync(path.join(__dirname, "bot.js"), "utf8"),
  ctx, { filename: "bot" });

vm.runInContext(`
let won = 0, died = [], hps = [];
for (let seed = 1; seed <= 60; seed++) {
  const run = botPlayRun(seed);
  if (run.state === "won") { won++; hps.push(run.player.hp); }
  else died.push(seed + "@" + run.pos);
}
console.log("won " + won + "/60, avg hp left " +
  (hps.reduce((a, b) => a + b, 0) / Math.max(1, hps.length)).toFixed(1));
console.log("deaths:", died.join(" ") || "none");
`, ctx);
