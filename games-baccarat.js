// games-baccarat.js — Punto Banco with the standard tableau (third-card rules).
// Player pays 1:1, Banker 0.95:1, Tie 8:1 (Player/Banker bets push on a tie).
import { makeShoe, drawShoe, bacValue } from './cards.js';
import { checkBet } from './economy.js';
import { need, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const BET_MS = 30000;
const SPOTS = ['player', 'banker', 'tie'];

/** Deal one coup by the tableau. Returns { p, b, order } where order is deal sequence. */
export function dealCoup(draw) {
  const p = [draw(), null], b = [draw(), null];
  p[1] = draw();
  b[1] = draw();
  const order = [['p', 0], ['b', 0], ['p', 1], ['b', 1]];
  const pv = bacValue(p), bv = bacValue(b);
  if (pv >= 8 || bv >= 8) return { p, b, order, natural: true };
  let p3 = null;
  if (pv <= 5) {
    p3 = draw();
    p.push(p3);
    order.push(['p', 2]);
  }
  let bankerDraws;
  if (!p3) bankerDraws = bv <= 5;
  else {
    const v = bacValue([p3]);
    bankerDraws =
      bv <= 2 ||
      (bv === 3 && v !== 8) ||
      (bv === 4 && v >= 2 && v <= 7) ||
      (bv === 5 && v >= 4 && v <= 7) ||
      (bv === 6 && v >= 6 && v <= 7);
  }
  if (bankerDraws) {
    b.push(draw());
    order.push(['b', 2]);
  }
  return { p, b, order, natural: false };
}

export const baccarat = {
  id: 'baccarat',
  name: 'Baccarat',
  minPlayers: 1,
  maxPlayers: 8,

  create(ctx) {
    const s = { seats: ctx.seats.slice(), shoe: makeShoe(8), round: 0, min: ctx.settings.minBet, max: ctx.settings.maxBet, roads: [] };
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
      need(SPOTS.includes(a.spot), 'Choose Player, Banker or Tie');
      const mine = (s.bets[pid] ||= {});
      const amt = checkBet(a.amount, { min: s.min, max: s.max - (mine[a.spot] || 0), balance: ctx.ledger.get(pid) });
      ctx.ledger.debit(pid, amt, `Baccarat coup ${s.round}`);
      mine[a.spot] = (mine[a.spot] || 0) + amt;
      s.ready = s.ready.filter((p) => p !== pid);
    } else if (a.type === 'clear') {
      const mine = s.bets[pid] || {};
      const total = Object.values(mine).reduce((t, v) => t + v, 0);
      need(total > 0, 'No bets to clear');
      s.clears = (s.clears || 0) + 1;
      ctx.ledger.credit(pid, total, 'Baccarat bets returned', `bac:${ctx.gameKey}:${s.round}:${pid}:clear${s.clears}`);
      s.bets[pid] = {};
    } else if (a.type === 'deal') {
      if (!s.ready.includes(pid)) s.ready.push(pid);
      if (s.seats.filter((p) => ctx.isSeated(p)).every((p) => s.ready.includes(p)) && anyBets(s)) deal(s, ctx);
    } else need(false, 'Unknown action');
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'betting') {
      if (anyBets(s)) deal(s, ctx);
      else s.deadline = ctx.now + BET_MS;
      return true;
    }
    if (s.phase === 'dealing') {
      s.shownN++;
      if (s.shownN >= s.coup.order.length) settle(s, ctx);
      else s.deadline = ctx.now + 750;
      return true;
    }
    if (s.phase === 'results') {
      startBetting(s, ctx);
      return true;
    }
    return false;
  },

  view(s) {
    let player = [], banker = [];
    if (s.coup) {
      const shown = s.coup.order.slice(0, s.phase === 'betting' ? 0 : s.shownN);
      player = s.coup.p.map((c, i) => (shown.some(([w, k]) => w === 'p' && k === i) ? c : undefined)).filter((c) => c !== undefined);
      banker = s.coup.b.map((c, i) => (shown.some(([w, k]) => w === 'b' && k === i) ? c : undefined)).filter((c) => c !== undefined);
    }
    return {
      phase: s.phase,
      round: s.round,
      min: s.min,
      max: s.max,
      deadline: s.deadline,
      player,
      banker,
      pTotal: bacValue(player),
      bTotal: bacValue(banker),
      outcome: s.phase === 'results' ? s.outcome : null,
      natural: s.phase === 'results' ? s.coup?.natural : false,
      roads: s.roads.slice(-30),
      ready: s.ready,
      reshuffled: !!s.shoe.reshuffled,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({ pid: p, bets: s.bets[p] || {}, won: s.won?.[p] ?? null })),
    };
  },
};

const anyBets = (s) => Object.values(s.bets).some((m) => Object.values(m).some((v) => v > 0));

function startBetting(s, ctx) {
  s.round++;
  s.phase = 'betting';
  s.bets = {};
  s.ready = [];
  s.won = {};
  s.coup = null;
  s.shownN = 0;
  s.nextReady = [];
  s.shoe.reshuffled = false;
  s.deadline = ctx.now + BET_MS;
  if (!s.seats.some((p) => ctx.isSeated(p))) (s.phase = 'over'), (s.deadline = null);
}

function deal(s, ctx) {
  s.coup = dealCoup(() => drawShoe(s.shoe));
  s.phase = 'dealing';
  s.shownN = 1;
  s.deadline = ctx.now + 750;
}

function settle(s, ctx) {
  const pv = bacValue(s.coup.p), bv = bacValue(s.coup.b);
  const outcome = pv > bv ? 'player' : bv > pv ? 'banker' : 'tie';
  s.outcome = outcome;
  s.roads.push(outcome);
  const entries = [];
  for (const [p, bets] of Object.entries(s.bets)) {
    const staked = Object.values(bets).reduce((t, v) => t + v, 0);
    if (!staked) continue;
    let back = 0;
    for (const [spot, amt] of Object.entries(bets)) {
      if (outcome === 'tie') back += spot === 'tie' ? amt * 9 : amt;
      else if (spot === outcome) back += spot === 'banker' ? amt + Math.floor(amt * 0.95) : amt * 2;
    }
    s.won[p] = back;
    ctx.ledger.credit(p, back, `Baccarat coup ${s.round} (${outcome})`, `bac:${ctx.gameKey}:${s.round}:${p}`);
    entries.push({ pid: p, net: back - staked, won: back > staked });
  }
  summarize(s, 'baccarat', entries, { pot: Math.max(0, ...entries.map((e) => e.net)) });
  enterResults(s, ctx, 8000);
}
