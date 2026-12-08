'use strict';
const { CARD_TYPES } = require('./game');

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

/** خطوة واحدة للبوت. ترجع true إذا نفّذ فعلًا. */
function botStep(g, seat, rng = Math.random) {
  if (g.winner !== null) return false;
  const p = g.players[seat];
  if (g.phase === 'reveal') return false;
  if (g.phase === 'pick') {
    if (!p || p.char) return false;
    return g.act(seat, { type: 'chooseChar', char: pick(p.options, rng) }).ok;
  }
  if (!p || !p.alive || g.actor() !== seat) return false;
  const pd = g.pending;

  if (pd) {
    switch (pd.type) {
      case 'respond':
      case 'faceoff':
      case 'dying': {
        const c = p.hand.find((x) => g.canRespondWith(p, pd, x));
        // لا يتفادى دائمًا حتى لا تطول اللعبة، لكن يدافع غالبًا
        if (c && (pd.type === 'dying' || rng() < 0.85)) return g.act(seat, { type: 'card', cardId: c.id }).ok;
        return g.act(seat, { type: 'take' }).ok;
      }
      case 'bazaar': {
        const prio = ['tonic', 'dodge', 'strike', 'ward', 'rifle', 'carbine'];
        const best = [...pd.cards].sort((a, b) => rank(prio, a.type) - rank(prio, b.type))[0];
        return g.act(seat, { type: 'pick', cardId: best.id }).ok;
      }
      case 'drawChoice':
        if (pd.kind === 'tess') return g.act(seat, { type: 'pick', cardId: pd.cards[pd.cards.length - 1].id }).ok;
        if (pd.kind === 'rook') return g.act(seat, { type: 'discard' }).ok;
        if (pd.kind === 'nomad') return g.act(seat, { type: 'steal', target: pd.targets[0] }).ok;
        return false;
      default: return false;
    }
  }

  // مرحلة اللعب
  const hand = [...p.hand].sort(() => rng() - 0.5);
  const enemies = g.aliveList().filter((q) => q !== p);
  for (const c of hand) {
    for (const act of candidates(g, p, c, enemies, rng)) {
      if (g.act(seat, act).ok) return true;
    }
  }
  if (p.char === 'doc' && p.hp < p.maxHp && p.hand.length >= 2) {
    if (g.act(seat, { type: 'ability', cardIds: [p.hand[0].id, p.hand[1].id] }).ok) return true;
  }
  if (p.hand.length > p.hp) {
    const junk = [...p.hand].sort((a, b) => value(a) - value(b))[0];
    return g.act(seat, { type: 'discard', cardId: junk.id }).ok;
  }
  return g.act(seat, { type: 'endTurn' }).ok;
}

function rank(prio, t) { const i = prio.indexOf(t); return i < 0 ? 99 : i; }
function value(c) { return { tonic: 5, dodge: 4, strike: 3, ward: 3 }[c.type] || 1; }

function targetOrder(g, p, enemies, rng) {
  const list = [...enemies].sort(() => rng() - 0.5);
  if (p.role === 'raider') list.sort((a, b) => (b.role === 'warden') - (a.role === 'warden'));
  if (p.role === 'guard' || p.role === 'warden') {
    list.sort((a, b) => (a.role === 'warden') - (b.role === 'warden'));
  }
  return list;
}

function candidates(g, p, c, enemies, rng) {
  const out = [];
  const id = c.id;
  switch (c.type) {
    case 'strike':
    case 'faceoff':
    case 'shackles':
      for (const t of targetOrder(g, p, enemies, rng)) out.push({ type: 'play', cardId: id, target: t.seat });
      break;
    case 'snatch':
    case 'disarm':
      for (const t of targetOrder(g, p, enemies, rng)) {
        if (t.hand.length) out.push({ type: 'play', cardId: id, target: t.seat, zone: 'hand' });
        else if (t.table.length) out.push({ type: 'play', cardId: id, target: t.seat, zone: 'table', targetCardId: t.table[0].id });
      }
      break;
    default:
      out.push({ type: 'play', cardId: id });
  }
  return out;
}

module.exports = { botStep };
