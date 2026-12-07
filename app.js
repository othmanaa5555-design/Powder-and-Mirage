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
  const token = () => localStorage.getItem('pm-token');

  // ---------- الاتصال ----------
  function connect() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    ws.onopen = () => { if (token()) send({ t: 'rejoin', token: token() }); };
    ws.onmessage = (ev) => onMsg(JSON.parse(ev.data));
    ws.onclose = () => { setTimeout(connect, 1500); };
  }
  const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const act = (a) => send({ t: 'act', a });

  function onMsg(m) {
    switch (m.t) {
      case 'catalog': catalog = m; break;
      case 'hello': localStorage.setItem('pm-token', m.token); break;
      case 'gone': localStorage.removeItem('pm-token'); view = null; show('home'); break;
      case 'err': toast(m.msg); if (/ارمِ \d/.test(m.msg)) setMode('discard'); break;
      case 'lobby': lobbyInfo = m.room; you = m.you; view = null; renderLobby(); show('lobby'); closeModal(); break;
      case 'game': view = m.view; renderGame(); show('game'); break;
      default: break;
    }
  }

  function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); }
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

  // ---------- الرئيسية واللوبي ----------
  $('name').value = localStorage.getItem('pm-name') || '';
  const nm = () => { const v = $('name').value.trim() || 'لاعب'; localStorage.setItem('pm-name', v); return v; };
  $('btnCreate').onclick = () => send({ t: 'create', name: nm() });
  $('btnJoin').onclick = () => send({ t: 'join', name: nm(), code: $('code').value });
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });
  $('btnAddBot').onclick = () => send({ t: 'addBot' });
  $('btnRemoveBot').onclick = () => send({ t: 'removeBot' });
  $('btnStart').onclick = () => send({ t: 'start' });
  $('btnLeave').onclick = () => send({ t: 'leave' });
  $('btnLeave2').onclick = () => { if (confirm('تريد الخروج؟ سيكمل بوت مكانك.')) send({ t: 'leave' }); };
  $('btnHelp').onclick = $('btnHelp2').onclick = showHelp;

  function renderLobby() {
    $('roomCode').textContent = lobbyInfo.code;
    const ul = $('members'); ul.textContent = '';
    for (const m of lobbyInfo.members) {
      const li = el('li');
      li.append(el('span', '', (m.bot ? '🤖 ' : '👤 ') + m.name));
      li.append(el('span', 'tag', m.host ? 'المضيف' : (m.connected ? '' : 'منقطع')));
      ul.append(li);
    }
    const host = you === 'host';
    $('hostTools').classList.toggle('hidden', !host);
    $('waitHost').classList.toggle('hidden', host);
    $('btnStart').disabled = lobbyInfo.members.length < 4;
    $('btnStart').textContent = lobbyInfo.members.length < 4 ? `ابدأ (${lobbyInfo.members.length}/4)` : `ابدأ اللعبة (${lobbyInfo.members.length})`;
  }

  // ---------- أدوات العرض ----------
  const PNAME = (s) => view.players[s].name;

  function cardEl(c, opts = {}) {
    const def = catalog.cards[c.type];
    const d = el('div', 'card ' + def.kind + (opts.mini ? ' mini' : ''));
    d.title = `${def.name}: ${def.desc}`;
    const cn = el('div', 'cn' + ((c.suit === '♥' || c.suit === '♦') ? ' red' : ''));
    cn.textContent = rk(c.rank) + c.suit;
    d.append(cn, el('div', 'ic', def.icon), el('div', 'nm', def.name));
    if (def.weapon) d.append(el('div', 'ds', `المدى ${def.weapon}`));
    else if (!opts.mini) d.append(el('div', 'ds', def.desc));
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

  function setMode(m) { mode = (mode === m ? null : m); healPick = []; sel = null; renderGame(); }

  // ---------- عرض اللعبة ----------
  function renderGame() {
    if (!view || !catalog) return;
    const me = view.players[view.me];
    const pd = view.pending;
    const myTurn = view.turn === view.me && !pd && view.winner === null && me.alive;
    if (!myTurn) { sel = null; mode = null; healPick = []; }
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
    renderPrompt(me, pd, myTurn);
    renderMeBox(me);
    renderLog();
    renderMyTable(me);
    renderActions(me, myTurn);
    renderHand(me, myTurn, pd);
    renderModals(me, pd);
  }

  function renderSeats(me, pd) {
    const host = $('seats'); host.textContent = '';
    const n = view.players.length;
    for (const p of view.players) {
      const k = (p.seat - view.me + n) % n;
      const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
      const mob = window.innerWidth <= 820;
      const x = 50 + (mob ? 38 : 40) * Math.cos(a), y = 50 + (mob ? 40 : 38) * Math.sin(a);
      const ch = catalog.chars[p.char];
      const s = el('div', 'seat');
      if (p.seat === view.turn && view.winner === null) s.classList.add('turn');
      if (pd && pd.actor === p.seat) s.classList.add('actor');
      if (!p.alive) s.classList.add('dead');
      if (p.seat === view.me) s.classList.add('me');
      if (targetable(p.seat)) { s.classList.add('targetable'); s.onclick = () => chooseTarget(p); }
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
      else if (p.alive) s.append(el('span', 'role hidden-r', '؟'));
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
    for (const c of me.table) t.append(cardEl(c, { mini: true }));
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
      if (responding) {
        if (canRespond(c)) { d.classList.add('ok'); d.onclick = () => act({ type: 'card', cardId: c.id }); }
        else d.classList.add('dim');
      } else if (myTurn) {
        if (sel && sel.id === c.id) d.classList.add('sel');
        if (healPick.includes(c.id)) d.classList.add('sel');
        d.onclick = () => onHandClick(c);
      } else d.classList.add('dim');
      h.append(d);
    }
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
  function closeModal() { $('modal').classList.add('hidden'); helpOpen = false; }
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal') && !(view && view.winner !== null)) closeModal(); });

  function renderModals(me, pd) {
    if (helpOpen) return;
    const box = $('modalBox');
    // نهاية اللعبة
    if (view.winner !== null) {
      box.textContent = '';
      box.append(el('h3', '', 'انتهت اللعبة'));
      box.append(el('div', 'winner', '🏆 ' + winText()));
      const tbl = el('table', 'rolelist');
      for (const p of view.players) {
        const tr = el('tr');
        tr.append(el('td', '', catalog.chars[p.char].icon + ' ' + p.name), el('td', '', catalog.roles[p.role].name), el('td', '', p.alive ? 'حيّ' : 'سقط'));
        tbl.append(tr);
      }
      box.append(tbl);
      const btns = el('div', 'btns');
      const again = el('button', 'primary', 'العودة إلى الغرفة'); again.style.width = 'auto';
      again.onclick = () => send({ t: 'again' });
      const leave = el('button', '', 'خروج'); leave.onclick = () => send({ t: 'leave' });
      btns.append(again, leave); box.append(btns);
      box.append(el('p', 'sub', 'زر العودة للمضيف فقط.'));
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

  function showHelp() {
    helpOpen = true;
    const box = $('modalBox'); box.textContent = '';
    box.append(el('h3', '', '📖 كيف تُلعب بارود وسراب؟'));
    const ul = el('ul');
    [
      'لكل لاعب دور سرّي: الحارس (معلن)، المعاونون، الغزاة، والمتجوّل.',
      'الحارس والمعاونون يريدون القضاء على الغزاة والمتجوّل. الغزاة يريدون إسقاط الحارس. المتجوّل يريد أن يبقى وحده حيًّا (والحارس آخر من يسقط).',
      'لكل لاعب شخصية بقدرة خاصة ونقاط حياة، والحارس يحصل على نقطة إضافية. عدد كروت يدك الأولى = نقاط حياتك.',
      'في دورك: اسحب كرتين، العب ما تشاء من الكروت، ثم ارمِ الزائد بحيث لا يتجاوز عدد كروتك نقاط حياتك.',
      'الطلقة تُلعب مرة واحدة في الدور وتحتاج أن يكون الهدف ضمن مدى سلاحك. المسافة هي أقرب طريق حول الطاولة، وتتأثر بناقة الصحراء وعين الصقر.',
      'عندما يُطلق عليك النار: ارمِ مراوغة أو تحمّل الضرر. عند وصول حياتك إلى صفر يمكنك النجاة بماء الواحة (إلا إن بقي لاعبان فقط).',
      'من يُسقط غازيًا يسحب 3 كروت. وإذا أسقط الحارس أحد معاونيه فهو يخسر كل كروته.',
      'مرّر الماوس (أو اضغط مطولًا) على أي كرت لرؤية وصفه.',
      'إذا تأخرت عن اللعب تلعب عنك بوت بعد مهلة قصيرة.',
    ].forEach((t) => ul.append(el('li', '', t)));
    box.append(ul);
    const b = el('button', 'primary', 'حسنًا'); b.style.width = 'auto'; b.onclick = closeModal;
    box.append(b);
    $('modal').classList.remove('hidden');
  }

  connect();
})();
