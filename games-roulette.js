// games-roulette.js — European single-zero roulette against the house.
import { randInt } from './cards.js';
import { checkBet } from './economy.js';
import { need, intOf, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const BET_MS = 35000;
const SPIN_MS = 7000;

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** Turn a client bet description into numbers + payout (validated). */
export function describeBet(b) {
  const t = b?.type;
  switch (t) {
    case 'straight': {
      const n = intOf(b.n);
      need(n >= 0 && n <= 36, 'Bad number');
      return { type: t, nums: [n], pays: 35, label: `${n}` };
    }
    case 'split': {
      const a = intOf(b.a), c = intOf(b.b);
      const [x, y] = a < c ? [a, c] : [c, a];
      const ok =
        (x === 0 && y >= 1 && y <= 3) ||
        (x >= 1 && y <= 36 && (y - x === 3 || (y - x === 1 && Math.ceil(x / 3) === Math.ceil(y / 3))));
      need(ok, 'Split needs two touching numbers');
      return { type: t, nums: [x, y], pays: 17, label: `${x}/${y}` };
    }
    case 'street': {
      const r = intOf(b.row);
      need(r >= 1 && r <= 12, 'Bad street');
      return { type: t, nums: range(3 * r - 2, 3 * r), pays: 11, label: `${3 * r - 2}–${3 * r}` };
    }
    case 'dozen': {
      const d = intOf(b.d);
      need(d >= 1 && d <= 3, 'Bad dozen');
      return { type: t, nums: range(12 * d - 11, 12 * d), pays: 2, label: ['1st', '2nd', '3rd'][d - 1] + ' 12' };
    }
    case 'column': {
      const c = intOf(b.c);
      need(c >= 1 && c <= 3, 'Bad column');
      return { type: t, nums: range(0, 11).map((i) => i * 3 + c), pays: 2, label: `Col ${c}` };
    }
    case 'red': return { type: t, nums: [...RED], pays: 1, label: 'Red' };
    case 'black': return { type: t, nums: range(1, 36).filter((n) => !RED.has(n)), pays: 1, label: 'Black' };
    case 'odd': return { type: t, nums: range(1, 36).filter((n) => n % 2), pays: 1, label: 'Odd' };
    case 'even': return { type: t, nums: range(1, 36).filter((n) => !(n % 2)), pays: 1, label: 'Even' };
    case 'low': return { type: t, nums: range(1, 18), pays: 1, label: '1–18' };
    case 'high': return { type: t, nums: range(19, 36), pays: 1, label: '19–36' };
    default:
      need(false, 'Unknown bet');
  }
}

export const roulette = {
  id: 'roulette',
  name: 'Roulette',
  minPlayers: 1,
  maxPlayers: 8,

  create(ctx) {
    const s = { seats: ctx.seats.slice(), round: 0, min: ctx.settings.minBet, max: ctx.settings.maxBet, history: [] };
    startBetting(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => ctx.isSeated(p)))) startBetting(s, ctx);
      return;
    }
    need(s.phase === 'betting', 'Bets are closed');
    need(s.seats.includes(pid), 'Not seated');
    if (a.type === 'bet') {
      need((s.bets[pid] || []).length < 40, 'Too many bets');
      const d = describeBet(a.bet);
      const amt = checkBet(a.amount, { min: s.min, max: s.max, balance: ctx.ledger.get(pid) });
      ctx.ledger.debit(pid, amt, `Roulette spin ${s.round}`);
      (s.bets[pid] ||= []).push({ ...d, amount: amt });
      s.ready = s.ready.filter((p) => p !== pid);
    } else if (a.type === 'clear') {
      const mine = s.bets[pid] || [];
      need(mine.length, 'No bets to clear');
      const total = mine.reduce((t, b) => t + b.amount, 0);
      s.clears = (s.clears || 0) + 1;
      ctx.ledger.credit(pid, total, `Roulette bets returned`, `ro:${ctx.gameKey}:${s.round}:${pid}:clear${s.clears}`);
      s.bets[pid] = [];
      s.ready = s.ready.filter((p) => p !== pid);
    } else if (a.type === 'spin') {
      if (!s.ready.includes(pid)) s.ready.push(pid);
      const seated = s.seats.filter((p) => ctx.isSeated(p));
      if (seated.every((p) => s.ready.includes(p)) && anyBets(s)) spin(s, ctx);
    } else need(false, 'Unknown action');
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'betting') {
      if (anyBets(s)) spin(s, ctx);
      else s.deadline = ctx.now + BET_MS;
      return true;
    }
    if (s.phase === 'spinning') {
      settle(s, ctx);
      return true;
    }
    if (s.phase === 'results') {
      startBetting(s, ctx);
      return true;
    }
    return false;
  },

  view(s) {
    return {
      phase: s.phase,
      round: s.round,
      min: s.min,
      max: s.max,
      deadline: s.deadline,
      // the winning number is decided when bets close; it is sent at spin start
      // so every screen animates the same wheel
      result: s.phase === 'betting' ? null : s.result,
      spinStart: s.spinStart,
      history: s.history.slice(-14),
      ready: s.ready,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({
        pid: p,
        bets: (s.bets[p] || []).map((b) => ({ type: b.type, nums: b.nums, amount: b.amount, label: b.label, pays: b.pays, win: b.win })),
        won: s.won?.[p] || 0,
      })),
    };
  },
};

const anyBets = (s) => Object.values(s.bets).some((b) => b.length);

function startBetting(s, ctx) {
  s.round++;
  s.phase = 'betting';
  s.bets = {};
  s.ready = [];
  s.won = {};
  s.result = null;
  s.nextReady = [];
  s.deadline = ctx.now + BET_MS;
  if (!s.seats.some((p) => ctx.isSeated(p))) (s.phase = 'over'), (s.deadline = null);
}

function spin(s, ctx) {
  s.result = randInt(37);
  s.phase = 'spinning';
  s.spinStart = ctx.now;
  s.deadline = ctx.now + SPIN_MS;
}

function settle(s, ctx) {
  const n = s.result;
  s.history.push(n);
  const entries = [];
  for (const [p, bets] of Object.entries(s.bets)) {
    if (!bets.length) continue;
    let staked = 0, back = 0;
    bets.forEach((b, i) => {
      staked += b.amount;
      b.win = b.nums.includes(n);
      const pay = b.win ? b.amount * (b.pays + 1) : 0;
      back += pay;
      ctx.ledger.credit(p, pay, `Roulette spin ${s.round} (${n})`, `ro:${ctx.gameKey}:${s.round}:${p}:${i}`);
    });
    s.won[p] = back;
    entries.push({ pid: p, net: back - staked, won: back > staked });
  }
  summarize(s, 'roulette', entries, { pot: Math.max(0, ...entries.map((e) => e.net)) });
  enterResults(s, ctx, 8000);
}
