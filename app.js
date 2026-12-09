'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  const rk = (r) => RANK[r] || String(r);

  let ws, catalog = null, view = null, lobbyInfo = null, you = 'guest';
  let sel = null;          // كرت محدد بانتظار الهدف
  let mode = null;         // 'discard' | 'heal'
  let healPick = [];
  let helpOpen = false;
  let introPending = false;
  let previewId = null;
  let seenEv = null, flash = null, bannerT = null;
  const APP_VERSION = '1.14.0';
  let serverVer = null, serverBuild = null;
  const token = () => localStorage.getItem('pm-token');

  // ---------- الاتصال ----------
  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    ws.onopen = () => { if (token()) send({ t: 'rejoin', token: token() }); if (voice.on) setTimeout(() => voiceJoin(true), 400); };
    ws.onclose = () => { voiceReset(false); setTimeout(connect, 1500); };
    ws.onmessage = (ev) => onMsg(JSON.parse(ev.data));
  }
  const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const act = (a) => send({ t: 'act', a });

  function onMsg(m) {
    switch (m.t) {
      case 'catalog': catalog = m; if (m.version) { serverVer = m.version; serverBuild = m.build; } renderVersion(); break;
      case 'hello': localStorage.setItem('pm-token', m.token); break;
      case 'gone': localStorage.removeItem('pm-token'); view = null; lobbyInfo = null; voiceReset(true); $('modal').classList.add('hidden'); helpOpen = false; show('home'); renderVoice(); break;
      case 'toast': toast(m.msg); break;
      case 'ice': voice.ice = m.ice; break;
      case 'voice': onVoice(m); break;
      case 'rtc': onRtc(m); break;
      case 'err': toast(m.msg); if (/ارمِ \d/.test(m.msg)) setMode('discard'); break;
      case 'lobby': lobbyInfo = m.room; you = m.you; view = null; renderLobby(); show('lobby'); closeModal(); renderVoice(); break;
      case 'game': you = m.host ? 'host' : 'guest'; view = m.view; view.reveal = m.reveal; $('speedGame').classList.toggle('hidden', !m.host); if (m.speed) $('speedGame').value = m.speed; if (view.ver) { serverVer = view.ver; serverBuild = view.build; renderVersion(); } if (view.winner === null && view.phase === 'play' && localStorage.getItem('pm-intro') !== (view.id || 'g')) introPending = true; renderGame(); show('game'); renderVoice(); break;
      default: break;
    }
  }

  function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); }
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

  function renderVersion() {
    const stale = serverVer && serverVer !== APP_VERSION;
    const txt = `الإصدار ${APP_VERSION}` + (serverBuild ? ` · تحديث ${serverBuild}` : '') + (stale ? ` ⚠️ الخادم ${serverVer}` : '');
    document.querySelectorAll('.verbox').forEach((e) => { e.textContent = txt; e.classList.toggle('stale', !!stale); e.title = stale ? 'نسخة الواجهة تختلف عن نسخة الخادم. أعد رفع كل الملفات أو حدّث الصفحة.' : ''; });
  }

  // ---------- الرئيسية واللوبي ----------
  $('name').value = localStorage.getItem('pm-name') || '';
  const nm = () => { const v = $('name').value.trim() || 'لاعب'; localStorage.setItem('pm-name', v); return v; };
  $('btnCreate').onclick = () => send({ t: 'create', name: nm() });
  $('btnJoin').onclick = () => send({ t: 'join', name: nm(), code: $('code').value });
  // الرمز: أحرف وأرقام كبيرة فقط، وزر الانضمام يُفعَّل عند اكتمال 4 خانات
  const syncJoin = () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); $('btnJoin').disabled = $('code').value.length < 4; };
  $('code').addEventListener('input', syncJoin);
  // رابط الدعوة: ?room=ABCD يملأ الرمز تلقائيًا
  const qRoom = new URLSearchParams(location.search).get('room');
  if (qRoom) { $('code').value = qRoom; }
  syncJoin();
  if (qRoom) setTimeout(() => ($('name').value ? $('btnJoin') : $('name')).focus(), 50);
  const inviteLink = () => `${location.origin}/?room=${lobbyInfo ? lobbyInfo.code : ''}`;
  $('btnCopyCode').onclick = async () => { try { await navigator.clipboard.writeText(lobbyInfo.code); toast('تم نسخ الرمز ✔'); } catch { toast('الرمز: ' + lobbyInfo.code); } };
  $('btnShare').onclick = async () => {
    const data = { title: 'بارود وسراب', text: `انضم إلى غرفتي في لعبة بارود وسراب! الرمز: ${lobbyInfo.code}`, url: inviteLink() };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); toast('تم نسخ رابط الدعوة ✔'); } }
    catch { /* أُلغيت المشاركة */ }
  };
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });
  $('btnAddBot').onclick = () => send({ t: 'addBot' });
  $('speed').onchange = () => send({ t: 'speed', v: $('speed').value });
  $('speedGame').onchange = () => send({ t: 'speed', v: $('speedGame').value });
  $('btnRemoveBot').onclick = () => send({ t: 'removeBot' });
  $('btnStart').onclick = () => send({ t: 'start' });
  $('btnLeave').onclick = () => send({ t: 'leave' });
  $('btnLeave2').onclick = () => { if (confirm('تريد الخروج؟ سيكمل بوت مكانك.')) send({ t: 'leave' }); };
  $('btnHelp').onclick = $('btnHelp2').onclick = () => showGuide('rules');

  function renderLobby() {
    $('roomCode').textContent = lobbyInfo.code;
    const ul = $('members'); ul.textContent = '';
    for (const m of lobbyInfo.members) {
      const li = el('li');
      li.append(el('span', 'av2' + (m.bot ? ' bot' : ''), m.bot ? '🤖' : (m.name || '؟').trim().charAt(0)));
      li.append(el('span', 'nm2', m.name));
      if (m.host) li.append(el('span', 'tag host', 'المضيف'));
      else if (m.bot) li.append(el('span', 'tag', 'بوت'));
      if (you === 'host' && !m.host && !m.bot && m.connected && m.id) { const tb = el('button', 'small', '👑 نقل الإدارة'); tb.onclick = () => { if (confirm(`نقل الإدارة إلى ${m.name}؟`)) send({ t: 'transferHost', id: m.id }); }; li.append(tb); }
      else if (!m.connected) li.append(el('span', 'tag off', 'منقطع'));
      ul.append(li);
    }
    const host = you === 'host';
    $('countTag').textContent = `${lobbyInfo.members.length} من 7`;
    $('btnStart').classList.toggle('hidden', !host);
    $('hostTools').classList.toggle('hidden', !host);
    $('speedBox').classList.toggle('hidden', !host);
    if (lobbyInfo.speed) $('speed').value = lobbyInfo.speed;
    $('waitHost').classList.toggle('hidden', host);
    $('btnStart').disabled = lobbyInfo.members.length < 4;
    $('btnStart').textContent = lobbyInfo.members.length < 4 ? `ابدأ (${lobbyInfo.members.length}/4)` : `ابدأ اللعبة (${lobbyInfo.members.length})`;
  }

  // ---------- أدوات العرض ----------
  const PNAME = (s) => view.players[s].name;

  const SHORT = {
    strike: 'أطلق النار على لاعب', dodge: 'تتفادى طلقة (للرد)', tonic: '+1 ❤️ لك', campfire: '+1 ❤️ للجميع',
    snatch: 'خذ كرتًا من جارك', disarm: 'لاعب يرمي كرتًا', supply: 'اسحب كرتين', windfall: 'اسحب 3 كروت',
    bazaar: 'الكل يختار كرتًا', volley: 'طلقة على الجميع', stampede: 'الكل يرمي طلقة', faceoff: 'مبارزة طلقات',
    ward: 'حماية: ♥ تنقذك', camel: 'أنت أبعد عنهم', spyglass: 'هم أقرب إليك', shackles: 'يفقد دوره غالبًا', keg: 'قد ينفجر عليك!',
  };
  const CAT = {
    strike: ['هجوم', 'atk'], volley: ['هجوم', 'atk'], stampede: ['هجوم', 'atk'], faceoff: ['هجوم', 'atk'],
    snatch: ['سرقة', 'atk'], disarm: ['تعطيل', 'atk'], shackles: ['تعطيل', 'atk'],
    dodge: ['دفاع', 'def'], ward: ['حماية', 'def'], camel: ['حماية', 'def'], spyglass: ['مدى', 'def'],
    tonic: ['علاج', 'heal'], campfire: ['علاج', 'heal'],
    supply: ['سحب', 'draw'], windfall: ['سحب', 'draw'], bazaar: ['سحب', 'draw'], keg: ['فخ', 'atk'],
  };
  const catOf = (type, def) => def.weapon ? ['سلاح', 'gun'] : (CAT[type] || ['', 'draw']);

  function cardEl(c, opts = {}) {
    const def = catalog.cards[c.type];
    const d = el('div', 'card ' + def.kind + (opts.mini ? ' mini' : ''));
    d.title = `${def.name}: ${def.desc}`;
    const cn = el('div', 'cn' + ((c.suit === '♥' || c.suit === '♦') ? ' red' : ''));
    cn.textContent = rk(c.rank) + c.suit;
    const [cl, cc] = catOf(c.type, def);
    d.classList.add('c-' + cc);
    d.append(cn, el('div', 'ic', def.icon), el('div', 'nm', def.name));
    if (!opts.mini) d.append(el('div', 'cat', cl));
    if (def.weapon) d.append(el('div', 'ds', `المدى ${def.weapon}`));
    else if (!opts.mini) d.append(el('div', 'ds', SHORT[c.type] || def.desc));
    return d;
  }

  function canRespond(card) {
    const p = view.pending, me = view.players[view.me];
    if (!p || p.actor !== view.me) return false;
    const jana = me.char === 'jana', t = card.type;
    if (p.type === 'dying') return t === 'tonic';
    if (p.type === 'faceoff' || (p.type === 'respond' && p.kind === 'stampede')) return t === 'strike' || (jana && t === 'dodge');
    if (p.type === 'respond') return t === 'dodge' || (jana && t === 'strike');
    return false;
  }

  function needsTarget(c) {
    if (c.type === 'dodge') return view.players[view.me].char === 'jana';
    return ['strike', 'snatch', 'disarm', 'faceoff', 'shackles'].includes(c.type);
  }

  function targetable(seat) {
    if (!sel) return false;
    const p = view.players[seat];
    if (!p.alive || seat === view.me) return false;
    const t = sel.type === 'dodge' ? 'strike' : sel.type;
    if (t === 'strike') return p.dist <= view.range;
    if (t === 'snatch') return p.dist <= 1;
    if (t === 'shackles') return p.role !== 'warden' && !p.table.some((c) => c.type === 'shackles');
    return true;
  }

  function setMode(m) { mode = (mode === m ? null : m); healPick = []; sel = null; previewId = null; renderGame(); }

  // ---------- عرض اللعبة ----------
  function renderGame() {
    if (!view || !catalog) return;
    if (view.phase === 'pick' || view.phase === 'reveal') { renderPick(); return; }
    $('pick').classList.add('hidden'); document.body.classList.remove('in-pick');
    sfxState();
    const me = view.players[view.me];
    const pd = view.pending;
    trackEvent();
    const myTurn = view.turn === view.me && !pd && view.winner === null && me.alive;
    if (!myTurn) { sel = null; mode = null; healPick = []; }
    if (!myTurn || mode || !view.hand.some((c) => c.id === previewId)) previewId = null;
    if (sel && !me.alive) sel = null;
    if (sel && !view.hand.some((c) => c.id === sel.id)) sel = null;

    // الشريط العلوي
    $('turnInfo').textContent = view.winner !== null ? 'انتهت اللعبة' : `الدور: ${PNAME(view.turn)}`;
    $('deckInfo').textContent = '';
    $('deckCount').textContent = `المجموعة: ${view.deckCount}`;
    const dp = $('discardPile'); dp.textContent = '';
    if (view.discardTop) { dp.append(cardEl(view.discardTop, { mini: true })); dp.append(el('small', '', 'المرمي')); }
    else { dp.append(el('div', 'cardback', '')); dp.lastChild.style.opacity = .3; dp.append(el('small', '', 'المرمي')); }

    renderSeats(me, pd);
    renderLastMove();
    renderMarket();
    renderPrompt(me, pd, myTurn);
    renderMeBox(me);
    renderLog();
    renderMyTable(me);
    renderActions(me, myTurn);
    renderHand(me, myTurn, pd);
    renderGuide(me, pd, myTurn);
    renderPreview(me, myTurn);
    renderModals(me, pd);
    renderChecks();
    renderAbilities();
    maybeIntro();
  }

  // سوق الواحة: يبقى ظاهرًا للجميع مع من اختار ماذا، ويستمر قليلًا بعد آخر اختيار
  let mkN = 0, mkDoneAt = 0, mkTimer = null;
  const MARKET_MS = 7000;
  function renderMarket() {
    const box = $('market'), m = view.market;
    if (!m) { box.classList.add('hidden'); return; }
    if (m.n !== mkN) { mkN = m.n; mkDoneAt = 0; }
    if (m.done && !mkDoneAt) mkDoneAt = Date.now();
    const left = m.done ? MARKET_MS - (Date.now() - mkDoneAt) : 1;
    if (left <= 0) { box.classList.add('hidden'); return; }
    clearTimeout(mkTimer);
    if (m.done) mkTimer = setTimeout(() => { if (view && view.market) renderMarket(); }, left + 50);
    box.classList.remove('hidden'); box.textContent = '';
    box.append(el('div', 'mk-t', `🏺 سوق الواحة — فتحه ${PNAME(m.by)}` + (m.done ? ' (انتهى)' : '')));
    const row = el('div', 'mk-row');
    m.items.forEach((it) => {
      const w = el('div', 'mk-it' + (it.by === null ? '' : ' taken'));
      const c = cardEl(it.card, { mini: true });
      w.append(c, el('small', 'mk-who', it.by === null ? (m.done ? 'لم يؤخذ' : 'متاح') : '✔ ' + (it.by === view.me ? 'أنت' : PNAME(it.by))));
      row.append(w);
    });
    box.append(row);
  }

  let revTimer = null;
  const hearts = (n) => el('span', 'pk-hearts', '♥'.repeat(n));
  function renderPick() {
    const box = $('pick'); box.classList.remove('hidden'); box.textContent = '';
    clearInterval(revTimer);
    document.body.classList.add('in-pick');
    const reveal = view.phase === 'reveal';
    if (!reveal && !localStorage.getItem('pm-tour') && !helpOpen) { showTour(() => {}); }
    const me = view.players[view.me];
    const total = view.players.length, done = view.players.filter((p) => p.picked).length;
    const wrap = el('div', 'pk-wrap'); box.append(wrap);

    // الرأس: المرحلة + العنوان + التقدّم
    const head = el('div', 'pk-head');
    head.append(el('span', 'pk-step', reveal ? 'المرحلة ٢ من ٢ · التعارف' : 'المرحلة ١ من ٢ · اختيار الشخصية'));
    head.append(el('h2', '', reveal ? 'تعرّف على الشخصيات' : (me.picked ? 'تم اختيارك ✔' : 'اختر شخصيتك')));
    const sub = el('p', 'pk-sub', reveal ? 'ادرس مزايا الجميع قبل أن تبدأ اللعبة.' : (me.picked ? 'بانتظار بقية اللاعبين…' : 'خذ وقتك. منصبك السرّي يظهر بعد بدء اللعبة.'));
    head.append(sub);
    const prog = el('div', 'pk-prog'); const bar = el('i'); bar.style.width = (reveal ? 100 : (done / total) * 100) + '%'; prog.append(bar); head.append(prog);
    const nPl = (n) => (n === 1 ? 'لاعب واحد' : n === 2 ? 'لاعبان' : `${n} لاعبين`);
    const wPl = (n) => (n === 1 ? 'لاعب واحد' : n === 2 ? 'لاعبين' : `${n} لاعبين`);
    const cnt = el('div', 'pk-count', reveal ? '' : `${done ? 'اختار ' + nPl(done) : 'لم يختر أحد بعد'}، بانتظار ${wPl(total - done)}`);
    head.append(cnt);
    if (reveal && view.reveal !== null && view.reveal !== undefined) {
      const end = Date.now() + view.reveal, ms = Math.max(view.reveal, 1);
      bar.style.transition = 'none'; bar.style.width = '100%'; bar.offsetWidth; // eslint-disable-line no-unused-expressions
      bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%';
      const upd = () => { cnt.textContent = `تبدأ اللعبة بعد ${Math.max(0, Math.ceil((end - Date.now()) / 1000))} ثانية`; };
      upd(); revTimer = setInterval(upd, 250);
    }
    wrap.append(head);

    // الخياران
    if (!reveal && view.options && !me.picked) {
      const row = el('div', 'pk-opts');
      view.options.forEach((id, k) => {
        const ch = catalog.chars[id]; const c = el('div', 'pk-opt');
        c.append(el('span', 'pk-ribbon', k ? 'الخيار الثاني' : 'الخيار الأول'));
        c.append(el('div', 'pk-av big', ch.icon), el('h3', '', ch.name));
        const hp = el('div', 'pk-hp'); hp.append(hearts(ch.hp), el('small', '', `${ch.hp} حياة`)); c.append(hp);
        const ab = el('div', 'pk-ab'); ab.append(el('small', '', 'القدرة'), el('p', '', ch.desc)); c.append(ab);
        const b = el('button', 'primary', 'اختيار هذه الشخصية'); b.onclick = () => act({ type: 'chooseChar', char: id });
        c.append(b); row.append(c);
      });
      wrap.append(row);
    }

    // اللاعبون: من اختار ماذا
    wrap.append(el('h4', 'pk-h4', reveal ? 'اللاعبون وشخصياتهم' : 'اللاعبون'));
    const grid = el('div', 'pk-grid');
    view.players.forEach((p) => {
      const card = el('div', 'pk-card' + (p.picked ? ' ok' : ' wait') + (p.seat === view.me ? ' me' : ''));
      const nm = el('div', 'pk-nm', (p.bot ? '🤖 ' : '') + p.name); if (p.seat === view.me) nm.append(el('span', 'pk-you', 'أنت'));
      if (p.picked && p.char) {
        const ch = catalog.chars[p.char];
        const info = el('div', 'pk-info'); info.append(nm, el('b', 'pk-cn', ch.name));
        const hp = el('div', 'pk-hp'); hp.append(hearts(ch.hp)); info.append(hp, el('p', 'pk-d', ch.desc));
        card.append(el('div', 'pk-av', ch.icon), info);
      } else {
        const info = el('div', 'pk-info'); info.append(nm, el('span', 'pk-wait', 'يختار الآن'), el('span', 'dots', '•••'));
        card.append(el('div', 'pk-av ghost', '؟'), info);
      }
      grid.append(card);
    });
    wrap.append(grid);

    // شريط المضيف
    if (you === 'host') {
      const waiting = view.players.filter((p) => !p.picked);
      if (reveal || waiting.length) {
        const bar2 = el('div', 'pk-host');
        bar2.append(el('small', '', 'أنت المضيف'));
        const b = el('button', 'primary', reveal ? '▶ ابدأ اللعب الآن' : '▶ بدء اللعب الآن');
        b.onclick = () => {
          if (!reveal && !confirm(`لم يختر بعد: ${waiting.map((p) => p.name).join('، ')}.\nسيُختار لهم شخصية تلقائيًا وتبدأ اللعبة. هل تريد المتابعة؟`)) return;
          send({ t: 'startNow' });
        };
        bar2.append(b); box.append(bar2);
      }
    }
  }

  // شريط القدرات الخفيف: غسّان، حمدان، عقاب
  let abSeen = null, abQueue = [], abBusy = false, abTimers = [];
  const cardLabel = (c) => (c ? `${rk(c.rank)}${c.suit}` : '🂠');
  function miniCard(c) {
    const red = c && (c.suit === '♥' || c.suit === '♦') ? ' red' : '';
    return `<span class="mc${c ? ' f' + red : ''}">${c ? cardLabel(c) : '🂠'}</span>`;
  }
  function renderAbilities() {
    const list = view.abilities || [];
    const last = list.length ? list[list.length - 1].n : 0;
    if (abSeen === null) { abSeen = last; return; }
    for (const e of list) if (e.n > abSeen) { abQueue.push(e); abSeen = e.n; }
    if (!abBusy) nextAbility();
  }
  function flyCard(fromEl, toEl, face, delay) {
    const tbl = $('table'); if (!fromEl || !toEl) return;
    const tr = tbl.getBoundingClientRect(), a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    abTimers.push(setTimeout(() => {
      const f = document.createElement('div'); f.className = 'ab-fly' + (face ? ' face' : '');
      if (face) { f.textContent = cardLabel(face); if (face.suit === '♥' || face.suit === '♦') f.style.color = '#c0261c'; }
      f.style.left = (a.left - tr.left + a.width / 2 - 15) + 'px'; f.style.top = (a.top - tr.top + a.height / 2 - 22) + 'px';
      tbl.append(f);
      requestAnimationFrame(() => requestAnimationFrame(() => { f.style.left = (b.left - tr.left + b.width / 2 - 15) + 'px'; f.style.top = (b.top - tr.top + b.height / 2 - 22) + 'px'; f.style.transform = 'scale(.7)'; }));
      setTimeout(() => f.remove(), 1000);
    }, delay));
  }
  function nextAbility() {
    const e = abQueue.shift(); const box = $('abBanner');
    if (!e) { abBusy = false; box.classList.remove('show'); setTimeout(() => { if (!abBusy) box.classList.add('hidden'); }, 400); return; }
    abBusy = true; abTimers.forEach(clearTimeout); abTimers = [];
    const P = view.players, nm = (s) => PNAME(s), mine = e.owner === view.me, victim = e.other === view.me;
    const ch = catalog.chars[P[e.owner].char] || {};
    let t, sub;
    if (e.kind === 'salem') {
      t = mine ? `سحبت ${e.count} ${e.count === 1 ? 'كرتًا' : 'كروت'} بسبب إصابتك` : `${nm(e.owner)} سحب ${e.count} ${e.count === 1 ? 'كرتًا' : 'كروت'}`;
      sub = mine ? 'قدرتك: كرت عن كل نقطة حياة تخسرها' : `خسر ❤️ ${e.lost} فسحب كرتًا عن كل نقطة`;
    } else if (e.kind === 'barak') {
      t = mine ? `أخذت كرتًا من يد ${nm(e.other)}` : victim ? `${nm(e.owner)} أخذ كرتًا من يدك` : `${nm(e.owner)} أخذ كرتًا من يد ${nm(e.other)}`;
      sub = victim && e.cards[0] ? `أُخذ منك: ${cardLabel(e.cards[0])}` : (mine ? 'قدرتك: عند إصابتك تأخذ كرتًا عشوائيًا من المهاجم' : 'بسبب قدرته بعد أن أصابه');
    } else if (e.kind === 'nomad') {
      t = mine ? `أخذت كرتًا من يد ${nm(e.other)}` : victim ? `${nm(e.owner)} أخذ كرتًا من يدك` : `${nm(e.owner)} أخذ كرتًا من يد ${nm(e.other)}`;
      sub = victim && e.cards[0] ? `أُخذ منك: ${cardLabel(e.cards[0])}` : (mine ? 'قدرتك: بدل سحب كرتين تأخذ كرتًا من لاعب قريب' : 'بدل سحب كرتين، أخذ كرتًا من لاعب قريب');
    } else if (e.kind === 'rook') {
      t = mine ? `أخذت ${cardLabel(e.cards[0])} من كومة المرمي` : `${nm(e.owner)} أخذ ${cardLabel(e.cards[0])} من كومة المرمي`;
      sub = mine ? 'قدرتك: بدل المجموعة تأخذ أول كرت من المرمي' : 'الكرت كان ظاهرًا للجميع أعلى المرمي';
    } else if (e.kind === 'doc') {
      t = mine ? 'رميت كرتين واستعدت ❤️' : `${nm(e.owner)} رمى كرتين واستعاد ❤️`;
      sub = mine ? 'قدرتك: كرتان من يدك مقابل نقطة حياة' : 'الكرتان المرميتان ظاهرتان للجميع';
    } else {
      t = mine ? `أخذت كروت ${nm(e.other)}` : victim ? `${nm(e.owner)} أخذ كل كروتك` : `${nm(e.owner)} أخذ كل كروت ${nm(e.other)}`;
      const gear = (e.gear || []).map((g) => catalog.cards[g].icon + ' ' + catalog.cards[g].name).join('، ');
      sub = `${e.count} ${e.count === 1 ? 'كرت' : 'كروت'} من اليد` + (gear ? ` + ${gear}` : '');
    }
    box.innerHTML = `<div class="ab-av">${ch.icon || '⚡'}</div><div class="ab-t"><b>${t}</b><small>${sub}</small></div><div class="ab-cs">${e.cards.slice(0, 4).map(miniCard).join('')}</div><div class="ab-bar"><i></i></div>`;
    box.classList.remove('hidden'); requestAnimationFrame(() => box.classList.add('show'));
    box.onclick = () => { abTimers.forEach(clearTimeout); nextAbility(); };
    const seatEl = (s) => document.querySelector(`#seats .seat[data-seat="${s}"]`);
    const pile = document.querySelector('#piles .cardback') || $('deckCount');
    if (e.kind === 'salem') for (let i = 0; i < Math.min(e.count, 3); i++) flyCard(pile, seatEl(e.owner), mine ? e.cards[i] : null, 500 + i * 200);
    else if (e.kind === 'barak') flyCard(seatEl(e.other), seatEl(e.owner), (mine || victim) ? e.cards[0] : null, 500);
    else if (e.kind === 'nomad') flyCard(seatEl(e.other), seatEl(e.owner), (mine || victim) ? e.cards[0] : null, 500);
    else if (e.kind === 'rook') flyCard($('discardPile') || pile, seatEl(e.owner), e.cards[0], 500);
    else if (e.kind === 'doc') e.cards.forEach((c, i) => flyCard(seatEl(e.owner), $('discardPile') || pile, c, 500 + i * 200));
    else for (let i = 0; i < Math.min(e.count + (e.gear || []).length, 4); i++) flyCard(seatEl(e.other), seatEl(e.owner), null, 500 + i * 180);
    play('ab');
    const bar = box.querySelector('.ab-bar i'); requestAnimationFrame(() => { bar.style.transition = 'transform 2.6s linear'; bar.style.transform = 'scaleX(0)'; });
    abTimers.push(setTimeout(nextAbility, 3000));
  }

  // منصور الكشّاف: لوحة سفلية، اختر كرتين تحتفظ بهما والثالث يعود فوق المجموعة
  let tessKeep = [], tessKey = '';
  function renderTessSheet(pd) {
    const key = pd.cards.map((c) => c.id).join(',');
    if (key !== tessKey) { tessKey = key; tessKeep = []; }
    const sh = $('sheet'); sh.classList.remove('hidden'); sh.textContent = '';
    sh.append(el('div', 'sh-grab'));
    sh.append(el('span', 'sh-who', '🧭 قدرة منصور الكشّاف'), el('h3', '', 'اختر كرتين تحتفظ بهما'), el('p', 'sub', 'الكرت الثالث يعود وحده فوق المجموعة.'));
    const row = el('div', 'sh-cards');
    pd.cards.forEach((c) => {
      const w = el('div', 'sh-cw'); const keep = tessKeep.includes(c.id);
      const e = cardEl(c); e.classList.add(keep ? 'keep' : (tessKeep.length === 2 ? 'back' : 'idle'));
      e.onclick = () => {
        if (tessKeep.includes(c.id)) tessKeep = tessKeep.filter((x) => x !== c.id);
        else { if (tessKeep.length === 2) tessKeep.shift(); tessKeep.push(c.id); }
        renderTessSheet(pd);
      };
      w.append(e, el('span', 'sh-tag ' + (keep ? 'k' : (tessKeep.length === 2 ? 'b' : '')), keep ? '✔ تحتفظ' : (tessKeep.length === 2 ? '↩ يعود للمجموعة' : '')));
      row.append(w);
    });
    sh.append(row);
    const ok = el('button', 'primary', tessKeep.length === 2 ? 'تأكيد' : `تأكيد (${tessKeep.length} من 2)`);
    ok.disabled = tessKeep.length !== 2;
    ok.onclick = () => { const back = pd.cards.find((c) => !tessKeep.includes(c.id)); act({ type: 'pick', cardId: back.id }); };
    sh.append(ok);
  }

  // سحب الفحص: يظهر للجميع، يقلب الكرت تلقائيًا ثم يختفي
  let chSeen = null, chQueue = [], chBusy = false, chTimers = [];
  const CK = {
    keg: { ico: '🛢️', ttl: 'فتيل السراب', rule: '<b>الفحص:</b> كرت غير ♠ من 2 إلى 9 = ينجو، وإلا ينفجر الفتيل (−3 ❤️).',
      ctxMe: 'بدأ دورك والفتيل أمامك', ctxO: (n) => `بدأ دور ${n} والفتيل أمامه`,
      okMe: ['نجوت! لم ينفجر', 'ينتقل الفتيل إلى اللاعب التالي.'], okO: (n) => [`نجا ${n}!`, 'ينتقل الفتيل إلى اللاعب التالي.'],
      noMe: ['💥 انفجر الفتيل!', 'تخسر 3 ❤️.'], noO: (n) => [`💥 انفجر الفتيل على ${n}!`, 'خسر 3 ❤️.'] },
    shackles: { ico: '⛓️', ttl: 'الأصفاد', rule: '<b>الفحص:</b> كرت ♥ = يتحرر ويكمل دوره، وإلا يخسر دوره.',
      ctxMe: 'بدأ دورك وعليك أصفاد', ctxO: (n) => `بدأ دور ${n} وعليه أصفاد`,
      okMe: ['تحرّرت من الأصفاد!', 'تابع دورك.'], okO: (n) => [`تحرّر ${n} من الأصفاد`, 'يكمل دوره.'],
      noMe: ['ما زلت مقيَّدًا', 'تخسر دورك هذه المرة.'], noO: (n) => [`ما زال ${n} مقيَّدًا`, 'يخسر دوره.'] },
    nader: { ico: '🎲', ttl: 'رائد الصدفة', rule: '<b>القاعدة:</b> الكرت الأول مخفي. الثاني إن كان <b>أحمر (♥ / ♦)</b> يُكشف للجميع ويسحب كرتًا ثالثًا، وإلا يبقى مخفيًا.',
      ctxMe: 'سحبت كرتين', ctxO: (n) => `${n} يسحب كرتين`,
      okMe: ['🎉 أحمر! سحبت كرتًا إضافيًا', 'صار في يدك كرت إضافي.'], okO: (n) => [`🎉 كشف ${n} كرتًا أحمر`, 'يسحب كرتًا إضافيًا.'],
      noMe: ['⚫ لم يتحقق الشرط', 'الكرت الثاني يبقى مخفيًا ولا كرت إضافي.'], noO: (n) => [`⚫ لم يتحقق شرط ${n}`, 'الكرت الثاني يبقى مخفيًا.'] },
    ward: { ico: '🧿', ttl: 'تميمة الرمل', rule: '<b>الفحص:</b> كرت ♥ = تنقذ صاحبها وتُلغى الطلقة.',
      ctxMe: 'أُطلقت عليك النار', ctxO: (n) => `أُطلقت النار على ${n}`,
      okMe: ['نجوت! التميمة حمتك', 'أُلغيت الطلقة.'], okO: (n) => [`التميمة أنقذت ${n}`, 'أُلغيت الطلقة.'],
      noMe: ['فشلت التميمة', 'يمكنك الرد بمراوغة، وإلا تخسر ❤️.'], noO: (n) => [`فشلت تميمة ${n}`, 'قد يتلقى الإصابة.'] },
  };
  function renderChecks() {
    const list = view.checks || [];
    const last = list.length ? list[list.length - 1].n : 0;
    if (chSeen === null) { chSeen = last; return; }          // أول تحميل: لا نعرض القديم
    for (const c of list) if (c.n > chSeen) { chQueue.push(c); chSeen = c.n; }
    if (!chBusy) nextCheck();
  }
  function nextCheck() {
    const c = chQueue.shift(); const box = $('checkBox');
    if (!c) { chBusy = false; box.classList.add('hidden'); return; }
    chBusy = true; chTimers.forEach(clearTimeout); chTimers = [];
    const d = CK[c.kind] || CK.ward, me = c.seat === view.me, nm = PNAME(c.seat), nader = c.kind === 'nader', fort = !nader && c.cards.length > 1;
    const res = c.ok ? (me ? d.okMe : d.okO(nm)) : (me ? d.noMe : d.noO(nm));
    const cardHtml = (k, i) => {
      if (nader) {
        const cap = k === null ? ['🔒 الكرت الأول<br>مخفي', '🔒 الكرت الثاني<br>مخفي', '🆕 كرت إضافي<br>مخفي'][i] : (me ? ['🔒 الكرت الأول<br>تراه أنت فقط', c.ok ? '👁️ الكرت الثاني<br>للجميع' : '🔒 الكرت الثاني<br>تراه أنت فقط', '🆕 كرت إضافي<br>لك'][i] : '👁️ الكرت الثاني<br>للجميع');
        const rd = k && (k.suit === '♥' || k.suit === '♦') ? ' red' : '';
        const cls = i === 1 && c.ok ? 'win' : '';
        const front = k ? `<div class="ck-face ck-front${rd}"><div class="r">${rk(k.rank)}</div><div class="s">${k.suit}</div></div>` : '';
        return `<div class="ck-cw ${cls} nd"><div class="ck-flip${k ? '' : ' hid'}"><div class="ck-face ck-back">🂠</div>${front}</div><span class="ck-tag nd-cap">${cap}</span></div>`;
      }
      const red = k.suit === '♥' || k.suit === '♦' ? ' red' : '';
      const cls = fort ? (c.ok ? (i === c.pick ? 'win' : 'lose') : 'fail') : '';
      const tag = fort ? (c.ok ? (i === c.pick ? '✔ المختار' : 'لم يُستخدم') : '✘ فشل') : '';
      return `<div class="ck-cw ${cls}"><div class="ck-flip"><div class="ck-face ck-back">🂠</div><div class="ck-face ck-front${red}"><div class="r">${rk(k.rank)}</div><div class="s">${k.suit}</div></div></div><span class="ck-tag">${tag}</span></div>`;
    };
    const ch = catalog.chars[view.players[c.seat].char];
    box.innerHTML = `<div class="ck-modal">
      <div class="ck-ico">${fort ? ch.icon : d.ico}</div>
      <span class="ck-who ${me ? 'me' : ''}">${me ? '⚠️ عليك أنت' : '👁️ يشاهد الجميع: ' + nm}</span>
      <h3>${d.ttl}</h3><div class="ck-ctx">${me ? d.ctxMe : d.ctxO(nm)}</div>
      <div class="ck-rule">${d.rule}${fort ? `<br><b>${ch.name}:</b> تسحب كرتين وتختار الأنسب.` : ''}</div>
      <div class="ck-stage">${c.cards.map(cardHtml).join('')}</div>
      <div class="ck-res ${nader ? (c.ok ? 'good' : 'neutral') : (c.ok ? 'good' : 'bad')}">${nader ? '' : (c.ok ? '✔ ' : '✘ ')}${res[0]}<small>${res[1]}</small></div>
      <div class="ck-foot"><div class="ck-timer"><i></i></div><button class="ck-x">إغلاق</button></div></div>`;
    box.classList.remove('hidden');
    const flips = box.querySelectorAll('.ck-flip:not(.hid)');
    const done = () => { chTimers.forEach(clearTimeout); box.classList.add('hidden'); nextCheck(); };
    box.querySelector('.ck-x').onclick = done;
    chTimers.push(setTimeout(() => flips.forEach((f, i) => setTimeout(() => f.classList.add('open'), i * 350)), 900));
    chTimers.push(setTimeout(() => { box.querySelector('.ck-res').classList.add('show'); if (c.ok || !nader) play(c.ok ? 'chkOk' : 'chkBad'); const t = box.querySelector('.ck-timer i'); t.style.transition = 'width 2.4s linear'; t.style.width = '0%'; }, 1800));
    chTimers.push(setTimeout(done, 4300));
  }

  // ميزة شخصية أي لاعب
  function showPlayerInfo(p) {
    const ch = catalog.chars[p.char];
    const box = openModal();
    const top = el('div', 'pinfo'); top.append(el('div', 'pi-i', ch.icon), el('h3', '', p.name), el('b', '', ch.name));
    box.append(top);
    box.append(el('p', '', `❤️ الحياة: ${p.hp} / ${p.maxHp}` + (p.alive ? '' : ' (سقط)')));
    box.append(el('p', '', '⚡ الميزة: ' + ch.desc));
    box.append(el('p', 'sub', p.role ? `المنصب: ${catalog.roles[p.role].name}` : 'المنصب: سرّي'));
    if (p.table.length) box.append(el('p', '', '🎒 على الطاولة: ' + p.table.map((c) => catalog.cards[c.type].icon + ' ' + catalog.cards[c.type].name).join('، ')));
    if (p.dist !== null && p.seat !== view.me) box.append(el('p', 'sub', `📏 المسافة إليه: ${p.dist}`));
    const b = el('button', 'primary', 'إغلاق'); b.style.cssText = 'width:auto;margin-top:10px'; b.onclick = closeModal; box.append(b);
  }

  function renderSeats(me, pd) {
    const host = $('seats'); host.textContent = '';
    const n = view.players.length;
    for (const p of view.players) {
      const k = (p.seat - view.me + n) % n;
      const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
      const mob = window.innerWidth <= 820;
      const x = 50 + (mob ? 38 : 43) * Math.cos(a), y = 50 + (mob ? 40 : 41) * Math.sin(a);
      const ch = catalog.chars[p.char];
      const s = el('div', 'seat'); s.dataset.seat = p.seat;
      if (p.seat === view.turn && view.winner === null) s.classList.add('turn');
      if (pd && pd.actor === p.seat) s.classList.add('actor');
      if (!p.alive) s.classList.add('dead');
      if (p.seat === view.me) s.classList.add('me');
      if (flash && Date.now() < flash.until) {
        if (p.seat === flash.by) s.classList.add('flash-by');
        if (p.seat === flash.target) s.classList.add('flash-target');
      }
      if (targetable(p.seat)) { s.classList.add('targetable'); s.onclick = () => chooseTarget(p); }
      else s.onclick = () => showPlayerInfo(p);
      const inf = el('button', 'seat-i', 'ⓘ'); inf.title = 'ميزة الشخصية'; inf.onclick = (e) => { e.stopPropagation(); showPlayerInfo(p); }; s.append(inf);
      s.style.left = x + '%'; s.style.top = y + '%';
      s.append(el('div', 'av', ch.icon));
      s.append(el('div', 'nm', (p.bot ? '🤖 ' : '') + p.name + (view.conn && !view.conn[p.seat] ? ' 📴' : '')));
      s.append(el('div', 'ch', ch.name));
      const hp = el('div', 'hp');
      for (let i = 0; i < p.maxHp; i++) hp.append(el('span', i < p.hp ? '' : 'lost', '♥'));
      s.append(hp);
      const meta = el('div', 'meta');
      meta.append(el('span', '', `🂠 ${p.handCount}`));
      if (p.dist !== null) meta.append(el('span', '', `📏 ${p.dist}`));
      s.append(meta);
      if (p.role) s.append(el('span', 'role ' + p.role, catalog.roles[p.role].name));
      else if (p.alive) { const q = el('span', 'role hidden-r', 'دور سرّي'); s.append(q); }
      if (p.table.length) {
        const g = el('div', 'gear');
        for (const c of p.table) { const e = el('span', '', catalog.cards[c.type].icon); e.title = catalog.cards[c.type].name; g.append(e); }
        s.append(g);
      }
      host.append(s);
    }
  }

  function renderPrompt(me, pd, myTurn) {
    const pr = $('prompt'); pr.textContent = '';
    if (view.winner !== null) { pr.textContent = '🏆 ' + winText(); return; }
    if (!me.alive) { pr.textContent = '☠️ سقطت — تابع المشاهدة'; return; }
    if (pd) {
      const who = PNAME(pd.actor);
      if (pd.actor !== view.me) {
        pr.textContent = pd.type === 'dying' ? `${who} على وشك السقوط…` : `بانتظار ${who}…`;
        return;
      }
      const src = pd.src !== null ? PNAME(pd.src) : '';
      if (pd.type === 'respond' && pd.kind === 'stampede') pr.append(el('div', '', `${src} أطلق الغارة! ارمِ طلقة أو تحمّل.`));
      else if (pd.type === 'respond') pr.append(el('div', '', `${src} يهاجمك! ارمِ ${pd.needed > 1 ? pd.needed + ' مراوغات' : 'مراوغة'} أو تحمّل.`));
      else if (pd.type === 'faceoff') pr.append(el('div', '', `تحدٍّ مع ${PNAME(pd.other)}! ارمِ طلقة أو استسلم.`));
      else if (pd.type === 'dying') pr.append(el('div', '', 'حياتك صفر! ارمِ ماء الواحة لتنجو.'));
      else if (pd.type === 'bazaar') pr.append(el('div', '', 'اختر كرتًا من السوق.'));
      else pr.append(el('div', '', 'اتخذ قرارك.'));
      if (['respond', 'faceoff', 'dying'].includes(pd.type)) {
        const b = el('button', '', pd.type === 'dying' ? 'استسلم' : pd.type === 'faceoff' ? 'استسلم' : 'تحمّل');
        b.onclick = () => act({ type: 'take' }); pr.append(b);
      }
      return;
    }
    if (view.turn !== view.me) { pr.textContent = `دور ${PNAME(view.turn)}…`; return; }
    if (mode === 'discard') pr.textContent = 'اضغط على كرت لرميه.';
    else if (mode === 'heal') pr.textContent = `اختر كرتين للعلاج (${healPick.length}/2).`;
    else if (sel) pr.textContent = `اختر هدف «${catalog.cards[sel.type].name}» (الإطار الأخضر).`;
    else pr.textContent = 'دورك — العب كروتك ثم أنهِ الدور.';
  }

  function winText() {
    return view.winner === 'warden' ? 'فاز الحارس ومعاونوه!' : view.winner === 'raiders' ? 'فاز الغزاة!' : 'فاز المتجوّل!';
  }

  function renderMeBox(me) {
    const b = $('meBox'); b.textContent = '';
    const ch = catalog.chars[me.char];
    b.append(el('div', 'big', ch.icon + ' ' + ch.name));
    b.append(el('div', '', ch.desc));
    const r = catalog.roles[me.role];
    b.append(el('div', '', `دورك: ${r.name} — ${r.desc}`));
    b.append(el('div', '', `مدى سلاحك: ${view.range}`));
    b.lastChild.style.marginTop = '4px';
  }

  function renderLog() {
    const l = $('log'); const atBottom = l.scrollTop + l.clientHeight >= l.scrollHeight - 30;
    l.textContent = '';
    for (const t of view.log) l.append(el('div', '', t));
    if (atBottom) l.scrollTop = l.scrollHeight;
  }

  function renderMyTable(me) {
    const t = $('myTable'); t.textContent = '';
    for (const c of me.table) { const e = cardEl(c, { mini: true }); bindCard(e, c, null); t.append(e); }
  }

  function renderActions(me, myTurn) {
    const a = $('actions'); a.textContent = '';
    if (!me.alive || view.winner !== null) return;
    if (myTurn) {
      const over = view.hand.length - me.hp;
      const end = el('button', 'primary', over > 0 ? `أنهِ الدور (ارمِ ${over})` : 'أنهِ الدور');
      end.style.width = 'auto';
      end.onclick = () => act({ type: 'endTurn' });
      a.append(end);
      const d = el('button', '', mode === 'discard' ? '✖ إلغاء الرمي' : '🗑️ رمي كرت');
      d.onclick = () => setMode('discard'); a.append(d);
      if (me.char === 'doc' && me.hp < me.maxHp && view.hand.length >= 2) {
        const h = el('button', '', mode === 'heal' ? '✖ إلغاء العلاج' : '🩺 عالج (كرتان)');
        h.onclick = () => setMode('heal'); a.append(h);
      }
    }
  }

  function renderHand(me, myTurn, pd) {
    const h = $('hand'); h.textContent = '';
    for (const c of view.hand) {
      const d = cardEl(c);
      const responding = pd && pd.actor === view.me && ['respond', 'faceoff', 'dying'].includes(pd.type);
      let tap = null;
      if (responding) {
        if (canRespond(c)) { d.classList.add('ok'); tap = () => act({ type: 'card', cardId: c.id }); }
        else d.classList.add('dim');
      } else if (myTurn) {
        if (sel && sel.id === c.id) d.classList.add('sel');
        if (healPick.includes(c.id)) d.classList.add('sel');
        const why = (mode || (sel && sel.id === c.id)) ? null : whyNot(c, me);
        if (c.id === previewId) d.classList.add('sel');
        if (why) d.classList.add('dim'); else d.classList.add('ok');
        if (why) { d.append(el('div', 'why', why)); d.classList.add('hasWhy'); }
        tap = () => {
          if (mode) return onHandClick(c);
          sel = null; previewId = previewId === c.id ? null : c.id; renderGame();
        };
      } else d.classList.add('dim');
      bindCard(d, c, tap);
      h.append(d);
    }
    $('handHint').classList.toggle('hidden', !(h.scrollWidth > h.clientWidth + 4));
  }

  // ---------- إعلان حركات اللاعبين الآخرين ----------
  function evText(ev) {
    const by = PNAME(ev.by), t = ev.target !== null && view.players[ev.target] ? PNAME(ev.target) : '';
    if (ev.kind === 'take') return `${by} تلقّى الضرر`;
    const name = catalog.cards[ev.card.type].name;
    if (ev.kind === 'respond') {
      if (ev.card.type === 'tonic') return `${by} شرب ماء الواحة لينجو`;
      return ev.card.type === 'dodge' ? `${by} تفادى بمراوغة` : `${by} ردّ بـ ${name}`;
    }
    switch (ev.card.type) {
      case 'strike': return `${by} أطلق النار على ${t}`;
      case 'volley': return `${by} أطلق عاصفة سهام على الجميع`;
      case 'stampede': return `${by} أطلق غارة: الكل يرمي طلقة`;
      case 'faceoff': return `${by} تحدّى ${t}`;
      case 'snatch': return `${by} سلب كرتًا من ${t}`;
      case 'disarm': return `${by} أجبر ${t} على رمي كرت`;
      case 'shackles': return `${by} قيّد ${t}`;
      case 'tonic': return `${by} شرب ماء الواحة (+❤️)`;
      case 'campfire': return `${by} أشعل ليلة الواحة (+❤️ للجميع)`;
      case 'supply': return `${by} سحب كرتين`;
      case 'windfall': return `${by} سحب 3 كروت`;
      case 'bazaar': return `${by} فتح سوق الواحة`;
      default: return `${by} لعب ${name}`;
    }
  }

  function trackEvent() {
    const ev = view.last;
    if (!ev || ev.n === seenEv) return;
    const first = seenEv === null;
    seenEv = ev.n;
    if (first) return;
    sfxEvent(ev);
    flash = { by: ev.by, target: ev.target, until: Date.now() + 2500 };
    setTimeout(() => { if (flash && Date.now() >= flash.until) { flash = null; if (view) renderGame(); } }, 2600);
    if (ev.by === view.me && ev.kind !== 'respond') return;   // حركتك أنت لا تحتاج إعلانًا
    showBanner(ev);
  }

  function showBanner(ev) {
    const b = $('playBanner'); b.textContent = '';
    b.classList.remove('hidden', 'toyou');
    if (ev.target === view.me && ev.kind === 'play') b.classList.add('toyou');
    if (ev.card) { const c = cardEl(ev.card, { mini: true }); b.append(c); }
    const t = el('div', 'pb-t');
    t.append(el('div', 'pb-l', (ev.target === view.me && ev.kind === 'play') ? '⚠️ موجّه إليك!' : 'حركة جديدة'), el('div', 'pb-x', evText(ev)));
    if (ev.card) t.append(el('div', 'pb-h', SHORT[ev.card.type] || catalog.cards[ev.card.type].desc));
    b.append(t);
    clearTimeout(bannerT);
    bannerT = setTimeout(() => b.classList.add('hidden'), 4200);
  }

  function renderLastMove() {
    const l = $('lastMove'); l.textContent = '';
    const ev = view.last; if (!ev) return;
    l.append(el('span', '', 'آخر حركة: '), el('b', '', (ev.card ? catalog.cards[ev.card.type].icon + ' ' : '') + evText(ev)));
  }

  function renderPreview(me, myTurn) {
    const box = $('preview'); box.textContent = ''; box.classList.add('hidden');
    if (!myTurn || previewId === null || mode) return;
    const c = view.hand.find((x) => x.id === previewId); if (!c) return;
    const def = catalog.cards[c.type]; const why = whyNot(c, me);
    box.classList.remove('hidden');
    const info = el('div', 'pv-info');
    info.append(el('div', 'pv-t', `${def.icon} ${def.name}`), el('div', 'pv-d', def.desc));
    info.append(el('div', 'pv-h', 'كيف؟ ' + HOWTO[c.type]));
    box.append(info);
    const btns = el('div', 'pv-b');
    if (why) btns.append(el('div', 'pv-why', '🚫 لا يمكن الآن: ' + why));
    else {
      const go = el('button', 'primary', needsTarget(c) ? '🎯 العب (اختر الهدف)' : '▶ العب الآن'); go.style.width = 'auto';
      go.onclick = () => { previewId = null; if (needsTarget(c)) { sel = c; renderGame(); } else act({ type: 'play', cardId: c.id }); };
      btns.append(go);
    }
    const x = el('button', '', 'إلغاء'); x.onclick = () => { previewId = null; renderGame(); }; btns.append(x);
    box.append(btns);
  }

  // لماذا لا يمكن لعب الكرت الآن؟ (null = يمكن)
  function whyNot(c, me) {
    const others = view.players.filter((p) => p.alive && p.seat !== view.me);
    const jana = me.char === 'jana';
    const t = (c.type === 'dodge' && jana) ? 'strike' : c.type;
    switch (t) {
      case 'dodge': return 'للرد فقط';
      case 'strike': {
        const unlimited = me.char === 'dash' || me.table.some((x) => x.type === 'sling');
        if (view.strikes >= 1 && !unlimited) return 'طلقة واحدة بالدور';
        if (!others.some((p) => p.dist <= view.range)) return 'لا هدف ضمن المدى';
        return null;
      }
      case 'tonic':
        if (me.hp >= me.maxHp) return 'حياتك كاملة';
        if (view.players.filter((p) => p.alive).length <= 2) return 'لا يعمل الآن';
        return null;
      case 'snatch': return others.some((p) => p.dist <= 1 && (p.handCount || p.table.length)) ? null : 'لا هدف قريب';
      case 'disarm': return others.some((p) => p.handCount || p.table.length) ? null : 'لا كروت لديهم';
      case 'shackles': return others.some((p) => p.role !== 'warden' && !p.table.some((x) => x.type === 'shackles')) ? null : 'لا هدف';
      case 'camel': case 'spyglass': case 'ward': case 'keg':
        return me.table.some((x) => x.type === c.type) ? 'لديك مثله' : null;
      default: return null;
    }
  }

  // نقرة = تنفيذ، ضغطة مطوّلة = شرح الكرت
  function bindCard(d, card, tap) {
    let timer = null; d._long = false;
    const clear = () => { clearTimeout(timer); timer = null; };
    d.addEventListener('pointerdown', () => { d._long = false; clear(); timer = setTimeout(() => { d._long = true; showCardInfo(card); }, 450); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => d.addEventListener(ev, clear));
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('click', () => { if (d._long) { d._long = false; return; } if (tap) tap(); else showCardInfo(card); });
  }

  function onHandClick(c) {
    if (mode === 'discard') return act({ type: 'discard', cardId: c.id });
    if (mode === 'heal') {
      healPick = healPick.includes(c.id) ? healPick.filter((x) => x !== c.id) : [...healPick, c.id];
      if (healPick.length === 2) { act({ type: 'ability', cardIds: healPick }); healPick = []; mode = null; }
      return renderGame();
    }
    if (needsTarget(c)) {
      sel = sel && sel.id === c.id ? null : c;
      return renderGame();
    }
    sel = null;
    act({ type: 'play', cardId: c.id });
  }

  function chooseTarget(p) {
    const c = sel;
    if (!c) return;
    if ((c.type === 'snatch' || c.type === 'disarm') && p.table.length) {
      return openTablePicker(c, p);
    }
    sel = null;
    act({ type: 'play', cardId: c.id, target: p.seat, zone: 'hand' });
  }

  function openTablePicker(c, p) {
    const box = $('modalBox'); box.textContent = '';
    box.append(el('h3', '', `من أين تأخذ من ${p.name}؟`));
    const btns = el('div', 'btns');
    if (p.handCount) {
      const b = el('button', '', `🂠 كرت عشوائي من اليد (${p.handCount})`);
      b.onclick = () => { closeModal(); sel = null; act({ type: 'play', cardId: c.id, target: p.seat, zone: 'hand' }); };
      btns.append(b);
    }
    box.append(btns);
    const cards = el('div', 'cards');
    for (const t of p.table) {
      const e = cardEl(t); e.onclick = () => { closeModal(); sel = null; act({ type: 'play', cardId: c.id, target: p.seat, zone: 'table', targetCardId: t.id }); };
      cards.append(e);
    }
    box.append(cards);
    const cancel = el('button', '', 'إلغاء'); cancel.onclick = closeModal; box.append(cancel);
    $('modal').classList.remove('hidden');
  }

  // ---------- النوافذ ----------
  function closeModal() { $('modal').classList.add('hidden'); helpOpen = false; if (view && catalog) renderGame(); }
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal') && !(view && view.winner !== null)) closeModal(); });

  function renderModals(me, pd) {
    if (helpOpen && view.winner === null) return;
    const tessNow = pd && pd.actor === view.me && pd.type === 'drawChoice' && pd.kind === 'tess' && view.winner === null;
    if (tessNow) { renderTessSheet(pd); $('modal').classList.add('hidden'); return; }
    $('sheet').classList.add('hidden');
    const box = $('modalBox');
    // نهاية اللعبة
    if (view.winner !== null) {
      box.textContent = '';
      box.append(el('h3', '', 'انتهت اللعبة'));
      box.append(el('div', 'winner', '🏆 ' + winText()));
      const tbl = el('table', 'rolelist');
      for (const p of view.players) {
        const tr = el('tr');
        const cc = catalog.chars[p.char];
        const t1 = el('td'); t1.append(el('div', '', cc.icon + ' ' + p.name), el('small', 'sub', cc.name + ' — ' + cc.desc));
        tr.append(t1, el('td', '', catalog.roles[p.role].name), el('td', '', p.alive ? 'حيّ' : 'سقط'));
        tbl.append(tr);
      }
      box.append(tbl);
      const btns = el('div', 'btns');
      const again = el('button', 'primary', 'العودة إلى الغرفة'); again.style.width = 'auto';
      again.onclick = () => send({ t: 'again' });
      const leave = el('button', '', 'خروج'); leave.onclick = () => send({ t: 'leave' });
      btns.append(again, leave); box.append(btns);
      box.append(el('p', 'sub', you === 'host' ? 'اضغط «العودة إلى الغرفة» لتعيد الجميع إلى الغرفة.' : 'يعيدكم المضيف إلى الغرفة، وسترجعون تلقائيًا. أو اضغط «خروج».'));
      $('modal').classList.remove('hidden');
      return;
    }
    if (pd && pd.actor === view.me && pd.type === 'bazaar') {
      box.textContent = ''; box.append(el('h3', '', '🏺 سوق الواحة — اختر كرتًا'));
      const cs = el('div', 'cards');
      for (const c of pd.cards) { const e = cardEl(c); e.onclick = () => act({ type: 'pick', cardId: c.id }); cs.append(e); }
      box.append(cs); $('modal').classList.remove('hidden'); return;
    }
    if (pd && pd.actor === view.me && pd.type === 'drawChoice') {
      box.textContent = '';
      if (pd.kind === 'tess') {
        box.append(el('h3', '', 'اختر كرتًا لإعادته فوق المجموعة'));
        const cs = el('div', 'cards');
        for (const c of pd.cards) { const e = cardEl(c); e.onclick = () => act({ type: 'pick', cardId: c.id }); cs.append(e); }
        box.append(cs);
      } else if (pd.kind === 'rook') {
        box.append(el('h3', '', 'من أين تسحب أول كرت؟'));
        const b = el('div', 'btns');
        const x = el('button', '', 'من كومة المرمي'); x.onclick = () => act({ type: 'discard' });
        const y = el('button', 'primary', 'من المجموعة'); y.style.width = 'auto'; y.onclick = () => act({ type: 'deck' });
        b.append(x, y); box.append(b);
      } else if (pd.kind === 'nomad') {
        box.append(el('h3', '', 'خذ كرتًا من لاعب قريب بدل السحب العادي؟'));
        const b = el('div', 'btns');
        for (const s of pd.targets) { const x = el('button', '', PNAME(s)); x.onclick = () => act({ type: 'steal', target: s }); b.append(x); }
        const y = el('button', 'primary', 'سحب عادي'); y.style.width = 'auto'; y.onclick = () => act({ type: 'deck' });
        b.append(y); box.append(b);
      }
      $('modal').classList.remove('hidden'); return;
    }
    $('modal').classList.add('hidden');
  }

  // ---------- الإرشاد والشرح ----------
  const HOWTO = {
    strike: 'اضغطها ثم اختر لاعبًا بإطار أخضر ضمن مدى سلاحك. مرة واحدة في الدور.',
    dodge: 'لا تُلعب في دورك. عندما يُطلق عليك النار تُضاء بالأخضر، اضغطها لتتفادى.',
    tonic: 'اضغطها في دورك لتستعيد ❤️ (إن لم تكن حياتك كاملة)، أو لتنجو عندما تصل حياتك إلى صفر.',
    campfire: 'اضغطها: كل اللاعبين الجرحى يستعيدون ❤️ واحدة، وأنت منهم.',
    snatch: 'اضغطها ثم اختر لاعبًا قريبًا (📏 1) لتأخذ كرتًا منه.',
    disarm: 'اضغطها ثم اختر أي لاعب ليرمي كرتًا.',
    supply: 'اضغطها لتسحب كرتين فورًا.',
    windfall: 'اضغطها لتسحب 3 كروت فورًا.',
    bazaar: 'اضغطها: تظهر كروت مكشوفة ويختار كل لاعب كرتًا واحدًا بالدور.',
    volley: 'اضغطها: تُطلق النار على كل اللاعبين، وكلٌّ يتفادى بمراوغة أو يخسر ❤️.',
    stampede: 'اضغطها: كل لاعب آخر يرمي طلقة وإلا خسر ❤️.',
    faceoff: 'اضغطها ثم اختر لاعبًا: يتبادلان رمي الطلقات، ومن يعجز أولًا يخسر ❤️.',
    ward: 'اضغطها لتوضع أمامك. تعمل تلقائيًا كلما أُطلق عليك النار.',
    camel: 'اضغطها لتوضع أمامك. تجعل الآخرين أبعد عنك.',
    spyglass: 'اضغطها لتوضع أمامك. تجعل الآخرين أقرب لك فتصيبهم بسهولة.',
    shackles: 'اضغطها ثم اختر لاعبًا (غير الحارس). قد يخسر دوره.',
    keg: 'اضغطها لتوضع أمامك. خطر! قد تنفجر عليك، وإلا ينتقل لجارك.',
    sling: 'اضغطها لتجهّز السلاح. مداه 1 لكن طلقاتك بلا حد.', flintlock: 'اضغطها لتجهّز السلاح. مداه 2.',
    carbine: 'اضغطها لتجهّز السلاح. مداه 3.', rifle: 'اضغطها لتجهّز السلاح. مداه 4.', longbow: 'اضغطها لتجهّز السلاح. مداه 5.',
  };

  const TOUR = [
    { em: '🎭', t: 'كل لاعب له دور سرّي', b: ['🤠 **الحارس**: دوره معلن للجميع، ويريد البقاء حيًّا.', '🛡️ **المعاون**: سرّي، يساعد الحارس.', '🔫 **الغازي**: سرّي، هدفه إسقاط الحارس.', '🃏 **المتجوّل**: سرّي، يريد أن يبقى وحده حيًّا في النهاية.', 'لا أحد يعرف دور الآخرين، فخمّن من يقف معك ومن ضدّك!'] },
    { em: '🃏', t: 'دورك: ثلاث خطوات فقط', b: ['١) يُسحب لك كرتان تلقائيًا.', '٢) العب ما تشاء من كروتك بالضغط على الكرت (الكروت المضاءة بالأخضر يمكن لعبها).', '٣) اضغط زر «أنهِ الدور». يجب ألا يزيد عدد كروت يدك على ❤️ حياتك، وإلا ارمِ الزائد.'] },
    { em: '💥', t: 'الهجوم والدفاع', b: ['اضغط كرت **طلقة** ثم اضغط على لاعب بإطار أخضر.', 'من أُطلق عليه النار يرمي كرت **مراوغة** ليتفادى، أو يضغط «تحمّل» فيخسر ❤️.', 'عندما تصل حياتك إلى صفر تسقط، إلا إن رميت **ماء الواحة**.', 'من يُسقط غازيًا يسحب 3 كروت مكافأة.'] },
    { em: '📏', t: 'المسافة والمدى', b: ['الرقم بجانب 📏 هو بُعد اللاعب عنك.', 'سلاحك الأول يصيب من هو على مسافة 1 فقط (الجار).', 'الأسلحة (🔫 🎯) تزيد المدى، وناقة الصحراء تُبعدك عن الآخرين.', 'اضغط مطولًا على أي كرت لتقرأ شرحه، وزر «📚 دليل» يعرض كل الكروت والشخصيات.'] },
  ];

  const CHANGELOG = [
    'قدرات تميم ونجلاء والحكيم: شريط حدث مع كرت يطير (تميم: الكرت يعرفه هو والضحية فقط، نجلاء والحكيم: الكروت ظاهرة للجميع).',
    'قدرات غسّان وحمدان وعقاب: شريط حدث خفيف أعلى الطاولة مع كرت يطير بين اللاعبين، دون إظهار الكروت الخاصة لغير أصحابها.',
    'رائد الصدفة: نافذة تُظهر سحبه؛ الكرت الأول مخفي، والثاني يُكشف للجميع إن كان أحمر (ثم يسحب ثالثًا)، وإلا يبقى مخفيًا.',
    'سحب الفحص (الفتيل، الأصفاد، تميمة الرمل) يظهر للجميع بنافذة تقلب الكرت تلقائيًا، وبشرى الفأل تُظهر كرتيها.',
    'إصلاح: فتيل السراب مع بشرى الفأل كان يختار الكرت المنفجر؛ صار يختار الآمن.',
    'منصور الكشّاف: لوحة سفلية تُبقي الطاولة ظاهرة، تختار منها كرتين تحتفظ بهما والثالث يعود للمجموعة.',
    'تصميم احترافي لشاشة اختيار الشخصية والتعارف: خطوات، شريط تقدّم، بطاقات كبيرة للخيارين، وبطاقات للاعبين.',
    'اختيار الشخصية بلا مهلة، ويرى الجميع من اختار وما ميزة شخصيته، ثم تبقى الشخصيات ظاهرة لحظات قبل البدء. وللمضيف زر «بدء اللعب» يختار تلقائيًا لمن تأخر (بتأكيد).',
    'مؤثرات صوتية (دورك، طلقة، مراوغة، إصابة، سقوط لاعب، فوز/خسارة) مع زر 🔊 للكتم.',
    'يمكن للمضيف نقل الإدارة إلى لاعب آخر من الغرفة (👑 نقل الإدارة).',
    'محادثة صوتية داخل الغرفة (زر 🎙️)، ويستطيع المضيف كتم أي لاعب.',
    'اضغط على أي لاعب (أو ⓘ) لترى ميزة شخصيته، وتظهر الميزات في شاشة النهاية.',
    'إصلاح أزرار «العودة» و«خروج» بعد انتهاء اللعبة.',
    'سوق الواحة: تبقى كروت السوق ظاهرة للجميع مع من اختار ماذا، وتبقى بضع ثوانٍ بعد اختيار آخر لاعب.',
    'اختيار الشخصية: يُسلَّم لكل لاعب شخصيتان في بداية اللعبة ليختار إحداهما، قبل أن يظهر له منصبه.',
    'فتيل السراب عاد لوضعه الطبيعي: يوضع أمامك فقط.',
    'شاشة اللعب بنفس الأسلوب الاحترافي: طاولة بإطار، مقاعد بصور دائرية، كروت أنعم، ولوحة سفلية زجاجية.',
    'واجهة جديدة احترافية للصفحة الرئيسية والغرفة، والانضمام بالرمز أصبح أولًا، مع نسخ الرمز ومشاركة الرابط.',
    'إصلاح: شريط شرح الرموز كان يغطي شخصيتك ودورك، فنُقل خارج الطاولة.',
    'سرعة لعب البوتات أبطأ، ويمكن للمضيف تغييرها (بطيئة / عادية / سريعة)، وسجل الأحداث أوضح وأكبر.',
    'عرض رقم الإصدار وتاريخ التحديث.',
    'لافتة تُظهر الكرت الذي لعبه الآخرون ومن استهدفوا، مع سطر «آخر حركة» ثابت.',
    'معاينة الكرت قبل لعبه (زر «العب الآن»)، وفئات ملونة على الكروت.',
    'شريط إرشاد يخبرك بما تفعله الآن، وجولة تعليمية، وزر «📚 دليل».',
    'إصلاح عرض اليد على الهاتف عند كثرة الكروت.',
  ];

  const ROLE_INTRO = {
    warden: { icon: '🤠', goal: 'أنت الحارس. الجميع يعرف دورك. هدفك: أسقط كل الغزاة والمتجوّل.', tip: 'معاونوك سرّيون ولا تعرفهم. لا تُطلق النار على من لا تتأكد منه، فإن أسقطتَ معاونًا تخسر كل كروتك!' },
    guard: { icon: '🛡️', goal: 'أنت المعاون. هدفك: احمِ الحارس وأسقط الغزاة والمتجوّل.', tip: 'الحارس معروف (شارة الحارس). ساعده بالكروت ولا تطلق عليه النار.' },
    raider: { icon: '🔫', goal: 'أنت الغازي. هدفك: أسقط الحارس!', tip: 'لا تكشف دورك مبكرًا. غازيون آخرون معك لكنك لا تعرفهم.' },
    drifter: { icon: '🃏', goal: 'أنت المتجوّل. هدفك: ابقَ آخر لاعب حيّ.', tip: 'ساعد الحارس في البداية حتى لا ينتهي سريعًا، ثم أسقط الجميع، والحارس آخرهم.' },
  };

  const bold = (s) => {
    const sp = el('div');
    s.split('**').forEach((part, i) => { if (i % 2) sp.append(el('b', '', part)); else sp.append(document.createTextNode(part)); });
    return sp;
  };

  function openModal() { helpOpen = true; $('modal').classList.remove('hidden'); return (() => { const b = $('modalBox'); b.textContent = ''; return b; })(); }

  function showCardInfo(card) {
    const def = catalog.cards[card.type];
    const box = openModal();
    const big = cardEl(card); big.classList.add('big'); box.append(big);
    box.append(el('h3', '', def.icon + ' ' + def.name));
    box.append(el('p', '', def.desc));
    box.append(bold('**كيف تلعبه؟** ' + HOWTO[card.type]));
    const b = el('button', 'primary', 'حسنًا'); b.style.cssText = 'width:auto;margin-top:10px'; b.onclick = closeModal; box.append(b);
  }

  function showTour(done) {
    let i = 0;
    const draw = () => {
      const box = openModal(); const s = TOUR[i];
      const sl = el('div', 'slide');
      sl.append(el('div', 'em', s.em), el('h3', '', s.t));
      s.b.forEach((line) => { const p = bold(line); p.style.margin = '6px 0'; sl.append(p); });
      box.append(sl);
      const dots = el('div', 'dots'); TOUR.forEach((_, k) => dots.append(el('i', k === i ? 'on' : ''))); box.append(dots);
      const btns = el('div', 'btns');
      const skip = el('button', '', 'تخطّي'); skip.onclick = finish;
      const next = el('button', 'primary', i === TOUR.length - 1 ? 'فهمت!' : 'التالي'); next.style.width = 'auto';
      next.onclick = () => { if (i === TOUR.length - 1) finish(); else { i++; draw(); } };
      btns.append(skip, next); box.append(btns);
    };
    const finish = () => { localStorage.setItem('pm-tour', '1'); if (done) { helpOpen = false; done(); } else closeModal(); };
    draw();
  }

  function showRoleIntro() {
    const me = view.players[view.me]; const ri = ROLE_INTRO[me.role]; const ch = catalog.chars[me.char];
    const box = openModal();
    const rc = el('div', 'rolecard ' + me.role);
    rc.append(el('div', 'em', ri.icon), el('div', 'rn', 'دورك السرّي: ' + catalog.roles[me.role].name), el('p', '', ri.goal), el('p', 'sub', ri.tip));
    rc.querySelector('.em').style.fontSize = '2.6rem';
    box.append(rc);
    const cb = el('div', 'chbox');
    cb.append(el('div', '', ch.icon), el('b', '', 'شخصيتك: ' + ch.name), el('div', '', `❤️ حياتك ${me.maxHp} · قدرتك: ${ch.desc}`));
    cb.firstChild.style.fontSize = '2.2rem';
    box.append(cb);
    box.append(bold('**نصيحة:** الأخضر = يمكنك اضغطه. ابدأ بقراءة الشريط الأصفر أعلى الشاشة، فهو يخبرك دائمًا بما تفعله الآن.'));
    const b = el('button', 'primary', 'فهمت، لنبدأ!'); b.style.cssText = 'width:auto;margin-top:10px';
    b.onclick = () => { localStorage.setItem('pm-intro', view.id || 'g'); closeModal(); };
    box.append(b);
  }

  function maybeIntro() {
    if (!introPending || helpOpen || !view || view.winner !== null) return;
    introPending = false;
    if (!localStorage.getItem('pm-tour')) showTour(showRoleIntro); else showRoleIntro();
  }

  function showGuide(tab) {
    const box = openModal();
    const tabs = el('div', 'tabs');
    [['rules', '📖 القواعد'], ['cards', '🃏 الكروت'], ['chars', '🎭 الشخصيات'], ['new', '🆕 الجديد']].forEach(([k, label]) => {
      const t = el('button', k === tab ? 'on' : '', label); t.onclick = () => showGuide(k); tabs.append(t);
    });
    box.append(tabs);
    if (tab === 'rules') {
      TOUR.forEach((s) => {
        box.append(el('h3', '', s.em + ' ' + s.t));
        s.b.forEach((line) => { const p = bold(line); p.style.margin = '4px 0'; box.append(p); });
      });
      box.append(el('p', 'sub', 'إذا تأخرت عن اللعب يلعب عنك بوت بعد مهلة قصيرة.'));
    } else if (tab === 'cards') {
      for (const [type, def] of Object.entries(catalog.cards)) {
        const row = el('div', 'glo'); row.append(el('div', 'gi', def.icon));
        const d = el('div'); d.append(el('b', '', def.name), el('small', '', def.desc), el('small', '', 'كيف؟ ' + HOWTO[type])); row.append(d); box.append(row);
      }
    } else if (tab === 'new') {
      box.append(el('h3', '', `الإصدار ${APP_VERSION}` + (serverBuild ? ` — ${serverBuild}` : '')));
      if (serverVer && serverVer !== APP_VERSION) box.append(el('p', 'sub', `⚠️ نسخة الخادم (${serverVer}) تختلف عن الواجهة (${APP_VERSION}). ارفع كل ملفات التحديث ثم حدّث الصفحة.`));
      const ul = el('ul');
      CHANGELOG.forEach((t) => ul.append(el('li', '', t)));
      box.append(ul);
    } else {
      for (const ch of Object.values(catalog.chars)) {
        const row = el('div', 'glo'); row.append(el('div', 'gi', ch.icon));
        const d = el('div'); d.append(el('b', '', `${ch.name} (❤️ ${ch.hp})`), el('small', '', ch.desc)); row.append(d); box.append(row);
      }
    }
    const b = el('button', 'primary', 'إغلاق'); b.style.cssText = 'width:auto;margin-top:10px'; b.onclick = closeModal; box.append(b);
  }

  // شريط الإرشاد: يخبر اللاعب دائمًا بما يفعله الآن
  function renderGuide(me, pd, myTurn) {
    const g = $('guide'); g.textContent = ''; g.classList.remove('alert');
    const put = (title, text, alert) => { g.append(el('div', 'gt', title)); if (text) g.append(el('div', 'gx', text)); if (alert) g.classList.add('alert'); };
    if (view.winner !== null) return put('🏆 ' + winText(), 'اضغط «العودة إلى الغرفة» لتلعب مجددًا.');
    if (!me.alive) return put('☠️ سقطتَ من اللعبة', 'تابع المشاهدة حتى النهاية. لا تستطيع اللعب الآن.');
    if (pd) {
      if (pd.actor !== view.me) return put('⏳ بانتظار ' + PNAME(pd.actor), 'ليس عليك فعل شيء الآن.');
      const src = pd.src !== null ? PNAME(pd.src) : '';
      const hasCard = view.hand.some(canRespond);
      if (pd.type === 'respond' && pd.kind === 'stampede') return put('🐂 غارة! (' + src + ')', hasCard ? 'اضغط كرت «طلقة» المُضاء بالأخضر لترد، أو اضغط «تحمّل» لتخسر ❤️.' : 'ليس لديك طلقة. اضغط «تحمّل» وستخسر ❤️.', true);
      if (pd.type === 'respond') return put('⚠️ أُطلق عليك النار من ' + src + '!', hasCard ? 'اضغط كرت «مراوغة» المُضاء بالأخضر لتتفادى، أو اضغط «تحمّل» لتخسر ❤️.' : 'ليس لديك مراوغة. اضغط «تحمّل» وستخسر ❤️.', true);
      if (pd.type === 'faceoff') return put('⚔️ تحدٍّ مع ' + PNAME(pd.other), hasCard ? 'اضغط كرت «طلقة» أخضر لترد، ومن يعجز يخسر ❤️. أو اضغط «استسلم».' : 'ليس لديك طلقة، اضغط «استسلم» وستخسر ❤️.', true);
      if (pd.type === 'dying') return put('🚨 حياتك صفر!', hasCard ? 'اضغط «ماء الواحة» الأخضر لتنجو، وإلا تسقط.' : 'ليس لديك ماء الواحة. اضغط «استسلم».', true);
      if (pd.type === 'bazaar') return put('🏺 اختر كرتًا من السوق', 'اضغط على الكرت الذي تريده.');
      return put('🃏 اتخذ قرارك', 'اختر من اللوحة أسفل الشاشة (الطاولة ظاهرة أمامك).');
    }
    if (view.turn !== view.me) return put('⏳ دور ' + PNAME(view.turn), 'انتظر دورك. إن أُطلق عليك النار ستظهر لك الخيارات هنا.');
    if (mode === 'discard') return put('🗑️ اختر كرتًا لرميه', 'اضغط على الكرت الذي تريد التخلص منه.');
    if (mode === 'heal') return put('🩺 اختر كرتين للعلاج', `اخترتَ ${healPick.length} من 2.`);
    if (sel) return put('🎯 اختر هدف «' + catalog.cards[sel.type].name + '»', 'اضغط على لاعب بإطار أخضر. الرقم بجانب 📏 هو بُعده عنك.');
    const over = view.hand.length - me.hp;
    g.append(el('div', 'gt', '✅ دورك!'));
    g.append(el('div', 'gx', over > 0
      ? `كروتك (${view.hand.length}) أكثر من حياتك (${me.hp}). ارمِ ${over} كرت عبر «🗑️ رمي كرت»، ثم اضغط «أنهِ الدور».`
      : 'اضغط كرتًا أخضر من يدك لتلعبه، وعندما تنتهي اضغط «أنهِ الدور». (ضغطة مطوّلة على الكرت تشرحه)'));
    const st = el('div', 'steps');
    st.append(el('span', '', '١ سُحب لك كرتان ✔'), el('span', 'on', '٢ العب كروتك'), el('span', '', '٣ أنهِ الدور'));
    g.append(st);
  }

  connect();

  // ---------- المؤثرات الصوتية (مولّدة بالكود، بلا ملفات) ----------
  const sfx = { ctx: null, master: null, on: localStorage.getItem('pm-sfx') !== '0', hp: null, alive: null, gid: null, key: undefined, ended: null };
  function sfxInit() {
    if (!sfx.ctx) { try { sfx.ctx = new (window.AudioContext || window.webkitAudioContext)(); sfx.master = sfx.ctx.createGain(); sfx.master.gain.value = 0.7; sfx.master.connect(sfx.ctx.destination); } catch { return false; } }
    if (sfx.ctx.state === 'suspended') sfx.ctx.resume();
    return true;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => document.addEventListener(e, sfxInit, { passive: true }));
  function tone(f, d, o = {}) {
    const { type = 'sine', v = .3, to = null, at = 0, a = .005 } = o, t = sfx.ctx.currentTime + at;
    const osc = sfx.ctx.createOscillator(), g = sfx.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f, t); if (to) osc.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(g); g.connect(sfx.master); osc.start(t); osc.stop(t + d + .02);
  }
  function noise(d, o = {}) {
    const { ft = 'bandpass', f = 1000, to = null, q = 1, v = .4, at = 0 } = o, c = sfx.ctx, t = c.currentTime + at, n = Math.floor(c.sampleRate * d);
    const b = c.createBuffer(1, n, c.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(); s.buffer = b;
    const fl = c.createBiquadFilter(); fl.type = ft; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + d);
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl); fl.connect(g); g.connect(sfx.master); s.start(t);
  }
  const SFX = {
    shot: () => { noise(.18, { ft: 'highpass', f: 1800, v: .5 }); noise(.25, { ft: 'lowpass', f: 400, v: .6 }); tone(140, .2, { type: 'triangle', to: 50, v: .4 }); },
    dodge: () => { tone(2600, .35, { to: 500, v: .18 }); noise(.3, { ft: 'highpass', f: 3000, to: 800, v: .25 }); },
    hit: (at = 0) => { noise(.2, { ft: 'lowpass', f: 600, v: .7, at }); tone(120, .25, { to: 40, v: .6, at }); },
    fall: (at = 0) => { tone(400, .6, { type: 'sawtooth', to: 80, v: .18, at }); },
    ab: () => { tone(520, .12, { type: 'triangle', v: .18 }); tone(780, .16, { type: 'triangle', v: .18, at: .08 }); },
    chkOk: () => { tone(660, .18, { v: .22 }); tone(990, .3, { v: .22, at: .12 }); },
    chkBad: () => { tone(330, .25, { type: 'triangle', v: .25 }); tone(220, .4, { type: 'triangle', v: .25, at: .15 }); },
    turn: () => { tone(880, .25, { v: .25 }); tone(1320, .4, { v: .25, at: .12 }); },
    win: () => { [523, 659, 784, 1047].forEach((x, i) => { tone(x, .6, { v: .2, at: i * .12 }); tone(x * 2, .4, { v: .06, at: i * .12 }); }); },
    lose: () => { [392, 330, 262].forEach((x, i) => tone(x, .5, { type: 'triangle', v: .25, at: i * .2 })); },
  };
  function play(name, ...a) { if (!sfx.on || !sfxInit()) return; try { SFX[name](...a); } catch { /* تجاهل */ } }
  function sfxEvent(ev) {
    if (!ev.card) return;
    if (ev.card.type === 'strike') play('shot');
    else if (ev.card.type === 'dodge') play('dodge');
  }
  function sfxState() {
    const gid = view.id || 'g';
    if (sfx.gid !== gid) { sfx.gid = gid; sfx.hp = null; sfx.alive = null; sfx.key = undefined; sfx.ended = null; }
    // إصابة: نقص حياة أي لاعب
    const hp = view.players.map((p) => p.hp);
    if (sfx.hp && hp.some((h, i) => h < sfx.hp[i])) play('hit', .12);
    sfx.hp = hp;
    // سقوط لاعب
    const al = view.players.map((p) => p.alive);
    if (sfx.alive && al.some((a, i) => !a && sfx.alive[i])) play('fall', .3);
    sfx.alive = al;
    // دورك
    const me = view.players[view.me], pd = view.pending;
    const mine = me.alive && view.winner === null && ((view.turn === view.me && !pd) || (pd && pd.actor === view.me));
    const key = mine ? (pd ? pd.type + ':' + (pd.src ?? '') : 't' + view.turn) : null;
    if (sfx.key !== undefined && key && key !== sfx.key) play('turn');
    sfx.key = key;
    // النتيجة
    if (view.winner !== null && sfx.ended !== gid) {
      sfx.ended = gid;
      const r = me.role, w = view.winner;
      const won = (w === 'warden' && (r === 'warden' || r === 'guard')) || (w === 'raiders' && r === 'raider') || (w === 'drifter' && r === 'drifter');
      setTimeout(() => play(won ? 'win' : 'lose'), 500);
    }
  }
  const sfxBtn = $('sfxBtn');
  const sfxShow = () => { sfxBtn.textContent = sfx.on ? '🔊' : '🔇'; sfxBtn.title = sfx.on ? 'كتم المؤثرات' : 'تشغيل المؤثرات'; };
  sfxBtn.onclick = () => { sfx.on = !sfx.on; localStorage.setItem('pm-sfx', sfx.on ? '1' : '0'); sfxShow(); if (sfx.on) play('turn'); };
  sfxShow();

  // ---------- المحادثة الصوتية (WebRTC شبكة كاملة بين اللاعبين) ----------
  const voice = window.__voice = { on: false, stream: null, state: null, pcs: {}, ice: null, wantJoin: false };
  const iceCfg = () => ({ iceServers: voice.ice || [{ urls: 'stun:stun.l.google.com:19302' }] });
  const myMuted = () => { const me = voice.state && voice.state.peers.find((p) => p.id === voice.state.you); return !!(me && (me.hostMuted || me.selfMuted)); };

  async function voiceJoin(silent) {
    try {
      if (!voice.stream) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('المتصفح لا يدعم الصوت (يلزم اتصال آمن https)');
        voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      }
      voice.on = true;
      send({ t: 'voice', op: 'join' });
      applyMute(); renderVoice();
      if (!silent) toast('انضممت إلى المحادثة الصوتية 🎙️');
    } catch (e) { voice.on = false; toast('تعذّر الوصول للميكروفون — اسمح به من إعدادات المتصفح'); renderVoice(); }
  }
  function voiceReset(full) {
    for (const id of Object.keys(voice.pcs)) closePeer(id);
    if (full) { voice.on = false; if (voice.stream) voice.stream.getTracks().forEach((t) => t.stop()); voice.stream = null; voice.state = null; }
  }
  function voiceLeave() { send({ t: 'voice', op: 'leave' }); voiceReset(true); renderVoice(); }
  function applyMute() {
    if (voice.stream) voice.stream.getAudioTracks().forEach((t) => { t.enabled = !myMuted(); });
    if (voice.state) for (const p of voice.state.peers) {
      const e = voice.pcs[p.id]; if (e && e.audio) e.audio.muted = p.hostMuted || p.selfMuted;
    }
  }
  function closePeer(id) {
    const e = voice.pcs[id]; if (!e) return;
    try { e.pc.close(); } catch {}
    if (e.audio) e.audio.remove();
    delete voice.pcs[id];
  }
  function makePeer(id) {
    const pc = new RTCPeerConnection(iceCfg());
    const e = { pc, audio: null, pend: [], remoteSet: false };
    voice.pcs[id] = e;
    if (voice.stream) voice.stream.getTracks().forEach((t) => pc.addTrack(t, voice.stream));
    pc.onicecandidate = (ev) => { if (ev.candidate) send({ t: 'rtc', to: id, data: { ice: ev.candidate } }); };
    pc.ontrack = (ev) => {
      if (!e.audio) { e.audio = document.createElement('audio'); e.audio.autoplay = true; e.audio.setAttribute('playsinline', ''); $('audioBox').append(e.audio); }
      e.audio.srcObject = ev.streams[0]; e.audio.play().catch(() => {}); applyMute();
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { closePeer(id); setTimeout(syncPeers, 1500); } };
    return e;
  }
  async function callPeer(id) {
    const e = makePeer(id);
    const offer = await e.pc.createOffer();
    await e.pc.setLocalDescription(offer);
    send({ t: 'rtc', to: id, data: { sdp: e.pc.localDescription } });
  }
  function syncPeers() {
    const st = voice.state; if (!voice.on || !st || !st.inVoice) return;
    const me = st.peers.find((p) => p.id === st.you);
    for (const p of st.peers) {
      if (p.id === st.you || voice.pcs[p.id]) continue;
      if (me && p.seq < me.seq) callPeer(p.id).catch(() => closePeer(p.id)); // الأحدث هو من يتصل
    }
    for (const id of Object.keys(voice.pcs)) if (!st.peers.some((p) => p.id === id)) closePeer(id);
  }
  function onVoice(m) {
    voice.state = m;
    if (voice.on && voice.stream && !m.inVoice) { if (!voice.rejoin) { voice.rejoin = true; send({ t: 'voice', op: 'join' }); } } else voice.rejoin = false;
    syncPeers(); applyMute(); renderVoice();
  }
  async function onRtc(m) {
    const d = m.data || {}; let e = voice.pcs[m.from];
    try {
      if (d.sdp) {
        if (d.sdp.type === 'offer') {
          if (!voice.on) return;
          if (e) closePeer(m.from);
          e = makePeer(m.from);
          await e.pc.setRemoteDescription(d.sdp); e.remoteSet = true;
          for (const c of e.pend) await e.pc.addIceCandidate(c).catch(() => {}); e.pend = [];
          const ans = await e.pc.createAnswer(); await e.pc.setLocalDescription(ans);
          send({ t: 'rtc', to: m.from, data: { sdp: e.pc.localDescription } });
        } else if (e) {
          await e.pc.setRemoteDescription(d.sdp); e.remoteSet = true;
          for (const c of e.pend) await e.pc.addIceCandidate(c).catch(() => {}); e.pend = [];
        }
      } else if (d.ice && e) {
        if (e.remoteSet) await e.pc.addIceCandidate(d.ice).catch(() => {}); else e.pend.push(d.ice);
      }
    } catch (err) { /* تجاهل */ }
  }

  function renderVoice() {
    const inRoom = !!(lobbyInfo || view);
    const fab = $('voiceFab'), panel = $('voicePanel');
    fab.classList.toggle('hidden', !inRoom); sfxBtn.classList.toggle('hidden', !inRoom);
    document.body.classList.toggle('in-lobby', !view);
    if (!inRoom) { panel.classList.add('hidden'); return; }
    const st = voice.state, n = st ? st.peers.length : 0;
    fab.textContent = (voice.on ? (myMuted() ? '🔇' : '🎙️') : '🎧') + (n ? ' ' + n : '');
    fab.classList.toggle('live', voice.on);
    if (panel.classList.contains('hidden')) return;
    panel.textContent = '';
    panel.append(el('b', 'vp-t', '🎙️ المحادثة الصوتية'));
    if (!st || !st.peers.length) panel.append(el('div', 'sub', 'لا أحد في المحادثة بعد.'));
    const amHost = st && st.host === st.you;
    for (const p of (st ? st.peers : [])) {
      const row = el('div', 'vp-row');
      const mu = p.hostMuted || p.selfMuted;
      row.append(el('span', '', (mu ? '🔇 ' : '🎙️ ') + (p.id === st.you ? 'أنت' : p.name) + (p.hostMuted ? ' (كتمه المضيف)' : '')));
      if (amHost && p.id !== st.you) {
        const b = el('button', 'small', p.hostMuted ? 'إلغاء الكتم' : 'كتم'); b.onclick = () => send({ t: 'voice', op: 'mute', id: p.id, on: !p.hostMuted });
        row.append(b);
      }
      panel.append(row);
    }
    const btns = el('div', 'btns');
    if (!voice.on) { const j = el('button', 'primary', 'انضمام بالصوت'); j.style.width = 'auto'; j.onclick = () => voiceJoin(); btns.append(j); }
    else {
      const me = st && st.peers.find((p) => p.id === st.you);
      if (me && me.hostMuted) panel.append(el('div', 'sub', 'كتمك المضيف.'));
      else { const mb = el('button', '', me && me.selfMuted ? '🎙️ تشغيل الميكروفون' : '🔇 كتم نفسي'); mb.onclick = () => send({ t: 'voice', op: 'selfmute', on: !(me && me.selfMuted) }); btns.append(mb); }
      const lv = el('button', '', 'خروج من الصوت'); lv.onclick = voiceLeave; btns.append(lv);
    }
    panel.append(btns);
  }
  $('voiceFab').onclick = () => { $('voicePanel').classList.toggle('hidden'); renderVoice(); };

})();
