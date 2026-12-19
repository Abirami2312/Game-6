// G1401: Galleon Alembic
// Single-screen 2D HTML5 Canvas Platformer / Condense-Driven Rigging-Ballast Alembic Game

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const W = canvas.width;
const H = canvas.height;

// --- PROCEDURAL WEB AUDIO (Alchemical Bubbles, Gears, Ballast & Condensation SFX) ---
class GalleonAudio {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.muted = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.initialized = true;
  }

  playTone(freq, type, duration, vol = 0.14, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playJump() {
    this.playTone(230, 'triangle', 0.18, 0.12, 390);
  }

  playGearTurn() {
    this.playTone(180, 'sawtooth', 0.14, 0.11, 250);
  }

  playCondenseTick(pitchRatio) {
    this.playTone(420 + pitchRatio * 340, 'sine', 0.12, 0.09, 540 + pitchRatio * 340);
  }

  playElixirIsolated() {
    this.playTone(440, 'sine', 0.25, 0.16, 660);
    setTimeout(() => this.playTone(660, 'triangle', 0.35, 0.16, 880), 120);
  }

  playBallastThud() {
    this.playTone(95, 'sawtooth', 0.35, 0.22, 38);
  }

  playOverheat() {
    this.playTone(150, 'sawtooth', 0.7, 0.24, 42);
  }

  playVictory() {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playTone(f, 'triangle', 0.38, 0.16), idx * 115);
    });
  }
}

const sfx = new GalleonAudio();

// --- GAME CONSTANTS & STATE ---
const STATE = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_CLEAR: 'LEVEL_CLEAR',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY'
};

let gameState = STATE.MENU;
let stateBeforePause = STATE.PLAYING;
let currentLevel = 1;
let loseReason = '';
let globalTime = 0;
let shakeTimer = 0;
let bestTimes = {};

try {
  bestTimes = JSON.parse(localStorage.getItem('galleon-alembic-best-times')) || {};
} catch (error) {
  bestTimes = {};
}

// Input state
const keys = {};
const mouse = { x: 0, y: 0, down: false };

// Physics constants
const GRAVITY = 1380;
const MOVE_SPEED = 320;
const JUMP_FORCE = -560;

// Level Definitions
const LEVELS = {
  1: {
    name: 'DECK 01 // BALLAST TUTORIAL HOLD',
    subtitle: 'Tutorial: Align the rigging-ballast valve & condense the flask without overheating before cannon ballast cycles.',
    timeLimit: 75,
    heatRate: 22,       // % per second when condensing off-alignment
    coolRate: 26,       // % per second when not condensing or properly aligned
    condenseRate: 34,   // % per second when valve ring matches target slot
    platforms: [
      { x: 40, y: 635, w: 1200, h: 45, type: 'deck' },      // Main sunken deck floor
      { x: 140, y: 495, w: 280, h: 22, type: 'rigging' },   // Left rigging catwalk
      { x: 500, y: 410, w: 280, h: 22, type: 'rigging' },   // Center alembic scaffold
      { x: 860, y: 495, w: 280, h: 22, type: 'rigging' }    // Right rigging catwalk
    ],
    // Coupled puzzle rings & gears (Level 1 has 1 primary ring + 1 coupled gear)
    rings: [
      { id: 0, x: 280, y: 415, r: 42, slot: 0, targetSlot: 2, coupledTo: 1, momentum: 0, label: 'VALVE A' },
      { id: 1, x: 640, y: 330, r: 46, slot: 1, targetSlot: 3, coupledTo: 0, momentum: 0, label: 'RING B' }
    ],
    // Alembic flasks to condense into pure elixirs
    flasks: [
      { id: 0, x: 1000, y: 430, w: 54, h: 65, progress: 0, heat: 0, isolated: false, requiredRings: [0, 1], label: 'ELIXIR I' }
    ],
    // Shifting cannon ballast (inactive during tutorial grace window, slow cycle)
    ballasts: [
      { x1: 360, x2: 920, y: 595, w: 68, h: 40, speed: 120, delay: 18, phase: 0 }
    ]
  },
  2: {
    name: 'DECK 02 // SPLIT-LANE COUPLED BILGE',
    subtitle: 'Dual-Target Finale: Coupled gears transfer momentum across split lanes under shifting cannon ballast!',
    timeLimit: 85,
    heatRate: 27,
    coolRate: 22,
    condenseRate: 30,
    platforms: [
      { x: 40, y: 645, w: 1200, h: 40, type: 'deck' },      // Lower bilge deck
      { x: 90, y: 505, w: 310, h: 20, type: 'rigging' },    // Lower-left lane
      { x: 880, y: 505, w: 310, h: 20, type: 'rigging' },   // Lower-right lane
      { x: 465, y: 430, w: 350, h: 20, type: 'rigging' },   // Central gear bridge
      { x: 160, y: 285, w: 290, h: 20, type: 'rigging' },   // Upper-left lane
      { x: 830, y: 285, w: 290, h: 20, type: 'rigging' }    // Upper-right lane
    ],
    // 3 coupled gears/rings transferring momentum to neighboring rings
    rings: [
      { id: 0, x: 245, y: 435, r: 38, slot: 1, targetSlot: 3, coupledTo: 1, momentum: 0, label: 'GEAR I' },
      { id: 1, x: 640, y: 355, r: 44, slot: 0, targetSlot: 2, coupledTo: 2, momentum: 0, label: 'GEAR II' },
      { id: 2, x: 1035, y: 435, r: 38, slot: 2, targetSlot: 0, coupledTo: 0, momentum: 0, label: 'GEAR III' }
    ],
    // Dual-target flasks across split upper lanes
    flasks: [
      { id: 0, x: 280, y: 220, w: 52, h: 65, progress: 0, heat: 0, isolated: false, requiredRings: [0, 1], label: 'PORT ELIXIR' },
      { id: 1, x: 960, y: 220, w: 52, h: 65, progress: 0, heat: 0, isolated: false, requiredRings: [1, 2], label: 'STARBOARD ELIXIR' }
    ],
    // Dual shifting cannon ballasts rolling across decks
    ballasts: [
      { x1: 120, x2: 1120, y: 605, w: 72, h: 40, speed: 245, delay: 0, phase: 0 },
      { x1: 485, x2: 785, y: 394, w: 56, h: 36, speed: 175, delay: 2, phase: 1.5 }
    ]
  }
};

let level = null;

// Player sprite state
const player = {
  x: 120,
  y: 560,
  w: 32,
  h: 48,
  vx: 0,
  vy: 0,
  grounded: false,
  facing: 1,
  condensing: false,
  hp: 100
};

// Ambient underwater bubbles & rising vapor particles
const bubbles = Array.from({ length: 45 }, () => ({
  x: Math.random() * W,
  y: Math.random() * H,
  r: 2 + Math.random() * 4,
  vy: -20 - Math.random() * 35,
  alpha: 0.15 + Math.random() * 0.35
}));

const vaporParticles = [];

function spawnVapor(x, y, color) {
  vaporParticles.push({
    x: x + (Math.random() - 0.5) * 24,
    y,
    vx: (Math.random() - 0.5) * 26,
    vy: -45 - Math.random() * 45,
    r: 4 + Math.random() * 5,
    alpha: 0.85,
    color
  });
}

function initLevel(lvlNum) {
  currentLevel = lvlNum;
  const cfg = LEVELS[lvlNum];

  level = {
    cfg,
    timer: cfg.timeLimit,
    platforms: cfg.platforms.map((p) => ({ ...p })),
    rings: cfg.rings.map((r) => ({ ...r })),
    flasks: cfg.flasks.map((f) => ({ ...f })),
    ballasts: cfg.ballasts.map((b) => ({
      ...b,
      x: b.x1,
      dir: 1,
      activeTimer: 0,
      spinAngle: 0
    })),
    condenseSfxCooldown: 0
  };

  player.x = 110;
  player.y = 560;
  player.vx = 0;
  player.vy = 0;
  player.grounded = false;
  player.condensing = false;
  player.hp = 100;
  vaporParticles.length = 0;
}

function recordBestTime(lvlNum) {
  if (!level) return;
  const elapsed = level.cfg.timeLimit - level.timer;
  const previous = bestTimes[lvlNum];
  if (previous === undefined || elapsed < previous) {
    bestTimes[lvlNum] = elapsed;
    try {
      localStorage.setItem('galleon-alembic-best-times', JSON.stringify(bestTimes));
    } catch (error) {
      // Storage may be unavailable in privacy-restricted browser contexts.
    }
  }
}

// Rotate a ring and transfer coupled gear momentum to its neighbor!
function rotateRing(ringIndex, step = 1) {
  if (!level || gameState !== STATE.PLAYING) return;
  const ring = level.rings[ringIndex];
  if (!ring) return;

  ring.slot = (ring.slot + step + 4) % 4;
  ring.momentum = step * 1.0;
  sfx.playGearTurn();

  // Coupled gear transfers momentum to neighboring puzzle ring
  if (ring.coupledTo !== null && ring.coupledTo !== undefined) {
    const neighbor = level.rings[ring.coupledTo];
    if (neighbor) {
      neighbor.slot = (neighbor.slot + step + 4) % 4;
      neighbor.momentum = step * 0.85;
    }
  }
}

function triggerGameOver(reason) {
  loseReason = reason;
  gameState = STATE.GAME_OVER;
  sfx.playOverheat();
}

// --- AABB & PROXIMITY HELPERS ---
function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function isFlaskAligned(flask) {
  return flask.requiredRings.every((rIdx) => {
    const ring = level.rings[rIdx];
    return ring && ring.slot === ring.targetSlot;
  });
}

// --- UPDATE LOOP ---
function update(dt) {
  globalTime += dt;
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

  // Ambient bubbles
  for (const b of bubbles) {
    b.y += b.vy * dt;
    if (b.y < 60) {
      b.y = H;
      b.x = Math.random() * W;
    }
  }

  // Vapor particles
  for (let i = vaporParticles.length - 1; i >= 0; i--) {
    const vp = vaporParticles[i];
    vp.x += vp.vx * dt;
    vp.y += vp.vy * dt;
    vp.alpha -= dt * 1.1;
    if (vp.alpha <= 0) vaporParticles.splice(i, 1);
  }

  if (gameState !== STATE.PLAYING || !level) return;

  const { cfg, platforms, rings, flasks, ballasts } = level;

  // 1. Countdown timer
  level.timer -= dt;
  if (level.timer <= 0) {
    level.timer = 0;
    triggerGameOver('PRESSURE SURGE: Time expired before all pure elixirs were condensed!');
    return;
  }

  // Decay visual gear momentum
  for (const r of rings) {
    r.momentum *= Math.pow(0.08, dt);
  }

  // 2. Player Horizontal & Vertical Platformer Physics
  let moveDir = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) moveDir -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) moveDir += 1;

  if (moveDir !== 0) {
    player.vx = moveDir * MOVE_SPEED;
    player.facing = moveDir;
  } else {
    player.vx *= Math.pow(0.001, dt);
    if (Math.abs(player.vx) < 5) player.vx = 0;
  }

  if ((keys['ArrowUp'] || keys['KeyW'] || keys['Space']) && player.grounded) {
    player.vy = JUMP_FORCE;
    player.grounded = false;
    sfx.playJump();
  }

  player.vy += GRAVITY * dt;

  // Horizontal move & deck boundary clamp
  player.x += player.vx * dt;
  player.x = Math.max(46, Math.min(W - 46 - player.w, player.x));

  // Vertical move & one-way / solid platform collisions
  const prevBottom = player.y + player.h;
  player.y += player.vy * dt;
  player.grounded = false;

  for (const plat of platforms) {
    if (
      player.x + player.w > plat.x &&
      player.x < plat.x + plat.w &&
      player.vy >= 0 &&
      prevBottom <= plat.y + 10 &&
      player.y + player.h >= plat.y
    ) {
      player.y = plat.y - player.h;
      player.vy = 0;
      player.grounded = true;
    }
  }

  // 3. Shifting Cannon Ballast Movement & Sprite Collisions
  for (const b of ballasts) {
    b.activeTimer += dt;
    if (b.activeTimer < b.delay) continue;

    b.x += b.dir * b.speed * dt;
    b.spinAngle += b.dir * (b.speed / 22) * dt;
    if (b.x >= b.x2) {
      b.x = b.x2;
      b.dir = -1;
      sfx.playBallastThud();
    } else if (b.x <= b.x1) {
      b.x = b.x1;
      b.dir = 1;
      sfx.playBallastThud();
    }

    // Check collision with player
    if (rectsOverlap(player.x, player.y, player.w, player.h, b.x, b.y, b.w, b.h)) {
      shakeTimer = 0.35;
      sfx.playBallastThud();
      player.hp = Math.max(0, player.hp - 50);
      // Knock player upward and away
      player.vy = -420;
      player.x += b.dir * 45;
      if (player.hp <= 0) {
        triggerGameOver('CRUSHED BY BALLAST: Shifting cannon ballast overwhelmed you on the deck!');
        return;
      }
    }
  }

  // 4. Alembic Condensation & Overheat Mechanics
  const holdCondense = keys['KeyF'] || keys['ShiftLeft'] || keys['ShiftRight'] || mouse.down;
  player.condensing = false;
  if (level.condenseSfxCooldown > 0) level.condenseSfxCooldown -= dt;

  const pxCenter = player.x + player.w / 2;
  const pyCenter = player.y + player.h / 2;

  for (const flask of flasks) {
    if (flask.isolated) continue;

    const fxCenter = flask.x + flask.w / 2;
    const fyCenter = flask.y + flask.h / 2;
    const nearFlask = Math.hypot(pxCenter - fxCenter, pyCenter - fyCenter) <= 95;
    const aligned = isFlaskAligned(flask);

    if (holdCondense && nearFlask) {
      player.condensing = true;
      if (aligned) {
        // Condensing pure elixir safely!
        flask.progress = Math.min(100, flask.progress + cfg.condenseRate * dt);
        flask.heat = Math.max(0, flask.heat - cfg.coolRate * 0.55 * dt);
        if (Math.random() < 0.45) spawnVapor(fxCenter, flask.y, '#5ef2c8');
        if (level.condenseSfxCooldown <= 0) {
          sfx.playCondenseTick(flask.progress / 100);
          level.condenseSfxCooldown = 0.24;
        }
      } else {
        // Misaligned rigging-ballast valve causes rapid flask overheating!
        flask.heat = Math.min(100, flask.heat + cfg.heatRate * 1.45 * dt);
        if (Math.random() < 0.55) spawnVapor(fxCenter, flask.y, '#ff5947');
        if (level.condenseSfxCooldown <= 0) {
          sfx.playTone(150, 'sawtooth', 0.12, 0.1);
          level.condenseSfxCooldown = 0.22;
        }
      }
    } else {
      // Passive cooling when not actively condensing
      flask.heat = Math.max(0, flask.heat - cfg.coolRate * dt);
    }

    // Check overheat failure
    if (flask.heat >= 100) {
      shakeTimer = 0.45;
      triggerGameOver(`FLASK SHATTERED: ${flask.label} overheated! Align coupled rings before condensing.`);
      return;
    }

    // Check elixir isolation completion
    if (flask.progress >= 100 && !flask.isolated) {
      flask.isolated = true;
      flask.heat = 0;
      sfx.playElixirIsolated();
    }
  }

  // 5. Check Level Win Condition (all flasks isolated)
  if (flasks.every((f) => f.isolated)) {
    sfx.playVictory();
    recordBestTime(currentLevel);
    if (currentLevel < 2) {
      gameState = STATE.LEVEL_CLEAR;
    } else {
      gameState = STATE.VICTORY;
    }
  }
}

// --- RENDERING ---
function drawBackground() {
  // Deep sunken galleon hull gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#07141d');
  bg.addColorStop(0.55, '#0d2230');
  bg.addColorStop(1, '#050c12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Curved wooden galleon hull ribs in background
  ctx.strokeStyle = 'rgba(42, 86, 112, 0.22)';
  ctx.lineWidth = 10;
  for (let i = 0; i < 6; i++) {
    const rx = 140 + i * 200;
    ctx.beginPath();
    ctx.moveTo(rx, 60);
    ctx.quadraticCurveTo(rx - 35, H / 2, rx + 20, H - 40);
    ctx.stroke();
  }

  // Portholes with deep ocean glow
  for (const px of [260, 640, 1020]) {
    ctx.beginPath();
    ctx.arc(px, 165, 36, 0, Math.PI * 2);
    ctx.fillStyle = '#11354a';
    ctx.fill();
    ctx.strokeStyle = '#3c6e8c';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Underwater bubbles
  ctx.fillStyle = 'rgba(130, 225, 245, 0.35)';
  for (const b of bubbles) {
    ctx.globalAlpha = b.alpha;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPlatformsAndPipes() {
  const { platforms, rings, flasks } = level;

  // Copper alembic vapor conduits connecting rings to flasks
  ctx.strokeStyle = 'rgba(196, 134, 72, 0.45)';
  ctx.lineWidth = 6;
  for (const flask of flasks) {
    const fx = flask.x + flask.w / 2;
    const fy = flask.y + flask.h / 2;
    for (const rIdx of flask.requiredRings) {
      const ring = rings[rIdx];
      if (!ring) continue;
      ctx.beginPath();
      ctx.moveTo(ring.x, ring.y);
      ctx.lineTo(fx, ring.y);
      ctx.lineTo(fx, fy);
      ctx.stroke();
    }
  }

  // Coupled gear linkage dashed lines
  ctx.strokeStyle = 'rgba(102, 224, 255, 0.35)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  for (const ring of rings) {
    if (ring.coupledTo !== null && ring.coupledTo !== undefined) {
      const target = rings[ring.coupledTo];
      if (target) {
        ctx.beginPath();
        ctx.moveTo(ring.x, ring.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash([]);

  // Wooden galleon decks & rigging platforms
  for (const p of platforms) {
    ctx.fillStyle = p.type === 'deck' ? '#2c1d12' : '#3d2818';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.strokeStyle = '#785032';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x, p.y, p.w, p.h);

    // Rigging rope accents on catwalks
    if (p.type === 'rigging') {
      ctx.strokeStyle = 'rgba(212, 168, 106, 0.35)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 12);
      ctx.lineTo(p.x + p.w, p.y - 12);
      ctx.stroke();
    }
  }
}

function drawRingsAndFlasks() {
  const { rings, flasks } = level;

  // Draw Coupled Puzzle Rings / Gears
  for (const ring of rings) {
    const aligned = ring.slot === ring.targetSlot;
    const slotAngles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

    // Outer gear teeth
    ctx.save();
    ctx.translate(ring.x, ring.y);
    ctx.fillStyle = aligned ? '#183d38' : '#1b2c38';
    ctx.strokeStyle = aligned ? '#5ef2c8' : '#588bae';
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.arc(0, 0, ring.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Target alignment notch (Green triangle outside ring)
    const tAng = slotAngles[ring.targetSlot];
    ctx.save();
    ctx.rotate(tAng);
    ctx.fillStyle = '#5ef2c8';
    ctx.beginPath();
    ctx.moveTo(ring.r + 12, 0);
    ctx.lineTo(ring.r + 2, -6);
    ctx.lineTo(ring.r + 2, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Current rotating valve pointer (Gold bar)
    const cAng = slotAngles[ring.slot] + ring.momentum * 0.18;
    ctx.save();
    ctx.rotate(cAng);
    ctx.fillStyle = aligned ? '#5ef2c8' : '#ffd166';
    ctx.fillRect(-6, -5, ring.r + 4, 10);
    ctx.restore();

    // Center rivet
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#d9eef5';
    ctx.fill();
    ctx.restore();

    // Label & interaction hint
    ctx.fillStyle = aligned ? '#5ef2c8' : '#ffd166';
    ctx.font = 'bold 12px Courier New';
    ctx.textAlign = 'center';
    ctx.fillText(ring.label, ring.x, ring.y - ring.r - 14);
    ctx.textAlign = 'left';
  }

  // Draw Alembic Condensation Flasks
  for (const flask of flasks) {
    const aligned = isFlaskAligned(flask);
    const fx = flask.x;
    const fy = flask.y;

    // Flask glass body
    ctx.fillStyle = 'rgba(18, 42, 56, 0.85)';
    ctx.fillRect(fx, fy, flask.w, flask.h);

    // Liquid condensation fill (bottom up)
    const fillH = (flask.progress / 100) * (flask.h - 6);
    ctx.fillStyle = flask.isolated ? '#4ef59b' : aligned ? '#45e3ff' : '#e09f3e';
    ctx.fillRect(fx + 3, fy + flask.h - 3 - fillH, flask.w - 6, fillH);

    // Heat glow border
    const heatRatio = flask.heat / 100;
    ctx.strokeStyle = flask.isolated
      ? '#4ef59b'
      : heatRatio > 0.5
      ? '#ff4d4d'
      : aligned
      ? '#5ef2c8'
      : '#7ab6d9';
    ctx.lineWidth = 3;
    ctx.strokeRect(fx, fy, flask.w, flask.h);

    // Flask neck
    ctx.fillStyle = '#3c6e8c';
    ctx.fillRect(fx + flask.w / 2 - 10, fy - 12, 20, 12);

    // Status text above flask
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px Courier New';
    ctx.fillStyle = flask.isolated ? '#4ef59b' : aligned ? '#5ef2c8' : '#ffcf56';
    const statusStr = flask.isolated
      ? `${flask.label}: PURE!`
      : aligned
      ? `${flask.label}: READY [HOLD F]`
      : `${flask.label}: ALIGN RINGS`;
    ctx.fillText(statusStr, fx + flask.w / 2, fy - 22);

    // Heat mini-bar below flask
    if (!flask.isolated) {
      ctx.fillStyle = '#1d1212';
      ctx.fillRect(fx, fy + flask.h + 6, flask.w, 7);
      ctx.fillStyle = heatRatio > 0.65 ? '#ff3b3b' : '#ff9f43';
      ctx.fillRect(fx, fy + flask.h + 6, flask.w * heatRatio, 7);
    }
    ctx.textAlign = 'left';
  }
}

function drawBallastsAndPlayer() {
  const { ballasts } = level;

  // Draw Shifting Cannon Ballasts
  for (const b of ballasts) {
    if (b.activeTimer < b.delay) continue;

    // Heavy iron ballast sled
    ctx.fillStyle = '#2b3036';
    ctx.fillRect(b.x, b.y, b.w, b.h - 10);
    ctx.strokeStyle = '#ff6b6b';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h - 10);

    // Rolling iron wheels
    for (const wx of [b.x + 14, b.x + b.w - 14]) {
      const wy = b.y + b.h - 8;
      ctx.beginPath();
      ctx.arc(wx, wy, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#5c6670';
      ctx.fill();
      ctx.strokeStyle = '#cfd8dc';
      ctx.stroke();
    }

    ctx.fillStyle = '#ff8787';
    ctx.font = 'bold 10px Courier New';
    ctx.fillText('BALLAST', b.x + 11, b.y + 18);
  }

  // Draw Vapor Particles
  for (const vp of vaporParticles) {
    ctx.globalAlpha = Math.max(0, vp.alpha);
    ctx.fillStyle = vp.color;
    ctx.beginPath();
    ctx.arc(vp.x, vp.y, vp.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Draw Player (Alchemist Diver)
  ctx.fillStyle = '#36a2eb';
  ctx.fillRect(player.x, player.y + 12, player.w, player.h - 12);
  ctx.strokeStyle = '#bce8ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(player.x, player.y + 12, player.w, player.h - 12);

  // Brass diving helmet
  ctx.beginPath();
  ctx.arc(player.x + player.w / 2, player.y + 12, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#d99b38';
  ctx.fill();
  ctx.strokeStyle = '#fff2cc';
  ctx.stroke();

  // Visor
  ctx.fillStyle = '#7cf7ff';
  ctx.fillRect(
    player.facing === 1 ? player.x + player.w / 2 + 2 : player.x + player.w / 2 - 10,
    player.y + 7,
    8,
    8
  );

  // Condensing beam aura when holding F near a flask
  if (player.condensing) {
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2, player.y + player.h / 2, 38, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(94, 242, 200, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawHUD() {
  ctx.fillStyle = 'rgba(6, 16, 23, 0.9)';
  ctx.fillRect(0, 0, W, 58);
  ctx.strokeStyle = '#2b546e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 58);
  ctx.lineTo(W, 58);
  ctx.stroke();

  ctx.fillStyle = '#5ef2c8';
  ctx.font = 'bold 17px Courier New';
  const title = level ? level.cfg.name : 'G1401: GALLEON ALEMBIC';
  ctx.fillText(title, 24, 25);

  ctx.fillStyle = '#9ec5d9';
  ctx.font = '12px Courier New';
  ctx.fillText(
    '[A/D]: Move | [W/Space]: Jump | [E/Click]: Rotate | [Hold F]: Condense | [P]: Pause | [M]: Mute | [R]: Restart',
    24,
    45
  );

  if (level) {
    // Timer & Hull Integrity
    ctx.fillStyle = level.timer < 15 ? '#ff5947' : '#ffd166';
    ctx.font = 'bold 15px Courier New';
    ctx.fillText(`TIME: ${Math.ceil(level.timer)}s`, 960, 26);

    ctx.fillStyle = player.hp > 50 ? '#4ef59b' : '#ff5947';
    ctx.fillText(`SUIT: ${player.hp}%`, 1110, 26);

    const doneCount = level.flasks.filter((f) => f.isolated).length;
    ctx.fillStyle = '#5ef2c8';
    ctx.fillText(`ELIXIRS: ${doneCount}/${level.flasks.length}`, 960, 47);

    if (bestTimes[currentLevel] !== undefined) {
      ctx.fillStyle = '#9ec5d9';
      ctx.fillText(`BEST: ${bestTimes[currentLevel].toFixed(1)}s`, 1110, 47);
    }
  }
}

function drawModal(title, lines, prompt, accent = '#5ef2c8') {
  ctx.fillStyle = 'rgba(4, 10, 15, 0.85)';
  ctx.fillRect(0, 0, W, H);

  const bw = 780;
  const bh = 350;
  const bx = (W - bw) / 2;
  const by = (H - bh) / 2;

  ctx.fillStyle = '#0b1b26';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(bx, by, bw, bh);

  ctx.fillStyle = accent;
  ctx.font = 'bold 28px Courier New';
  ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, by + 56);

  ctx.fillStyle = '#d9eef5';
  ctx.font = '15px Courier New';
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, by + 110 + i * 28);
  });

  const pulse = 0.55 + 0.45 * Math.sin(globalTime * 5);
  ctx.fillStyle = `rgba(255, 209, 102, ${pulse.toFixed(2)})`;
  ctx.font = 'bold 18px Courier New';
  ctx.fillText(prompt, W / 2, by + bh - 40);
  ctx.textAlign = 'left';
}

function render() {
  ctx.save();
  if (shakeTimer > 0) {
    ctx.translate((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
  }

  drawBackground();
  drawPlatformsAndPipes();
  drawRingsAndFlasks();
  drawBallastsAndPlayer();
  drawHUD();

  if (gameState === STATE.MENU) {
    drawModal(
      'G1401: GALLEON ALEMBIC',
      [
        'Sunken Galleon Condense-Driven Platformer',
        'Rotate coupled rigging-ballast gears so gold bars match green target notches.',
        'Stand beside an Alembic Flask and HOLD [F] to condense pure elixirs.',
        'Warning: Condensing while misaligned overheats the flask! Dodge rolling ballast.'
      ],
      '[ CLICK OR PRESS SPACE TO ENTER DECK 01 ]',
      '#5ef2c8'
    );
  } else if (gameState === STATE.LEVEL_CLEAR) {
    drawModal(
      'DECK 01 ELIXIR ISOLATED',
      [
        'Pure elixir condensed without overheating the alembic flask!',
        'Deck 02 introduces split upper rigging lanes, dual target flasks,',
        '3 coupled momentum gears, and faster shifting cannon ballast.'
      ],
      '[ CLICK OR PRESS SPACE FOR DECK 02 FINALE ]',
      '#4ef59b'
    );
  } else if (gameState === STATE.PAUSED) {
    drawModal(
      'GAME PAUSED',
      [
        'The deck pressure and condensation clock are paused.',
        'Take a breath, diver.'
      ],
      '[ PRESS P TO RESUME ]',
      '#ffd166'
    );
  } else if (gameState === STATE.GAME_OVER) {
    drawModal(
      'ALEMBIC FAILURE',
      [
        loseReason,
        'Align all linked puzzle rings to their green notches before holding [F]!'
      ],
      '[ CLICK OR PRESS R / SPACE FOR INSTANT RESTART ]',
      '#ff5947'
    );
  } else if (gameState === STATE.VICTORY) {
    drawModal(
      'ALL PURE ELIXIRS ISOLATED',
      [
        'Both sunken galleon decks stabilized and all pure elixirs condensed!',
        'Mastery of the rigging-ballast alembic complete.'
      ],
      '[ CLICK OR PRESS R / SPACE TO PLAY AGAIN ]',
      '#4ef59b'
    );
  }

  ctx.restore();
}

// --- MAIN LOOP ---
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

// --- INPUT HANDLERS ---
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  keys[e.code] = true;
  sfx.init();

  if (e.code === 'KeyP') {
    if (gameState === STATE.PLAYING) {
      stateBeforePause = STATE.PLAYING;
      gameState = STATE.PAUSED;
    } else if (gameState === STATE.PAUSED) {
      gameState = stateBeforePause;
    }
    return;
  }

  if (e.code === 'KeyM') {
    sfx.muted = !sfx.muted;
    return;
  }

  if (e.code === 'KeyR') {
    initLevel(currentLevel);
    gameState = STATE.PLAYING;
    return;
  }

  if (e.code === 'Space' || e.code === 'Enter') {
    if (gameState === STATE.MENU) {
      initLevel(1);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.LEVEL_CLEAR) {
      initLevel(2);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.GAME_OVER) {
      initLevel(currentLevel);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.VICTORY) {
      initLevel(1);
      gameState = STATE.PLAYING;
      return;
    }
  }

  // Interact with nearest coupled ring using [E]
  if (e.code === 'KeyE' && gameState === STATE.PLAYING && level) {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;
    let bestIdx = -1;
    let bestDist = 115;
    level.rings.forEach((ring, idx) => {
      const d = Math.hypot(px - ring.x, py - ring.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1) {
      rotateRing(bestIdx, 1);
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

canvas.addEventListener('mousedown', (e) => {
  sfx.init();
  mouse.down = true;

  if (gameState === STATE.MENU) {
    initLevel(1);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.LEVEL_CLEAR) {
    initLevel(2);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.GAME_OVER) {
    initLevel(currentLevel);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.VICTORY) {
    initLevel(1);
    gameState = STATE.PLAYING;
    return;
  }

  if (gameState !== STATE.PLAYING || !level) return;

  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);

  // Clicking directly on a coupled ring rotates it and transfers momentum
  for (let i = 0; i < level.rings.length; i++) {
    const ring = level.rings[i];
    if (Math.hypot(mx - ring.x, my - ring.y) <= ring.r + 14) {
      rotateRing(i, 1);
      return;
    }
  }
});

window.addEventListener('mouseup', () => {
  mouse.down = false;
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameState === STATE.PLAYING) {
    stateBeforePause = STATE.PLAYING;
    gameState = STATE.PAUSED;
  }
});

window.addEventListener('blur', () => {
  for (const key of Object.keys(keys)) {
    keys[key] = false;
  }
  mouse.down = false;
});

// Boot initial Deck 01 preview
initLevel(1);
requestAnimationFrame(loop);
