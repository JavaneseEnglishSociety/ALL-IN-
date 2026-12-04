// games-hilo.js — Higher or Lower. One card showing; everyone predicts the next
// one (Higher / Lower / Equal) in a shared round. Payouts are the real odds for
// the showing card (each card is drawn from a fresh full deck) less a 3% house
// edge, and a winning streak adds a bonus on the profit.
import { makeDeck, randInt } from './cards.js';
import { checkBet } from './economy.js';
import { need, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const BET_MS = 20000;
const REVEAL_MS = 2200;
const DECK = makeDeck();

/** Total return multiplier (stake included) for a guess against card rank r. */
export function hiloOdds(r) {
  const p = { higher: (14 - r) / 13, lower: (r - 2) / 13, equal: 1 / 13 };
  const m = {};
  for (const k of Object.keys(p)) m[k] = p[k] > 0 ? Math.floor((0.97 / p[k]) * 100) / 100 : 0;
  return m;
}

export const hilo = {
  id: 'hilo',
  name: 'Higher or Lower',
  minPlayers: 1,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      round: 0,
      min: ctx.settings.minBet,
      max: ctx.settings.maxBet,
      streak: {},
      lastReturn: {},
      history: [],
      card: DECK[randInt(52)],
    };
    startRound(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => ctx.isSeated(p)))) startRound(s, ctx);
      return;
    }
    need(s.phase === 'betting', 'Predictions are closed');
    need(a.type === 'predict', 'Unknown action');
    need(!s.picks[pid], 'Prediction already locked in');
    need(['higher', 'lower', 'equal'].includes(a.pick), 'Pick higher, lower or equal');
    const odds = hiloOdds(s.card.r);
    need(odds[a.pick] > 0, 'That outcome is impossible');
    let amount = a.amount;
    if (a.ride) {
      need(s.lastReturn[pid] > 0, 'Nothing to let ride');
      amount = Math.min(s.lastReturn[pid], ctx.ledger.get(pid));
    }
    const amt = checkBet(amount, { min: s.min, max: a.ride ? Infinity : s.max, balance: ctx.ledger.get(pid) });
    ctx.ledger.debit(pid, amt, `Higher/Lower round ${s.round}`);
    s.picks[pid] = { pick: a.pick, amount: amt, mult: odds[a.pick], ride: !!a.ride };
    const seated = s.seats.filter((p) => ctx.isSeated(p) && ctx.ledger.get(p) + (s.picks[p]?.amount || 0) > 0);
    if (seated.every((p) => s.picks[p])) reveal(s, ctx);
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'betting') {
      if (Object.keys(s.picks).length) reveal(s, ctx);
      else s.deadline = ctx.now + BET_MS;
      return true;
    }
    if (s.phase === 'reveal') {
      settle(s, ctx);
      return true;
    }
    if (s.phase === 'results') {
      startRound(s, ctx);
      return true;
    }
    return false;
  },

  view(s) {
    return {
      phase: s.phase,
      round: s.round,
      card: s.card,
      next: s.phase === 'betting' ? null : s.next,
      odds: hiloOdds(s.card.r),
      min: s.min,
      max: s.max,
      deadline: s.deadline,
      history: s.history.slice(-10),
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({
        pid: p,
        locked: !!s.picks[p],
        // picks are revealed once predictions close
        pick: s.phase === 'betting' ? null : s.picks[p] || null,
        streak: s.streak[p] || 0,
        lastReturn: s.lastReturn[p] || 0,
        result: s.results?.[p] || null,
      })),
    };
  },
};

function startRound(s, ctx) {
  if (s.next) {
    s.history.push(s.card);
    s.card = s.next;
  }
  s.next = null;
  s.round++;
  s.phase = 'betting';
  s.picks = {};
  s.results = {};
  s.nextReady = [];
  s.deadline = ctx.now + BET_MS;
  if (!s.seats.some((p) => ctx.isSeated(p))) (s.phase = 'over'), (s.deadline = null);
}

function reveal(s, ctx) {
  s.next = DECK[randInt(52)];
  s.phase = 'reveal';
  s.deadline = ctx.now + REVEAL_MS;
}

function settle(s, ctx) {
  const outcome = s.next.r > s.card.r ? 'higher' : s.next.r < s.card.r ? 'lower' : 'equal';
  const entries = [];
  for (const [p, pk] of Object.entries(s.picks)) {
    let back = 0;
    if (pk.pick === outcome) {
      s.streak[p] = (s.streak[p] || 0) + 1;
      back = Math.floor(pk.amount * pk.mult);
      const bonus = Math.floor((back - pk.amount) * 0.1 * Math.min(s.streak[p] - 1, 5));
      back += bonus;
      s.results[p] = { win: true, back, bonus };
    } else {
      s.streak[p] = 0;
      s.results[p] = { win: false, back: 0 };
    }
    s.lastReturn[p] = back;
    ctx.ledger.credit(p, back, `Higher/Lower round ${s.round}`, `hl:${ctx.gameKey}:${s.round}:${p}`);
    entries.push({ pid: p, net: back - pk.amount, won: back > pk.amount });
  }
  s.outcome = outcome;
  summarize(s, 'hilo', entries, { pot: Math.max(0, ...entries.map((e) => e.net)) });
  enterResults(s, ctx, 6000);
}
