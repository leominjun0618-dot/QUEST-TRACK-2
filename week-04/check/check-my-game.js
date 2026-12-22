// 내 게임(week-04/index.html) 확인 도구.  실행: node week-04/check/check-my-game.js [사진을 저장할 폴더]
// Edge 를 눈에 안 보이게 띄우고, 방향키를 실제로 눌러서 움직이기와 오렌지 먹기를 확인한다.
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
    const firstMap = await ev('JSON.stringify(oranges)');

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

    // 가까운 오렌지부터 방향키로 걸어가서 모두 먹는다
    await open();
    ok(firstMap !== await ev('JSON.stringify(oranges)'), '새로 열면 오렌지 위치가 바뀐다');
    const total = await ev('oranges.length');
    let half = false;
    for (const end = Date.now() + 60000; Date.now() < end;) {
      const s = await ev(`(() => { const d = a => Math.hypot(a.x - dino.x, a.y - dino.y);
        const o = [...oranges].sort((a, b) => d(a) - d(b))[0];
        return { left: oranges.length, dx: o ? o.x - dino.x : 0, dy: o ? o.y - dino.y : 0 }; })()`);
      if (!half && s.left <= total / 2) { half = true; await shot('2-half.png'); }
      if (!s.left) break;
      const want = [];
      if (Math.abs(s.dx) > 12) want.push(s.dx > 0 ? 'ArrowRight' : 'ArrowLeft');
      if (Math.abs(s.dy) > 12) want.push(s.dy > 0 ? 'ArrowDown' : 'ArrowUp');
      await hold(...want); await sleep(15);
    }
    await hold();
    ok(await ev('oranges.length') === 0, '방향키로 걸어가서 오렌지를 모두 먹을 수 있다');
    await shot('3-all-eaten.png');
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
