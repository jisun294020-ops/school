// 게임 진행
{
  const $ = i => document.getElementById(i), cv = $('cv'), g = cv.getContext('2d');
  let ink = [], cur = null, inkMax = 90, pen = 0, thick = 1, phase = 'boot', me = null, foe = null, weapon = null, threat = null, weaponDone = Promise.resolve(), demo = null, props = [];
  let streak = 0, used = [], foes = [], best = null, evolveFrom = '', round = 0, u = 1, feedNow = null, lastSkip = false;
  const WID = [.09, .16, .28], W = World;

  // ── 소리: 전부 즉석 합성 ──
  let ac = null, snd = true;
  const wake = () => { if (!ac) try { ac = new (window.AudioContext || webkitAudioContext)(); } catch { } ac && ac.state === 'suspended' && ac.resume().catch(() => { }); };
  const beep = (f, d = .1, type = 'triangle', v = .12, to = f, at = 0) => { if (!ac || !snd) return; const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d); };
  const noise = (d = .2, f = 900, v = .2, type = 'lowpass') => { if (!ac || !snd) return; const n = ac.sampleRate * d | 0, b = ac.createBuffer(1, n, ac.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const s = ac.createBufferSource(), q = ac.createBiquadFilter(), a = ac.createGain(); s.buffer = b; q.type = type; q.frequency.value = f; a.gain.value = v; s.connect(q).connect(a).connect(ac.destination); s.start(); };
  const sfx = { pop: () => beep(260, .16, 'sine', .25, 900), hit: k => { noise(.3, 500 + k * 20, .5); beep(150, .3, 'square', .16, 40); }, whoosh: () => noise(.4, 1600, .14, 'bandpass'), up: () => [392, 494, 587, 784].forEach((f, i) => beep(f, .22, 'triangle', .15, f, i * .09)), down: () => [392, 330, 262, 196].forEach((f, i) => beep(f, .3, 'triangle', .15, f, i * .14)), win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => beep(f, .26, 'square', .07, f, i * .12)), scratch: () => noise(.05, 3200, .035, 'highpass') };
  const babble = (txt, p) => { const n = Math.min(16, [...txt].length); for (let i = 0; i < n; i++) beep(p * rnd(.85, 1.25), .06, 'square', .035, p * rnd(.8, 1.3), i * .07); };

  // ── 화면 글 ──
  const cap = t => { $('cap').textContent = t; };
  const bubT = {};
  function say(a, txt, ms = 4200) { if (!a || !txt) return; const el = a === me || a === demo ? $('bubMe') : $('bubFoe'); el.textContent = String(txt).slice(0, 90); el.hidden = false; el.who = a; bubT[el.id] = performance.now() + ms; babble(txt, a === foe ? 190 : 420); }
  function placeBubs() {
    for (const el of [$('bubMe'), $('bubFoe')]) {
      if (el.hidden) continue; const a = el.who; if (performance.now() > bubT[el.id] || !W.actors.has(a)) { el.hidden = true; continue; }
      const low = a === foe && weapon && !weapon.fired, q = W.toScreen(a.x, low ? 0 : a.top, a.z), w = el.offsetWidth, h = el.offsetHeight, lo = $('bars').hidden ? 8 : 74;
      el.style.transform = `translate(${clamp(q.x - w / 2, 12, W.w - w - 12)}px,${clamp(low ? q.y + 12 : q.y - h - 14, lo, W.hpx - h - 8)}px)`;
    }
  }
  function bars() { for (const [id, a] of [['hpMe', me], ['hpFoe', foe]]) { const e = $(id); e.style.visibility = a ? '' : 'hidden'; if (!a) continue; e.children[0].textContent = a.name; e.children[1].firstElementChild.style.width = Math.max(0, a.hp / a.max * 100) + '%'; e.children[2].textContent = `${Math.max(0, a.hp)} / ${a.max}`; } }
  const badge = t => { $('badge').hidden = !t; $('badge').textContent = t; };
  const refresh = () => badge([streak ? streak + '연승' : '', AI.state === 'off' && phase !== 'boot' && round ? '간이 판정' : ''].filter(Boolean).join(' · '));
  function setPhase(p) {
    phase = p; const draw = p === 'create' || p === 'draw'; $('go').textContent = p === 'create' ? '살려내기!' : p === 'draw' ? '던져!' : '진행 중';
    inkMax = p === 'create' ? 110 : 48; cv.style.pointerEvents = draw ? '' : 'none'; tools();
  }
  const inkUsed = () => ink.reduce((s, q) => s + q.len, 0);
  function tools() { const d = phase === 'create' || phase === 'draw'; $('go').disabled = !d || !ink.length; $('undoBtn').disabled = $('clrBtn').disabled = !d || !ink.length; $('inkBar').style.width = Math.max(0, 100 - inkUsed() / inkMax * 100) + '%'; }

  // ── 그리기 ──
  function paintInk() {
    const r = cv.width / W.w; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(r / u, 0, 0, r / u, 0, 0); g.lineCap = g.lineJoin = 'round';
    for (const s of ink) line2d(g, s);
  }
  function line2d(g, s) { const p = s.p; g.strokeStyle = s.c; g.lineWidth = s.w; g.beginPath(); g.moveTo(p[0], p[1]); if (p.length < 5) g.lineTo((p[2] ?? p[0]) + .01, (p[3] ?? p[1]) + .01); for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2); if (p.length > 4) g.lineTo(p[p.length - 2], p[p.length - 1]); g.stroke(); }
  const pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * u, (e.clientY - b.top) * u]; };
  cv.onpointerdown = e => {
    if (cur || (phase !== 'create' && phase !== 'draw')) return; e.preventDefault(); wake(); try { cv.setPointerCapture(e.pointerId); } catch { } if (inkUsed() >= inkMax || ink.length >= 60) { cap('잉크가 다 떨어졌어. 이제 버튼을 눌러!'); return; }
    if (phase === 'create') { $('intro').classList.add('off'); if (demo && !ink.length) { say(demo, pick(['오, 뭐 그려?', '나보다 세게 그리진 마.', '두근두근.'])); const x = W.VW / 2 - 1.1; go(demo, { x, size: 1.5, y: demo.h * .75, z: -1.4 }, 700); } if (W.cam.yaw) W.shot({}, 200); }
    const [x, y] = pos(e); cur = { id: e.pointerId, c: PENS[pen][1], w: WID[thick], p: [x, y], len: .1 }; ink.push(cur); paintInk(); tools();
  };
  cv.onpointermove = e => {
    if (!cur || e.pointerId !== cur.id) return;
    for (const q of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) { const [x, y] = pos(q), p = cur.p, d = Math.hypot(x - p[p.length - 2], y - p[p.length - 1]); if (d < .06) continue; if (inkUsed() + d > inkMax) { cap('잉크가 다 떨어졌어. 이제 버튼을 눌러!'); break; } p.push(clamp(x, 0, W.VW), clamp(y, 0, VH)); cur.len += d; }
    if (Math.random() < .3) sfx.scratch(); paintInk(); tools();
  };
  cv.onpointerup = cv.onpointercancel = e => { if (cur && e.pointerId === cur.id) { delete cur.id; cur = null; tools(); } };
  const undo = () => { if (!cur && ink.length && (phase === 'create' || phase === 'draw')) { ink.pop(); paintInk(); tools(); } };
  $('undoBtn').onclick = undo; $('clrBtn').onclick = () => { if (!cur) { ink = []; paintInk(); tools(); } };
  $('pens').innerHTML = PENS.map(([n, c], i) => `<button type="button" id="pen${i}" aria-label="${n}" aria-pressed="${!i}" style="--c:${c}"></button>`).join('');
  $('pens').onclick = e => { const b = e.target.closest('button'); if (!b) return; pen = +b.id.slice(3);[...$('pens').children].forEach((k, i) => k.setAttribute('aria-pressed', i === pen)); $('wBtn').firstElementChild.style.background = PENS[pen][1]; };
  const showW = () => { $('wBtn').firstElementChild.style.height = [4, 8, 14][thick] + 'px'; }; $('wBtn').onclick = () => { thick = (thick + 1) % 3; showW(); }; showW();
  $('sndBtn').onclick = () => { snd = !snd; wake(); $('sndBtn').textContent = snd ? '소리 켬' : '소리 끔'; $('sndBtn').setAttribute('aria-pressed', snd); };
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); } if (e.key === 'Enter' && e.target === document.body && !$('go').disabled) $('go').click(); });
  $('go').onclick = () => { wake(); if (cur || !ink.length) return; if (phase === 'create') awaken().catch(oops); else if (phase === 'draw') turn().catch(oops); };
  const oops = e => { console.error(e); if (me && foe && W.actors.has(me) && W.actors.has(foe)) { cap('종이가 살짝 구겨졌어. 다시 그려줘!'); W.shot({}, 300); setPhase('draw'); } else fresh(); };

  // ── AI에게 보여줄 그림 ──
  const blobOf = c => new Promise(r => c.toBlob(r, 'image/png'));
  function crop(strokes, label) {
    const b = bbox(strokes), m = Math.max(b.w, b.h, .5) * 1.16, c = document.createElement('canvas'); c.width = c.height = 640; const q = c.getContext('2d'), k = 640 / m; q.fillStyle = '#fff'; q.fillRect(0, 0, 640, 640); q.setTransform(k, 0, 0, k, 320 - b.cx * k, 320 - b.cy * k); q.lineCap = q.lineJoin = 'round'; strokes.forEach(s => line2d(q, s));
    if (label) { q.setTransform(1, 0, 0, 1, 0, 0); q.font = 'bold 20px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; strokes.forEach((s, i) => { const n = Math.floor(s.p.length / 4) * 2, x = (s.p[n] - b.cx) * k + 320, y = (s.p[n + 1] - b.cy) * k + 320; q.fillStyle = '#fff'; q.strokeStyle = '#d6127e'; q.lineWidth = 2; q.beginPath(); q.arc(x, y, 14, 0, TAU); q.fill(); q.stroke(); q.fillStyle = '#d6127e'; q.fillText(i, x, y + 1); }); }
    return blobOf(c);
  }
  function sceneShot() { W.R.render(W.scene, W.camera); const c = document.createElement('canvas'); c.width = 800; c.height = Math.round(800 * W.hpx / W.w); const q = c.getContext('2d'); q.drawImage($('gl'), 0, 0, c.width, c.height); q.drawImage(cv, 0, 0, c.width, c.height); return blobOf(c); }
  const failMsg = c => { if (c === 'off' || AI.state === 'off') { cap('AI가 연결되지 않아 간이 판정으로 진행해.'); } else if (c === 'rate_limited') cap('AI가 잠깐 쉬는 중이야. 이번엔 간이 판정으로 갈게.'); else cap('AI 답이 끊겼어. 이번엔 간이 판정으로 갈게.'); refresh(); };

  // ── 자리 ──
  const S = () => clamp(W.VW * .33, 1.9, 3.9), homeX = () => Math.min(W.VW * .28, 4.4);
  function toHome(a, ms = 700, arc = 1.4) { const sz = S() * (a.big || 1), y = a.h * sz / 2 + (a.gait === 'fly' ? sz * .3 : 0), side = a === foe ? 1 : -1; a.walk = 1; return go(a, { x: homeX() * side, y, z: 0, size: sz, rot: 0, yaw: -side * .32, sx: 1, sy: 1, tilt: 0 }, ms, io, arc).then(() => { a.walk = 0; }); }
  function land(a) { W.ring(a.x, a.z, '#8fb6e8'); W.emit('smoke', a.x, .15, .3, { n: 12, sp: 2.2, s: .16, r: a.size * .3 }); W.shake = .1; sfx.hit(3); a.sy = .62; a.sx = 1.28; return go(a, { sx: 1, sy: 1 }, 620, elastic); }
  // 화면 위 잉크를 같은 자리의 3D 물체로
  function lift() { const o = ink.map(s => ({ c: s.c, w: s.w, part: 'body', p: [...s.p] })); const a = new Actor(o, -W.VW / 2, FLOOR, 1).settle(); a.depth = .02; ink = []; paintInk(); tools(); return a; }
  const inflate = (a, ms = 1000) => { sfx.pop(); return tween(ms, k => { a.depth = Math.max(.02, k); a.sx = a.sy = 1 + (1 - Math.min(1, k)) * .1; }, elastic); };

  // ── 1. 낙서가 살아난다 ──
  async function awaken() {
    round++; setPhase('busy'); const strokes = ink.map(s => ({ ...s })), old = evolveFrom; evolveFrom = ''; $('intro').hidden = true;
    const feed = feedNow = AI.ask(Prompts.alive({ n: strokes.length, img: AI.images > 0, coords: describe(strokes, W.VW, VH), old, streak }), [crop(strokes), crop(strokes, true)], failMsg);
    me = lift(); me.look = { x: 9, y: 2 }; if (demo) { const d = demo; demo = null; say(d, '살, 살아났잖아? 튀어!'); d.walk = 1; d.yaw = 1.2; go(d, { x: W.VW / 2 + 4 }, 1300, inn).then(() => d.gone()); }
    const guess = guessParts(me.strokes); me.build(); me.depth = .02; cap('종이가 들썩거린다…');
    me.shiver = .05; await wait(500); W.shot({ yaw: -.62, pitch: .16, dist: .84, tx: me.x * .8, ty: clamp(me.y - 2.6, -1, 2) }, 1500); await inflate(me, 1300); me.shiver = 0; W.emit('star', me.x, me.y, .6, { n: 18, sp: 3.4, s: .13 });
    let waiting = true; (async () => { const L = ['네 그림을 요리조리 뜯어보는 중…', '이 선은 다리일까, 꼬리일까?', '심장 자리를 찾는 중…', '거의 다 깨어났어…']; let i = 0; while (waiting) { cap(L[Math.min(i++, 3)]); W.shot({ yaw: i % 2 ? .6 : -.55, pitch: .18, dist: .86, tx: me.x * .8, ty: clamp(me.y - 2.6, -1, 2) }, 3600); me.shiver = .03; await wait(300); me.shiver = 0; await wait(3300); } })();
    let a = await feed.get('alive'); waiting = false;
    const local = !a; a ||= { name: pick(['꿈틀이', '삐뚤이', '낙낙이', '찍찍이']), what: '정체불명의 낙서', hello: guess.leg ? `다리가 ${guess.leg}개나 있네? 고마워!` : '다리가 없네? 뭐, 통통 튀면 되지!', gait: guess.leg ? 'walk' : 'hop', hasEyes: guess.eye > 1 };
    me.name = String(a.name || '낙서').slice(0, 12); me.what = String(a.what || '낙서').slice(0, 24); me.nature = String(a.nature || '').slice(0, 30); me.gait = /^(walk|hop|fly|roll|slither)$/.test(a.gait) ? a.gait : 'walk'; if (me.gait === 'roll') me.gait = 'hop';
    if (!local && a.parts && typeof a.parts === 'object') { me.strokes.forEach(s => s.part = 'body'); for (const [k, v] of Object.entries(a.parts)) if (Array.isArray(v) && kindOf(k) !== 'body') v.forEach(i => { if (me.strokes[i]) me.strokes[i].part = k.slice(0, 12); }); if (me.strokes.every(s => kindOf(s.part) !== 'body')) me.strokes[0].part = 'body'; me.build(); }
    if (!a.hasEyes) { const f = Array.isArray(a.face) && a.face.length > 1 ? [(num(a.face[0], 50) / 100 - .5) * 1.16, (num(a.face[1], 35) / 100 - .5) * 1.16] : me.face; me.addEyes(clamp(f[0], -me.w / 2 + .09, me.w / 2 - .09), clamp(f[1], -me.h / 2 + .05, me.h / 2 - .05), .085); me.eyePop = 0; sfx.pop(); await go(me, { eyePop: 1 }, 700, elastic); }
    me.max = me.hp = 100; sfx.up(); W.emit('paper', me.x, me.top, .5, { n: 60, sp: 4, vy: 4, s: .13, life: 2.2 }); W.word(me.name, me.x, Math.max(.2, me.y - me.h * me.size * .62), { color: '#2b6be4', size: 2.3, burst: false, ms: 2600, z: 1.6 }); cap(`${me.what}, 「${me.name}」 탄생!`);
    go(me, { yaw: me.yaw + TAU }, 1300, out).then(() => me.yaw = 0); await wait(1100); say(me, a.hello, 5200); await wait(2300); used = []; best = null; foes = old ? foes : []; remember();
    W.shot({}, 1000); await toHome(me, 900, 1.8); await land(me); await meet(feed);
  }

  // ── 2. AI가 상대를 그린다 ──
  const localFoe = () => { const f = pick(LOCAL_FOES.filter(q => !foes.includes(q.foe.name)).concat(foes.length > 2 ? LOCAL_FOES : [])); return Feed.of([f.foe, ...f.art, ...pick(LOCAL_THREATS)]); };
  async function meet(feed) {
    let f = null, busy = true; (async () => { let i = 0; while (busy) { if (i++) cap(pick(['AI가 연필을 깎는 중…', 'AI가 네 천적을 구상하는 중…', 'AI가 종이를 노려보는 중…'])); await wait(2600); } })();
    f = await feed.get('foe'); busy = false; if (!f) { feed = localFoe(); f = await feed.get('foe'); }
    foe = new Actor([], homeX(), S() * .55, S()); foe.gait = /^(walk|hop|fly|slither)$/.test(f.gait) ? f.gait : 'walk'; foe.yaw = 0;
    Object.assign(foe, { name: String(f.name || '라이벌').slice(0, 12), what: String(f.what || '낙서').slice(0, 24), weak: String(f.weak || '').slice(0, 20), max: 90 + streak * 20, big: 1 + Math.min(.24, streak * .06) }); foe.hp = foe.max;
    cap(AI.state === 'on' ? '이번엔 AI가 그린다. 잘 봐!' : '이번엔 상대가 나타날 차례. 잘 봐!'); W.shot({ dist: .8, tx: homeX() * .45, ty: -.7, yaw: .16 }, 900); me.look = foe; foe.seed = 0;
    await strokesInto(feed, foe); if (foe.strokes.length < 3) { const l = pick(LOCAL_FOES); foe.name = l.foe.name; foe.what = l.foe.what; foe.weak = l.foe.weak; f = l.foe; for (const s of l.art) await foe.drawLive(toStroke(s)); }
    W.pencil.visible = false; foe.settle(); if (!foe.strokes.some(s => kindOf(s.part) === 'eye')) foe.addEyes(foe.face[0], foe.face[1], .08);
    await W.shot({ yaw: .7, pitch: .12, dist: .62, tx: homeX(), ty: -.7 }, 700); foe.look = me; await go(foe, { y: foe.y + 1.2, sy: 1.15, sx: .9 }, 260, out); await go(foe, { y: foe.stand, sy: 1, sx: 1 }, 220, inn); await land(foe);
    W.word(foe.name, foe.x, .3, { burst: false, size: 2.2, ms: 2400, z: 1.6 }); cap(`${foe.what}, 「${foe.name}」 등장!`); say(foe, f.taunt, 4600); await wait(2300); W.shot({}, 900); await toHome(foe, 500, 0);
    $('bars').hidden = false; bars(); refresh(); await foretell(feed);
  }
  async function strokesInto(feed, a) { let o, n = 0; while ((o = await feed.peek()) && (o.t === 's' || !/^(foe|threat|judge|alive)$/.test(o.t))) { await feed.next(); const s = o.t === 's' && toStroke(o); if (s && n++ < 26) { sfx.scratch(); await a.drawLive(s); } } }
  // 상대의 다음 공격을 예고하고, 무기를 그려 띄워 둔다
  async function foretell(feed) {
    let busy = true; (async () => { await wait(900); if (busy) cap(`${foe.name}가 다음 공격을 궁리 중…`); })(); threat = await feed.get('threat'); busy = false; if (!threat) { const L = LOCAL_THREATS.filter(t => !weapon || t[0].what !== weapon.what); feed = Feed.of(pick(L)); threat = await feed.get('threat'); }
    threat = { what: String(threat.what || '필살기').slice(0, 16), line: String(threat.line || '각오해!').slice(0, 60), move: threat.move, fx: threat.fx, power: clamp(num(threat.power, 6), 3, 10), sfx: String(threat.sfx || '쾅').slice(0, 6) };
    say(foe, threat.line, 7000); weapon = new Actor([], foe.x - S() * .62, Math.min(foe.top + S() * .3, 5.7), S() * .52); weapon.what = threat.what; weapon.z = .5; const w = weapon;
    weaponDone = strokesInto(feed, w).then(() => { if (w.strokes.length < 1) w.strokes.push(toStroke({ e: [50, 50, 40, 40], f: '#ffb800' })); w.settle(); W.pencil.visible = false; hover(w); });
    cap(`예고: ${threat.what}! 막을 것, 받아칠 것, 뭐든 종이 위에 그려봐.`); W.shot({}, 300); setPhase('draw'); snapshot();
  }
  async function hover(w) { const y = w.y; while (weapon === w && W.actors.has(w)) { if (phase === 'draw' || phase === 'busy' && !w.fired) { w.y = y + Math.sin(W.t * 2.4) * .12; w.yaw = Math.sin(W.t * 1.3) * .5; } if (w.fired) return; await wait(16); } }

  // ── 3. 매 턴: 그린 것이 튀어나와 작동한다 ──
  function where(it) { const f = Math.abs(it.x - foe.x) < foe.size * .55, m = Math.abs(it.x - me.x) < me.size * .55; const v = it.y > (f ? foe : me).top ? '머리 위' : it.y < 1 ? '발밑' : '몸에 겹치게'; return f ? `상대 ${v}` : m ? `내 캐릭터 ${v}` : it.y < 2 ? '둘 사이 바닥' : '둘 사이 공중'; }
  function localJudge(it) {
    const c = {}; it.strokes.forEach(s => c[s.c] = (c[s.c] || 0) + s.p.length); const k = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0], i = PENS.findIndex(p => p[1] === k), fx = ['ink', 'fire', 'electric', 'leaf', 'water', 'star', 'heart'][i], w = where(it), beats = { fire: 'water', water: 'electric', ice: 'fire', smoke: 'star' }[threat.fx] === fx;
    const move = /내 캐릭터/.test(w) ? (fx === 'heart' ? 'heal' : 'shield') : /상대 머리/.test(w) ? (fx === 'water' || fx === 'fire' ? 'rain' : 'drop') : /발밑|바닥/.test(w) ? 'trap' : pick(['throw', 'spray', 'throw']);
    return { what: PENS[i][0] + ' 낙서', line: `모양과 색만 보고 판정했어. ${w}에 그린 ${PENS[i][0]} 낙서가 움직인다!`, move, fx, fit: clamp(3 + it.strokes.length * .5 + (beats ? 3 : 0), 0, 9), wit: rnd(2, 6), guard: beats ? 80 : move === 'shield' ? 75 : 20, status: 'none', slot: 'hand', sfx: pick(['퍽', '쾅', '철썩']), mine: '받아라!', foe: '으악!' };
  }
  async function turn() {
    round++; setPhase('busy'); const strokes = ink.map(s => ({ ...s })), shotP = sceneShot(), clip = crop(strokes); const it = lift(); props.push(it); const wh = where(it);
    const feed = feedNow = AI.ask(Prompts.turn({ me, foe, threat, used, where: wh, img: AI.images > 1, coords: describe(strokes, W.VW, VH) }), [clip, shotP], failMsg);
    me.look = foe.look = it; it.shiver = .03; W.shot({ yaw: -.3, pitch: .1, dist: .82, tx: it.x * .5, ty: -.3 }, 1000); await inflate(it, 800);
    let busy = true; (async () => { let i = 0; while (busy) { if (i) cap(['음… 이건 뭘까?', `${foe.name}도 고개를 갸웃한다.`, 'AI가 진지하게 판정하는 중…', '물리 법칙을 살짝 고치는 중…'][(i - 1) % 4]); if (i === 1) say(foe, pick(['그게 뭔데?', '설마 그걸로?', '어… 잠깐만.'])); i++; await wait(2300); } })(); (async () => { while (busy) { it.yaw += .02; await wait(16); } })();
    let j = await feed.get('judge'); busy = false; j ||= localJudge(it); it.shiver = 0; it.yaw = 0;
    const fit = clamp(num(j.fit, 4), 0, 10), wit = clamp(num(j.wit, 3), 0, 10), what = String(j.what || '낙서').slice(0, 16), mv = MOVE[j.move] ? j.move : 'throw', fx = FX[j.fx] ? j.fx : null, guard = clamp(num(j.guard, 0), 0, 100) / 100; let dmg = Math.round(5 + fit * 1.9 + wit * 1.3);
    used.push(what); if (used.length > 12) used.shift(); sfx.up(); W.word(what, it.x, Math.min(it.top + .7, 7), { burst: false, color: '#2b6be4', size: 1.9, ms: 1500 }); cap(String(j.line || what).slice(0, 110)); say(me, j.mine, 3000); await wait(1500);
    const power = dmg; if (mv === 'shield') dmg = Math.round(dmg * .35); if (mv === 'heal') { const h = Math.round(dmg * .9); me.hp = Math.min(me.max, me.hp + h); dmg = 0; j.heal = h; }
    me.look = foe; foe.look = me; await MOVE[mv](it, me, foe, { dmg, fx, sfx: String(j.sfx || '쾅').slice(0, 6), heal: j.heal, slot: j.slot, big: power > 26 });
    if (!best || power > best.p) best = { p: power, what }; let st = /^(asleep|frozen|love|dizzy|shrunk|burn)$/.test(j.status) && fit >= 6 ? j.status : ''; const skip = /asleep|frozen|love/.test(st) && !lastSkip; if (/asleep|frozen|love/.test(st) && lastSkip) st = 'dizzy'; lastSkip = skip; bars();
    if (foe.hp <= 0) { feed.ctl.abort(); return win(); }
    if (dmg) say(foe, j.foe, 3200); if (st) { foe.status = st; if (st === 'shrunk') go(foe, { size: foe.size * .6, y: foe.h * foe.size * .3 }, 500, elastic); if (st === 'frozen') { foe.ice = new T3.Mesh(new T3.BoxGeometry(foe.w + .14, foe.h + .12, .75), new T3.MeshPhysicalMaterial({ color: col('#9fe0ff'), transparent: true, opacity: .42, roughness: .04, clearcoat: 1 })); foe.body.add(foe.ice); } }
    await wait(1200); W.shot({}, 700); await weaponDone; weapon.fired = true;
    if (skip) { cap(`${foe.name}, ${{ asleep: '쿨쿨 자느라', frozen: '꽁꽁 얼어서', love: '반해 버려서' }[st]} 공격을 못 했다!`); await wait(1500); const w = weapon; go(w, { y: w.h * w.size / 2, rot: 1.4 }, 420, inn).then(() => go(w, { size: .01 }, 400)).then(() => w.gone()); await wait(600); }
    else { const base = 8 + threat.power * 1.7, d = Math.max(guard > .95 ? 0 : 1, Math.round(base * (1 - guard) * (st === 'shrunk' || st === 'dizzy' ? .6 : 1))); cap(`${foe.name}의 ${threat.what}!`); const wall = props.find(p => p.shield); await MOVE[MOVE[threat.move] && !/shield|heal|ride|wear|trap/.test(threat.move) ? threat.move : 'throw'](weapon, foe, me, { dmg: d, fx: FX[threat.fx] ? threat.fx : null, sfx: threat.sfx, wall: guard >= .5 ? wall : null }); bars(); if (guard >= .5 && d < base * .6) cap(`${what} 덕분에 ${d ? '피해를 크게 줄였다!' : '완벽하게 막아냈다!'}`); await wait(900); }
    for (const p of props) go(p, { size: .01, y: .1 }, 350, inn).then(() => p.gone()); props = []; if (foe.ice) { foe.body.remove(foe.ice); foe.ice = null; W.emit('ice', foe.x, foe.y, .5, { n: 24, sp: 4 }); } const shr = foe.status === 'shrunk'; foe.status = ''; if (shr) toHome(foe, 400, 0); else go(foe, { x: homeX(), y: foe.stand, rot: 0 }, 250); if (me.hp > 0) go(me, { x: -homeX(), y: me.stand, rot: 0 }, 250);
    if (me.hp <= 0) { feed.ctl.abort(); return lose(); } await foretell(feed);
  }

  // ── 동작들: it=물건, A=쓰는 쪽, B=당하는 쪽 ──
  async function impact(B, o) {
    const bl = o.wall && W.actors.has(o.wall) ? o.wall : B, side = B === me ? -1 : 1, c = { fire: '#ff6a00', electric: '#ffd400', water: '#2b8be4', ice: '#7fd6ff', heart: '#ff4f8b' }[o.fx] || '#ffb800'; W.slow = CALM ? 1 : .12; W.shake = .12 + o.dmg / 90; W.boom(c, bl.x, bl.y, 3.4); sfx.hit(o.dmg);
    W.emit(o.fx || 'ink', bl.x, bl.y, .6, { n: 34, sp: 5, vy: 2, s: .2 }); W.emit('smoke', bl.x, bl.y, .3, { n: 10, sp: 2.5, s: .26 }); W.ring(bl.x, 0, c); W.word(o.sfx, bl.x - side * .3, Math.min(bl.y + .9, 6), { size: o.big ? 2.9 : 2.1, ms: 850 });
    if (bl !== B) { go(bl, { x: bl.x + side * .3 }, 90, out).then(() => go(bl, { x: bl.x - side * .3 }, 300, elastic)); }
    if (!o.dmg) return wait(500); B.hp = Math.max(0, B.hp - o.dmg); bars(); setTimeout(() => W.word('-' + o.dmg, B.x + side * .5, Math.min(B.top + .5, 7), { burst: false, size: 1.9, ms: 1200 }), 160);
    const x = B.x; B.sx = .72; B.sy = 1.2; go(B, { sx: 1, sy: 1 }, 700, elastic); await go(B, { x: x + side * (.35 + o.dmg / 55), rot: -side * .28 }, 130, out); await go(B, { x, rot: 0 }, 420, back);
  }
  const fit2 = (it, k = .62) => Math.min(it.size, S() * k), aim = (B, o) => o.wall && W.actors.has(o.wall) ? o.wall : B;
  const fade = it => go(it, { size: .01 }, 260, inn).then(() => { props = props.filter(p => p !== it); it.gone(); });
  const MOVE = {
    async throw(it, A, B, o) { const d = A === me ? 1 : -1, T = aim(B, o), z = fit2(it); await go(it, { x: A.x + d * A.size * .35, y: A.top + .35, z: .6, size: z, rot: 0, yaw: 0 }, 480); A.rot = 0; await go(A, { rot: d * .3, sx: 1.08 }, 260, out); sfx.whoosh(); go(A, { rot: 0, sx: 1 }, 400, elastic); W.shot({ dist: .74, tx: T.x * .55, ty: -.6, yaw: d * .3 }, 520); const tr = trail(it, o.fx); await go(it, { x: T.x - d * .2, y: T.y, rot: -d * TAU * 1.5 }, 540, x => x * x * .4 + x * .6, 1.6); tr(); impact(B, o).then(() => 0); await wait(330); fade(it); await wait(700); },
    async drop(it, A, B, o) { const T = aim(B, o), z = Math.min(it.size * 1.4, S() * .85); await go(it, { x: T.x, y: 11, z: .3, size: z, rot: 0 }, 620, inn); W.shot({ pitch: .12, dist: .8, tx: T.x * .5, ty: -.4 }, 500); await wait(280); sfx.whoosh(); await go(it, { y: T.top + it.h * z * .3, rot: rnd(-.2, .2) }, 300, inn); it.sy = .6; go(it, { sy: 1 }, 500, elastic); go(B, { sy: .4, sx: 1.4 }, 70).then(() => go(B, { sy: 1, sx: 1 }, 700, elastic)); o.big = true; impact(B, o); await wait(420); const side = B === me ? -1 : 1; await go(it, { x: it.x + side * 1.6, y: it.h * z * .5, rot: -side * 1.2 }, 420, inn, 1); await fade(it); },
    async spray(it, A, B, o) { const d = A === me ? 1 : -1, T = aim(B, o), z = fit2(it, .55), k = o.fx || 'star'; await go(it, { x: A.x + d * A.size * .55, y: Math.max(A.y, .8), z: .5, size: z, rot: 0 }, 500, back); W.shot({ yaw: d * .5, dist: .74, tx: d * .5, ty: -.9 }, 700); it.shiver = .035; const dist = Math.abs(T.x - it.x); for (let i = 0; i < 26; i++) { W.emit(k, it.x + d * z * .4, it.y, .6, { n: 5, vx: d * dist * 1.75, vy: .5, sp: .9, g: k === 'water' || k === 'ink' ? 2.5 : .2, s: .2, life: .62 }); if (i % 5 === 0) { noise(.18, 1300, .12, 'bandpass'); W.boom({ fire: '#ff7a1a', electric: '#ffe25e', ice: '#9fe0ff', water: '#66bdff' }[k] || '#ffd02e', it.x + d * dist * .5, it.y, 2); } if (i > 9) B.shiver = .05; if (i === 18) impact(B, o); await wait(52); } B.shiver = it.shiver = 0; await wait(350); fade(it); await wait(300); },
    async rain(it, A, B, o) { const T = aim(B, o), z = fit2(it, .75), k = o.fx || 'star'; await go(it, { x: T.x, y: Math.min(T.top + 1.6, 6.8), z: .2, size: z, rot: 0 }, 650, back); W.shot({ pitch: .1, dist: .78, tx: T.x * .55, ty: 0 }, 700); for (let i = 0; i < 30; i++) { W.emit(k, it.x, it.y - it.h * z * .4, .2, { n: 5, r: z * .4, vy: -5, sp: .5, g: 9, s: .17, life: .95 }); if (i % 6 === 0) noise(.2, 2400, .08, 'highpass'); if (i > 8) B.shiver = .045; if (i === 20) impact(B, o); await wait(50); } B.shiver = 0; await wait(300); fade(it); await wait(300); },
    async shield(it, A, B, o) { const d = A === me ? 1 : -1, z = clamp(it.size, S() * .55, S() * .85); it.shield = true; await go(it, { x: A.x + d * A.size * .62, y: it.h * z / 2, z: .5, size: z, rot: 0, yaw: d * .5 }, 600, back); W.ring(it.x, .5, '#2b6be4'); W.emit(o.fx || 'star', it.x, it.y, .7, { n: 16, sp: 2.4, s: .13 }); land(it); W.word(o.sfx, it.x, it.top + .6, { size: 2, ms: 800 }); await wait(500); if (o.dmg) { await go(it, { x: it.x + d * .6 }, 120, out); for (let i = 0; i < 9; i++) W.emit('star', it.x, it.y, .5, { vx: (B.x - it.x) * 2, sp: .5, life: .5 }); go(it, { x: it.x - d * .6 }, 400); await wait(320); await impact(B, { ...o, sfx: '팅!' }); } },
    async heal(it, A, B, o) { const z = fit2(it, .6); await go(it, { x: A.x, y: Math.min(A.top + .9, 6.6), z: .5, size: z, rot: 0 }, 600, back); W.shot({ dist: .66, tx: A.x * .8, ty: -.7, yaw: -.35 }, 700); go(it, { yaw: TAU * 2 }, 1100); for (let i = 0; i < 14; i++) { W.emit(o.fx || 'heart', A.x, .3, .5, { n: 2, r: A.size * .4, vy: 2.6, sp: .5, s: .17, g: -1 }); await wait(65); } sfx.up(); bars(); W.word('+' + o.heal, A.x, A.top + .4, { burst: false, color: '#21a04a', size: 2.3, ms: 1300 }); go(A, { sx: 1.18, sy: 1.18 }, 140).then(() => go(A, { sx: 1, sy: 1 }, 700, elastic)); await go(it, { y: A.y, size: .01 }, 420, inn); await fade(it); await wait(500); },
    async ally(it, A, B, o) { const d = A === me ? 1 : -1, z = clamp(it.size, S() * .4, S() * .7); if (!it.eyes) { it.addEyes(it.face[0], it.face[1], .09); it.eyePop = 0; go(it, { eyePop: 1 }, 500, elastic); } it.look = B; guessParts(it.strokes); it.build(); await go(it, { x: A.x + d * A.size * .6, y: it.h * z / 2, z: .7, size: z, rot: 0, yaw: d * .5 }, 500, inn); await land(it); W.shot({ yaw: d * .5, dist: .74, tx: B.x * .5, ty: -.9 }, 800); it.gait = 'hop'; it.walk = 1; await go(it, { x: B.x - d * B.size * .6 }, 850); it.walk = 0; const p = Math.floor(o.dmg / 3); for (let i = 0; i < 3; i++) { const x = it.x; await go(it, { x: x + d * .55, rot: -d * .3 }, 120, inn, .5); impact(B, { ...o, dmg: i < 2 ? p : o.dmg - 2 * p, sfx: i < 2 ? pick(['퍽', '콩', '팍']) : o.sfx }); await go(it, { x, rot: 0 }, 240, out); } await wait(300); W.emit('smoke', it.x, it.y, .5, { n: 14, sp: 2 }); await fade(it); },
    async trap(it, A, B, o) { const d = A === me ? 1 : -1, z = clamp(it.size, S() * .5, S() * .8); await go(it, { x: B.x - d * B.size * .7, y: .16, z: .4, size: z, rot: 0, tilt: -1.35 }, 550, inn); W.ring(it.x, .4, '#e8332a'); W.shot({ pitch: .22, dist: .74, tx: B.x * .7, ty: -1 }, 700); await wait(350); const x = B.x, y = B.y; B.walk = 1; await go(B, { x: it.x }, 520); B.walk = 0; impact(B, o); await wait(90); go(B, { rot: -d * TAU }, 760).then(() => B.rot = 0); await go(B, { x, y: y + .001 }, 780, out, 2.6); B.y = y; B.x = x; await land(B); await fade(it); },
    async ride(it, A, B, o) { const d = A === me ? 1 : -1, z = clamp(it.size, S() * .6, S() * .85), hx = A.x, hy = A.y; await go(it, { x: A.x, y: it.h * z / 2, z: .1, size: z, rot: 0, yaw: d * .3 }, 480, inn); await go(A, { y: hy + it.h * z * .62 }, 420, back); W.shot({ yaw: d * .42, dist: .78, tx: 0, ty: -.6 }, 500); await Promise.all([go(it, { x: hx - d * .8 }, 380, out), go(A, { x: hx - d * .8, rot: d * .15 }, 380, out)]); sfx.whoosh(); const tr = trail(it, o.fx || 'smoke'); await Promise.all([go(it, { x: B.x - d * .7 }, 380, inn), go(A, { x: B.x - d * .7, rot: -d * .2 }, 380, inn)]); tr(); o.big = true; impact(B, o); await wait(350); fade(it); A.walk = 1; await go(A, { x: hx, y: hy, rot: 0 }, 620, io, 1.2); A.walk = 0; await wait(200); },
    async wear(it, A, B, o) { const d = A === me ? 1 : -1, hx = A.x, z = S() * .5; await go(it, { x: A.x + d * A.size * .4, y: A.y + (o.slot === 'head' ? A.h * A.size * .5 : 0), z: 1, size: z, rot: TAU }, 620, back); props = props.filter(p => p !== it); A.wear(it, o.slot); W.emit('star', A.x, A.y, .8, { n: 20, sp: 3, s: .13 }); sfx.up(); await go(A, { sx: 1.16, sy: 1.16 }, 160, out); go(A, { sx: 1, sy: 1 }, 500, elastic); await wait(300); W.shot({ yaw: d * .4, dist: .72, tx: B.x * .5, ty: -.7 }, 500); await go(A, { x: hx - d * .5, rot: d * .2 }, 300, out); sfx.whoosh(); A.walk = 1; await go(A, { x: B.x - d * B.size * .55, rot: -d * .3 }, 330, inn, .8); A.walk = 0; impact(B, o); go(A, { yaw: A.yaw + TAU }, 420).then(() => A.yaw -= TAU); await wait(480); await go(A, { x: hx, rot: 0 }, 560, io, 1.4); },
    async trick(it, A, B, o) { const z = fit2(it, .6), k = o.fx || 'note'; await go(it, { x: B.x - (A === me ? 1 : -1) * B.size * .75, y: Math.max(B.y, 1.2), z: 1, size: z, rot: 0 }, 600, back); W.shot({ dist: .68, tx: B.x * .75, ty: -.7, yaw: .4 }, 700); go(it, { yaw: it.yaw + TAU * 2 }, 1500); for (let i = 0; i < 20; i++) { const a = i * .8; W.emit(k, B.x + Math.cos(a) * B.size * .5, B.y + Math.sin(i * .5) * .8, Math.sin(a) + .5, { n: 2, sp: .5, s: .17, vy: 1 }); B.rot = Math.sin(i * .9) * .22; if (i % 4 === 0) beep(420 + i * 30, .12, 'sine', .1, 700); await wait(70); } B.rot = 0; await impact(B, o); await fade(it); }
  };
  function trail(it, k) { let on = true; (async () => { while (on) { W.emit(k || 'smoke', it.x, it.y, it.z, { n: 3, sp: .5, s: .15, g: 0, life: .5 }); await wait(24); } })(); return () => { on = false; }; }

  // ── 4. 끝 ──
  const btn = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { wake(); $('panel').hidden = true; f(); }; return b; };
  function panel(t, x, list) { $('pTitle').textContent = t; $('pText').textContent = x; $('pBtns').replaceChildren(...list.map(l => btn(...l))); $('panel').hidden = false; $('pBtns').firstChild.focus({ preventScroll: true }); refresh(); }
  const dropWeapon = () => { const w = weapon; weapon = null; if (w) { w.fired = true; weaponDone.then(() => W.actors.has(w) && w.explode()); } props.forEach(p => p.gone()); props = []; };
  async function win() {
    streak++; foes.push(foe.name); say(foe, '이럴 수가… 선이… 풀린다…', 1600); W.shot({ dist: .66, tx: foe.x * .85, ty: -.7, yaw: .5 }, 700); foe.shiver = .08; foe.status = ''; await wait(1300); foe.shiver = 0; W.slow = .1; W.shake = .5; W.boom('#ffb800', foe.x, foe.y, 5); sfx.hit(40); W.word('펑!', foe.x, foe.y + 1, { size: 3.6, ms: 1100 }); W.emit('ink', foe.x, foe.y, .5, { n: 40, sp: 6 }); W.ring(foe.x, 0, '#e8332a'); foe.explode(); dropWeapon(); await wait(900);
    sfx.win(); W.shot({ yaw: -.55, pitch: .06, dist: .62, tx: me.x * .5, ty: -.6 }, 1200); W.emit('paper', me.x, 6, 1, { n: 140, sp: 5, r: 2.2, s: .14, life: 3.6 }); me.look = { x: 0, y: 5 }; go(me, { x: 0 }, 600, io, 1.2); remember(true); say(me, '봤지? 나 낙서야!', 3500); for (let i = 0; i < 3; i++) await go(me, { yaw: me.yaw + TAU }, 520, io, 1); $('bars').hidden = true; phase = 'over';
    panel(`${me.name} 승리!`, `${streak}연승. 최고의 한 방은 「${best ? best.what : '낙서'}」, 위력 ${best ? best.p : 0}.`, [['더 센 상대 만나기', next], ['덧그려서 진화시키기', evolve], ['새 낙서 그리기', fresh]]);
  }
  async function lose() { say(me, '나… 지워지나 봐…', 1500); W.shot({ dist: .66, tx: me.x * .85, ty: -.7, yaw: -.4 }, 700); me.shiver = .06; await wait(1300); const kept = keep(); W.slow = .1; W.shake = .4; sfx.down(); W.word('와르르', me.x, me.y + 1, { size: 3 }); me.explode(); dropWeapon(); await wait(900); say(foe, '하하! 지우개도 필요 없군.', 3500); await W.shot({ dist: .9 }, 900); $('bars').hidden = true; phase = 'over'; const s = streak; streak = 0; panel('선이 다 풀렸다', `${foe.name}의 승리. ${s ? s + '연승에서 멈췄어. ' : ''}하지만 낙서는 다시 그리면 그만이지.`, [['같은 낙서로 다시 도전', () => revive(kept)], ['새 낙서 그리기', fresh]]); }
  const keep = () => ({ ...me.data(), name: me.name, what: me.what, nature: me.nature, worn: [] });
  function summon(d) { if (me && W.actors.has(me)) me.gone(); me = Actor.from(d, -homeX(), 9, S()); Object.assign(me, { name: d.name, what: d.what, nature: d.nature, max: 100, hp: 100 }); me.yaw = .32; return go(me, { y: me.stand }, 420, inn).then(() => land(me)); }
  async function revive(d) { setPhase('busy'); if (foe && W.actors.has(foe)) foe.gone(); foe = null; used = []; best = null; W.shot({}, 400); await summon(d); next(); }
  async function next() { setPhase('busy'); round++; used = []; best = null; lastSkip = false; me.hp = me.max; me.look = null; W.shot({}, 700); await toHome(me, 700, 1); const feed = feedNow = AI.ask(Prompts.foe({ me, foes, streak }), [], failMsg); await meet(feed).catch(oops); }
  async function evolve() { const b = me, s = Math.min(4.2, W.VW * .6), cx = W.VW / 2, cy = 4.7; evolveFrom = me.name; ink = me.strokes.map(q => ({ c: q.c, w: q.w * s, len: .8, p: q.p.map((v, i) => i % 2 ? cy + v * s : cx + v * s) })); b.gone(); me = null; foe = null; await W.shot({}, 500); setPhase('create'); paintInk(); tools(); cap(`${evolveFrom}에게 뿔, 날개, 무기… 뭐든 덧그려서 진화시켜 줘.`); }
  async function fresh() { feedNow && feedNow.ctl.abort(); for (const a of [...W.actors]) a.gone(); me = foe = weapon = demo = null; props = []; ink = []; paintInk(); streak = 0; foes = []; evolveFrom = ''; $('bars').hidden = $('panel').hidden = true; $('bars').hidden = true; $('intro').hidden = false; $('intro').classList.remove('off'); W.shot({}, 500); setPhase('create'); refresh(); cap('빈 종이에 네 캐릭터를 그려줘. 이상할수록 재밌어.'); intro(false); }

  // ── 도감 ──
  const KEY = 'doodle-dex-v1', load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  function remember(won) { const L = load(); let d = L.find(q => q.id === me.id); if (!d) { me.id = Date.now().toString(36); d = { id: me.id, wins: 0 }; L.unshift(d); } Object.assign(d, keep(), { wins: d.wins + (won ? 1 : 0) }); try { localStorage.setItem(KEY, JSON.stringify(L.slice(0, 24))); } catch { } }
  $('dexBtn').onclick = () => {
    const L = load(); $('dexEmpty').hidden = L.length > 0; $('dexList').replaceChildren(...L.map(d => { const b = document.createElement('button'), c = document.createElement('canvas'), n = document.createElement('span'), s = document.createElement('small'); b.type = 'button'; c.width = c.height = 240; const q = c.getContext('2d'); q.setTransform(200, 0, 0, 200, 120, 120); q.lineCap = q.lineJoin = 'round'; d.p.forEach(k => { line2d(q, k); }); n.textContent = d.name; s.textContent = `${d.what}\n${d.wins}승`; b.append(c, n, s); b.title = '이 낙서로 싸우기'; b.disabled = phase === 'busy'; b.onclick = () => { $('dex').close(); wake(); feedNow && feedNow.ctl.abort(); for (const a of [...W.actors]) a.gone(); foe = weapon = demo = null; props = []; ink = []; paintInk(); streak = 0; foes = []; $('intro').hidden = true; $('bars').hidden = $('panel').hidden = true; round++; revive(d).then(() => { }); }; return b; })); $('dex').showModal();
  };
  $('dexX').onclick = () => $('dex').close();

  // ── 첫 화면: 견본 낙서가 스스로 그려지고 돌아다닌다 ──
  async function intro(sweep) {
    const d = demo = new Actor([], 0, 1.55, 2.9), n = round, ok = () => demo === d && round === n; d.seed = 0; if (sweep) { Object.assign(W.cam, { yaw: -.75, pitch: .22, dist: .8 }); W.shot({}, 3800); }
    for (const s of DEMO) { if (!ok()) return; await d.drawLive(toStroke(s)); } if (!ok()) return; W.pencil.visible = false; d.settle(); d.look = { x: 0, y: 5 }; go(d, { y: d.stand }, 300, inn); await wait(320); if (!ok()) return; await land(d); say(d, '안녕! 나 방금 낙서였어.', 3600); await go(d, { yaw: TAU }, 1100, io, 1.2); d.yaw = 0;
    const L = ['너도 하나 그려줘. 심심해.', '감자도 되고, 고양이도 되고.', '다리는 꼭 그려줘. 걷고 싶대.', '못 그려도 돼. 그게 더 세.']; let i = 0;
    while (ok()) { await wait(1600); if (!ok() || ink.length) { await wait(400); continue; } const x = rnd(-1, 1) * Math.min(3.6, W.VW * .28); d.walk = 1; d.yaw = Math.sign(x - d.x) * .7; await go(d, { x }, 1500); d.walk = 0; go(d, { yaw: 0 }, 300); if (ok() && !ink.length && i < 8) say(d, L[i++ % 4], 3400); }
  }

  // ── 이어하기(새 버전이 떠도 판 유지) ──
  let snap = null; function snapshot() { snap = { me: { ...keep(), hp: me.hp }, foe: { ...foe.data(), name: foe.name, what: foe.what, weak: foe.weak, hp: foe.hp, max: foe.max }, streak, foes, used, threat }; }
  const hot = window.claude && window.claude.hot; hot && hot.snapshot && hot.snapshot(() => phase === 'draw' && snap ? JSON.parse(JSON.stringify(snap)) : null);
  async function start(d) {
    const rs = () => { const b = $('stage').getBoundingClientRect(), r = Math.min(devicePixelRatio || 1, 2); W.size(b.width, b.height); u = VH / b.height; cv.width = b.width * r; cv.height = b.height * r; paintInk(); if (phase === 'draw' && me && foe) { toHome(me, 200, 0); toHome(foe, 200, 0); } };
    W.init($('gl')); const ro = new ResizeObserver(rs); ro.observe($('stage')); rs(); W.onFrame = placeBubs; let last = performance.now(); const loop = n => { requestAnimationFrame(loop); const d = (n - last) / 1000; last = n; W.frame(d); }; requestAnimationFrame(loop); if (document.fonts) document.fonts.load('40px Dokdo', '쾅').catch(() => { });
    AI.boot(); if (d && d.me && d.foe) { streak = d.streak; foes = d.foes; used = d.used; round = 1; $('intro').hidden = true; me = Actor.from(d.me, -homeX(), 2, S()); Object.assign(me, d.me, { p: 0, eyes: me.eyes, worn: [], max: 100 }); foe = Actor.from(d.foe, homeX(), 2, S()); const E = foe.eyes; Object.assign(foe, d.foe, { p: 0, eyes: E }); me.look = foe; foe.look = me; me.y = me.stand; foe.y = foe.stand; me.yaw = .32; foe.yaw = -.32; $('bars').hidden = false; bars(); await foretell(Feed.of(LOCAL_THREATS.find(t => t[0].what === d.threat.what) || pick(LOCAL_THREATS))); return; }
    setPhase('create'); intro(true);
  }
  if (!window.THREE) cap('3D 엔진을 불러오지 못했어. 인터넷 연결을 확인하고 새로고침해 줘.');
  else try { hot && hot.ready ? hot.ready(start) : start(hot && hot.data || {}); } catch (e) { console.error(e); cap('이 브라우저에서는 3D를 켤 수 없어. 크롬이나 사파리 최신 버전으로 열어줘.'); }
  window.__game = { get phase() { return phase; }, get me() { return me; }, get foe() { return foe; }, get ink() { return ink; }, W };
}
