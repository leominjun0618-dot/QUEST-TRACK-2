// 내 게임(week-04/index.html) 확인 도구.  실행: node week-04/check/check-my-game.js [사진을 저장할 폴더]
// Edge 를 눈에 안 보이게 띄우고, 키를 실제로 눌러서 걷기·점프, 오렌지 먹기, 괴물과 데미지, 이긴/진 화면을 확인한다.
// 사진은 기본으로 임시 폴더에 저장한다 (커밋하지 않는다).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
if (!edge) { console.log('Edge 가 없어서 화면 확인을 못 한다'); process.exit(2); }
const outDir = process.argv[2] || path.join(os.tmpdir(), 'my-game-check');
fs.mkdirSync(outDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-profile-'));
const PORT = 9334;
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? '  통과 ' : '  실패 ') + m); if (!c) fails++; };

(async () => {
  const proc = spawn(edge, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--window-size=1100,800', 'about:blank'], { stdio: 'ignore' });
  try {
    let page;
    for (let i = 0; i < 50 && !page; i++) {
      try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {}
      if (!page) await sleep(200);
    }
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const wait = new Map(), errors = [];
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
    const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async expr => {
      const { result } = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
      if (result.exceptionDetails) throw new Error(expr + ' → ' + result.exceptionDetails.exception?.description);
      return result.result.value;
    };
    const shot = async name => fs.writeFileSync(path.join(outDir, name), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));

    // 지금 누르고 있어야 하는 키만 눌러 둔다
    const KEY = { Space: ' ', KeyR: 'r', KeyM: 'm' };
    const press = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: KEY[code] || code });
    const held = new Set();
    const hold = async (...want) => {
      for (const k of [...held]) if (!want.includes(k)) { await press('keyUp', k); held.delete(k); }
      for (const k of want) if (!held.has(k)) { await press('keyDown', k); held.add(k); }
    };
    const tap = async code => { await press('keyDown', code); await press('keyUp', code); await sleep(100); };
    const until = async (expr, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await ev(expr)) return true; return false; };
    const open = async () => { await send('Page.navigate', { url }); await until("typeof state !== 'undefined' && state === 'play'"); };

    await send('Runtime.enable'); await send('Page.enable');
    // 소리가 날 때마다 "파일@빠르기" 를 적어 둔다
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__played = []; const realPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { __played.push(this.src.split('/').pop() + '@' + this.playbackRate); return realPlay.call(this); };` });
    await open();
    ok(await ev('oranges.length === ORANGE_COUNT && dino.hp === 3 && collected === 0'), '게임이 열리고 오렌지 10개, 하트 3개, 점수 0 으로 시작한다');
    ok(await ev('[...Object.values(ANIMS), TILES].every(a => a.img.naturalWidth > 0) && Object.values(ANIMS).every(a => a.img.naturalWidth === a.fw * a.frames && a.img.naturalHeight === a.fh)'), '그림이 모두 불러와졌고 프레임 크기가 맞다');
    ok(await ev('ctx.imageSmoothingEnabled') === false, '픽셀 아트를 흐리지 않게 그린다');
    await shot('1-start.png');

    for (const [name, width, height] of [['노트북', 1366, 650], ['휴대폰', 390, 800]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(200);
      ok(await ev('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), `${name} 크기(${width}×${height})에서 화면이 안 잘린다`);
      await shot(`2-size-${width}.png`);
    }
    await send('Emulation.clearDeviceMetricsOverride');
    const ms = await ev('(() => { const t = performance.now(); for (let i = 0; i < 100; i++) draw(); return (performance.now() - t) / 100; })()');
    ok(ms < 8, `한 장면을 그리는 계산이 ${ms.toFixed(1)}밀리초 걸린다 (8 보다 작아야 한다)`);

    ok(await ev('(() => { for (let i = 0; i < 300; i++) { resetGame(); if (!oranges.every(o => PLATFORMS.some(p => o.x > p.x && o.x < p.x + p.w && o.y === p.y - 34))) return false; } return true; })()'), '오렌지가 모두 흙 블록 위에 있다 (300번)');
    ok(await ev('(() => { for (let i = 0; i < 300; i++) { resetGame(); if (enemies.length !== 4 || enemies.some(e => e.x - dino.x < 300)) return false; } return true; })()'), '괴물 4마리가 공룡에게서 멀리서 시작한다 (300번)');
    // 게임의 update() 로 실제처럼 뛰어 보며, 바닥에서 갈 수 있는 블록을 넓혀 간다
    const reached = await ev(`(() => {
      const jumpTo = (x, footY, dir, p) => {
        resetGame(); enemies = []; oranges = [];
        Object.assign(dino, { x, y: footY - dino.h, vy: JUMP_V, onGround: false });
        keys.ArrowRight = dir > 0; keys.ArrowLeft = dir < 0;
        for (let t = 0; t < 1.5; t += 1 / 60) { update(1 / 60); if (dino.onGround) break; }
        keys.ArrowRight = keys.ArrowLeft = false;
        return dino.y + dino.h === p.y && dino.x + dino.w > p.x && dino.x < p.x + p.w;
      };
      const got = new Set();
      for (let grew = true; grew;) {
        grew = false;
        for (const p of PLATFORMS) {
          if (got.has(p)) continue;
          const starts = [{ from: p.x - 300, to: p.x + p.w + 300, y: GY }, ...[...got].map(s => ({ from: s.x - 20, to: s.x + s.w - 10, y: s.y }))];
          if (starts.some(s => { for (let x = s.from; x <= s.to; x += 10) if (jumpTo(x, s.y, 1, p) || jumpTo(x, s.y, -1, p)) return true; return false; })) { got.add(p); grew = true; }
        }
      }
      return got.size;
    })()`);
    ok(reached === 10, `점프로 모든 흙 블록에 올라갈 수 있다 (${reached} / 10)`);

    // 실제 키로 걷기와 점프
    await open(); await ev('enemies = []');
    let x = await ev('dino.x'); await hold('ArrowRight'); await sleep(500); await hold(); await sleep(100);
    ok(await ev('dino.x') > x + 60, '→ 키를 누르면 오른쪽으로 걷는다');
    x = await ev('dino.x'); await hold('ArrowLeft'); await sleep(300); await hold(); await sleep(100);
    ok(await ev('dino.x') < x - 30, '← 키를 누르면 왼쪽으로 걷는다');
    x = await ev('dino.x'); await sleep(300);
    ok(await ev('dino.x') === x, '키를 떼면 멈춘다');
    for (const k of ['Space', 'ArrowUp']) {
      await until('dino.onGround'); await tap(k);
      ok(await ev('!dino.onGround && dino.y < GY - dino.h') && await until('dino.onGround'), `${k === 'Space' ? '스페이스' : '↑'} 키로 점프하고 다시 땅에 내려온다`);
    }
    await hold('ArrowLeft'); await sleep(1500); await hold();
    ok(await ev('dino.x') === 0, '맵 왼쪽 끝에서 밖으로 안 나간다');
    await ev('dino.x = WORLD_W - dino.w - 20'); await hold('ArrowRight'); await sleep(500); await hold();
    ok(await ev('dino.x === WORLD_W - dino.w && camX === WORLD_W - W'), '맵 오른쪽 끝에서 밖으로 안 나가고 화면도 따라온다');

    // 데미지
    await open();
    await ev('enemies = [{ ...enemies[0], x: 260, min: 260, max: 290 }]');
    await hold('ArrowRight'); const hit = await until('dino.hp === 2'); await hold();
    ok(hit, '걸어가다 괴물에 닿으면 하트가 1개 줄어든다');
    ok(await ev('hurtTime > 0 && particles.length > 0'), '다치면 화면 효과가 나온다');
    await shot('3-hurt.png');
    const touch = 'dino.x = enemies[0].x; dino.y = GY - dino.h; dino.vy = 0;';
    await ev(touch); await sleep(100);
    ok(await ev('dino.hp') === 2, '다친 직후에는 또 닿아도 하트가 줄지 않는다');
    await sleep(1600);
    await ev('dino.x = enemies[0].x; dino.y = enemies[0].y - dino.h - 30; dino.vy = 0;');
    ok(await until('enemies.length === 0') && await ev('dino.hp') === 2, '위에서 밟으면 안 다치고 괴물이 사라진다');

    // 진 화면
    await open();
    await ev('enemies = [{ ...enemies[0], x: 400, min: 400, max: 430 }]; collected = 4; dino.hp = 1; ' + touch);
    ok(await until("state === 'lost'"), '하트를 다 잃으면 진 화면이 나온다');
    await tap('KeyR');
    ok(await ev('state') === 'lost', '끝 화면이 뜨자마자 누른 키로는 넘어가지 않는다');
    await sleep(2500);
    ok(await ev('state') === 'lost' && await ev('collected') === 4, '키를 누르기 전까지 진 화면과 점수가 그대로 있다');
    await shot('4-lost.png');
    await tap('KeyR');
    ok(await ev("state === 'play' && dino.hp === 3 && collected === 0 && enemies.length === 4 && oranges.length === ORANGE_COUNT"), '진 화면에서 R 을 누르면 처음부터 다시 시작한다');

    // 이긴 화면: 블록 위 오렌지 자리로 옮겨 놓고 게임이 먹었다고 처리하는지 본다
    for (const k of ['Enter', 'Space']) {
      await open(); await ev('enemies = []');
      for (let i = 0; i < 10; i++) {
        await ev('oranges[0] && Object.assign(dino, { x: oranges[0].x - dino.w / 2, y: oranges[0].y - dino.h / 2, vy: 0 })'); await sleep(100);
      }
      ok(await until("state === 'won'") && await ev('collected') === 10, '10개를 모두 먹으면 점수 10 / 10 의 이긴 화면이 나온다');
      await sleep(1200);
      if (k === 'Enter') await shot('5-won.png');
      await tap(k);
      ok(await ev("state === 'play' && collected === 0 && dino.onGround"), `이긴 화면에서 ${k === 'Space' ? '스페이스' : k} 를 누르면 다시 시작한다`);
    }
    // 소리
    const count = key => ev(`__played.filter(p => p === '${key}').length`);
    await open(); await ev('enemies = []');
    ok(await ev('bgm.paused && __played.length === 0'), '키를 누르기 전에는 소리가 안 난다');
    ok(await until('bgm.readyState >= 3 && Object.values(sfx).every(a => a.readyState >= 3)'), '소리 파일 3개가 모두 불러와진다');
    await tap('ArrowRight');
    ok(await until('!bgm.paused && bgm.currentTime > 0.2') && await ev('bgm.loop'), '처음 키를 누르면 배경음악이 나오고 반복된다');
    await until('dino.onGround'); await tap('Space');
    ok(await count('falling.wav@1') === 1, '점프할 때 점프 소리가 한 번 난다');
    await ev('Object.assign(dino, { x: oranges[0].x - dino.w / 2, y: oranges[0].y - dino.h / 2, vy: 0 })'); await sleep(200);
    ok(await count('coin-double.wav@1') === 1, '오렌지를 먹을 때 소리가 한 번 난다');
    await tap('KeyM');
    ok(await ev('muted && bgm.muted'), 'M 을 누르면 소리가 꺼진다');
    const before = await ev('__played.length');
    await until('dino.onGround'); await tap('Space');
    ok(await ev('__played.length') === before, '꺼 둔 동안에는 효과음이 안 난다');
    await shot('6-muted.png');
    await tap('KeyM');
    ok(await ev('!muted && !bgm.muted'), 'M 을 다시 누르면 소리가 켜진다');

    await open(); await ev('enemies = [{ ...enemies[0], x: 260, min: 260, max: 290 }]');
    await hold('ArrowRight'); await until('dino.hp === 2'); await hold(); await sleep(200);
    ok(await count('falling.wav@0.6') === 1, '다칠 때 소리가 한 번 난다');
    await sleep(1600);
    await ev('dino.x = enemies[0].x; dino.y = enemies[0].y - dino.h - 30; dino.vy = 0;'); await until('enemies.length === 0');
    ok(await count('falling.wav@1.7') === 1, '괴물을 밟을 때 소리가 한 번 난다');

    await ev('dino.hp = 1; dino.safe = 0; enemies = [{ x: dino.x, y: GY - 54, w: 30, h: 54, min: dino.x, max: dino.x + 30, dir: 1, dead: 0 }]; dino.y = GY - dino.h; dino.vy = 0');
    await until("state === 'lost'"); await sleep(1000);
    ok(await count('falling.wav@0.4') === 1 && await ev('bgm.paused'), '지면 배경음악이 멈추고 진 소리가 한 번 난다');
    await tap('KeyR');
    ok(await until('!bgm.paused && bgm.currentTime < 2'), '다시 시작하면 배경음악이 처음부터 나온다');
    await ev('enemies = []; oranges = []; collected = ORANGE_COUNT'); await until("state === 'won'"); await sleep(300);
    ok(await count('coin-double.wav@0.6') === 1 && await ev('bgm.paused'), '이기면 배경음악이 멈추고 이긴 소리가 한 번 난다');

    ok(errors.length === 0, '브라우저 오류가 없다' + (errors[0] ? ': ' + errors[0] : ''));
    console.log('\n사진 저장 위치: ' + outDir);
    ws.close();
  } catch (e) { ok(false, '도구 오류: ' + e.message); }
  proc.kill();
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  console.log(fails ? '\n실패 ' + fails + '개' : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})();
