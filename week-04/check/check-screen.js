// 화면 확인 도구.  실행: node week-04/check/check-screen.js [사진을 저장할 폴더]
// Edge 를 눈에 안 보이게 띄워서 practice 게임을 실제로 열고, 시작 → 월드 곳곳 사진 → 오렌지 15개 먹기 → 승리 → R 다시 시작 → 괴물 데미지 → 게임 오버까지 확인한다.
// 사진은 기본으로 임시 폴더에 저장한다 (커밋하지 않는다).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
if (!edge) { console.log('Edge 가 없어서 화면 확인을 못 한다'); process.exit(2); }
const outDir = process.argv[2] || path.join(os.tmpdir(), 'berry-check');
fs.mkdirSync(outDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-profile-'));
const PORT = 9333;
const url = 'file:///' + path.join(__dirname, '..', 'practice', 'index.html').split(path.sep).join('/');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let fails = 0;
const ok = (c, m) => { console.log((c ? '  통과 ' : '  실패 ') + m); if (!c) fails++; };

(async () => {
  const proc = spawn(edge, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--window-size=1100,800', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  try {
    let tabs;
    for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (tabs.some(t => t.type === 'page')) break; } catch {} await sleep(200); }
    const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const wait = new Map(); const errors = [];
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
    });
    const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r.result.result.value; };
    const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(outDir, name); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); return f; };
    const key = async (code, k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code, key: k, text: type === 'keyDown' ? k : undefined }); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url });
    await sleep(2500);
    ok(await ev('state') === 'ready', '게임이 열리고 시작 화면(ready)이 나온다');
    await shot('1-ready.png');

    await key('KeyA', 'a'); await sleep(500);
    ok(await ev('state') === 'play', '아무 키를 누르면 게임이 시작된다');
    ok(await ev('berries.length') === 15, '오렌지가 15개다');
    await ev('enemies = []');   // 시험하는 동안 무가 방해하지 않게 치운다
    const first = await ev('JSON.stringify(berries.map(b => [Math.round(b.x), Math.round(b.y)]))');

    // 월드 곳곳을 돌며 화면에 오렌지가 실제로 보이는지
    let seen = 0, screens = 0;
    for (let i = 0; i < 4; i++) {
      await ev(`player.x = ${i * 960 + 400}; player.y = GY - player.h; player.vy = 0`); await sleep(400);
      const n = await ev('berries.filter(b => !b.got && b.x > camX && b.x < camX + W).length');
      await shot(`2-world-${i + 1}.png`); seen += n; screens++;
      console.log(`    화면 ${i + 1}: 오렌지 ${n}개 보임`);
    }
    ok(seen >= 12, `월드를 돌아보면 오렌지가 곳곳에 보인다 (합계 ${seen}개, 화면 겹침 때문에 15 가 아닐 수 있음)`);

    // 15개 모두 먹기 (순간이동으로 닿게 한 뒤 먹혔는지 확인)
    for (let i = 0; i < 15; i++) {
      await ev(`(() => { const b = berries[${i}]; player.x = b.x - player.w / 2; player.y = b.y - player.h / 2; player.vy = 0; })()`);
      await sleep(120);
    }
    await sleep(300);
    ok(await ev('collected') === 15, '15개를 모두 먹으면 점수가 15 / 15 가 된다');
    ok(await ev('state') === 'won', '모두 먹으면 승리 화면(won)이 나온다');
    await shot('3-won.png');

    await key('KeyR', 'r'); await sleep(500);
    const second = await ev('JSON.stringify(berries.map(b => [Math.round(b.x), Math.round(b.y)]))');
    ok(await ev('state') === 'play' && await ev('collected') === 0, 'R 로 다시 시작하면 점수가 0 으로 돌아간다');
    ok(first !== second, 'R 로 다시 시작하면 오렌지 위치가 바뀐다');
    await shot('4-restart.png');

    // 괴물(무) 데미지: 오른쪽 키를 실제로 누르고 걸어가서 부딪힌다
    ok(await ev('player.hp') === 3, '하트 3개로 시작한다');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowRight', key: 'ArrowRight' });
    for (let i = 0; i < 100 && await ev('player.hp') === 3; i++) await sleep(50);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowRight', key: 'ArrowRight' });
    ok(await ev('player.hp') === 2, '걸어가다 괴물에 닿으면 하트가 1개 줄어든다');
    await shot('5-hurt.png');
    const touch = 'player.x = enemies[0].x; player.y = GY - player.h; player.vy = 0;';
    await ev(touch); await sleep(100);
    ok(await ev('player.hp') === 2, '다친 직후에는 또 닿아도 하트가 줄지 않는다');
    await sleep(1500);
    await ev('player.x = enemies[0].x; player.y = enemies[0].y - player.h - 40; player.vy = 0;'); await sleep(700);
    ok(await ev('player.hp') === 2 && await ev('enemies.length') === 3, '위에서 밟으면 안 다치고 괴물이 사라진다');
    await ev(touch); await sleep(1500);
    ok(await ev('player.hp') === 1 && await ev('state') === 'play', '두 번째로 닿으면 하트가 1개 남는다');
    await ev(touch); await sleep(300);
    ok(await ev('player.hp') === 0 && await ev('state') === 'lost', '하트를 다 잃으면 게임 오버가 된다');
    await shot('6-lost.png');
    const lostMap = await ev('JSON.stringify(berries.map(b => b.x))');
    await sleep(1000);
    ok(await ev('state') === 'lost', '게임 오버 화면이 1초 넘게 보인다');
    for (let i = 0; i < 60 && await ev('state') === 'lost'; i++) await sleep(50);
    ok(await ev('state') === 'play' && await ev('player.hp') === 3 && await ev('collected') === 0 && await ev('enemies.length') === 4 && await ev('player.x') === 100,
      '아무 키도 안 눌러도 저절로 처음부터 다시 시작한다 (하트 3, 오렌지 0, 괴물 4, 시작 자리)');
    ok(lostMap !== await ev('JSON.stringify(berries.map(b => b.x))'), '저절로 다시 시작해도 오렌지 위치가 바뀐다');
    await shot('7-auto-restart.png');
    await ev('player.hp = 1; ' + touch); await sleep(300);
    ok(await ev('state') === 'lost', '다시 시작한 뒤에도 또 게임 오버가 된다');
    await key('KeyR', 'r'); await sleep(200);
    ok(await ev('player.hp') === 3 && await ev('state') === 'play', '게임 오버 뒤 R 을 누르면 하트 3개로 다시 시작한다');
    ok(errors.length === 0, '브라우저 오류가 없다' + (errors.length ? ': ' + errors[0] : ''));
    console.log('\n사진 저장 위치: ' + outDir);
    ws.close();
  } catch (e) { console.log('  실패 도구 오류: ' + e.message); fails++; }
  proc.kill();
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  console.log(fails ? '\n실패 ' + fails + '개' : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})();
