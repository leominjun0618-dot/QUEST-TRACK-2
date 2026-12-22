// 오렌지 뿌리기 확인 도구.  실행: node week-04/check/check-berries.js [사진을 저장할 폴더]
// 1) game.js 를 브라우저 없이 돌려서 개수·범위·겹침·시작마다 달라지는지 확인
// 2) Edge 가 있으면 화면 사진을 찍어서 저장 (사진은 커밋하지 않는다)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const { spawnSync } = require('child_process');

const gameDir = path.join(__dirname, '..', 'practice');
const code = fs.readFileSync(path.join(gameDir, 'game.js'), 'utf8');

const noop = () => {};
const ctxStub = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
const canvasStub = { getContext: () => ctxStub, addEventListener: noop };
class AudioStub { constructor() { this.volume = 1; } play() { return Promise.resolve(); } cloneNode() { return new AudioStub(); } }
class ImageStub { set src(v) { setTimeout(() => this.onload && this.onload(), 0); } }
const sandbox = {
  document: { getElementById: () => canvasStub }, Audio: AudioStub, Image: ImageStub,
  addEventListener: noop, requestAnimationFrame: noop, performance, setTimeout, console, Math,
};
vm.createContext(sandbox);
const api = vm.runInContext(code + `
;({ reset: () => { resetGame(); return berries; }, PLATFORMS, GY, WORLD_W, TILE,
  // 게임의 update() 로 실제처럼 뛰어 본다: x 자리, 발 높이 footY 에서 dir 쪽으로 달리며 점프 → 블록 p 에 올라서면 true
  jumpTo: (x, footY, dir, p) => {
    resetGame(); enemies = []; berries = [];
    Object.assign(player, { x, y: footY - player.h, vy: JUMP_V });
    keys.ArrowRight = dir > 0; keys.ArrowLeft = dir < 0;
    let landed = false;
    for (let t = 0; t < 1.5 && !landed; t += 1 / 60) {
      update(1 / 60);
      if (player.onGround) { landed = player.y + player.h === p.y && player.x + player.w > p.x && player.x < p.x + p.w; break; }
    }
    keys.ArrowRight = keys.ArrowLeft = false;
    return landed;
  },
  // 모든 블록 위를 왼쪽 끝에서 오른쪽 끝까지 걸어서 먹은 오렌지 개수
  walkAll: () => {
    resetGame(); enemies = [];
    for (const p of PLATFORMS) {
      Object.assign(player, { x: p.x, y: p.y - player.h, vy: 0 });
      keys.ArrowRight = true;
      while (player.x + player.w < p.x + p.w) update(1 / 60);
      keys.ArrowRight = false;
    }
    return collected;
  } })`, sandbox);

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  통과 ' : '  실패 ') + msg); if (!cond) fails++; };

const runs = Array.from({ length: 200 }, () => api.reset().map(b => ({ x: b.x, y: b.y })));
ok(runs.every(r => r.length === 15), '매번 15개가 뿌려진다 (200번 시작)');
ok(runs.every(r => r.every(b => b.x >= 150 && b.x <= api.WORLD_W && b.y <= api.GY && b.y > api.GY - 250)), '모두 월드 안, 땅 위쪽에 있다');
ok(runs.every(r => r.every((a, i) => r.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= 45))), '서로 겹치지 않는다');
const onBlock = (b, p) => b.x >= p.x + 20 && b.x <= p.x + p.w - 20 && b.y === p.y - 34;
ok(runs.every(r => r.every(b => api.PLATFORMS.some(p => onBlock(b, p)))), '모두 흙 블록 위에 있다 (바닥에는 없다)');
ok(runs.every(r => api.PLATFORMS.every(p => r.some(b => onBlock(b, p)))), '흙 블록마다 오렌지가 1개 이상 있다');

// 바닥에서 출발해 점프만으로 갈 수 있는 블록을 넓혀 간다
const reached = new Set();
for (let grew = true; grew;) {
  grew = false;
  for (const p of api.PLATFORMS) {
    if (reached.has(p)) continue;
    const starts = [{ from: p.x - 300, to: p.x + p.w + 300, y: api.GY }, ...[...reached].map(s => ({ from: s.x - 20, to: s.x + s.w - 10, y: s.y }))];
    if (starts.some(s => { for (let x = s.from; x <= s.to; x += 10) if (api.jumpTo(x, s.y, 1, p) || api.jumpTo(x, s.y, -1, p)) return true; return false; })) { reached.add(p); grew = true; }
  }
}
ok(reached.size === api.PLATFORMS.length, `점프로 모든 흙 블록에 올라갈 수 있다 (${reached.size} / ${api.PLATFORMS.length})`);
ok(Array.from({ length: 50 }, () => api.walkAll()).every(n => n === 15), '블록 위를 걸으면 오렌지 15개를 모두 먹는다 (50번)');
ok(new Set(runs.map(r => JSON.stringify(r))).size === runs.length, '시작할 때마다 위치가 달라진다');
const xs = runs.flat().map(b => b.x);
ok(Math.min(...xs) < api.WORLD_W * 0.2 && Math.max(...xs) > api.WORLD_W * 0.8, '월드 처음부터 끝까지 곳곳에 퍼진다');

// 화면 사진 (Edge 가 있을 때만)
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const outDir = process.argv[2] || path.join(os.tmpdir(), 'berry-check');
fs.mkdirSync(outDir, { recursive: true });
if (edge) {
  const png = path.join(outDir, 'screen.png');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-profile-'));
  const url = 'file:///' + path.join(gameDir, 'index.html').split(path.sep).join('/');
  spawnSync(edge, ['--headless=new', '--disable-gpu', '--user-data-dir=' + profile, '--window-size=1000,640',
    '--virtual-time-budget=3000', '--screenshot=' + png, url], { timeout: 60000 });
  fs.rmSync(profile, { recursive: true, force: true });
  ok(fs.existsSync(png), '화면 사진을 찍었다: ' + png);
} else console.log('  건너뜀 Edge 가 없어서 화면 사진은 못 찍었다');

console.log(fails ? '\n실패 ' + fails + '개' : '\n모두 통과');
process.exit(fails ? 1 : 0);
