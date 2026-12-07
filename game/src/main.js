const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const W = 960;
const H = 600;
const P = { x: 56, y: 76, w: 848, h: 448 };
const CX = P.x + P.w / 2;
const CY = P.y + P.h / 2;
const GOAL_HALF = 65;
const GOAL_DEPTH = 26;
const MATCH_SECONDS = 120;
const PLAYER_R = 13;
const BALL_R = 7;

const TEAMS = [
  { name: 'Azure Comets', short: 'AZU', shirt: '#2563eb', trim: '#bfdbfe', dark: '#1e40af', attack: 1 },
  { name: 'Crimson Foxes', short: 'CRI', shirt: '#dc2626', trim: '#fecaca', dark: '#991b1b', attack: -1 },
];

const FORM = [
  { role: 'GK', fx: 0.06, fy: 0.50, speed: 3.1 },
  { role: 'DF', fx: 0.24, fy: 0.26, speed: 2.5 },
  { role: 'DF', fx: 0.24, fy: 0.74, speed: 2.5 },
  { role: 'MF', fx: 0.44, fy: 0.50, speed: 2.7 },
  { role: 'FW', fx: 0.62, fy: 0.50, speed: 2.8 },
];

function spot(team, f) {
  const fx = team === 0 ? f.fx : 1 - f.fx;
  return { x: P.x + fx * P.w, y: P.y + f.fy * P.h };
}

function makePlayers() {
  const list = [];
  for (let t = 0; t < 2; t++) {
    for (let i = 0; i < FORM.length; i++) {
      const f = FORM[i];
      const s = spot(t, f);
      list.push({
        team: t, role: f.role, num: i + 1,
        x: s.x, y: s.y, vx: 0, vy: 0,
        hx: s.x, hy: s.y, speed: f.speed,
        kickCd: 0, think: 0, shootCd: 0,
      });
    }
  }
  return list;
}

const ball = { x: CX, y: CY, vx: 0, vy: 0, lastTouch: -1 };
let players = makePlayers();
let phase = 'menu';
let score = [0, 0];
let timeLeft = MATCH_SECONDS;
let banner = '';
let bannerT = 0;
let kickoffT = 0;
let paused = false;
let muted = false;
let chargeStart = 0;
let charging = false;
let aimY = 0;
let mouseTarget = null;
let controlled = 4;
let goalFlash = 0;
let kickoffTeam = 1;

const keys = new Set();
let audioCtx = null;

function audio() {
  if (muted) return null;
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freq, dur, type, vol, when) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + (when || 0);
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(vol || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function sfxKick() { tone(140, 0.09, 'triangle', 0.22); tone(70, 0.12, 'sine', 0.2); }
function sfxWhistle(long) {
  tone(2300, long ? 0.5 : 0.16, 'square', 0.06);
  tone(2350, long ? 0.5 : 0.16, 'square', 0.06, long ? 0.55 : 0.2);
  if (long) tone(2300, 0.6, 'square', 0.06, 1.1);
}
function sfxGoal() {
  tone(523, 0.14, 'triangle', 0.16);
  tone(659, 0.14, 'triangle', 0.16, 0.12);
  tone(784, 0.22, 'triangle', 0.18, 0.24);
  tone(1047, 0.34, 'triangle', 0.18, 0.42);
}
function sfxClick() { tone(880, 0.06, 'sine', 0.1); }

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function fmtClock(s) {
  const t = Math.max(0, Math.ceil(s));
  const m = Math.floor(t / 60);
  const r = t % 60;
  return (m < 10 ? '0' + m : '' + m) + ':' + (r < 10 ? '0' + r : '' + r);
}

function resetPositions() {
  players = makePlayers();
  ball.x = CX;
  ball.y = CY;
  ball.vx = 0;
  ball.vy = 0;
  ball.lastTouch = -1;
  mouseTarget = null;
  charging = false;
  controlled = 4;
}

function startMatch() {
  score = [0, 0];
  timeLeft = MATCH_SECONDS;
  kickoffTeam = 1;
  resetPositions();
  phase = 'kickoff';
  kickoffT = 1.2;
  banner = 'KICK-OFF';
  bannerT = 1.2;
  paused = false;
  sfxWhistle(false);
}

function doGoal(team) {
  score[team]++;
  goalFlash = 1;
  phase = 'goal';
  bannerT = 2.4;
  banner = 'GOAL!  ' + TEAMS[team].name;
  kickoffTeam = 1 - team;
  sfxGoal();
  setTimeout(function () { sfxWhistle(false); }, 900);
}

function fullTime() {
  phase = 'fulltime';
  sfxWhistle(true);
}

function goalLineX(team) { return team === 0 ? P.x + P.w : P.x; }

function shootFrom(p, power, aimOff) {
  const gx = goalLineX(p.team);
  const gy = CY + aimOff;
  const dx = gx - ball.x;
  const dy = gy - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const sp = 9 + power * 8;
  ball.vx = (dx / d) * sp;
  ball.vy = (dy / d) * sp;
  ball.x += (dx / d) * 14;
  ball.y += (dy / d) * 14;
  ball.lastTouch = p.team;
  p.kickCd = 10;
  sfxKick();
}

function passFrom(p) {
  let best = null;
  let bestScore = -1e9;
  for (const q of players) {
    if (q.team !== p.team || q === p) continue;
    const fwd = (q.x - p.x) * TEAMS[p.team].attack;
    let nearest = 1e9;
    for (const o of players) {
      if (o.team === p.team) continue;
      nearest = Math.min(nearest, dist(q.x, q.y, o.x, o.y));
    }
    const s = fwd * 1.4 + nearest * 0.8 - dist(p.x, p.y, q.x, q.y) * 0.25;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  if (!best) return;
  const tx = best.x + best.vx * 8;
  const ty = best.y + best.vy * 8;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * 8.5;
  ball.vy = (dy / d) * 8.5;
  ball.lastTouch = p.team;
  p.kickCd = 10;
  sfxKick();
}

function nearestOutfield(team, x, y, exclude) {
  let best = null;
  let bd = 1e9;
  for (const p of players) {
    if (p.team !== team || p.role === 'GK' || p === exclude) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 3) { p.vx *= 0.7; p.vy *= 0.7; return; }
  const sp = Math.min(speed, d * 0.25);
  p.vx = (dx / d) * sp;
  p.vy = (dy / d) * sp;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

function aiThink(p, dt) {
  p.think -= dt;
  p.shootCd -= dt;
  p.kickCd -= dt;
  const team = TEAMS[p.team];
  if (p.role === 'GK') {
    const gx = p.team === 0 ? P.x + 16 : P.x + P.w - 16;
    const ballComing = (p.team === 0 && ball.vx < -2.5) || (p.team === 1 && ball.vx > 2.5);
    const nearGoal = dist(ball.x, ball.y, gx, p.y) < 150;
    if (ballComing && nearGoal) {
      moveToward(p, ball.x, ball.y, 3.6, dt);
    } else {
      const ty = clamp(ball.y, CY - 68, CY + 68);
      moveToward(p, gx, ty, 2.4, dt);
    }
    p.x = clamp(p.x, P.x + 4, P.x + P.w - 4);
    p.y = clamp(p.y, P.y + 8, P.y + P.h - 8);
    return;
  }
  const chaser = nearestOutfield(p.team, ball.x, ball.y, null);
  const isChaser = chaser === p;
  const dBall = dist(p.x, p.y, ball.x, ball.y);
  if (isChaser) {
    moveToward(p, ball.x + ball.vx * 6, ball.y + ball.vy * 6, p.speed + 0.15, dt);
    if (dBall < 26 && p.shootCd <= 0) {
      const attackX = goalLineX(p.team);
      const inThird = p.team === 0 ? ball.x > P.x + P.w * 0.55 : ball.x < P.x + P.w * 0.45;
      const close = dist(ball.x, ball.y, attackX, CY) < 260;
      if (inThird && close && Math.random() < 0.055) {
        shootFrom(p, 0.55 + Math.random() * 0.45, (Math.random() - 0.5) * 70);
        p.shootCd = 45;
      } else if (Math.random() < 0.004) {
        passFrom(p);
        p.shootCd = 40;
      }
    }
  } else {
    const shift = (ball.x - CX) * 0.22 * team.attack;
    const sx = clamp(p.hx + shift, P.x + 20, P.x + P.w - 20);
    const sy = clamp(p.hy + (ball.y - CY) * 0.18, P.y + 20, P.y + P.h - 20);
    moveToward(p, sx, sy, p.speed * 0.85, dt);
    if (dBall < 24 && p.shootCd <= 0 && Math.random() < 0.01) {
      passFrom(p);
      p.shootCd = 50;
    }
  }
  p.x = clamp(p.x, P.x + 6, P.x + P.w - 6);
  p.y = clamp(p.y, P.y + 6, P.y + P.h - 6);
}

function humanMove(dt) {
  const p = players[controlled];
  if (!p) return;
  p.kickCd -= dt;
  let dx = 0;
  let dy = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 1;
  if (dx !== 0 || dy !== 0) {
    mouseTarget = null;
    const d = Math.hypot(dx, dy);
    p.vx = (dx / d) * (p.speed + 0.35);
    p.vy = (dy / d) * (p.speed + 0.35);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  } else if (mouseTarget) {
    moveToward(p, mouseTarget.x, mouseTarget.y, p.speed + 0.35, dt);
    if (dist(p.x, p.y, mouseTarget.x, mouseTarget.y) < 6) mouseTarget = null;
  } else {
    p.vx *= 0.8;
    p.vy *= 0.8;
  }
  p.x = clamp(p.x, P.x + 6, P.x + P.w - 6);
  p.y = clamp(p.y, P.y + 6, P.y + P.h - 6);
  aimY = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) aimY = -42;
  if (keys.has('KeyS') || keys.has('ArrowDown')) aimY = 42;
}

function collideBall(dt) {
  for (const p of players) {
    if (p.kickCd > 0) continue;
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const d = Math.hypot(dx, dy);
    const min = PLAYER_R + BALL_R;
    if (d > 0 && d < min) {
      const nx = dx / d;
      const ny = dy / d;
      ball.x = p.x + nx * min;
      ball.y = p.y + ny * min;
      const push = 0.55 + Math.hypot(p.vx, p.vy) * 0.35;
      ball.vx += nx * push + p.vx * 0.55;
      ball.vy += ny * push + p.vy * 0.55;
      const sp = Math.hypot(ball.vx, ball.vy);
      const cap = 9;
      if (sp > cap) { ball.vx = (ball.vx / sp) * cap; ball.vy = (ball.vy / sp) * cap; }
      ball.lastTouch = p.team;
    }
  }
}

function updateBall(dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.vx *= Math.pow(0.988, dt);
  ball.vy *= Math.pow(0.988, dt);
  if (Math.hypot(ball.vx, ball.vy) < 0.06) { ball.vx = 0; ball.vy = 0; }
  if (ball.y - BALL_R < P.y) { ball.y = P.y + BALL_R; ball.vy = Math.abs(ball.vy) * 0.62; }
  if (ball.y + BALL_R > P.y + P.h) { ball.y = P.y + P.h - BALL_R; ball.vy = -Math.abs(ball.vy) * 0.62; }
  const inMouth = ball.y > CY - GOAL_HALF && ball.y < CY + GOAL_HALF;
  if (ball.x - BALL_R < P.x) {
    if (phase === 'play' && inMouth && ball.x < P.x - 2) { doGoal(1); return; }
    ball.x = P.x + BALL_R;
    ball.vx = Math.abs(ball.vx) * 0.62;
  }
  if (ball.x + BALL_R > P.x + P.w) {
    if (phase === 'play' && inMouth && ball.x > P.x + P.w + 2) { doGoal(0); return; }
    ball.x = P.x + P.w - BALL_R;
    ball.vx = -Math.abs(ball.vx) * 0.62;
  }
}

function pickControlled() {
  const best = nearestOutfield(0, ball.x, ball.y, null);
  if (best) controlled = players.indexOf(best);
}

function update(dt) {
  if (phase === 'kickoff') {
    kickoffT -= dt / 60;
    bannerT -= dt / 60;
    if (kickoffT <= 0) { phase = 'play'; banner = ''; }
    return;
  }
  if (phase === 'goal') {
    bannerT -= dt / 60;
    goalFlash = Math.max(0, goalFlash - dt * 0.02);
    updateBall(dt);
    if (bannerT <= 0) {
      resetPositions();
      phase = 'kickoff';
      kickoffT = 1.2;
      banner = 'KICK-OFF';
      bannerT = 1.2;
    }
    return;
  }
  if (phase !== 'play' || paused) return;
  timeLeft -= dt / 60;
  if (timeLeft <= 0) {
    timeLeft = 0;
    updateBall(dt);
    fullTime();
    return;
  }
  pickControlled();
  humanMove(dt);
  for (let i = 0; i < players.length; i++) {
    if (i === controlled) continue;
    aiThink(players[i], dt);
  }
  collideBall(dt);
  updateBall(dt);
}

function drawPitch() {
  ctx.fillStyle = '#0b1f14';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath();
  ctx.rect(P.x - GOAL_DEPTH - 8, P.y - 8, P.w + (GOAL_DEPTH + 8) * 2, P.h + 16);
  ctx.clip();
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#35a047' : '#2f9440';
    ctx.fillRect(P.x + (i * P.w) / 12, P.y, P.w / 12 + 1, P.h);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.strokeRect(P.x, P.y, P.w, P.h);
  ctx.beginPath();
  ctx.moveTo(CX, P.y);
  ctx.lineTo(CX, P.y + P.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CX, CY, 68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(CX, CY, 4, 0, Math.PI * 2);
  ctx.fill();
  for (const s of [1, -1]) {
    const bx = s === 1 ? P.x : P.x + P.w;
    const dir = s;
    ctx.strokeRect(Math.min(bx, bx + dir * 118), CY - 110, 118, 220);
    ctx.strokeRect(Math.min(bx, bx + dir * 52), CY - 66, 52, 132);
    ctx.beginPath();
    ctx.arc(bx + dir * 82, CY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx + dir * 82, CY, 52, s === 1 ? -Math.PI * 0.32 : Math.PI * 0.68, s === 1 ? Math.PI * 0.32 : Math.PI * 1.32);
    ctx.stroke();
  }
  for (const c of [[P.x, P.y], [P.x + P.w, P.y], [P.x, P.y + P.h], [P.x + P.w, P.y + P.h]]) {
    ctx.beginPath();
    ctx.arc(c[0], c[1], 12, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const s of [1, -1]) {
    const gx = s === 1 ? P.x - GOAL_DEPTH : P.x + P.w;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(Math.min(gx, P.x + (s === 1 ? 0 : P.w)), CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3;
    ctx.strokeRect(Math.min(gx, P.x + (s === 1 ? 0 : P.w)), CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const gy = CY - GOAL_HALF + (i * GOAL_HALF * 2) / 5;
      ctx.beginPath();
      ctx.moveTo(Math.min(gx, P.x + (s === 1 ? 0 : P.w)), gy);
      ctx.lineTo(Math.max(gx + GOAL_DEPTH, P.x + (s === 1 ? 0 : P.w) + GOAL_DEPTH), gy);
      ctx.stroke();
    }
  }
}

function drawBall() {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 2, ball.y + 4, BALL_R, BALL_R * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(ball.x - 1, ball.y - 1, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(ball.x - 2.5, ball.y - 3, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayers(t) {
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const team = TEAMS[p.team];
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 1, p.y + 5, PLAYER_R, PLAYER_R * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (i === controlled && phase === 'play') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_R + 5, 0, Math.PI * 2);
      ctx.stroke();
      const bob = Math.sin(t / 160) * 2;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER_R - 14 + bob);
      ctx.lineTo(p.x - 6, p.y - PLAYER_R - 22 + bob);
      ctx.lineTo(p.x + 6, p.y - PLAYER_R - 22 + bob);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = team.shirt;
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    if (charging && i === controlled && phase === 'play') {
      const pw = clamp((performance.now() - chargeStart) / 700, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - 18, p.y - PLAYER_R - 32, 36, 7);
      ctx.fillStyle = pw > 0.66 ? '#ef4444' : pw > 0.33 ? '#facc15' : '#4ade80';
      ctx.fillRect(p.x - 17, p.y - PLAYER_R - 31, 34 * pw, 5);
    }
  }
}

function drawHUD() {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 64, W, 3);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillRect(W / 2 - 252, 12, 62, 40);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillRect(W / 2 + 190, 12, 62, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Arial';
  ctx.fillText(TEAMS[0].short, W / 2 - 221, 33);
  ctx.fillText(TEAMS[1].short, W / 2 + 221, 33);
  ctx.font = 'bold 34px Arial';
  ctx.fillText(String(score[0]), W / 2 - 78, 34);
  ctx.fillText(':', W / 2, 33);
  ctx.fillText(String(score[1]), W / 2 + 78, 34);
  ctx.font = 'bold 26px Arial';
  ctx.fillStyle = timeLeft <= 15 && phase === 'play' ? '#f87171' : '#facc15';
  ctx.fillText(fmtClock(timeLeft), W / 2 + 148, 34);
  ctx.font = '13px Arial';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText(TEAMS[0].name, 18, 34);
  ctx.textAlign = 'right';
  ctx.fillText(TEAMS[1].name, W - 18, 34);
  ctx.textAlign = 'center';
  ctx.font = '12px Arial';
  ctx.fillStyle = '#64748b';
  ctx.fillText('STRIKER\u2019S CUP  \u00b7  2:00 MATCH', W / 2, 56);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('WASD / Arrows move  \u00b7  Hold SPACE to charge a shot, release to shoot  \u00b7  X pass  \u00b7  Click pitch to run there  \u00b7  P pause  \u00b7  M sound', W / 2, H - 14);
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(2,6,23,0.82)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

function drawMenu() {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 64, W, H - 64);
  panel(W / 2 - 300, 150, 600, 250);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 46px Arial';
  ctx.fillText('STRIKER\u2019S CUP', W / 2, 198);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial';
  ctx.fillText('Azure Comets  vs  Crimson Foxes', W / 2, 246);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px Arial';
  ctx.fillText('You are the Comets in blue. Beat the Foxes in 2 minutes.', W / 2, 282);
  ctx.fillText('Move with WASD or arrows. Hold SPACE to shoot, X to pass.', W / 2, 308);
  ctx.fillText('Click the pitch to run there. The yellow ring is your player.', W / 2, 334);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px Arial';
  ctx.fillText('Press ENTER or click to kick off', W / 2, 372);
}

function drawBanner(text, sub, color) {
  panel(W / 2 - 260, CY - 78, 520, 130);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color || '#ffffff';
  ctx.font = 'bold 44px Arial';
  ctx.fillText(text, W / 2, CY - 34);
  if (sub) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '18px Arial';
    ctx.fillText(sub, W / 2, CY + 14);
  }
}

function drawFullTime() {
  ctx.fillStyle = 'rgba(2,6,23,0.6)';
  ctx.fillRect(0, 64, W, H - 64);
  panel(W / 2 - 300, 150, 600, 260);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 40px Arial';
  ctx.fillText('FULL TIME', W / 2, 196);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Arial';
  ctx.fillText(TEAMS[0].short + '  ' + score[0] + '  -  ' + score[1] + '  ' + TEAMS[1].short, W / 2, 258);
  let result = 'It ends level. A hard-fought draw.';
  let color = '#cbd5e1';
  if (score[0] > score[1]) { result = 'Comets win! The cup is yours.'; color = '#4ade80'; }
  if (score[0] < score[1]) { result = 'Foxes take it this time. Run it back.'; color = '#f87171'; }
  ctx.fillStyle = color;
  ctx.font = '20px Arial';
  ctx.fillText(result, W / 2, 310);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px Arial';
  ctx.fillText('Azure Comets ' + score[0] + '  -  ' + score[1] + ' Crimson Foxes', W / 2, 344);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 19px Arial';
  ctx.fillText('Press R or click to play again', W / 2, 382);
}

function render(t) {
  ctx.clearRect(0, 0, W, H);
  drawPitch();
  drawPlayers(t);
  drawBall();
  if (goalFlash > 0) {
    ctx.fillStyle = 'rgba(250,204,21,' + (goalFlash * 0.18) + ')';
    ctx.fillRect(P.x, P.y, P.w, P.h);
  }
  drawHUD();
  if (phase === 'menu') drawMenu();
  if (phase === 'kickoff') drawBanner('KICK-OFF', TEAMS[kickoffTeam].name + ' to start', '#ffffff');
  if (phase === 'goal') drawBanner(banner, TEAMS[0].short + ' ' + score[0] + '  -  ' + score[1] + ' ' + TEAMS[1].short, '#facc15');
  if (phase === 'fulltime') drawFullTime();
  if (paused && phase === 'play') drawBanner('PAUSED', 'Press P to resume', '#ffffff');
}

let last = performance.now();
function loop(now) {
  const dt = clamp((now - last) / 16.667, 0.2, 2.5);
  last = now;
  update(dt);
  render(now);
  requestAnimationFrame(loop);
}

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}

window.addEventListener('keydown', function (e) {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') { muted = !muted; return; }
  if (phase === 'menu' && (e.code === 'Enter' || e.code === 'Space')) { startMatch(); return; }
  if (phase === 'fulltime' && (e.code === 'KeyR' || e.code === 'Enter' || e.code === 'Space')) { startMatch(); return; }
  if (phase === 'play' && e.code === 'KeyP') { paused = !paused; return; }
  if (phase !== 'play' || paused) return;
  if (e.code === 'Space') {
    const p = players[controlled];
    if (p && dist(p.x, p.y, ball.x, ball.y) < 40) { charging = true; chargeStart = performance.now(); }
  }
  if (e.code === 'KeyX') {
    const p = players[controlled];
    if (p && dist(p.x, p.y, ball.x, ball.y) < 34) passFrom(p);
  }
});

window.addEventListener('keyup', function (e) {
  keys.delete(e.code);
  if (e.code === 'Space' && charging) {
    charging = false;
    const p = players[controlled];
    if (p && phase === 'play' && !paused && dist(p.x, p.y, ball.x, ball.y) < 40) {
      const pw = clamp((performance.now() - chargeStart) / 700, 0.15, 1);
      shootFrom(p, pw, aimY + (Math.random() - 0.5) * 24);
    }
  }
});

canvas.addEventListener('mousedown', function (e) {
  audio();
  if (phase === 'menu') { startMatch(); return; }
  if (phase === 'fulltime') { startMatch(); return; }
  if (phase !== 'play' || paused) return;
  const pos = canvasPos(e);
  if (pos.y > P.y && pos.y < P.y + P.h && pos.x > P.x && pos.x < P.x + P.w) {
    mouseTarget = { x: clamp(pos.x, P.x + 10, P.x + P.w - 10), y: clamp(pos.y, P.y + 10, P.y + P.h - 10) };
    sfxClick();
  }
});

requestAnimationFrame(loop);
