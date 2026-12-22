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
const api = vm.runInContext(code + '\n;({ reset: () => { resetGame(); return berries; }, PLATFORMS, GY, WORLD_W, TILE })', sandbox);

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  통과 ' : '  실패 ') + msg); if (!cond) fails++; };

const runs = Array.from({ length: 200 }, () => api.reset().map(b => ({ x: b.x, y: b.y })));
ok(runs.every(r => r.length === 15), '매번 15개가 뿌려진다 (200번 시작)');
ok(runs.every(r => r.every(b => b.x >= 150 && b.x <= api.WORLD_W && b.y <= api.GY && b.y > api.GY - 250)), '모두 월드 안, 땅 위쪽에 있다');
ok(runs.every(r => r.every((a, i) => r.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= 60))), '서로 겹치지 않는다');
ok(runs.every(r => r.every(b => !api.PLATFORMS.some(p => b.x > p.x && b.x < p.x + p.w && b.y > p.y - 6 && b.y < p.y + 40))), '발판 속에 파묻힌 오렌지가 없다');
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
