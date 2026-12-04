// games-cheat.js — Cheat / "Bullshit". Ranks run A,2,…,K in sequence. Play 1–4
// cards face down claiming the required rank. Anyone may call it: a liar picks
// up the whole pile, a wrong caller picks it up instead. First to empty their
// hand (and survive the call window) wins the ante pot.
import { makeDeck, shuffle, rankLabel } from './cards.js';
import { TURN_MS, need, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const ORDER = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const WINDOW_MS = 7000;

export const cheat = {
  id: 'cheat',
  name: 'Cheat',
  minPlayers: 3,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      match: 0,
      ante: ctx.settings.ante,
      turnMs: ctx.settings.turnSeconds * 1000 || TURN_MS,
    };
    startMatch(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => ctx.isSeated(p)))) startMatch(s, ctx);
      return;
    }
    if (a.type === 'call') {
      need(s.phase === 'window', 'Nothing to call');
      need(pid !== s.lastPlay.pid && s.players.includes(pid), 'You cannot call your own play');
      return resolveCall(s, ctx, pid);
    }
    if (a.type === 'pass') {
      need(s.phase === 'window' && pid !== s.lastPlay.pid, 'Nothing to pass on');
      if (!s.passed.includes(pid)) s.passed.push(pid);
      if (s.players.filter((p) => p !== s.lastPlay.pid && ctx.isSeated(p)).every((p) => s.passed.includes(p))) closeWindow(s, ctx);
      return;
    }
    need(a.type === 'play', 'Unknown action');
    need(s.phase === 'play', 'Wait for the call window to close');
    need(s.players[s.turn] === pid, 'Not your turn');
    const ids = Array.isArray(a.ids) ? [...new Set(a.ids)] : [];
    need(ids.length >= 1 && ids.length <= 4, 'Play one to four cards');
    const hand = s.hands[pid];
    const cards = ids.map((id) => hand.find((c) => c.id === id));
    need(cards.every(Boolean), 'You do not hold those cards');
    s.hands[pid] = hand.filter((c) => !ids.includes(c.id));
    s.pile.push(...cards);
    s.lastPlay = { pid, cards, claim: s.required, n: cards.length };
    s.log.push({ pid, n: cards.length, claim: s.required });
    s.last = { pid, type: 'play', n: cards.length, claim: s.required };
    s.phase = 'window';
    s.passed = [];
    s.callResult = null;
    s.deadline = ctx.now + WINDOW_MS;
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'window') {
      closeWindow(s, ctx);
      return true;
    }
    if (s.phase === 'play') {
      const pid = s.players[s.turn];
      const hand = s.hands[pid];
      const pick = hand.find((c) => c.r === s.required) || hand[0];
      cheat.act(s, pid, { type: 'play', ids: [pick.id] }, ctx);
      s.last.auto = true;
      return true;
    }
    if (s.phase === 'results') {
      startMatch(s, ctx);
      return true;
    }
    return false;
  },

  view(s, pid) {
    const v = {
      phase: s.phase,
      required: s.required,
      requiredLabel: rankLabel(s.required),
      pileCount: s.pile.length,
      turn: s.phase === 'play' ? s.players[s.turn] : null,
      deadline: s.deadline,
      pot: s.pot,
      lastPlay: s.lastPlay ? { pid: s.lastPlay.pid, n: s.lastPlay.n, claim: s.lastPlay.claim } : null,
      callResult: s.callResult,
      passed: s.passed || [],
      log: s.log.slice(-10),
      last: s.last,
      winner: s.winner || null,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({ pid: p, count: s.hands[p]?.length || 0, playing: s.players.includes(p) })),
    };
    if (pid && s.hands[pid]) v.you = { hand: s.hands[pid] };
    return v;
  },
};

function startMatch(s, ctx) {
  const seated = s.seats.filter((p) => ctx.isSeated(p));
  if (seated.length < 3) {
    s.phase = 'over';
    s.deadline = null;
    return;
  }
  s.match++;
  s.players = seated;
  s.pot = 0;
  s.antes = {};
  for (const p of seated) {
    const amt = Math.min(s.ante, ctx.ledger.get(p));
    if (amt > 0) {
      ctx.ledger.debit(p, amt, `Cheat match ${s.match}`);
      s.pot += amt;
      s.antes[p] = amt;
    }
  }
  const deck = shuffle(makeDeck()).map((c, i) => ({ ...c, id: i }));
  s.hands = Object.fromEntries(s.seats.map((p) => [p, []]));
  deck.forEach((c, i) => s.hands[seated[i % seated.length]].push(c));
  for (const p of seated) s.hands[p].sort((a, b) => ORDER.indexOf(a.r) - ORDER.indexOf(b.r));
  s.pile = [];
  s.log = [];
  s.req = 0;
  s.required = ORDER[0];
  s.turn = (s.match - 1) % seated.length;
  s.phase = 'play';
  s.lastPlay = null;
  s.callResult = null;
  s.winner = null;
  s.nextReady = [];
  s.deadline = ctx.now + s.turnMs;
}

function resolveCall(s, ctx, caller) {
  const lp = s.lastPlay;
  const lied = lp.cards.some((c) => c.r !== lp.claim);
  const taker = lied ? lp.pid : caller;
  s.hands[taker].push(...s.pile);
  s.hands[taker].sort((a, b) => ORDER.indexOf(a.r) - ORDER.indexOf(b.r));
  s.callResult = { caller, against: lp.pid, lied, cards: lp.cards, taker, pile: s.pile.length };
  s.last = { pid: caller, type: 'call' };
  s.pile = [];
  advance(s, ctx);
}

function closeWindow(s, ctx) {
  advance(s, ctx);
}

function advance(s, ctx) {
  const lp = s.lastPlay;
  if (s.hands[lp.pid].length === 0) return win(s, ctx, lp.pid);
  // players who left are dropped from the rotation
  const before = s.players[s.turn];
  s.players = s.players.filter((p) => ctx.isSeated(p) || p === before);
  if (s.players.length < 2) return win(s, ctx, s.players[0]);
  s.turn = (s.players.indexOf(lp.pid) + 1) % s.players.length;
  s.players = s.players.filter((p) => ctx.isSeated(p));
  s.turn = Math.min(s.turn, s.players.length - 1);
  s.req = (s.req + 1) % ORDER.length;
  s.required = ORDER[s.req];
  s.phase = 'play';
  s.passed = [];
  s.deadline = ctx.now + s.turnMs;
}

function win(s, ctx, pid) {
  s.winner = pid;
  if (pid && s.pot) ctx.ledger.credit(pid, s.pot, `Cheat match ${s.match}`, `cheat:${ctx.gameKey}:${s.match}`);
  summarize(
    s,
    'cheat',
    Object.keys(s.antes).map((p) => ({ pid: p, net: (p === pid ? s.pot : 0) - (s.antes[p] || 0), won: p === pid })),
    { pot: s.pot }
  );
  enterResults(s, ctx, 14000);
}
