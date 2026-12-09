'use strict';
/**
 * محرك لعبة "بارود وسراب" — كل الأسماء والنصوص أصلية.
 * الخادم هو المرجع الوحيد للحالة. العملاء يستلمون نسخة مفلترة (view).
 */

const VERSION = '1.14.0';
const BUILD = '2026-12-07';

const SUITS = ['♠', '♥', '♦', '♣'];

const CARD_TYPES = {
  // كروت تُلعب ثم تُرمى
  strike:    { name: 'طلقة',            kind: 'action', icon: '💥', desc: 'أطلق النار على لاعب ضمن مدى سلاحك. مرة واحدة في الدور (إلا مع المسدس السريع).' },
  dodge:     { name: 'مراوغة',          kind: 'action', icon: '💨', desc: 'تتفادى بها طلقة موجّهة إليك.' },
  tonic:     { name: 'ماء الواحة',           kind: 'action', icon: '🧪', desc: 'تستعيد نقطة حياة. لا يعمل عند بقاء لاعبَين فقط.' },
  campfire:  { name: 'ليلة الواحة',      kind: 'action', icon: '🔥', desc: 'كل اللاعبين يستعيدون نقطة حياة.' },
  snatch:    { name: 'سلب',             kind: 'action', icon: '✋', desc: 'خذ كرتًا من لاعب على مسافة 1.' },
  disarm:    { name: 'بعثرة',             kind: 'action', icon: '🔨', desc: 'اجعل لاعبًا (أي مسافة) يرمي كرتًا.' },
  supply:    { name: 'مؤونة الدرب',     kind: 'action', icon: '📦', desc: 'اسحب كرتين.' },
  windfall:  { name: 'كنز مدفون',           kind: 'action', icon: '💰', desc: 'اسحب 3 كروت.' },
  bazaar:    { name: 'سوق الواحة',     kind: 'action', icon: '🏺', desc: 'تُكشف كروت بعدد اللاعبين ويختار كل لاعب واحدًا.' },
  volley:    { name: 'عاصفة السهام',            kind: 'action', icon: '☄️', desc: 'يهاجم كل اللاعبين الآخرين.' },
  stampede:  { name: 'غارة',          kind: 'action', icon: '🐂', desc: 'كل لاعب آخر يرمي طلقة وإلا خسر نقطة حياة.' },
  faceoff:   { name: 'تحدٍّ',          kind: 'action', icon: '⚔️', desc: 'تحدَّ لاعبًا: يتبادلان رمي الطلقات، ومن يعجز يخسر نقطة.' },
  // كروت تبقى على الطاولة
  ward:      { name: 'تميمة الرمل',  kind: 'gear',   icon: '🧿', desc: 'عند إطلاق النار عليك اسحب كرتًا: قلب ♥ يعني نجاة.' },
  camel:     { name: 'ناقة الصحراء',        kind: 'gear',   icon: '🐫', desc: 'يراك الآخرون أبعد بمسافة 1.' },
  spyglass:  { name: 'عين الصقر',           kind: 'gear',   icon: '🔭', desc: 'ترى الآخرين أقرب بمسافة 1.' },
  shackles:  { name: 'أصفاد',            kind: 'gear',   icon: '⛓️', desc: 'تُوضع على لاعب (غير الحارس). في دوره يسحب: غير القلب ♥ = يفقد دوره.' },
  keg:       { name: 'فتيل السراب',   kind: 'gear',   icon: '🛢️', desc: 'ضعه أمامك. في بداية دورك تسحب: ♠ من 2 إلى 9 ينفجر (3 أضرار)، وإلا ينتقل للاعب التالي.' },
  sling:     { name: 'مسدس سريع',           kind: 'gear',   icon: '🔫', desc: 'سلاح مداه 1، وطلقات غير محدودة.', weapon: 1 },
  flintlock: { name: 'مسدس الصوان',   kind: 'gear',   icon: '🔫', desc: 'سلاح مداه 2.', weapon: 2 },
  carbine:   { name: 'بندقية القافلة',  kind: 'gear',   icon: '🔫', desc: 'سلاح مداه 3.', weapon: 3 },
  rifle:     { name: 'بندقية الصقر',    kind: 'gear',   icon: '🔫', desc: 'سلاح مداه 4.', weapon: 4 },
  longbow:   { name: 'قناصة الأفق',        kind: 'gear',   icon: '🎯', desc: 'سلاح مداه 5.', weapon: 5 },
};

const DECK_COUNTS = {
  strike: 25, dodge: 12, tonic: 6, campfire: 1, snatch: 4, disarm: 4, supply: 2, windfall: 1,
  bazaar: 2, volley: 1, stampede: 2, faceoff: 3,
  ward: 2, camel: 2, spyglass: 1, shackles: 3, keg: 1,
  sling: 2, flintlock: 3, carbine: 1, rifle: 1, longbow: 1,
};

const ROLES = {
  warden:  { name: 'الحارس',   desc: 'دورك معلن. اقضِ على كل الغزاة والمتجوّل.' },
  guard:   { name: 'المعاون',  desc: 'سرّي. احمِ الحارس.' },
  raider:  { name: 'الغازي',   desc: 'سرّي. اقضِ على الحارس.' },
  drifter: { name: 'المتجوّل', desc: 'سرّي. ابقَ آخر لاعب حيّ (والحارس يجب أن يكون آخر من يسقط).' },
};

const ROLE_SETS = {
  4: ['warden', 'raider', 'raider', 'drifter'],
  5: ['warden', 'guard', 'raider', 'raider', 'drifter'],
  6: ['warden', 'guard', 'raider', 'raider', 'raider', 'drifter'],
  7: ['warden', 'guard', 'guard', 'raider', 'raider', 'raider', 'drifter'],
};

const CHARACTERS = {
  salem:   { name: 'غسّان الرمال',    hp: 4, icon: '🧔', desc: 'يسحب كرتًا مقابل كل نقطة حياة يخسرها.' },
  nader:   { name: 'رائد الصدفة',      hp: 4, icon: '🎲', desc: 'عند السحب يكشف الكرت الثاني، وإن كان أحمر (♥/♦) يسحب كرتًا إضافيًا.' },
  jana:    { name: 'سحر العاصفة',      hp: 4, icon: '👩‍🎤', desc: 'تستخدم الطلقة كمراوغة والمراوغة كطلقة.' },
  barak:   { name: 'حمدان الدرع',     hp: 3, icon: '🥷', desc: 'إذا أصابه لاعب بنقطة ضرر، يأخذ كرتًا عشوائيًا من يده.' },
  vera:    { name: 'سراب العرّافة',  hp: 4, icon: '🧙', desc: 'تملك تميمة رمل دائمة (تعمل بالإضافة إلى أي تميمة تضعها).' },
  tess:    { name: 'منصور الكشّاف',  hp: 4, icon: '🕵️', desc: 'يسحب 3 كروت عند السحب، ويعيد واحدًا فوق المجموعة.' },
  fortuna: { name: 'بشرى الفأل',        hp: 4, icon: '🍀', desc: 'في أي "سحب فحص" (تميمة، فتيل، أصفاد) تسحب كرتين وتختار الأنسب.' },
  tobias:  { name: 'ليث الخفاء',      hp: 3, icon: '🕶️', desc: 'يراه الآخرون أبعد بمسافة 1 دائمًا.' },
  rook:    { name: 'نجلاء الكنز', hp: 4, icon: '🧕', desc: 'قد تأخذ أول كرت من كومة المرمي بدل المجموعة.' },
  wren:    { name: 'ميساء البعيدة',    hp: 4, icon: '👩‍🦰', desc: 'ترى كل اللاعبين أقرب بمسافة 1 دائمًا.' },
  doc:     { name: 'الحكيم عدنان',    hp: 4, icon: '👨‍⚕️', desc: 'يرمي كرتين من يده ليستعيد نقطة حياة (قدر ما شاء).' },
  kane:    { name: 'صخر الجبّار',   hp: 4, icon: '😈', desc: 'لا تُتفادى طلقاته إلا بمراوغتين.' },
  lila:    { name: 'دانة الفطنة',    hp: 4, icon: '👩‍🔬', desc: 'تسحب كرتًا فور أن تصبح يدها فارغة.' },
  carrion: { name: 'عقاب الغنائم',     hp: 4, icon: '🦅', desc: 'عند سقوط أي لاعب يأخذ كل كروته.' },
  dash:    { name: 'فارس الريح',    hp: 4, icon: '🏇', desc: 'يلعب أي عدد من الطلقات في دوره.' },
  nomad:   { name: 'تميم الترحال',  hp: 4, icon: '🧑‍🌾', desc: 'يستطيع أن يستبدل كرتَي سحبه بأخذ أول كرت من يد لاعب قريب (مسافة 1).' },
};
// ملاحظة: نوّاف ميزته تفاعلية بسيطة تُنفَّذ كخيار عند السحب (انظر drawPhase).

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const isRed = (c) => c.suit === '♥' || c.suit === '♦';

class Game {
  constructor(seats, rng = Math.random) {
    // seats: [{name, bot}]
    const n = seats.length;
    if (n < 4 || n > 7) throw new Error('عدد اللاعبين يجب أن يكون بين 4 و 7');
    this.rng = rng;
    this.logs = [];
    this.winner = null;
    this.pending = null;
    this.atk = null;
    this.version = 0;
    this.turnNo = 0;
    this.id = Math.random().toString(36).slice(2, 10);
    this.evN = 0;
    this.lastEvent = null;
    this.abN = 0; this.abLog = []; // أحداث قدرات (غسّان، حمدان، عقاب)
    this.chN = 0; this.checkLog = []; // سجل سحوبات الفحص (تظهر للجميع)
    this.market = null; // آخر سوق: يبقى ظاهرًا للجميع

    // الأوراق
    const list = [];
    for (const [type, cnt] of Object.entries(DECK_COUNTS)) for (let i = 0; i < cnt; i++) list.push(type);
    shuffle(list, rng);
    this.deck = list.map((type, i) => ({
      id: i, type, suit: SUITS[i % 4], rank: 2 + (Math.floor(i / 4) % 13),
    }));
    shuffle(this.deck, rng);
    this.discard = [];

    // الأدوار تُوزَّع سرًّا، ولكل لاعب شخصيتان ليختار إحداهما قبل كشف أي دور
    const roles = shuffle([...ROLE_SETS[n]], rng);
    const chars = shuffle(Object.keys(CHARACTERS), rng);
    this.players = seats.map((s, i) => ({
      seat: i, name: s.name, bot: !!s.bot, char: null, role: roles[i],
      options: [chars[2 * i], chars[2 * i + 1]],
      hp: 0, maxHp: 0, hand: [], table: [], alive: true, strikes: 0,
    }));
    this.phase = 'pick';
    this.say('اختر شخصيتك من بين شخصيتين. لن يُكشف دورك السرّي إلا بعد أن يختار الجميع.');
  }

  actPick(p, a) {
    if (a.type !== 'chooseChar') return fail('اختر شخصيتك أولًا');
    if (p.char) return fail('اخترتَ شخصيتك بالفعل');
    if (!p.options.includes(a.char)) return fail('شخصية غير متاحة لك');
    p.char = a.char;
    if (this.players.every((q) => q.char)) this.phase = 'reveal'; // يبقى الجميع يرون الشخصيات قبل البدء
    return ok();
  }

  finishPick() {
    if (this.phase === 'play') return;
    this.phase = 'play';
    for (const p of this.players) {
      p.hp = CHARACTERS[p.char].hp + (p.role === 'warden' ? 1 : 0);
      p.maxHp = p.hp;
    }
    for (const p of this.players) this.draw(p, p.hp);
    this.turn = this.players.findIndex((p) => p.role === 'warden');
    this.say(`بدأت اللعبة! ${this.players[this.turn].name} هو الحارس ويبدأ أولًا.`);
    this.startTurn(this.players[this.turn]);
  }

  // ---------- أدوات ----------
  say(msg) { this.logs.push(msg); if (this.logs.length > 200) this.logs.shift(); }
  aliveList() { return this.players.filter((p) => p.alive); }
  actor() {
    if (this.winner !== null || this.phase === 'pick' || this.phase === 'reveal') return null;
    return this.pending ? this.pending.actor : this.turn;
  }
  takeDeck() {
    if (!this.deck.length && this.discard.length) {
      this.deck = shuffle(this.discard, this.rng);
      this.discard = [];
    }
    return this.deck.pop() || null;
  }
  draw(p, n) {
    let got = 0;
    for (let i = 0; i < n; i++) {
      const c = this.takeDeck();
      if (!c) break;
      p.hand.push(c); got++;
    }
    return got;
  }
  toDiscard(...cards) { for (const c of cards) if (c) this.discard.push(c); }
  removeFromHand(p, cardId) {
    const i = p.hand.findIndex((c) => c.id === cardId);
    if (i < 0) return null;
    return p.hand.splice(i, 1)[0];
  }
  weapon(p) { return p.table.find((c) => CARD_TYPES[c.type].weapon); }
  range(p) { const w = this.weapon(p); return w ? CARD_TYPES[w.type].weapon : 1; }
  unlimitedStrikes(p) { const w = this.weapon(p); return p.char === 'dash' || (w && w.type === 'sling'); }
  hasGear(p, type) { return p.table.some((c) => c.type === type); }

  dist(a, b) {
    const al = this.aliveList();
    const i = al.indexOf(a), j = al.indexOf(b);
    const raw = Math.abs(i - j);
    let d = Math.min(raw, al.length - raw);
    if (this.hasGear(b, 'camel')) d++;
    if (b.char === 'tobias') d++;
    if (this.hasGear(a, 'spyglass')) d--;
    if (a.char === 'wren') d--;
    return Math.max(1, d);
  }

  // سحب فحص: يرجع {ok}
  // pred = الكرت «الجيد» للاعب (نجاة/تحرّر). بشرى الفأل تسحب كرتين وتختار الأنسب. الكروت تُرمى في كومة المرمي.
  check(p, pred, label, kind) {
    const cards = [];
    const n = p.char === 'fortuna' ? 2 : 1;
    for (let i = 0; i < n; i++) { const c = this.takeDeck(); if (c) cards.push(c); }
    if (!cards.length) return { ok: false, none: true };
    const win = cards.find(pred);
    this.toDiscard(...cards);
    const shownTxt = cards.map((c) => `${c.suit}${rankLabel(c.rank)}`).join(' و');
    this.say(`${p.name} سحب ${shownTxt} لفحص ${label}: ${win ? 'نجح' : 'فشل'}.`);
    this.checkLog.push({ n: ++this.chN, seat: p.seat, kind, ok: !!win, cards: cards.map((c) => ({ suit: c.suit, rank: c.rank })), pick: win ? cards.indexOf(win) : -1 });
    if (this.checkLog.length > 6) this.checkLog.shift();
    return { ok: !!win, card: win || cards[0] };
  }

  // ---------- الدورة ----------
  startTurn(p) {
    if (this.winner !== null) return;
    this.turnNo++;
    p.strikes = 0;
    this.say(`— دور ${p.name} —`);
    const keg = p.table.find((c) => c.type === 'keg');
    if (keg) {
      // الكرت الجيد = غير ♠2-9 (بشرى الفأل تختاره). الانفجار إذا لم يوجد كرت آمن.
      const r = this.check(p, (c) => !(c.suit === '♠' && c.rank >= 2 && c.rank <= 9), 'فتيل السراب', 'keg');
      if (!r.ok && !r.none) {
        p.table.splice(p.table.indexOf(keg), 1);
        this.toDiscard(keg);
        this.say(`💥 انفجر الفتيل على ${p.name}!`);
        this.damage(p, 3, null, () => this.afterKeg(p));
        return;
      }
      // ينتقل إلى اللاعب الحي التالي
      p.table.splice(p.table.indexOf(keg), 1);
      const next = this.nextAlive(p.seat);
      next.table.push(keg);
      this.say(`فتيل السراب انتقل إلى ${next.name}.`);
    }
    this.afterKeg(p);
  }

  afterKeg(p) {
    if (this.winner !== null) return;
    if (!p.alive) { this.advanceTurn(); return; }
    const sh = p.table.find((c) => c.type === 'shackles');
    if (sh) {
      p.table.splice(p.table.indexOf(sh), 1);
      this.toDiscard(sh);
      const r = this.check(p, (c) => c.suit === '♥', 'الأصفاد', 'shackles');
      if (!r.ok) { this.say(`${p.name} ما زال مقيّدًا ويخسر دوره.`); this.advanceTurn(); return; }
      this.say(`${p.name} تحرّر من الأصفاد.`);
    }
    this.drawPhase(p);
  }

  drawPhase(p) {
    switch (p.char) {
      case 'tess': {
        const cards = [];
        for (let i = 0; i < 3; i++) { const c = this.takeDeck(); if (c) cards.push(c); }
        if (cards.length < 3) { p.hand.push(...cards); return; }
        this.pending = { type: 'drawChoice', kind: 'tess', actor: p.seat, cards };
        return;
      }
      case 'rook':
        if (this.discard.length) { this.pending = { type: 'drawChoice', kind: 'rook', actor: p.seat }; return; }
        this.draw(p, 2); return;
      case 'nomad': {
        const targets = this.aliveList().filter((q) => q !== p && q.hand.length && this.dist(p, q) <= 1);
        if (targets.length) { this.pending = { type: 'drawChoice', kind: 'nomad', actor: p.seat, targets: targets.map((q) => q.seat) }; return; }
        this.draw(p, 2); return;
      }
      case 'nader': {
        // الأول يدخل يده مخفيًا، والثاني يُكشف للجميع إن كان أحمر (ويسحب ثالثًا)، وإلا يبقى مخفيًا
        const h0 = p.hand.length;
        this.draw(p, 1);
        const c1 = p.hand.length > h0 ? p.hand[p.hand.length - 1] : null;
        const c = this.takeDeck();
        if (!c) return;
        p.hand.push(c);
        const red = isRed(c);
        const cards = [c1, c];
        if (red) {
          const h1 = p.hand.length;
          this.draw(p, 1);
          if (p.hand.length > h1) cards.push(p.hand[p.hand.length - 1]);
          this.say(`${p.name} كشف ${c.suit}${rankLabel(c.rank)} (أحمر) ويسحب كرتًا إضافيًا.`);
        } else this.say(`${p.name} سحب كرتين ولم يتحقق شرط قدرته.`);
        this.checkLog.push({ n: ++this.chN, seat: p.seat, kind: 'nader', ok: red, cards: cards.map((x) => x && { suit: x.suit, rank: x.rank }), pick: -1 });
        if (this.checkLog.length > 6) this.checkLog.shift();
        return;
      }
      default: this.draw(p, 2);
    }
  }

  nextAlive(seat) {
    const n = this.players.length;
    for (let i = 1; i <= n; i++) {
      const q = this.players[(seat + i) % n];
      if (q.alive) return q;
    }
    return this.players[seat];
  }

  advanceTurn() {
    if (this.winner !== null) return;
    this.pending = null; this.atk = null;
    const next = this.nextAlive(this.turn);
    this.turn = next.seat;
    this.startTurn(next);
  }

  // إذا مات صاحب الدور أثناء الحل ينتقل الدور
  settle() {
    if (this.winner !== null) return;
    if (!this.players[this.turn].alive) this.advanceTurn();
  }

  // ---------- الضرر والإقصاء ----------
  damage(p, n, srcSeat, next) {
    p.hp -= n;
    this.say(`${p.name} خسر ${n} من الحياة (${Math.max(p.hp, 0)} متبقية).`);
    if (p.hp > 0) { this.onDamaged(p, n, srcSeat); next(); return; }
    const tonics = p.hand.filter((c) => c.type === 'tonic').length;
    if (tonics > 0 && this.aliveList().length > 2) {
      this.pending = { type: 'dying', actor: p.seat, src: srcSeat, dmg: n, next };
      return;
    }
    this.eliminate(p, srcSeat);
    next();
  }

  logAbility(kind, owner, other, cards, extra = {}) {
    this.abLog.push({ n: ++this.abN, kind, owner, other, count: cards.length, cards: cards.map((c) => ({ suit: c.suit, rank: c.rank })), ...extra });
    if (this.abLog.length > 6) this.abLog.shift();
  }

  onDamaged(p, n, srcSeat) {
    if (p.char === 'salem') {
      const h0 = p.hand.length;
      this.draw(p, n);
      const got = p.hand.slice(h0);
      if (got.length) this.logAbility('salem', p.seat, srcSeat, got, { lost: n });
    }
    if (p.char === 'barak' && srcSeat !== null && srcSeat !== p.seat) {
      const s = this.players[srcSeat];
      if (s.alive && s.hand.length) {
        const c = s.hand.splice(Math.floor(this.rng() * s.hand.length), 1)[0];
        p.hand.push(c);
        this.say(`${p.name} أخذ كرتًا عشوائيًا من ${s.name}.`);
        this.logAbility('barak', p.seat, s.seat, [c]);
      }
    }
  }

  eliminate(p, killerSeat) {
    p.alive = false;
    this.say(`☠️ سقط ${p.name} — كان ${ROLES[p.role].name}.`);
    const tableCards = [...p.table];
    const cards = [...p.hand, ...p.table];
    p.hand = []; p.table = [];
    const carrion = this.players.find((q) => q.alive && q.char === 'carrion' && q !== p);
    if (carrion && cards.length) {
      const handCards = cards.slice(0, cards.length - tableCards.length);
      carrion.hand.push(...cards); this.say(`${carrion.name} أخذ كروت ${p.name}.`);
      this.logAbility('carrion', carrion.seat, p.seat, handCards, { gear: tableCards.map((c) => c.type) });
    }
    else this.toDiscard(...cards);

    if (this.checkWin()) return;

    const k = killerSeat !== null && killerSeat !== undefined ? this.players[killerSeat] : null;
    if (k && k.alive && k !== p) {
      if (p.role === 'raider') { this.draw(k, 3); this.say(`${k.name} سحب 3 كروت مكافأة.`); }
      else if (k.role === 'warden' && p.role === 'guard') {
        this.toDiscard(...k.hand, ...k.table); k.hand = []; k.table = [];
        this.say(`${k.name} (الحارس) قتل معاونه ويفقد كل كروته!`);
      }
    }
  }

  checkWin() {
    const al = this.aliveList();
    const warden = this.players.find((p) => p.role === 'warden');
    let w = null;
    if (!warden.alive) w = (al.length === 1 && al[0].role === 'drifter') ? 'drifter' : 'raiders';
    else if (!al.some((p) => p.role === 'raider' || p.role === 'drifter')) w = 'warden';
    if (!w) return false;
    this.winner = w;
    this.pending = null; this.atk = null;
    this.say(w === 'warden' ? '🏆 فاز الحارس ومعاونوه!' : w === 'raiders' ? '🏆 فاز الغزاة!' : '🏆 فاز المتجوّل!');
    return true;
  }

  // ---------- الهجمات ----------
  beginAttack(kind, src, targetSeats) {
    this.atk = { kind, src: src.seat, queue: [...targetSeats] };
    this.nextTarget();
  }

  wardChecks(t, needed) {
    let ok = 0;
    if (this.hasGear(t, 'ward') && ok < needed) { if (this.check(t, (c) => c.suit === '♥', 'تميمة الرمل', 'ward').ok) ok++; }
    if (t.char === 'vera' && ok < needed) { if (this.check(t, (c) => c.suit === '♥', 'تميمة سراب', 'ward').ok) ok++; }
    return ok;
  }

  nextTarget() {
    if (this.winner !== null) return;
    const A = this.atk;
    if (!A) { this.settle(); return; }
    while (A.queue.length) {
      const t = this.players[A.queue.shift()];
      if (!t.alive) continue;
      if (A.kind === 'stampede') {
        this.pending = { type: 'respond', kind: 'stampede', actor: t.seat, src: A.src, needed: 1 };
        return;
      }
      let needed = (A.kind === 'strike' && this.players[A.src].char === 'kane') ? 2 : 1;
      needed -= this.wardChecks(t, needed);
      if (needed <= 0) { this.say(`${t.name} نجا بالتميمة.`); continue; }
      this.pending = { type: 'respond', kind: A.kind, actor: t.seat, src: A.src, needed };
      return;
    }
    this.atk = null; this.pending = null;
    this.settle();
  }

  // ---------- الأفعال ----------
  act(seat, a) {
    if (this.winner !== null) return fail('انتهت اللعبة');
    const p = this.players[seat];
    if (!p || !p.alive) return fail('أنت خارج اللعبة');
    if (!a || typeof a !== 'object') return fail('أمر غير صالح');
    if (this.phase === 'reveal') return fail('تبدأ اللعبة بعد قليل');
    if (this.phase === 'pick') { const r = this.actPick(p, a); if (r.ok) this.version++; return r; }
    let res;
    // نلتقط الكرت قبل أن يغادر اليد ليظهر لباقي اللاعبين ما الذي حصل
    const picked = (a.type === 'play' || a.type === 'card') ? p.hand.find((c) => c.id === a.cardId) : null;
    const wasPending = !!this.pending;
    if (this.pending) {
      if (this.pending.actor !== seat) return fail('ليس دورك للرد');
      res = this.actPending(p, a);
    } else {
      if (this.turn !== seat) return fail('ليس دورك');
      res = this.actPlay(p, a);
    }
    if (res.ok) {
      if (picked) this.setEvent(seat, picked, Number.isInteger(a.target) ? a.target : null, wasPending ? 'respond' : 'play');
      else if (wasPending && a.type === 'take') this.setEvent(seat, null, null, 'take');
      this.afterAction(); this.version++;
    }
    return res;
  }

  setEvent(by, card, target, kind) {
    this.lastEvent = {
      n: ++this.evN, by, kind, target,
      card: card ? { type: card.type, suit: card.suit, rank: card.rank } : null,
    };
  }

  afterAction() {
    for (const q of this.players) {
      if (this.phase === 'play' && q.alive && q.char === 'lila' && !q.hand.length && this.winner === null && !(this.pending && this.pending.type === 'dying' && this.pending.actor === q.seat)) {
        this.draw(q, 1);
      }
    }
  }

  canRespondWith(p, pd, card) {
    const t = card.type;
    const jana = p.char === 'jana';
    if (pd.type === 'dying') return t === 'tonic';
    if (pd.type === 'faceoff' || (pd.type === 'respond' && pd.kind === 'stampede')) return t === 'strike' || (jana && t === 'dodge');
    return t === 'dodge' || (jana && t === 'strike');
  }

  actPending(p, a) {
    const pd = this.pending;
    switch (pd.type) {
      case 'respond': {
        if (a.type === 'take') {
          this.pending = null;
          this.say(`${p.name} تلقّى الطلقة.`);
          this.damage(p, 1, pd.src, () => this.nextTarget());
          return ok();
        }
        if (a.type !== 'card') return fail('اختر مراوغة أو تحمّل الطلقة');
        const card = p.hand.find((c) => c.id === a.cardId);
        if (!card || !this.canRespondWith(p, pd, card)) return fail('هذا الكرت لا ينفع هنا');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        pd.needed--;
        this.say(`${p.name} رمى ${CARD_TYPES[card.type].name}.`);
        if (pd.needed <= 0) { this.pending = null; this.nextTarget(); }
        return ok();
      }
      case 'faceoff': {
        const other = this.players[pd.other];
        if (a.type === 'take') {
          this.pending = null;
          this.say(`${p.name} خسر التحدّي.`);
          this.damage(p, 1, other.seat, () => this.settle());
          return ok();
        }
        if (a.type !== 'card') return fail('ارمِ طلقة أو استسلم');
        const card = p.hand.find((c) => c.id === a.cardId);
        if (!card || !this.canRespondWith(p, pd, card)) return fail('تحتاج طلقة');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        this.say(`${p.name} رمى طلقة في المواجهة.`);
        pd.actor = other.seat; pd.other = p.seat;
        return ok();
      }
      case 'dying': {
        if (a.type === 'take') {
          this.pending = null;
          this.eliminate(p, pd.src);
          pd.next();
          return ok();
        }
        if (a.type !== 'card') return fail('اختر ماء الواحة أو استسلم');
        const card = p.hand.find((c) => c.id === a.cardId);
        if (!card || card.type !== 'tonic') return fail('تحتاج ماء الواحة');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        p.hp++;
        this.say(`${p.name} شرب ماء الواحة (${p.hp}).`);
        if (p.hp > 0) { this.pending = null; this.onDamaged(p, pd.dmg, pd.src); pd.next(); }
        else if (!p.hand.some((c) => c.type === 'tonic') || this.aliveList().length <= 2) {
          this.pending = null; this.eliminate(p, pd.src); pd.next();
        }
        return ok();
      }
      case 'bazaar': {
        if (a.type !== 'pick') return fail('اختر كرتًا');
        const i = pd.cards.findIndex((c) => c.id === a.cardId);
        if (i < 0) return fail('كرت غير موجود');
        const c = pd.cards.splice(i, 1)[0];
        const it = this.market && this.market.items.find((x) => x.card.id === c.id);
        if (it) it.by = p.seat;
        p.hand.push(c);
        this.say(`${p.name} اختار من السوق.`);
        this.advanceBazaar(pd);
        return ok();
      }
      case 'drawChoice': {
        if (pd.kind === 'tess') {
          const i = pd.cards.findIndex((c) => c.id === a.cardId);
          if (a.type !== 'pick' || i < 0) return fail('اختر كرتًا لإعادته');
          const back = pd.cards.splice(i, 1)[0];
          this.deck.push(back);
          p.hand.push(...pd.cards);
          this.pending = null;
          return ok();
        }
        if (pd.kind === 'rook') {
          this.pending = null;
          if (a.type === 'discard' && this.discard.length) { const tk = this.discard.pop(); p.hand.push(tk); this.logAbility('rook', p.seat, null, [tk]); this.draw(p, 1); this.say(`${p.name} أخذ من كومة المرمي.`); }
          else this.draw(p, 2);
          return ok();
        }
        if (pd.kind === 'nomad') {
          this.pending = null;
          if (a.type === 'steal' && pd.targets.includes(a.target)) {
            const t = this.players[a.target];
            if (t.alive && t.hand.length) {
              const tk = t.hand.splice(Math.floor(this.rng() * t.hand.length), 1)[0];
              p.hand.push(tk);
              this.logAbility('nomad', p.seat, t.seat, [tk]);
              this.say(`${p.name} أخذ كرتًا من ${t.name}.`);
              this.draw(p, 1);
              return ok();
            }
          }
          this.draw(p, 2);
          return ok();
        }
        return fail('أمر غير معروف');
      }
      default: return fail('حالة غير معروفة');
    }
  }

  startBazaar(p) {
    const al = this.aliveList();
    const cards = [];
    for (let i = 0; i < al.length; i++) { const c = this.takeDeck(); if (c) cards.push(c); }
    const order = [];
    for (let i = 0; i < this.players.length; i++) {
      const q = this.players[(p.seat + i) % this.players.length];
      if (q.alive) order.push(q.seat);
    }
    const pd = { type: 'bazaar', actor: order[0], queue: order.slice(1), cards };
    this.market = { n: (this.market ? this.market.n : 0) + 1, by: p.seat, done: !cards.length, items: cards.map((c) => ({ card: c, by: null })) };
    this.pending = pd;
    if (!cards.length) { this.pending = null; }
  }

  advanceBazaar(pd) {
    // أزل من لم يعد حيًّا
    while (pd.queue.length && !this.players[pd.queue[0]].alive) pd.queue.shift();
    if (!pd.cards.length || !pd.queue.length) {
      if (this.market) this.market.done = true;
      this.toDiscard(...pd.cards);
      this.pending = null; this.settle();
      return;
    }
    pd.actor = pd.queue.shift();
  }

  actPlay(p, a) {
    if (a.type === 'endTurn') {
      if (p.hand.length > p.hp) return fail(`ارمِ ${p.hand.length - p.hp} كرت(ـوت) أولًا`);
      this.say(`${p.name} أنهى دوره.`);
      this.advanceTurn();
      return ok();
    }
    if (a.type === 'discard') {
      const c = this.removeFromHand(p, a.cardId);
      if (!c) return fail('كرت غير موجود');
      this.toDiscard(c);
      return ok();
    }
    if (a.type === 'ability') {
      if (p.char !== 'doc') return fail('لا قدرة نشطة لشخصيتك');
      const ids = Array.isArray(a.cardIds) ? [...new Set(a.cardIds)] : [];
      if (ids.length !== 2) return fail('اختر كرتين');
      if (p.hp >= p.maxHp) return fail('حياتك كاملة');
      const cards = ids.map((id) => p.hand.find((c) => c.id === id));
      if (cards.some((c) => !c)) return fail('كرت غير موجود');
      ids.forEach((id) => this.removeFromHand(p, id));
      this.toDiscard(...cards);
      this.logAbility('doc', p.seat, null, cards);
      p.hp++;
      this.say(`${p.name} عالج نفسه (${p.hp}).`);
      return ok();
    }
    if (a.type !== 'play') return fail('أمر غير معروف');

    const card = p.hand.find((c) => c.id === a.cardId);
    if (!card) return fail('كرت غير موجود');
    const def = CARD_TYPES[card.type];
    const target = Number.isInteger(a.target) ? this.players[a.target] : null;
    const others = this.aliveList().filter((q) => q !== p);

    switch (card.type) {
      case 'dodge':
        if (p.char !== 'jana') return fail('المراوغة تُستعمل للرد فقط');
        // eslint-disable-next-line no-fallthrough
      case 'strike': {
        if (!target || !target.alive || target === p) return fail('اختر هدفًا');
        if (this.dist(p, target) > this.range(p)) return fail('الهدف خارج المدى');
        if (p.strikes >= 1 && !this.unlimitedStrikes(p)) return fail('طلقة واحدة فقط في الدور');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        p.strikes++;
        this.say(`${p.name} أطلق النار على ${target.name}.`);
        this.beginAttack('strike', p, [target.seat]);
        return ok();
      }
      case 'tonic': {
        if (p.hp >= p.maxHp) return fail('حياتك كاملة');
        if (this.aliveList().length <= 2) return fail('ماء الواحة لا يعمل مع لاعبَين فقط');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        p.hp++; this.say(`${p.name} شرب ماء الواحة (${p.hp}).`);
        return ok();
      }
      case 'campfire': {
        this.removeFromHand(p, card.id); this.toDiscard(card);
        for (const q of this.aliveList()) if (q.hp < q.maxHp) q.hp++;
        this.say(`${p.name} أشعل ليلة الواحة: الجميع يستعيد نقطة.`);
        return ok();
      }
      case 'snatch':
      case 'disarm': {
        if (!target || !target.alive || target === p) return fail('اختر هدفًا');
        if (card.type === 'snatch' && this.dist(p, target) > 1) return fail('الهدف بعيد (المسافة 1 فقط)');
        const total = target.hand.length + target.table.length;
        if (!total) return fail('لا يملك الهدف كروتًا');
        let pick;
        if (a.zone === 'table') {
          pick = target.table.find((c) => c.id === a.targetCardId);
          if (!pick) return fail('كرت الطاولة غير موجود');
        } else if (target.hand.length) {
          pick = target.hand[Math.floor(this.rng() * target.hand.length)];
        } else return fail('اختر كرتًا من الطاولة');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        const arr = target.hand.includes(pick) ? target.hand : target.table;
        arr.splice(arr.indexOf(pick), 1);
        if (card.type === 'snatch') { p.hand.push(pick); this.say(`${p.name} سلب كرتًا من ${target.name}.`); }
        else { this.toDiscard(pick); this.say(`${p.name} أجبر ${target.name} على رمي كرت.`); }
        return ok();
      }
      case 'supply': this.removeFromHand(p, card.id); this.toDiscard(card); this.draw(p, 2); this.say(`${p.name} سحب كرتين.`); return ok();
      case 'windfall': this.removeFromHand(p, card.id); this.toDiscard(card); this.draw(p, 3); this.say(`${p.name} سحب 3 كروت.`); return ok();
      case 'bazaar':
        this.removeFromHand(p, card.id); this.toDiscard(card);
        this.say(`${p.name} فتح سوق الواحة.`);
        this.startBazaar(p);
        return ok();
      case 'volley': {
        this.removeFromHand(p, card.id); this.toDiscard(card);
        this.say(`${p.name} أطلق عاصفة السهام!`);
        this.beginAttack('volley', p, orderFrom(this, p, others));
        return ok();
      }
      case 'stampede': {
        this.removeFromHand(p, card.id); this.toDiscard(card);
        this.say(`${p.name} أطلق الغارة!`);
        this.beginAttack('stampede', p, orderFrom(this, p, others));
        return ok();
      }
      case 'faceoff': {
        if (!target || !target.alive || target === p) return fail('اختر هدفًا');
        this.removeFromHand(p, card.id); this.toDiscard(card);
        this.say(`${p.name} تحدّى ${target.name} في تحدٍّ!`);
        this.pending = { type: 'faceoff', actor: target.seat, other: p.seat };
        return ok();
      }
      default: break;
    }

    // كروت الطاولة
    if (def.kind === 'gear') {
      if (def.weapon) {
        const old = this.weapon(p);
        this.removeFromHand(p, card.id);
        if (old) { p.table.splice(p.table.indexOf(old), 1); this.toDiscard(old); }
        p.table.push(card);
        this.say(`${p.name} جهّز ${def.name}.`);
        return ok();
      }
      if (card.type === 'shackles') {
        if (!target || !target.alive || target === p) return fail('اختر هدفًا');
        if (target.role === 'warden') return fail('لا تُوضع الأصفاد على الحارس');
        if (this.hasGear(target, 'shackles')) return fail('مقيّد بالفعل');
        this.removeFromHand(p, card.id);
        target.table.push(card);
        this.say(`${p.name} قيّد ${target.name}.`);
        return ok();
      }
      if (this.hasGear(p, card.type)) return fail('لديك نفس الكرت على الطاولة');
      this.removeFromHand(p, card.id);
      p.table.push(card);
      this.say(`${p.name} وضع ${def.name}.`);
      return ok();
    }
    return fail('لا يمكن لعب هذا الكرت');
  }

  // ---------- العرض ----------
  countCards() {
    let n = this.deck.length + this.discard.length;
    for (const p of this.players) n += p.hand.length + p.table.length;
    const pd = this.pending;
    if (pd && pd.cards) n += pd.cards.length;
    return n;
  }

  view(seat) {
    const me = this.players[seat];
    const over = this.winner !== null;
    const pd = this.pending;
    let pending = null;
    if (pd) {
      pending = { type: pd.type, kind: pd.kind || null, actor: pd.actor, src: pd.src ?? null, needed: pd.needed ?? null, other: pd.other ?? null };
      if (pd.type === 'bazaar') pending.cards = pd.cards;
      if (pd.type === 'drawChoice') {
        if (pd.actor === seat && pd.cards) pending.cards = pd.cards;
        if (pd.actor === seat && pd.targets) pending.targets = pd.targets;
      }
    }
    return {
      id: this.id,
      phase: this.phase,
      options: (me && this.phase === 'pick') ? me.options : null,
      ver: VERSION,
      build: BUILD,
      last: this.lastEvent,
      // كروت رائد الصدفة الخاصة لا تُرسل لغيره (الثاني يُكشف فقط إن كان أحمر)
      // الكروت الخاصة بالقدرات تُرسل لصاحبها (وللضحية في حمدان) فقط
      abilities: this.abLog.map((e) => ((seat === e.owner || ((e.kind === 'barak' || e.kind === 'nomad') && seat === e.other) || e.kind === 'rook' || e.kind === 'doc') ? e : { ...e, cards: e.cards.map(() => null) })),
      checks: this.checkLog.map((e) => (e.kind === 'nader' && e.seat !== seat ? { ...e, cards: e.cards.map((c, i) => (i === 1 && e.ok ? c : null)) } : e)),
      market: this.market && { n: this.market.n, by: this.market.by, done: this.market.done, items: this.market.items.map((x) => ({ card: x.card, by: x.by })) },
      me: seat,
      turn: this.turn,
      winner: this.winner,
      version: this.version,
      deckCount: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      players: this.players.map((p) => ({
        seat: p.seat, name: p.name, bot: p.bot, picked: !!p.char,
        char: p.char,
        role: this.phase !== 'play' ? null : ((p.seat === seat || p.role === 'warden' || !p.alive || over) ? p.role : null),
        hp: Math.max(p.hp, 0), maxHp: p.maxHp, handCount: p.hand.length, table: p.table, alive: p.alive,
        dist: (me && me.alive && p.alive && p !== me) ? this.dist(me, p) : null,
      })),
      hand: me ? me.hand : [],
      range: me ? this.range(me) : 1,
      strikes: me ? me.strikes : 0,
      pending,
      log: this.logs.slice(-40),
    };
  }
}

function orderFrom(game, p, others) {
  const out = [];
  const n = game.players.length;
  for (let i = 1; i < n; i++) {
    const q = game.players[(p.seat + i) % n];
    if (q.alive && others.includes(q)) out.push(q.seat);
  }
  return out;
}

const ok = () => ({ ok: true });
const fail = (err) => ({ ok: false, err });
function rankLabel(r) { return r <= 10 ? String(r) : { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[r]; }

module.exports = { VERSION, BUILD, Game, CARD_TYPES, CHARACTERS, ROLES, SUITS, rankLabel };
