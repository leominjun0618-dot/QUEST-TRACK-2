'use strict';
// 내 게임: 공룡의 오렌지 먹기
// 지금은 1단계(뼈대): 방향키로 움직이고 오렌지를 먹는다.
// 다음 단계: 2 방해(괴물) · 3 점수와 끝 화면 · 4 소리

// ===== 1. 에셋 불러오기 =====
const IMG_DIR = 'assets/images/';

// fw, fh: 프레임 크기 / frames: 프레임 수 / fps: 1초에 넘기는 프레임 수
const ANIMS = {
  dinoIdle:   { file: 'lizard-warrior-male_idle.png', fw: 16, fh: 22, frames: 4,  fps: 10, loop: true },
  dinoRun:    { file: 'lizard-warrior-male_run.png',  fw: 16, fh: 22, frames: 4,  fps: 14, loop: true },
  orange:     { file: 'orange_spin.png',              fw: 20, fh: 16, frames: 17, fps: 12, loop: true },
  // 무 괴물: 불러오기만 해 두고, 화면에는 2단계에서 나온다
  daikonWalk: { file: 'daikon_walk.png',              fw: 12, fh: 20, frames: 2,  fps: 4,  loop: true },
  daikonHit:  { file: 'daikon_hit.png',               fw: 12, fh: 20, frames: 1,  fps: 12, loop: false },
};

function loadImage(anim) {
  return new Promise((resolve, reject) => {
    anim.img = new Image();
    anim.img.onload = resolve;
    anim.img.onerror = () => reject(new Error(anim.file + ' 그림을 불러오지 못했어요'));
    anim.img.src = IMG_DIR + anim.file;
  });
}

// ===== 2. 게임 기본 값 (숫자를 바꾸면 게임이 달라져요) =====
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const DINO_SCALE = 3, ORANGE_SCALE = 2;
const SPEED = 260;            // 공룡 빠르기 (1초에 움직이는 픽셀)
const ORANGE_COUNT = 10;      // 오렌지 개수
const EAT_DISTANCE = 40;      // 이만큼 가까우면 먹는다

let dino, oranges, clock = 0;

function resetGame() {
  // x, y 는 그림의 한가운데
  dino = { x: W / 2, y: H / 2, w: 16 * DINO_SCALE, h: 22 * DINO_SCALE, face: 1, moving: false };
  oranges = [];
  while (oranges.length < ORANGE_COUNT) {
    const o = { x: 40 + Math.random() * (W - 80), y: 40 + Math.random() * (H - 80) };
    const nearDino = Math.hypot(o.x - dino.x, o.y - dino.y) < 120;
    const nearOther = oranges.some(b => Math.hypot(o.x - b.x, o.y - b.y) < 70);
    if (!nearDino && !nearOther) oranges.push(o);
  }
}

// ===== 3. 입력 =====
const keys = { ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false };
addEventListener('keydown', e => {
  if (e.code in keys) { keys[e.code] = true; e.preventDefault(); }
});
addEventListener('keyup', e => { if (e.code in keys) keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });   // 창을 벗어나면 멈춘다

// ===== 4. 업데이트 =====
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function update(dt) {
  const dx = keys.ArrowRight - keys.ArrowLeft;
  const dy = keys.ArrowDown - keys.ArrowUp;
  dino.moving = dx !== 0 || dy !== 0;
  if (dx) dino.face = dx;
  if (dino.moving) {
    const len = Math.hypot(dx, dy);   // 대각선으로 갈 때 더 빨라지지 않게
    dino.x = clamp(dino.x + dx / len * SPEED * dt, dino.w / 2, W - dino.w / 2);
    dino.y = clamp(dino.y + dy / len * SPEED * dt, dino.h / 2, H - dino.h / 2);
  }
  oranges = oranges.filter(o => Math.hypot(o.x - dino.x, o.y - dino.y) >= EAT_DISTANCE);
}

// ===== 5. 그리기 =====
function drawAnim(a, x, y, scale, flip) {
  const n = Math.floor(clock * a.fps);
  const f = a.loop ? n % a.frames : Math.min(n, a.frames - 1);
  const w = a.fw * scale, h = a.fh * scale;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(a.img, f * a.fw, 0, a.fw, a.fh, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawField() {
  const size = 60;
  for (let y = 0; y < H; y += size) {
    for (let x = 0; x < W; x += size) {
      ctx.fillStyle = (x + y) / size % 2 ? '#6fae5c' : '#78b865';
      ctx.fillRect(x, y, size, size);
    }
  }
}

function draw() {
  drawField();
  for (const o of oranges) drawAnim(ANIMS.orange, o.x, o.y, ORANGE_SCALE);
  drawAnim(dino.moving ? ANIMS.dinoRun : ANIMS.dinoIdle, dino.x, dino.y, DINO_SCALE, dino.face < 0);
}

// ===== 6. 반복 =====
let last = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.033);
  last = now;
  clock += dt;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

ctx.imageSmoothingEnabled = false;   // 픽셀 아트가 흐려지지 않게 (nearest)
Promise.all(Object.values(ANIMS).map(loadImage)).then(() => {
  resetGame();
  requestAnimationFrame(frame);
}).catch(err => {
  ctx.fillStyle = '#222'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.font = '22px sans-serif'; ctx.fillText(err.message, 30, 60);
});
