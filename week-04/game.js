'use strict';
// 내 게임: 공룡의 오렌지 먹기 (옆에서 보며 점프하는 게임)
// 1단계 뼈대: ← → 로 걷고 점프해서 흙 블록 위의 오렌지를 먹는다.
// 2단계 방해: 무 괴물이 돌아다니고, 닿으면 하트가 줄어든다. 위에서 밟으면 사라진다.
// 3단계 점수와 끝 화면: 이긴 화면 · 진 화면 · 다시 시작
// 4단계 소리: 배경음악 · 점프 · 오렌지 · 밟기 · 다침 · 이김 · 짐 (M 으로 끄고 켠다)

// ===== 1. 에셋 불러오기 =====
const IMG_DIR = 'assets/images/';

// fw, fh: 프레임 크기 / frames: 프레임 수 / fps: 1초에 넘기는 프레임 수
const ANIMS = {
  dinoIdle:   { file: 'lizard-warrior-male_idle.png', fw: 16, fh: 22, frames: 4,  fps: 10 },
  dinoRun:    { file: 'lizard-warrior-male_run.png',  fw: 16, fh: 22, frames: 4,  fps: 14 },
  dinoHit:    { file: 'lizard-warrior-male_hit.png',  fw: 16, fh: 22, frames: 1,  fps: 1 },
  orange:     { file: 'orange_spin.png',              fw: 20, fh: 16, frames: 17, fps: 12 },
  daikonWalk: { file: 'daikon_walk.png',              fw: 12, fh: 20, frames: 2,  fps: 4 },
  daikonHit:  { file: 'daikon_hit.png',               fw: 12, fh: 20, frames: 1,  fps: 1 },
};
const TILES = { file: 'terrain-tileset.png' };

function loadImage(asset) {
  return new Promise((resolve, reject) => {
    asset.img = new Image();
    asset.img.onload = resolve;
    asset.img.onerror = () => reject(new Error(asset.file + ' 그림을 불러오지 못했어요'));
    asset.img.src = IMG_DIR + asset.file;
  });
}

const SND_DIR = 'assets/sounds/';
const bgm = new Audio(SND_DIR + 'stage-1.ogg');
bgm.loop = true;       // 끝나면 처음부터 다시
bgm.volume = 0.35;
// 효과음: [파일, 빠르기]. 파일이 2개라서 빠르기를 바꿔 다른 소리처럼 들리게 한다.
const SOUNDS = {
  jump:  ['falling.wav', 1],
  stomp: ['falling.wav', 1.7],
  hurt:  ['falling.wav', 0.6],
  lost:  ['falling.wav', 0.4],
  coin:  ['coin-double.wav', 1],
  won:   ['coin-double.wav', 0.6],
};
const sfx = {};
for (const [name, [file]] of Object.entries(SOUNDS)) sfx[name] = new Audio(SND_DIR + file);
let muted = false;

function playSound(name) {
  if (muted) return;
  const s = sfx[name].cloneNode();   // 연달아 울려도 겹쳐서 재생
  s.preservesPitch = false;          // 빠르기를 바꾸면 높낮이도 바뀌게
  s.playbackRate = SOUNDS[name][1];
  s.volume = 0.7;
  s.play().catch(() => {});
}

// 브라우저는 키를 한 번 누른 뒤에야 소리를 허락한다
function startMusic(fromStart) {
  if (fromStart) bgm.currentTime = 0;
  bgm.play().catch(() => {});
}

// ===== 2. 게임 기본 값 (숫자를 바꾸면 게임이 달라져요) =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const SC = 3;                 // 픽셀 아트 확대 배율
const TILE = 16 * SC;         // 타일 한 칸
const GY = H - 2 * TILE;      // 땅 윗면 y
const WORLD_W = 80 * TILE;    // 맵 길이
const GRAVITY = 1800, JUMP_V = -700, SPEED = 260;
const ORANGE_COUNT = 10;      // 오렌지 개수
const MAX_HP = 3;             // 목숨(하트) 개수
const ENEMY_SPEED = 60;       // 괴물 빠르기
const SAFE_TIME = 1.5;        // 다친 뒤 다시 안 다치는 시간(초)
const END_WAIT = 0.8;         // 끝 화면이 뜬 뒤 이만큼 지나야 다시 시작할 수 있다

// 괴물이 오가는 구간 [왼쪽 끝, 오른쪽 끝]
const ENEMY_ZONES = [[550, 950], [1500, 2100], [2600, 3200], [3300, 3750]];

// 공중에 떠 있는 흙 블록 (c: 왼쪽 칸 번호, y: 높이, n: 칸 수)
const LV1 = GY - 96, LV2 = GY - 192;
const PLATFORMS = [
  { c: 8,  y: LV1, n: 4 }, { c: 15, y: LV2, n: 3 }, { c: 22, y: LV1, n: 5 },
  { c: 31, y: LV1, n: 3 }, { c: 35, y: LV2, n: 4 }, { c: 44, y: LV1, n: 4 },
  { c: 50, y: LV2, n: 3 }, { c: 56, y: LV1, n: 5 }, { c: 64, y: LV2, n: 4 },
  { c: 70, y: LV1, n: 3 },
].map(p => ({ x: p.c * TILE, y: p.y, w: p.n * TILE }));

let dino, oranges, enemies, state = 'loading', collected = 0, camX = 0, clock = 0, playTime = 0, endWait = 0;

// 오렌지는 흙 블록 위에만. 블록마다 돌아가며 놓고, 자리는 시작할 때마다 바뀐다.
function scatterOranges() {
  const order = PLATFORMS.map(p => ({ p, r: Math.random() })).sort((a, b) => a.r - b.r).map(o => o.p);
  const list = [];
  order.forEach((p, i) => {
    const n = Math.floor(ORANGE_COUNT / order.length) + (i < ORANGE_COUNT % order.length ? 1 : 0);
    for (let j = 0; j < n; j++) list.push({ x: p.x + p.w / n * j + 25 + Math.random() * (p.w / n - 50), y: p.y - 34 });
  });
  return list;
}

function resetGame() {
  // x, y 는 몸의 왼쪽 위
  dino = { x: 100, y: GY - 60, w: 30, h: 60, vx: 0, vy: 0, face: 1, onGround: true, hp: MAX_HP, safe: 0 };
  oranges = scatterOranges();
  enemies = ENEMY_ZONES.map(([min, max]) => ({
    x: min + Math.random() * (max - min - 30), y: GY - 54, w: 30, h: 54, min, max, dir: Math.random() < 0.5 ? -1 : 1, dead: 0,
  }));
  collected = 0; playTime = 0; camX = 0;
  particles = []; hurtTime = 0;
  state = 'play';
}

// ===== 3. 입력 =====
const keys = { ArrowLeft: false, ArrowRight: false, ArrowUp: false, Space: false };
const RESTART_KEYS = ['KeyR', 'Enter', 'Space'];
addEventListener('keydown', e => {
  if (e.code in keys || e.code === 'ArrowDown') e.preventDefault();
  if (e.repeat || state === 'loading') return;
  if (e.code === 'KeyM') { muted = !muted; bgm.muted = muted; }
  if (state !== 'play') {
    if (endWait <= 0 && RESTART_KEYS.includes(e.code)) { resetGame(); startMusic(true); }
    return;
  }
  if (e.code === 'KeyR') { resetGame(); startMusic(true); return; }
  if (bgm.paused) startMusic(false);
  if (e.code in keys) keys[e.code] = true;
  if ((e.code === 'Space' || e.code === 'ArrowUp') && dino.onGround) { dino.vy = JUMP_V; dino.onGround = false; playSound('jump'); }
});
addEventListener('keyup', e => { if (e.code in keys) keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });   // 창을 벗어나면 멈춘다

// ===== 4. 업데이트 =====
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

function finish(result) {
  state = result; endWait = END_WAIT;
  bgm.pause();
  playSound(result);
  for (const k in keys) keys[k] = false;
}

function update(dt) {
  const d = dino;
  playTime += dt;
  d.safe = Math.max(0, d.safe - dt);
  const dir = keys.ArrowRight - keys.ArrowLeft;
  if (d.safe < SAFE_TIME - 0.35) d.vx = dir * SPEED;   // 다친 직후에는 잠깐 밀려난다
  if (dir) d.face = dir;

  const prevBottom = d.y + d.h;
  d.vy += GRAVITY * dt;
  d.x = clamp(d.x + d.vx * dt, 0, WORLD_W - d.w);
  d.y += d.vy * dt;

  d.onGround = false;
  if (d.y + d.h >= GY) { d.y = GY - d.h; d.vy = 0; d.onGround = true; }
  if (d.vy >= 0) {
    for (const p of PLATFORMS) {       // 흙 블록은 아래에서는 통과하고 위에서만 올라선다
      if (d.x + d.w > p.x && d.x < p.x + p.w && prevBottom <= p.y + 1 && d.y + d.h >= p.y) {
        d.y = p.y - d.h; d.vy = 0; d.onGround = true;
      }
    }
  }

  oranges = oranges.filter(o => {
    const eaten = Math.hypot(o.x - (d.x + d.w / 2), o.y - (d.y + d.h / 2)) < 36;
    if (eaten) { collected++; playSound('coin'); burst(o.x, o.y, ['#ff9a2e', '#ffc94d', '#fff0a8', '#5da83f'], 14, 150); }
    return !eaten;
  });

  for (const e of enemies) {
    if (e.dead) { e.dead -= dt; continue; }
    e.x += e.dir * ENEMY_SPEED * dt;
    if (e.x < e.min) { e.x = e.min; e.dir = 1; }
    if (e.x + e.w > e.max) { e.x = e.max - e.w; e.dir = -1; }
    if (!overlap(d, e)) continue;
    if (d.vy > 0 && prevBottom <= e.y + 20) {         // 위에서 밟기
      e.dead = 0.4; d.vy = -450; playSound('stomp');
      burst(e.x + e.w / 2, e.y, ['#ffffff', '#d9f0c0'], 10, 140);
    } else if (d.safe === 0) {                        // 부딪힘: 하트 1개를 잃고 튕겨 난다
      d.hp--; d.safe = SAFE_TIME; d.vy = -350; d.vx = (d.x < e.x ? -1 : 1) * SPEED;
      hurtTime = 0.4; playSound('hurt');
      burst(d.x + d.w / 2, d.y + d.h / 2, ['#f0445a', '#ffb0b8', '#ffffff'], 12, 170);
      if (d.hp === 0) { finish('lost'); break; }
    }
  }
  enemies = enemies.filter(e => e.dead >= 0);

  camX = clamp(d.x + d.w / 2 - W / 2, 0, WORLD_W - W);
  if (state === 'play' && collected === ORANGE_COUNT) finish('won');
}

// ===== 5. 효과 (먼지, 오렌지 조각, 화면 흔들림) =====
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;   // 움직임 줄이기를 켠 사람에게는 안 흔든다
let particles = [], hurtTime = 0, dustTime = 0;

function burst(x, y, colors, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
    particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 40, life: 0.5, size: Math.random() < 0.5 ? 3 : 6,
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
}

function updateEffects(dt) {
  hurtTime = Math.max(0, hurtTime - dt);
  dustTime -= dt;
  if (state === 'play' && dino.onGround && dino.vx !== 0 && dustTime <= 0) {
    dustTime = 0.12;
    particles.push({ x: dino.x + dino.w / 2 - dino.face * 14, y: dino.y + dino.h - 4, vx: -dino.face * 20, vy: -25, life: 0.35, size: 6, color: '#efe3bd' });
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
}

// ===== 6. 배경 (하늘, 구름, 언덕, 꽃) =====
function disc(x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

// gap 마다 하나씩, 카메라보다 느리게 흘러간다
function repeat(speed, gap, paint) {
  const off = camX * speed, first = Math.floor(off / gap) - 1;
  for (let i = first; i <= first + Math.ceil(W / gap) + 2; i++) paint(i * gap - off, ((i % 3) + 3) % 3);
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, GY);
  sky.addColorStop(0, '#8fd3f4'); sky.addColorStop(1, '#e6f8d8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  repeat(0.15, 330, (x, k) => {                        // 구름
    const y = 96 + k * 34;
    disc(x, y, 24, '#fff'); disc(x + 28, y - 12, 30, '#fff'); disc(x + 60, y, 22, '#fff');
  });
  repeat(0.3, 420, (x, k) => disc(x, GY + 90, 230 + k * 20, '#a9d98a'));   // 먼 언덕
  repeat(0.55, 300, (x, k) => disc(x, GY + 110, 170 + k * 14, '#86c46a'));  // 가까운 언덕
  repeat(1, 130, (x, k) => {                           // 땅 위의 꽃
    const petal = ['#ffffff', '#ffb3cf', '#fff2a1'][k];
    ctx.fillStyle = '#3c7d43'; ctx.fillRect(x, GY - 14, 3, 14);
    ctx.fillStyle = petal; ctx.fillRect(x - 6, GY - 20, 15, 6); ctx.fillRect(x - 3, GY - 23, 9, 12);
    ctx.fillStyle = '#f0a02c'; ctx.fillRect(x - 1, GY - 19, 5, 5);
  });
}

function drawButterflies() {
  ['#ffffff', '#ffd1e1', '#fff3a8'].forEach((color, i) => {
    const t = clock * 0.35 + i * 2.1;
    const x = Math.round(W / 2 + Math.sin(t * 1.3 + i) * (W * 0.42)), y = Math.round(H / 2 - 60 + Math.sin(t * 1.9) * 130);
    const wing = Math.floor(clock * 9 + i) % 2 ? 6 : 3;   // 날갯짓
    ctx.fillStyle = color; ctx.fillRect(x - wing, y - 3, wing, 6); ctx.fillRect(x + 3, y - 3, wing, 6);
    ctx.fillStyle = '#4b3a3a'; ctx.fillRect(x, y - 3, 3, 9);
  });
}

// ===== 7. 그리기 =====
// 타일셋에서 쓰는 두 칸: 풀 윗면(112,0), 흙(112,16)
function drawTile(sy, x, y) { ctx.drawImage(TILES.img, 112, sy, 16, 16, Math.round(x), Math.round(y), TILE, TILE); }

// cx: 가운데, bottom: 발끝
function drawAnim(a, cx, bottom, scale, flip) {
  const f = Math.floor(clock * a.fps) % a.frames;
  const w = a.fw * scale, h = a.fh * scale;
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(bottom));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(a.img, f * a.fw, 0, a.fw, a.fh, -w / 2, -h, w, h);
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.fillStyle = '#3b2230'; ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 13); ctx.fill();
  ctx.fillStyle = '#fff4d6'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
}

const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
function drawHeart(x, y, color, shine) {
  const s = 4;
  const cells = (dx, dy, fill) => {
    ctx.fillStyle = fill;
    HEART.forEach((row, r) => [...row].forEach((v, i) => { if (v === '1') ctx.fillRect(x + i * s + dx, y + r * s + dy, s, s); }));
  };
  for (const [dx, dy] of [[-s, 0], [s, 0], [0, -s], [0, s]]) cells(dx, dy, '#3b2230');   // 테두리
  cells(0, 0, color);
  if (shine) { ctx.fillStyle = '#ffd3d8'; ctx.fillRect(x + s, y + s, s, s); }
}

function drawStatus() {
  panel(14, 14, 190, 44);                               // 점수
  ctx.fillStyle = '#3b2230'; ctx.textAlign = 'left'; ctx.font = 'bold 22px "Malgun Gothic", sans-serif';
  ctx.fillText('오렌지 ' + collected + ' / ' + ORANGE_COUNT, 30, 44);
  if (muted) { ctx.fillStyle = '#3b2230'; ctx.fillText('🔇', 220, 44); }
  const w = MAX_HP * 40 + 16, x = W - w - 14;           // 하트
  panel(x, 14, w, 44);
  for (let i = 0; i < MAX_HP; i++) {
    const full = i < dino.hp;
    drawHeart(x + 14 + i * 40, 25, full ? '#f0445a' : '#c9b8a4', full);
  }
}

function drawEndScreen() {
  const won = state === 'won';
  ctx.fillStyle = 'rgba(30,20,35,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 250, H / 2 - 130, 500, 260);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#2f6b4a' : '#c8364a'; ctx.font = 'bold 48px "Malgun Gothic", sans-serif';
  ctx.fillText(won ? '모두 먹었어요!' : '게임 오버', W / 2, H / 2 - 56);
  ctx.fillStyle = '#3b2230'; ctx.font = 'bold 28px "Malgun Gothic", sans-serif';
  ctx.fillText('점수: 오렌지 ' + collected + ' / ' + ORANGE_COUNT, W / 2, H / 2 + 6);
  ctx.font = '20px "Malgun Gothic", sans-serif';
  ctx.fillText((won ? '걸린 시간 ' : '버틴 시간 ') + playTime.toFixed(1) + '초', W / 2, H / 2 + 46);
  if (endWait <= 0) ctx.fillText('R · Enter · 스페이스를 누르면 다시 시작', W / 2, H / 2 + 98);
}

function draw() {
  drawBackground();
  ctx.save();
  if (hurtTime > 0 && !calmMotion) ctx.translate(Math.round(Math.sin(clock * 70) * hurtTime * 16), 0);   // 다치면 흔들린다
  ctx.translate(-Math.round(camX), 0);

  for (const p of PLATFORMS) for (let x = p.x; x < p.x + p.w; x += TILE) drawTile(0, x, p.y);
  for (let x = Math.floor(camX / TILE - 1) * TILE; x < camX + W + TILE; x += TILE) {
    drawTile(0, x, GY); drawTile(16, x, GY + TILE);
  }
  for (const o of oranges) drawAnim(ANIMS.orange, o.x, o.y + 16 - Math.sin(clock * 3 + o.x) * 3, 2);
  for (const e of enemies) drawAnim(e.dead ? ANIMS.daikonHit : ANIMS.daikonWalk, e.x + e.w / 2, e.y + e.h, SC, e.dir > 0);

  // 공룡은 괴물보다 나중에 그려서 부딪혀도 가려지지 않게 한다. 다친 뒤에는 깜빡인다.
  const d = dino;
  if (state !== 'play' || d.safe === 0 || Math.floor(clock * 12) % 2 === 0) {
    const a = d.safe > SAFE_TIME - 0.4 ? ANIMS.dinoHit : (d.onGround && d.vx !== 0 && state === 'play' ? ANIMS.dinoRun : ANIMS.dinoIdle);
    drawAnim(a, d.x + d.w / 2, d.y + d.h, SC, d.face < 0);
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, p.life * 4);
    ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawButterflies();
  if (hurtTime > 0) { ctx.fillStyle = `rgba(230,50,60,${hurtTime * 0.6})`; ctx.fillRect(0, 0, W, H); }
  drawStatus();
  if (state !== 'play') drawEndScreen();
}

// ===== 8. 반복 =====
let last = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.033);
  last = now;
  clock += dt;
  if (state === 'play') update(dt);
  else endWait = Math.max(0, endWait - dt);
  updateEffects(dt);
  draw();
  requestAnimationFrame(frame);
}

ctx.imageSmoothingEnabled = false;   // 픽셀 아트가 흐려지지 않게 (nearest)
Promise.all([...Object.values(ANIMS), TILES].map(loadImage)).then(() => {
  resetGame();
  requestAnimationFrame(frame);
}).catch(err => {
  ctx.fillStyle = '#222'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.font = '22px sans-serif'; ctx.fillText(err.message, 30, 60);
});
