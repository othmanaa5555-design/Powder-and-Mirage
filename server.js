'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Game, CARD_TYPES, CHARACTERS, ROLES, VERSION, BUILD } = require('./game');
const { botStep } = require('./bot');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const REVEAL_MS = +process.env.REVEAL_MS || 9000;    // مدة عرض الشخصيات بعد اكتمال الاختيار
const TURN_MS = +process.env.TURN_MS || 45000;      // مهلة اللاعب البشري
const AWAY_MS = +process.env.AWAY_MS || 6000;       // مهلة اللاعب المنقطع
// سرعة لعب البوتات (مللي ثانية: أدنى، أعلى). يمكن للمضيف تغييرها من الغرفة.
const SPEEDS = { slow: [3500, 5000], normal: [2200, 3200], fast: [900, 1500] };
const BOT_FIXED = process.env.BOT_MIN ? +process.env.BOT_MIN : null; // للاختبارات فقط

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  // يدعم بنية مسطّحة: إن لم يوجد مجلد public تُخدَم ملفات الواجهة الثلاثة من الجذر فقط
  const flat = ['/index.html', '/app.js', '/style.css'].includes(p) ? path.join(__dirname, p) : null;
  const send = (f, next) => fs.readFile(f, (err, data) => {
    if (err) return next();
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
  send(file, () => (flat ? send(flat, notFound) : notFound()));
  function notFound() { res.writeHead(404); res.end('Not found'); }
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

const rooms = new Map();    // code -> room
const byToken = new Map();  // token -> {room, member}

function code() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); } while (rooms.has(c));
  return c;
}
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const cleanName = (s) => String(s || '').replace(/[<>]/g, '').trim().slice(0, 16) || 'لاعب';

function lobbyView(room) {
  return {
    code: room.code,
    started: !!room.game,
    speed: room.speed,
    members: room.members.map((m, i) => ({ i, id: m.bot ? null : vid(m), name: m.name, bot: m.bot, host: m.token === room.host, connected: m.bot || !!m.ws })),
  };
}

// ---------- المحادثة الصوتية (الإشارة فقط؛ الصوت نفسه نظير-إلى-نظير) ----------
const ICE = (() => { try { return JSON.parse(process.env.ICE_SERVERS); } catch { return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }]; } })();
const vid = (m) => (m.vid = m.vid || crypto.randomBytes(4).toString('hex'));
function voiceBroadcast(room) {
  const peers = [...(room.voice || [])].map((m) => ({ id: vid(m), name: m.name, seq: m.vseq, hostMuted: !!m.hostMuted, selfMuted: !!m.selfMuted }));
  const host = room.members.find((m) => m.token === room.host);
  room.members.forEach((m) => send(m.ws, { t: 'voice', peers, you: vid(m), host: host ? vid(host) : null, inVoice: !!(room.voice && room.voice.has(m)) }));
}
function leaveVoice(room, m) {
  if (room.voice && room.voice.delete(m)) { m.selfMuted = false; voiceBroadcast(room); }
}

function broadcast(room) {
  if (!room.game) {
    room.members.forEach((m) => send(m.ws, { t: 'lobby', room: lobbyView(room), you: m.token === room.host ? 'host' : 'guest' }));
    return;
  }
  room.members.forEach((m, seat) => {
    send(m.ws, { t: 'game', view: { ...room.game.view(seat), conn: room.members.map((x) => x.bot || !!x.ws) }, code: room.code, host: m.token === room.host, speed: room.speed, reveal: room.game.phase === 'reveal' && room.revealUntil ? Math.max(0, room.revealUntil - Date.now()) : null });
  });
}

// اختيار الشخصية بلا مهلة: البوتات والمنقطعون يختارون سريعًا، والبشر يأخذون وقتهم (وللمضيف زر بدء)
function schedulePick(room) {
  clearTimeout(room.timer);
  const g = room.game;
  if (g.phase === 'reveal') {
    // بعد اكتمال الاختيار: فترة لمعرفة مزايا الجميع ثم تبدأ اللعبة
    if (!room.revealUntil) room.revealUntil = Date.now() + (BOT_FIXED !== null ? BOT_FIXED : REVEAL_MS);
    room.timer = setTimeout(() => { room.revealUntil = null; g.finishPick(); tick(room); }, Math.max(0, room.revealUntil - Date.now()));
    return;
  }
  room.revealUntil = null;
  room.timer = setTimeout(() => {
    room.members.forEach((m, seat) => { if (g.phase === 'pick' && !g.players[seat].char && (m.bot || !m.ws)) botStep(g, seat); });
    tick(room);
  }, BOT_FIXED !== null ? BOT_FIXED : 1800 + Math.random() * 1500);
}

const AB_HOLD = BOT_FIXED !== null ? 0 : 3000;
const CHECK_HOLD = BOT_FIXED !== null ? 0 : 4300;   // مدة عرض سحب الفحص قبل أي حركة تالية
function schedule(room) {
  clearTimeout(room.timer);
  const g = room.game;
  if (!g) { room.chSeen = 0; room.abSeen = 0; room.holdUntil = 0; return; }
  if ((room.chSeen || 0) > g.chN) room.chSeen = 0;
  if ((room.abSeen || 0) > g.abN) room.abSeen = 0;
  if (g.abN > (room.abSeen || 0)) { room.holdUntil = Math.max(Date.now(), room.holdUntil || 0) + (g.abN - (room.abSeen || 0)) * AB_HOLD; room.abSeen = g.abN; }
  if (g.chN > (room.chSeen || 0)) { room.holdUntil = Math.max(Date.now(), room.holdUntil || 0) + (g.chN - (room.chSeen || 0)) * CHECK_HOLD; room.chSeen = g.chN; }
  if (g.phase === 'pick' || g.phase === 'reveal') return schedulePick(room);
  if (g.winner !== null) return;
  const seat = g.actor();
  const m = room.members[seat];
  let delay;
  if (m.bot) {
    const [lo, hi] = SPEEDS[room.speed] || SPEEDS.normal;
    delay = BOT_FIXED !== null ? BOT_FIXED + Math.random() * 100 : lo + Math.random() * (hi - lo);
  }
  else delay = m.ws ? TURN_MS : AWAY_MS;
  delay += Math.max(0, (room.holdUntil || 0) - Date.now());
  room.timer = setTimeout(() => {
    if (!m.bot) { m.afk = (m.afk || 0) + 1; g.say(`⏱️ انتهت مهلة ${m.name}، لعب البوت عنه.`); }
    if (m.bot || g.pending) botStep(g, seat);
    else lazyTurn(g, seat);
    tick(room);
  }, delay);
}

// عند انتهاء مهلة لاعب بشري في مرحلة اللعب: ارمِ الزائد وأنهِ الدور دون هجوم
function lazyTurn(g, seat) {
  const p = g.players[seat];
  if (p.hand.length > p.hp) g.act(seat, { type: 'discard', cardId: p.hand[p.hand.length - 1].id });
  else g.act(seat, { type: 'endTurn' });
}

function tick(room) { schedule(room); broadcast(room); }

function destroyIfEmpty(room) {
  if (room.members.some((m) => m.ws)) return;
  clearTimeout(room.cleanup);
  room.cleanup = setTimeout(() => {
    if (room.members.some((m) => m.ws)) return;
    clearTimeout(room.timer);
    rooms.delete(room.code);
    room.members.forEach((m) => byToken.delete(m.token));
  }, 10 * 60 * 1000);
}

wss.on('connection', (ws) => {
  ws.ctx = null; // {room, member}
  send(ws, { t: 'catalog', cards: CARD_TYPES, chars: CHARACTERS, roles: ROLES, version: VERSION, build: BUILD });
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    try { handle(ws, msg); } catch (e) { console.error(e); send(ws, { t: 'err', msg: 'خطأ داخلي' }); }
  });

  ws.on('close', () => {
    const c = ws.ctx;
    if (!c) return;
    if (c.member.ws === ws) c.member.ws = null;
    const room = c.room;
    leaveVoice(room, c.member);
    if (!room.game) {
      // في اللوبي: مهلة سماح 60 ثانية قبل الحذف (تحديث الصفحة أو قفل الهاتف)
      const m = c.member;
      broadcast(room);
      clearTimeout(m.grace);
      m.grace = setTimeout(() => { if (!m.ws) removeFromLobby(room, m); }, 60000);
    } else { broadcast(room); schedule(room); destroyIfEmpty(room); }
  });
});

function removeFromLobby(room, member) {
  if (room.game) return;
  room.members = room.members.filter((m) => m !== member);
  byToken.delete(member.token);
  if (!room.members.some((m) => !m.bot)) { rooms.delete(room.code); return; }
  if (room.host === member.token) room.host = room.members.find((m) => !m.bot).token;
  broadcast(room); voiceBroadcast(room);
}

function attach(ws, room, member) {
  clearTimeout(member.grace);
  if (member.ws && member.ws !== ws) { member.ws.ctx = null; try { member.ws.close(); } catch {} }
  leaveVoice(room, member);
  member.ws = ws;
  ws.ctx = { room, member };
  send(ws, { t: 'hello', token: member.token, code: room.code });
  send(ws, { t: 'ice', ice: ICE });
  voiceBroadcast(room);
}

function handle(ws, msg) {
  const c = ws.ctx;
  switch (msg.t) {
    case 'create': {
      if (c) return send(ws, { t: 'err', msg: 'أنت داخل غرفة بالفعل' });
      const room = { code: code(), members: [], host: null, game: null, timer: null, speed: 'normal' };
      const member = { token: crypto.randomUUID(), name: cleanName(msg.name), ws: null, bot: false };
      room.members.push(member); room.host = member.token;
      rooms.set(room.code, room); byToken.set(member.token, { room, member });
      attach(ws, room, member);
      return broadcast(room);
    }
    case 'join': {
      if (c) return send(ws, { t: 'err', msg: 'أنت داخل غرفة بالفعل' });
      const room = rooms.get(String(msg.code || '').toUpperCase().trim());
      if (!room) return send(ws, { t: 'err', msg: 'الغرفة غير موجودة' });
      if (room.game) return send(ws, { t: 'err', msg: 'اللعبة بدأت بالفعل' });
      if (room.members.length >= 7) return send(ws, { t: 'err', msg: 'الغرفة ممتلئة (7)' });
      const member = { token: crypto.randomUUID(), name: cleanName(msg.name), ws: null, bot: false };
      room.members.push(member); byToken.set(member.token, { room, member });
      attach(ws, room, member);
      return broadcast(room);
    }
    case 'rejoin': {
      const e = byToken.get(String(msg.token || ''));
      if (!e) return send(ws, { t: 'gone' });
      attach(ws, e.room, e.member);
      clearTimeout(e.room.cleanup);
      broadcast(e.room); schedule(e.room);
      return;
    }
    case 'speed': {
      if (!c || c.room.host !== c.member.token || !SPEEDS[msg.v]) return;
      c.room.speed = msg.v;
      broadcast(c.room);
      if (c.room.game) schedule(c.room);
      return;
    }
    case 'addBot': {
      if (!c || c.room.game || c.room.host !== c.member.token) return;
      const room = c.room;
      if (room.members.length >= 7) return;
      const n = room.members.filter((m) => m.bot).length + 1;
      room.members.push({ token: 'bot-' + crypto.randomUUID(), name: `بوت ${n}`, ws: null, bot: true });
      return broadcast(room);
    }
    case 'removeBot': {
      if (!c || c.room.game || c.room.host !== c.member.token) return;
      const room = c.room;
      for (let i = room.members.length - 1; i >= 0; i--) if (room.members[i].bot) { room.members.splice(i, 1); break; }
      return broadcast(room);
    }
    case 'start': {
      if (!c || c.room.game || c.room.host !== c.member.token) return;
      const room = c.room;
      if (room.members.length < 4) return send(ws, { t: 'err', msg: 'تحتاج 4 لاعبين على الأقل (يمكنك إضافة بوتات)' });
      room.members.sort(() => Math.random() - 0.5); // ترتيب الجلوس عشوائي
      room.game = new Game(room.members.map((m) => ({ name: m.name, bot: m.bot })));
      return tick(room);
    }
    case 'act': {
      if (!c || !c.room.game) return;
      const room = c.room;
      const seat = room.members.indexOf(c.member);
      const r = room.game.act(seat, msg.a);
      if (!r.ok) return send(ws, { t: 'err', msg: r.err });
      return tick(room);
    }
    case 'startNow': { // المضيف: يتجاوز الانتظار (يُختار تلقائيًا لمن لم يختر، أو يتخطى فترة العرض)
      if (!c || !c.room.game || c.room.host !== c.member.token) return;
      const room = c.room, g = room.game;
      if (g.phase === 'pick') room.members.forEach((m, seat) => { if (!g.players[seat].char) botStep(g, seat); });
      else if (g.phase === 'reveal') { room.revealUntil = null; g.finishPick(); }
      return tick(room);
    }
    case 'again': { // العودة إلى اللوبي بعد انتهاء اللعبة (المضيف، أو أي لاعب إذا غاب المضيف)
      if (!c || !c.room.game || c.room.game.winner === null) return;
      const room = c.room;
      const hostM = room.members.find((m) => m.token === room.host);
      if (room.host !== c.member.token) {
        if (hostM && hostM.ws && !hostM.left) return send(ws, { t: 'err', msg: 'زر العودة للمضيف فقط، انتظره قليلًا' });
        room.host = c.member.token; // المضيف غائب: ينتقل الدور لمن ضغط
      }
      clearTimeout(room.timer); clearTimeout(room.pickForce); room.pickForce = null;
      room.game = null;
      room.members = room.members.filter((m) => !m.left);
      room.members.forEach((m) => { if (!m.bot && !m.ws) { m.grace = setTimeout(() => { if (!m.ws) removeFromLobby(room, m); }, 60000); } });
      return broadcast(room);
    }
    case 'transferHost': {
      if (!c || c.room.host !== c.member.token) return;
      const room = c.room;
      const t = room.members.find((x) => !x.bot && !x.left && x.ws && vid(x) === msg.id);
      if (!t || t === c.member) return send(ws, { t: 'err', msg: 'لا يمكن نقل الإدارة لهذا اللاعب' });
      room.host = t.token;
      room.members.forEach((m) => send(m.ws, { t: 'toast', msg: `${t.name} أصبح المضيف 👑` }));
      broadcast(room); voiceBroadcast(room);
      return;
    }
    case 'voice': {
      if (!c) return;
      const room = c.room, m = c.member;
      room.voice = room.voice || new Set();
      if (msg.op === 'join') { if (!room.voice.has(m)) { m.vseq = (room.vseq = (room.vseq || 0) + 1); room.voice.add(m); } return voiceBroadcast(room); }
      if (msg.op === 'leave') return leaveVoice(room, m);
      if (!room.voice.has(m)) return;
      if (msg.op === 'selfmute') { m.selfMuted = !!msg.on; return voiceBroadcast(room); }
      if (msg.op === 'mute') {
        if (room.host !== m.token) return;
        const t = [...room.voice].find((x) => vid(x) === msg.id);
        if (!t || t.token === room.host) return;
        t.hostMuted = !!msg.on;
        return voiceBroadcast(room);
      }
      return;
    }
    case 'rtc': {
      if (!c || !c.room.voice || !c.room.voice.has(c.member)) return;
      const t = [...c.room.voice].find((x) => vid(x) === msg.to);
      if (t && t !== c.member) send(t.ws, { t: 'rtc', from: vid(c.member), data: msg.data });
      return;
    }
    case 'leave': {
      if (!c) return;
      const { room, member } = c;
      ws.ctx = null;
      member.ws = null;
      leaveVoice(room, member);
      if (!room.game) removeFromLobby(room, member);
      else {
        member.bot = true; member.left = true; member.name += ' (غادر)'; byToken.delete(member.token);
        if (room.host === member.token) { const h = room.members.find((x) => !x.bot && x.ws); if (h) room.host = h.token; }
        broadcast(room); schedule(room); destroyIfEmpty(room); voiceBroadcast(room);
      }
      return send(ws, { t: 'gone' });
    }
    default: break;
  }
}

// نبضات للكشف عن الاتصالات الميتة
setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); });
}, 30000);

if (require.main === module) {
  server.listen(PORT, () => console.log(`بارود وسراب تعمل على المنفذ ${PORT}`));
}
module.exports = { server, wss, rooms };
