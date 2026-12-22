'use strict';
// 내 게임: 공룡의 오렌지 먹기
// 1단계 뼈대: 방향키로 움직이고 오렌지를 먹는다.
// 2단계 방해: 무 괴물이 돌아다니고, 닿으면 하트가 줄어든다.
// 다음 단계: 3 점수와 끝 화면 · 4 소리

// ===== 1. 에셋 불러오기 =====
const IMG_DIR = 'assets/images/';

// fw, fh: 프레임 크기 / frames: 프레임 수 / fps: 1초에 넘기는 프레임 수
const ANIMS = {
  dinoIdle:   { file: 'lizard-warrior-male_idle.png', fw: 16, fh: 22, frames: 4,  fps: 10, loop: true },
  dinoRun:    { file: 'lizard-warrior-male_run.png',  fw: 16, fh: 22, frames: 4,  fps: 14, loop: true },
  orange:     { file: 'orange_spin.png',              fw: 20, fh: 16, frames: 17, fps: 12, loop: true },
  // 무 괴물: 걷는 모습, 공룡과 부딪힌 모습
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
const DINO_SCALE = 3, ORANGE_SCALE = 2, ENEMY_SCALE = 3;
const SPEED = 260;            // 공룡 빠르기 (1초에 움직이는 픽셀)
const ORANGE_COUNT = 10;      // 오렌지 개수
const EAT_DISTANCE = 40;      // 이만큼 가까우면 먹는다
const MAX_HP = 3;             // 목숨(하트) 개수
const ENEMY_COUNT = 4;        // 괴물 개수
const ENEMY_SPEED = 110;      // 괴물 빠르기
const SAFE_TIME = 1.5;        // 다친 뒤 다시 안 다치는 시간(초)

let dino, oranges, enemies, clock = 0;

function resetGame() {
  // x, y 는 그림의 한가운데
  dino = { x: W / 2, y: H / 2, w: 16 * DINO_SCALE, h: 22 * DINO_SCALE, face: 1, moving: false, hp: MAX_HP, safe: 0 };
  oranges = [];
  while (oranges.length < ORANGE_COUNT) {
    const o = { x: 40 + Math.random() * (W - 80), y: 40 + Math.random() * (H - 80) };
    const nearDino = Math.hypot(o.x - dino.x, o.y - dino.y) < 120;
    const nearOther = oranges.some(b => Math.hypot(o.x - b.x, o.y - b.y) < 70);
    const underHearts = o.x > W - 190 && o.y < 100;     // 하트 판에 가려지는 자리
    if (!nearDino && !nearOther && !underHearts) oranges.push(o);
  }
  enemies = [];
  while (enemies.length < ENEMY_COUNT) {
    const w = 12 * ENEMY_SCALE, h = 20 * ENEMY_SCALE, angle = Math.random() * Math.PI * 2;
    const e = {
      x: w / 2 + Math.random() * (W - w), y: h / 2 + Math.random() * (H - h), w, h,
      vx: Math.cos(angle) * ENEMY_SPEED, vy: Math.sin(angle) * ENEMY_SPEED, bump: 0,   // bump: 부딪혀서 멈춰 있는 시간
    };
    if (Math.hypot(e.x - dino.x, e.y - dino.y) > 220) enemies.push(e);   // 시작하자마자 다치지 않게 멀리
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
  oranges = oranges.filter(o => {
    const eaten = Math.hypot(o.x - dino.x, o.y - dino.y) < EAT_DISTANCE;
    if (eaten) burst(o.x, o.y, ['#ff9a2e', '#ffc94d', '#fff0a8', '#5da83f'], 14, 150);
    return !eaten;
  });
}

function updateEnemies(dt) {
  dino.safe = Math.max(0, dino.safe - dt);
  for (const e of enemies) {
    if (e.bump > 0) {
      e.bump -= dt;
    } else {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      // 화면 끝에 닿으면 튕겨서 돌아온다
      if (e.x < e.w / 2) e.vx = Math.abs(e.vx);
      if (e.x > W - e.w / 2) e.vx = -Math.abs(e.vx);
      if (e.y < e.h / 2) e.vy = Math.abs(e.vy);
      if (e.y > H - e.h / 2) e.vy = -Math.abs(e.vy);
    }
    // 그림 가장자리의 빈 곳은 빼고, 몸이 겹쳤을 때만 다친다
    const touching = Math.abs(e.x - dino.x) < 32 && Math.abs(e.y - dino.y) < 46;
    if (touching && dino.safe === 0) {
      dino.hp--;
      dino.safe = SAFE_TIME;
      e.bump = 0.5;
      hurtTime = 0.4;
      burst(dino.x, dino.y, ['#f0445a', '#ffb0b8', '#ffffff'], 12, 170);
      e.vx = -e.vx; e.vy = -e.vy;
      if (dino.hp === 0) { resetGame(); return; }   // 하트를 다 잃으면 처음부터 다시 (끝 화면은 3단계)
    }
  }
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
  if (dino.moving && dustTime <= 0) {
    dustTime = 0.12;
    particles.push({ x: dino.x - dino.face * 12, y: dino.y + dino.h / 2 - 4, vx: -dino.face * 20, vy: -25, life: 0.35, size: 6, color: '#efe3bd' });
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
}

// ===== 6. 풀밭 그림 (작은 캔버스에 한 번만 그려 두고 3배로 키워 쓴다) =====
const PIXEL = 3;

function makeField() {
  const field = document.createElement('canvas');
  const fw = field.width = W / PIXEL, fh = field.height = H / PIXEL;
  const c = field.getContext('2d');
  let seed = 7;                          // 숫자를 바꾸면 꽃과 풀의 자리가 달라져요
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dot = (x, y, color, w = 1, h = 1) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), w, h); };
  const disc = (x, y, r, color) => {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy + r * 0.8));
      dot(x - half, y + dy, color, half * 2 + 1);
    }
  };
  // 부드럽게 이어지는 무늬 (0~1)
  const grid = Array.from({ length: 40 * 40 }, rand);
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), s = t => t * t * (3 - 2 * t), u = s(x - ix), v = s(y - iy);
    const at = (a, b) => grid[(b % 40) * 40 + a % 40];
    return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
  };
  const pathDistance = (x, y) => Math.abs(y - (98 + 26 * Math.sin(x / 46) + 7 * Math.sin(x / 17)));

  // 풀과 구불구불한 흙길
  const GRASS = ['#86bf5a', '#93ca64', '#9fd36e', '#acdc7a'];
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const n = noise(x / 22, y / 16) * 0.75 + noise(x / 5 + 9, y / 4 + 9) * 0.25;
      const edge = pathDistance(x, y) - 11 - noise(x / 6, y / 6) * 5;
      let color = GRASS[Math.min(3, Math.floor(n * 4.6))];
      if (edge < 0) color = n > 0.55 ? '#ecd6a0' : '#e4ca90';
      else if (edge < 1.5) color = '#c9ad72';
      dot(x, y, color);
    }
  }
  // 풀잎, 조약돌, 꽃
  for (let i = 0; i < 230; i++) {
    const x = 6 + rand() * (fw - 12), y = 8 + rand() * (fh - 16);
    if (pathDistance(x, y) < 18) continue;
    dot(x, y, '#6da84a', 1, 2); dot(x + 2, y - 1, '#6da84a', 1, 3); dot(x + 4, y, '#6da84a', 1, 2);
  }
  for (let i = 0; i < 160; i++) {
    const x = 6 + rand() * (fw - 12), y = 10 + rand() * (fh - 20);
    if (pathDistance(x, y) > 8) continue;
    dot(x, y, '#b99c66', 3, 2); dot(x, y, '#f7e8c0', 2, 1);
  }
  const PETALS = ['#ffffff', '#ffb3cf', '#c9b6ff', '#fff2a1'];
  for (let i = 0; i < 26; i++) {         // 꽃은 몇 송이씩 모여서 핀다
    const cx = 16 + rand() * (fw - 32), cy = 16 + rand() * (fh - 32), petal = PETALS[i % PETALS.length];
    for (let j = 0; j < 3; j++) {
      const x = cx + rand() * 16 - 8, y = cy + rand() * 12 - 6;
      if (pathDistance(x, y) < 20) continue;
      dot(x, y + 2, '#5c9440', 1, 2);
      dot(x - 1, y, petal, 3, 1); dot(x, y - 1, petal, 1, 3); dot(x, y, '#f0a02c');
    }
  }
  // 가장자리 덤불
  const bushes = [];
  const add = (x, y) => bushes.push([Math.round(x), Math.round(y), 5 + Math.floor(rand() * 4)]);
  for (let x = 0; x <= fw; x += 9) { add(x, -1); add(x, fh); }
  for (let y = 9; y < fh; y += 9) if (pathDistance(0, y) > 22) add(-1, y);
  for (let y = 9; y < fh; y += 9) if (pathDistance(fw, y) > 22) add(fw, y);
  for (const [x, y, r] of bushes) disc(x, y + 2, r + 1, '#6fa64c');     // 그림자
  for (const [x, y, r] of bushes) disc(x, y, r + 1, '#24502f');         // 테두리
  for (const [x, y, r] of bushes) disc(x, y, r, '#3c7d43');
  for (const [x, y, r] of bushes) disc(x - 1, y - 2, r - 3, '#559a50');
  bushes.forEach(([x, y, r], i) => { if (i % 4 === 0) { dot(x - 2, y + (y < 10 ? 3 : -3), '#ff8fa8', 2, 2); } });
  return field;
}
const field = makeField();

// ===== 7. 그리기 =====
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

function drawShadow(x, y, r) {
  ctx.fillStyle = 'rgba(30,60,35,0.32)';
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
}

function drawButterflies() {
  ['#ffffff', '#ffd1e1', '#fff3a8'].forEach((color, i) => {
    const t = clock * 0.35 + i * 2.1;
    const x = Math.round(W / 2 + Math.sin(t * 1.3 + i) * (W * 0.42)), y = Math.round(H / 2 + Math.sin(t * 1.9) * (H * 0.36));
    const wing = Math.floor(clock * 9 + i) % 2 ? 6 : 3;   // 날갯짓
    ctx.fillStyle = color; ctx.fillRect(x - wing, y - 3, wing, 6); ctx.fillRect(x + 3, y - 3, wing, 6);
    ctx.fillStyle = '#4b3a3a'; ctx.fillRect(x, y - 3, 3, 9);
  });
}

function draw() {
  ctx.drawImage(field, 0, 0, W, H);
  drawHearts();   // 공룡과 괴물보다 먼저 그려서, 하트 판이 아무도 가리지 않게 한다

  ctx.save();
  if (hurtTime > 0 && !calmMotion) ctx.translate(Math.round(Math.sin(clock * 70) * hurtTime * 16), 0);   // 다치면 흔들린다

  for (const o of oranges) {
    const lift = Math.sin(clock * 3 + o.x) * 3;           // 오렌지가 둥실둥실
    drawShadow(o.x, o.y + 20, 14 - lift);
    drawAnim(ANIMS.orange, o.x, o.y - lift, ORANGE_SCALE);
  }
  // 아래쪽에 있는 것이 앞에 보이게 y 순서대로 그린다
  const blink = dino.safe > 0 && Math.floor(clock * 12) % 2 === 1;   // 다친 뒤에는 깜빡인다
  for (const a of [...enemies, dino].sort((p, q) => p.y - q.y)) {
    drawShadow(a.x, a.y + a.h / 2 - 3, a.w * 0.48);
    if (a !== dino) drawAnim(a.bump > 0 ? ANIMS.daikonHit : ANIMS.daikonWalk, a.x, a.y, ENEMY_SCALE, a.vx > 0);
    else if (!blink) drawAnim(dino.moving ? ANIMS.dinoRun : ANIMS.dinoIdle, dino.x, dino.y, DINO_SCALE, dino.face < 0);
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, p.life * 4);
    ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  ctx.globalAlpha = 1;
  drawButterflies();
  ctx.restore();

  if (hurtTime > 0) { ctx.fillStyle = `rgba(230,50,60,${hurtTime * 0.6})`; ctx.fillRect(0, 0, W, H); }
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

function drawHearts() {
  const w = MAX_HP * 40 + 16, x = W - w - 14, y = 14;
  ctx.fillStyle = '#3b2230'; ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, 50, 13); ctx.fill();
  ctx.fillStyle = '#fff4d6'; ctx.beginPath(); ctx.roundRect(x, y, w, 44, 10); ctx.fill();
  for (let i = 0; i < MAX_HP; i++) {
    const full = i < dino.hp;
    drawHeart(x + 14 + i * 40, y + 11, full ? '#f0445a' : '#c9b8a4', full);   // 남은 하트는 빨강, 잃은 하트는 빈 색
  }
}

// ===== 8. 반복 =====
let last = 0;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.033);
  last = now;
  clock += dt;
  update(dt);
  updateEnemies(dt);
  updateEffects(dt);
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
