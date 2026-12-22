// 내 게임(week-04/index.html) 확인 도구.  실행: node week-04/check/check-my-game.js [사진을 저장할 폴더]
// Edge 를 눈에 안 보이게 띄우고, 방향키를 실제로 눌러서 움직이기, 오렌지 먹기, 괴물과 데미지를 확인한다.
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
    const held = new Set();
    const hold = async (...want) => {
      for (const k of [...held]) if (!want.includes(k)) { await send('Input.dispatchKeyEvent', { type: 'keyUp', code: k, key: k }); held.delete(k); }
      for (const k of want) if (!held.has(k)) { await send('Input.dispatchKeyEvent', { type: 'keyDown', code: k, key: k }); held.add(k); }
    };
    const pos = () => ev('({ x: dino.x, y: dino.y })');
    const open = async () => { await send('Page.navigate', { url }); await sleep(1500); };

    await send('Runtime.enable'); await send('Page.enable');
    await open();
    ok(await ev('oranges.length === ORANGE_COUNT'), '게임이 열리고 오렌지가 정한 개수만큼 있다');
    ok(await ev('Object.values(ANIMS).every(a => a.img.naturalWidth === a.fw * a.frames && a.img.naturalHeight === a.fh)'), '그림이 모두 불러와졌고 프레임 크기가 맞다 (무 괴물 포함)');
    ok(await ev('ctx.imageSmoothingEnabled') === false, '픽셀 아트를 흐리지 않게 그린다');
    await shot('1-start.png');

    // 화면이 창 크기에 맞게 다 들어오는지 (노트북, 휴대폰 크기)
    for (const [name, width, height] of [['노트북', 1366, 650], ['휴대폰', 390, 800]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(200);
      ok(await ev('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), `${name} 크기(${width}×${height})에서 화면이 안 잘린다`);
      await shot(`6-size-${width}.png`);
    }
    await send('Emulation.clearDeviceMetricsOverride');
    // 안 보이게 띄운 Edge 는 빈 페이지도 1초에 30장면쯤이라, 장면 수 대신 그리는 시간을 잰다
    const ms = await ev('(() => { const t = performance.now(); for (let i = 0; i < 100; i++) draw(); return (performance.now() - t) / 100; })()');
    ok(ms < 8, `한 장면을 그리는 계산이 ${ms.toFixed(1)}밀리초 걸린다 (8 보다 작아야 한다)`);
    ok(await ev('(() => { for (let i = 0; i < 300; i++) { resetGame(); if (oranges.some(o => o.x > W - 190 && o.y < 100)) return false; } return true; })()'), '오렌지가 하트 판에 가려지지 않는다 (300번)');
    await ev('dino.x = W - 80; dino.y = 40; enemies = []');
    await sleep(100);
    await shot('7-under-hearts.png');
    await open();

    const firstMap = await ev('JSON.stringify(oranges)');

    // 괴물이 돌아다니는지 (공룡은 안 다치게 해 둔다)
    ok(await ev('enemies.length === ENEMY_COUNT && dino.hp === 3'), '괴물이 정한 개수만큼 있고 하트 3개로 시작한다');
    ok(await ev(`(() => { for (let i = 0; i < 300; i++) { resetGame(); if (enemies.some(e => Math.hypot(e.x - dino.x, e.y - dino.y) <= 220)) return false; } return true; })()`), '괴물이 공룡 바로 옆에서 시작하지 않는다 (300번)');
    await ev('dino.safe = 1e9');
    const before = await ev('enemies.map(e => [e.x, e.y])');
    let inside = true;
    for (let i = 0; i < 60; i++) { await sleep(100); inside = inside && await ev('enemies.every(e => e.x > 10 && e.x < W - 10 && e.y > 20 && e.y < H - 20)'); }
    const after = await ev('enemies.map(e => [e.x, e.y])');
    ok(after.every((p, i) => Math.hypot(p[0] - before[i][0], p[1] - before[i][1]) > 1), '괴물이 모두 움직인다');
    ok(inside, '괴물이 화면 밖으로 안 나간다 (6초)');
    await ev('enemies = []');   // 움직이기를 시험하는 동안은 괴물을 치운다

    for (const [k, name, axis, sign] of [['ArrowLeft', '왼쪽', 'x', -1], ['ArrowRight', '오른쪽', 'x', 1], ['ArrowUp', '위쪽', 'y', -1], ['ArrowDown', '아래쪽', 'y', 1]]) {
      const a = await pos(); await hold(k); await sleep(300); await hold(); const b = await pos();
      const other = axis === 'x' ? 'y' : 'x';
      ok((b[axis] - a[axis]) * sign > 30 && a[other] === b[other], `${name} 키를 누르면 ${name}으로 움직인다`);
    }
    const s1 = await pos(); await sleep(200); const s2 = await pos();
    ok(s1.x === s2.x && s1.y === s2.y, '키를 떼면 멈춘다');

    await hold('ArrowLeft', 'ArrowUp'); await sleep(4000);
    ok(await ev('dino.x === dino.w / 2 && dino.y === dino.h / 2'), '왼쪽 위 끝에서 화면 밖으로 안 나간다');
    await hold('ArrowRight', 'ArrowDown'); await sleep(5500);
    ok(await ev('dino.x === W - dino.w / 2 && dino.y === H - dino.h / 2'), '오른쪽 아래 끝에서 화면 밖으로 안 나간다');
    await hold();

    // 데미지: 멈춰 있는 괴물 하나를 두고 방향키로 걸어가서 부딪힌다
    await open();
    await ev('enemies = [{ ...enemies[0], x: dino.x + 200, y: dino.y, vx: 0, vy: 0 }]');
    await hold('ArrowRight');
    for (let i = 0; i < 100 && await ev('dino.hp') === 3; i++) await sleep(20);
    await hold();
    ok(await ev('hurtTime > 0 && particles.length > 0'), '다치면 화면 효과가 나온다');
    await shot('2-hurt-effect.png');
    ok(await ev('dino.hp') === 2, '걸어가다 괴물에 닿으면 하트가 1개 줄어든다');
    for (let i = 0; i < 30 && await ev('dino.safe > 0 && Math.floor(clock * 12) % 2 === 1'); i++) await sleep(10);
    await shot('2-hurt.png');
    await sleep(900);
    ok(await ev('dino.hp') === 2, '다친 직후에는 계속 닿아 있어도 하트가 줄지 않는다');
    for (let i = 0; i < 100 && await ev('dino.hp') === 2; i++) await sleep(20);
    ok(await ev('dino.hp') === 1, '시간이 지나고도 닿아 있으면 하트가 또 줄어든다');
    await ev('oranges.length = 4');
    for (let i = 0; i < 150 && await ev('dino.hp') === 1; i++) await sleep(20);
    ok(await ev('dino.hp === 3 && oranges.length === ORANGE_COUNT && enemies.length === ENEMY_COUNT && dino.x === W / 2'), '하트 3개를 다 잃으면 처음부터 다시 시작한다');

    // 괴물이 있는 진짜 게임을 방향키로 해 본다: 괴물을 피하면서 오렌지를 다 먹을 수 있는지 (5번까지 도전)
    const results = [];
    for (let game = 0; game < 5 && !results.some(r => r.startsWith('성공')); game++) {
      await open();
      let left = await ev('oranges.length'), hp = 3, res = '시간 초과', pic = false;
      for (const end = Date.now() + 60000; Date.now() < end;) {
        const s = await ev(`(() => {
          const d = (a, x, y) => Math.hypot(a.x - x, a.y - y);
          const o = [...oranges].sort((a, b) => d(a, dino.x, dino.y) - d(b, dino.x, dino.y))[0];
          let best = null, score = Infinity;
          if (o) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
            const n = Math.hypot(dx, dy) || 1; let danger = 0;
            for (const t of [0.1, 0.25, 0.4]) {
              const x = clamp(dino.x + dx / n * SPEED * t, dino.w / 2, W - dino.w / 2), y = clamp(dino.y + dy / n * SPEED * t, dino.h / 2, H - dino.h / 2);
              for (const e of enemies) danger += Math.max(0, 95 - d({ x: e.x + e.vx * t, y: e.y + e.vy * t }, x, y)) * 20;
            }
            const sc = d(o, dino.x + dx / n * SPEED * 0.1, dino.y + dy / n * SPEED * 0.1) + danger;
            if (sc < score) { score = sc; best = [dx, dy]; }
          }
          return { left: oranges.length, hp: dino.hp, best };
        })()`);
        if (s.left > left) { res = '실패(하트를 다 잃음)'; break; }
        left = s.left; hp = s.hp;
        if (!left) { res = `성공(남은 하트 ${hp}개)`; break; }
        if (!pic && left <= 5) { pic = true; await shot('3-playing.png'); }
        const [dx, dy] = s.best, want = [];
        if (dx) want.push(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
        if (dy) want.push(dy > 0 ? 'ArrowDown' : 'ArrowUp');
        await hold(...want); await sleep(15);
      }
      await hold();
      results.push(res);
    }
    ok(results.some(r => r.startsWith('성공')), '괴물을 피하면서 오렌지를 모두 먹을 수 있다: ' + results.join(', '));

    // 가까운 오렌지부터 방향키로 걸어가서 모두 먹는다
    await open();
    ok(firstMap !== await ev('JSON.stringify(oranges)'), '새로 열면 오렌지 위치가 바뀐다');
    await ev('enemies = []');   // 오렌지 먹기만 따로 본다
    const total = await ev('oranges.length');
    let half = false;
    for (const end = Date.now() + 60000; Date.now() < end;) {
      const s = await ev(`(() => { const d = a => Math.hypot(a.x - dino.x, a.y - dino.y);
        const o = [...oranges].sort((a, b) => d(a) - d(b))[0];
        return { left: oranges.length, dx: o ? o.x - dino.x : 0, dy: o ? o.y - dino.y : 0 }; })()`);
      if (!half && s.left <= total / 2) { half = true; await shot('4-half.png'); }
      if (!s.left) break;
      const want = [];
      if (Math.abs(s.dx) > 12) want.push(s.dx > 0 ? 'ArrowRight' : 'ArrowLeft');
      if (Math.abs(s.dy) > 12) want.push(s.dy > 0 ? 'ArrowDown' : 'ArrowUp');
      await hold(...want); await sleep(15);
    }
    await hold();
    ok(await ev('oranges.length') === 0, '방향키로 걸어가서 오렌지를 모두 먹을 수 있다');
    await shot('5-all-eaten.png');
    await sleep(700);
    ok(await ev('particles.length') === 0, '효과가 쌓이지 않고 사라진다');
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
