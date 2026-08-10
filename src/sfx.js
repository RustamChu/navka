/* Procedural audio - zero sound files, everything is WebAudio math.
 *
 * A slow two-oscillator drone underlays the whole walk; ravens call from
 * random directions; the fire crackles with filtered noise bursts. All
 * one-shots are tiny envelope recipes. The context starts on the first
 * click (browser autoplay law) and the whole module degrades to silence
 * if WebAudio is missing - the game never depends on being heard.
 */

const SFX = {
  ctx: null, master: null, droneOn: false, crackleTimer: null,
  ravenTimer: null, muted: false,
};

function sfxInit() {
  if (SFX.ctx || typeof AudioContext === "undefined") return;
  try {
    SFX.ctx = new AudioContext();
    SFX.master = SFX.ctx.createGain();
    SFX.master.gain.value = 0.5;
    SFX.master.connect(SFX.ctx.destination);
  } catch (err) { SFX.ctx = null; }
}

function sfxResume() {
  sfxInit();
  if (SFX.ctx && SFX.ctx.state === "suspended") SFX.ctx.resume();
}

function sfxMute(on) {
  SFX.muted = on;
  if (SFX.master) SFX.master.gain.value = on ? 0 : 0.5;
}

function _env(gain, t0, a, peak, d) {
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + a);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function _tone(freq, type, dur, peak, opts) {
  if (!SFX.ctx) return;
  opts = opts || {};
  const t0 = SFX.ctx.currentTime + (opts.delay || 0);
  const osc = SFX.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.slideTo), t0 + dur);
  }
  const gain = SFX.ctx.createGain();
  _env(gain, t0, opts.attack || 0.005, peak, dur);
  osc.connect(gain).connect(SFX.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.1);
}

function _noise(dur, peak, filterFreq, opts) {
  if (!SFX.ctx) return;
  opts = opts || {};
  const t0 = SFX.ctx.currentTime + (opts.delay || 0);
  const n = Math.floor(SFX.ctx.sampleRate * dur);
  const buf = SFX.ctx.createBuffer(1, n, SFX.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
  const src = SFX.ctx.createBufferSource();
  src.buffer = buf;
  const filt = SFX.ctx.createBiquadFilter();
  filt.type = opts.hp ? "highpass" : "lowpass";
  filt.frequency.value = filterFreq;
  const gain = SFX.ctx.createGain();
  _env(gain, t0, opts.attack || 0.004, peak, dur);
  src.connect(filt).connect(gain).connect(SFX.master);
  src.start(t0);
}

/* ------------------------------------------------------------- the drone */
function droneStart() {
  if (!SFX.ctx || SFX.droneOn) return;
  SFX.droneOn = true;
  const t0 = SFX.ctx.currentTime;
  const gain = SFX.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(0.055, t0 + 4);
  const filt = SFX.ctx.createBiquadFilter();
  filt.type = "lowpass";
  filt.frequency.value = 190;
  const lfo = SFX.ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = SFX.ctx.createGain();
  lfoGain.gain.value = 60;
  lfo.connect(lfoGain).connect(filt.frequency);
  lfo.start();
  for (const f of [54, 54.6, 81.2]) {
    const osc = SFX.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = f;
    osc.connect(filt);
    osc.start();
  }
  filt.connect(gain).connect(SFX.master);
  /* ravens, far off, on their own clock */
  const raven = () => {
    if (Math.random() < 0.5) {
      const f = 480 + Math.random() * 160;
      _tone(f, "square", 0.09, 0.03, { slideTo: f * 0.7 });
      _tone(f * 0.94, "square", 0.11, 0.025,
        { delay: 0.16, slideTo: f * 0.6 });
    }
    SFX.ravenTimer = setTimeout(raven, 9000 + Math.random() * 16000);
  };
  SFX.ravenTimer = setTimeout(raven, 7000);
}

function crackleStart() {
  if (!SFX.ctx || SFX.crackleTimer) return;
  const pop = () => {
    _noise(0.03 + Math.random() * 0.05, 0.05 + Math.random() * 0.07,
      1400 + Math.random() * 2400, { hp: Math.random() < 0.4 });
    SFX.crackleTimer = setTimeout(pop, 60 + Math.random() * 260);
  };
  pop();
}

function crackleStop() {
  if (SFX.crackleTimer) { clearTimeout(SFX.crackleTimer); }
  SFX.crackleTimer = null;
}

/* -------------------------------------------------------------- one-shots */
const sfx = {
  click() { _tone(880, "sine", 0.05, 0.06); },
  draw() { _noise(0.07, 0.05, 2600, { hp: true }); },
  playWord() {
    _noise(0.06, 0.1, 900);
    _tone(140, "sine", 0.12, 0.12, { slideTo: 90 });
  },
  playWard() {
    _tone(520, "sine", 0.14, 0.08);
    _tone(780, "sine", 0.18, 0.06, { delay: 0.05 });
  },
  playCharm() {
    for (let i = 0; i < 3; i++) {
      _tone(420 * Math.pow(1.335, i), "triangle", 0.3, 0.05,
        { delay: i * 0.07 });
    }
  },
  hit() {
    _noise(0.1, 0.14, 700);
    _tone(90, "sine", 0.16, 0.16, { slideTo: 45 });
  },
  spiritDie() {
    _tone(220, "sawtooth", 0.55, 0.1, { slideTo: 38 });
    _noise(0.4, 0.06, 500, { delay: 0.1 });
  },
  playerHurt() {
    _tone(70, "sine", 0.22, 0.2, { slideTo: 40 });
    _noise(0.12, 0.1, 400);
  },
  blockGain() { _tone(320, "triangle", 0.08, 0.07); },
  blocked() { _tone(240, "square", 0.05, 0.08); },
  heal() {
    _tone(620, "sine", 0.3, 0.05);
    _tone(930, "sine", 0.34, 0.04, { delay: 0.09 });
  },
  curse() {
    _tone(196, "sawtooth", 0.5, 0.07);
    _tone(207, "sawtooth", 0.5, 0.07);
  },
  poison() { _noise(0.18, 0.05, 900, { hp: true }); },
  summon() { _tone(300, "triangle", 0.4, 0.07, { slideTo: 600 }); },
  reshuffle() { _noise(0.16, 0.05, 1800, { hp: true }); },
  victory() {
    [523, 659, 784].forEach((f, i) =>
      _tone(f, "triangle", 0.32, 0.07, { delay: i * 0.1 }));
  },
  defeat() {
    [330, 262, 196, 131].forEach((f, i) =>
      _tone(f, "sawtooth", 0.5, 0.06, { delay: i * 0.16 }));
  },
  bigWin() {
    [392, 494, 587, 784].forEach((f, i) =>
      _tone(f, "triangle", 0.5, 0.08, { delay: i * 0.13 }));
  },
  step() { _noise(0.05, 0.04, 300); },
};
