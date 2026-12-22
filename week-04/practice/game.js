'use strict';

// ===== 1. 에셋 불러오기 (그림은 Image, 소리는 Audio) =====
const IMG_DIR = 'assets/images/';
const SND_DIR = 'assets/sounds/';

function loadImage(name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(name + ' 을(를) 불러오지 못했어요'));
    img.src = IMG_DIR + name;
  });
}

// drop.json 의 anims 정보: 프레임 크기(fw, fh), 프레임 수, fps, 반복 여부
const ANIM_INFO = {
  lizardIdle: { file: 'lizard-warrior-male_idle.png', fw: 16, fh: 22, frames: 4, fps: 10, loop: true },
  lizardRun:  { file: 'lizard-warrior-male_run.png',  fw: 16, fh: 22, frames: 4, fps: 14, loop: true },
  lizardHit:  { file: 'lizard-warrior-male_hit.png',  fw: 16, fh: 22, frames: 1, fps: 12, loop: false },
  daikonWalk: { file: 'daikon_walk.png',              fw: 12, fh: 20, frames: 2, fps: 4,  loop: true },
  daikonHit:  { file: 'daikon_hit.png',               fw: 12, fh: 20, frames: 1, fps: 12, loop: false },
  orangeSpin: { file: 'orange_spin.png',              fw: 20, fh: 16, frames: 17, fps: 12, loop: true },
};
const IMAGE_FILES = {
  tiles: 'terrain-tileset.png',
  sky: 'mist-ghost-hills_layer-1-sky.png',
  ghosts: 'mist-ghost-hills_layer-2-ghosts.png',
  ground: 'mist-ghost-hills_layer-3-ground.png',
};
// 배경 레이어: 뒤 레이어일수록 천천히 (drop.json 의 speed)
const BG_LAYERS = [['sky', 0.2], ['ghosts', 0.5], ['ground', 1]];

const sounds = {
  jump: new Audio(SND_DIR + 'falling.wav'),
  coin: new Audio(SND_DIR + 'coin-double.wav'),
  bgm: new Audio(SND_DIR + 'stage-1.ogg'),
};
sounds.bgm.loop = true;      // 끝나면 처음부터 다시
sounds.bgm.volume = 0.4;
let muted = false;

function playSfx(name) {
  if (muted) return;
  const s = sounds[name].cloneNode();   // 연달아 울려도 겹쳐서 재생
  s.volume = 0.7;
  s.play().catch(() => {});
}

const images = {};
const anims = {};
function loadAll() {
  const jobs = [];
  for (const [key, file] of Object.entries(IMAGE_FILES)) {
    jobs.push(loadImage(file).then(img => { images[key] = img; }));
  }
  for (const [key, info] of Object.entries(ANIM_INFO)) {
    jobs.push(loadImage(info.file).then(img => { anims[key] = Object.assign({ img }, info); }));
  }
  return Promise.all(jobs);
}

// ===== 2. 게임 기본 값 =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960, H = 540;
const SC = 3;                 // 픽셀 아트 확대 배율
const TILE = 16 * SC;         // 타일 한 칸 = 48px
const GY = H - 2 * TILE;      // 땅 윗면 y
const WORLD_W = 80 * TILE;
const GRAVITY = 1800, JUMP_V = -700, MOVE_V = 260;
const MAX_HP = 3;             // 하트 개수 (괴물에 닿으면 1개씩 줄어요)
const RESTART_DELAY = 2;      // 게임 오버 뒤 저절로 다시 시작할 때까지 걸리는 시간(초)
let restartIn = 0;

// 타일셋에서 쓰는 두 칸: 풀 윗면(112,0), 흙(112,16)
const TILE_GRASS = [112, 0], TILE_DIRT = [112, 16];

const LV1 = GY - 96, LV2 = GY - 192;
const PLATFORMS = [
  { c: 8,  y: LV1, n: 4 }, { c: 15, y: LV2, n: 3 }, { c: 22, y: LV1, n: 5 },
  { c: 31, y: LV1, n: 3 }, { c: 35, y: LV2, n: 4 }, { c: 44, y: LV1, n: 4 },
  { c: 50, y: LV2, n: 3 }, { c: 56, y: LV1, n: 5 }, { c: 64, y: LV2, n: 4 },
  { c: 70, y: LV1, n: 3 },
].map(p => ({ x: p.c * TILE, y: p.y, w: p.n * TILE }));

let player, berries, enemies, collected, startTime, endTime, state = 'loading', camX = 0, clock = 0, hint = '';

// 오렌지(딸기)를 월드 곳곳에 무작위로 뿌린다. 시작할 때마다 위치가 바뀐다.
// 점프로 닿을 수 있는 높이만 쓴다: 땅 위, 땅에서 점프 높이, 발판 위(발판 위쪽에 있을 때)
function scatterBerries(count) {
  const list = [];
  let tries = 0;
  while (list.length < count && tries++ < 1000) {
    const x = 220 + Math.random() * (WORLD_W - 300);
    const plat = PLATFORMS.find(p => x > p.x + 10 && x < p.x + p.w - 10);
    const heights = [GY - 34, GY - 34, GY - 110];          // 땅 위(두 배로 자주), 점프 높이
    if (plat) heights.push(plat.y - 34, plat.y - 34);      // 발판 위
    const y = heights[Math.floor(Math.random() * heights.length)];
    // 발판 속에 파묻히지 않게, 다른 오렌지와 너무 붙지 않게
    if (PLATFORMS.some(p => x > p.x - 12 && x < p.x + p.w + 12 && y > p.y - 12 && y < p.y + 24)) continue;
    if (list.some(b => Math.hypot(b.x - x, b.y - y) < 90)) continue;
    list.push({ x, y, got: false });
  }
  return list;
}

function resetGame() {
  player = { x: 100, y: GY - 60, w: 30, h: 60, vx: 0, vy: 0, face: 1, onGround: false, hurt: 0, hp: MAX_HP };
  berries = scatterBerries(15);
  enemies = [[600, 450, 900], [1800, 1500, 2100], [2900, 2600, 3200], [3500, 3300, 3700]]
    .map(([x, a, b]) => ({ x, y: GY - 54, w: 30, h: 54, min: a, max: b, dir: 1, dead: 0 }));
  collected = 0;
  startTime = performance.now();
  endTime = 0;
}

// ===== 3. 입력 =====
const keys = {};
addEventListener('keydown', e => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (state === 'ready') { startGame(); return; }
  if (e.code === 'KeyR' && state !== 'loading') { resetGame(); state = 'play'; }
  if (e.code === 'KeyM') {
    muted = !muted;
    sounds.bgm.muted = muted;
  }
  if (state === 'play' && e.code === 'Space' && player.onGround) {
    player.vy = JUMP_V; player.onGround = false; playSfx('jump');
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('click', () => { if (state === 'ready') startGame(); });

function startGame() {
  resetGame();
  state = 'play';
  sounds.bgm.currentTime = 0;
  sounds.bgm.play().catch(() => {});   // 브라우저는 키/클릭 뒤에만 소리를 허락해요
}

// ===== 4. 업데이트 =====
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

function update(dt) {
  const p = player;
  p.hurt = Math.max(0, p.hurt - dt);
  const dir = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
  if (p.hurt < 0.35) p.vx = dir * MOVE_V;   // 맞은 직후엔 잠깐 밀려남
  if (dir) p.face = dir;

  const prevBottom = p.y + p.h;
  p.vy += GRAVITY * dt;
  p.x = Math.max(0, Math.min(WORLD_W - p.w, p.x + p.vx * dt));
  p.y += p.vy * dt;

  p.onGround = false;
  if (p.y + p.h >= GY) { p.y = GY - p.h; p.vy = 0; p.onGround = true; }
  if (p.vy >= 0) {
    for (const pl of PLATFORMS) {
      const bottom = p.y + p.h;
      if (p.x + p.w > pl.x && p.x < pl.x + pl.w && prevBottom <= pl.y + 1 && bottom >= pl.y) {
        p.y = pl.y - p.h; p.vy = 0; p.onGround = true;
      }
    }
  }

  for (const b of berries) {
    if (!b.got && Math.hypot(b.x - (p.x + p.w / 2), b.y - (p.y + p.h / 2)) < 32) {
      b.got = true; collected++; playSfx('coin');
    }
  }

  for (const e of enemies) {
    if (e.dead) { e.dead -= dt; continue; }
    e.x += e.dir * 50 * dt;
    if (e.x < e.min) { e.x = e.min; e.dir = 1; }
    if (e.x + e.w > e.max) { e.x = e.max - e.w; e.dir = -1; }
    if (overlap(p, e)) {
      if (p.vy > 0 && prevBottom <= e.y + 20) {   // 위에서 밟기
        e.dead = 0.4; p.vy = -450;
      } else if (p.hurt <= 0) {                    // 부딪힘: 하트 1개 잃고 튕겨남 (1.2초 동안은 다시 안 다침)
        p.hurt = 1.2; p.vy = -350; p.vx = (p.x < e.x ? -1 : 1) * 260;
        p.hp--;
        if (p.hp <= 0) { state = 'lost'; restartIn = RESTART_DELAY; return; }
      }
    }
  }
  enemies = enemies.filter(e => e.dead >= 0);

  camX = Math.max(0, Math.min(WORLD_W - W, p.x + p.w / 2 - W / 2));
  if (collected === berries.length) { state = 'won'; endTime = performance.now(); }
}

// ===== 5. 그리기 =====
function drawAnim(a, t, x, y, flip, scale = SC) {
  let f = Math.floor(t * a.fps);
  f = a.loop ? f % a.frames : Math.min(f, a.frames - 1);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) { ctx.translate(a.fw * scale, 0); ctx.scale(-1, 1); }
  ctx.drawImage(a.img, f * a.fw, 0, a.fw, a.fh, 0, 0, a.fw * scale, a.fh * scale);
  ctx.restore();
}

function drawBackground() {
  ctx.imageSmoothingEnabled = true;   // 배경은 그림체라 부드럽게
  const dw = images.sky.width * H / images.sky.height;
  for (const [key, speed] of BG_LAYERS) {
    const off = (camX * speed * 0.5) % dw;
    for (let x = -off; x < W; x += dw) ctx.drawImage(images[key], Math.floor(x), 0, Math.ceil(dw) + 1, H);
  }
  ctx.imageSmoothingEnabled = false;  // 픽셀 아트는 최근접(nearest)
}

function drawTile(t, x, y) {
  ctx.drawImage(images.tiles, t[0], t[1], 16, 16, Math.round(x), Math.round(y), TILE, TILE);
}

function drawBerry(b, time) {
  const a = anims.orangeSpin, s = 2;   // 오렌지는 2배 확대
  const x = b.x - camX - a.fw * s / 2, y = b.y - a.fh * s / 2 + Math.sin(time * 4 + b.x) * 4;
  drawAnim(a, time + b.x * 0.01, x, y, false, s);   // 오렌지마다 회전 타이밍을 살짝 다르게
}

function draw(time) {
  drawBackground();

  for (const pl of PLATFORMS) {
    for (let x = pl.x; x < pl.x + pl.w; x += TILE) drawTile(TILE_GRASS, x - camX, pl.y);
  }
  for (let x = Math.floor(camX / TILE) * TILE; x < camX + W + TILE; x += TILE) {
    drawTile(TILE_GRASS, x - camX, GY);
    drawTile(TILE_DIRT, x - camX, GY + TILE);
  }

  for (const b of berries) if (!b.got) drawBerry(b, time);

  for (const e of enemies) {
    const a = e.dead ? anims.daikonHit : anims.daikonWalk;
    drawAnim(a, time, e.x - camX - 3, e.y - 6, e.dir > 0);
  }

  const p = player;
  if (state === 'lost' || p.hurt <= 0 || Math.floor(time * 20) % 2 === 0) {
    const a = p.hurt > 0.8 ? anims.lizardHit : (Math.abs(p.vx) > 1 && p.onGround ? anims.lizardRun : anims.lizardIdle);
    drawAnim(a, time, p.x - camX + p.w / 2 - 8 * SC, p.y + p.h - 22 * SC, p.face < 0);
  }

  // 화면 위쪽 안내
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(10, 10, 230, 40);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 22px "Malgun Gothic", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('오렌지 ' + collected + ' / ' + berries.length, 22, 38);
  if (muted) ctx.fillText('🔇', 250, 38);
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(W - 130, 10, 120, 40);
  ctx.font = 'bold 30px "Malgun Gothic", sans-serif'; ctx.textAlign = 'center';
  for (let i = 0; i < MAX_HP; i++) {
    ctx.fillStyle = i < p.hp ? '#ff4d5e' : '#222';   // 남은 하트는 빨강, 잃은 하트는 검정
    ctx.fillText('♥', W - 106 + i * 36, 41);
  }

  if (state === 'ready') banner('오렌지 모으기', '아무 키나 누르면 시작');
  if (state === 'lost') banner('게임 오버', '오렌지 ' + collected + '개 · ' + Math.max(1, Math.ceil(restartIn)) + '초 뒤 다시 시작');
  if (state === 'won') banner('모두 모았어요!', ((endTime - startTime) / 1000).toFixed(1) + '초 · R 키로 다시');
}

function banner(big, small) {
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, H / 2 - 70, W, 140);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = 'bold 44px "Malgun Gothic", sans-serif'; ctx.fillText(big, W / 2, H / 2 - 8);
  ctx.font = '22px "Malgun Gothic", sans-serif'; ctx.fillText(small, W / 2, H / 2 + 36);
}

// ===== 6. 반복 =====
let last = 0;
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now; clock += dt;
  if (state === 'play') update(dt);
  else if (state === 'lost') {          // 하트를 다 잃으면 잠깐 보여 주고 처음부터 다시
    restartIn -= dt;
    if (restartIn <= 0) { resetGame(); camX = 0; state = 'play'; }
  }
  draw(clock);
  requestAnimationFrame(frame);
}

ctx.imageSmoothingEnabled = false;
loadAll().then(() => {
  resetGame();
  state = 'ready';
  requestAnimationFrame(t => { last = t; frame(t); });
}).catch(err => {
  ctx.fillStyle = '#222'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.font = '22px sans-serif'; ctx.fillText(err.message, 30, 60);
});
