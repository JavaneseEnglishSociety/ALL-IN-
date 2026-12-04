// games-dice.js — Liar's Dice (Dudo). Five hidden dice each, ones are wild
// (room option), bid quantity × face, raise or call "Liar!". Loser of a
// challenge drops a die. Last player with dice wins the ante pot.
import { randInt } from './cards.js';
import { TURN_MS, need, intOf, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const REVEAL_MS = 7000;

export const liarsDice = {
  id: 'dice',
  name: "Liar's Dice",
  minPlayers: 2,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      match: 0,
      ante: ctx.settings.ante,
      wild: ctx.settings.onesWild !== false,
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
    need(s.phase === 'bidding', 'Wait for the next roll');
    need(s.alive[s.turn] === pid, 'Not your turn');
    if (a.type === 'bid') {
      const q = intOf(a.q);
      const f = intOf(a.f);
      need(f >= (s.wild ? 2 : 1) && f <= 6, s.wild ? 'Ones are wild — bid faces 2 to 6' : 'Face must be 1–6');
      need(q >= 1 && q <= totalDice(s), 'Quantity out of range');
      if (s.bid) need(q > s.bid.q || (q === s.bid.q && f > s.bid.f), 'Raise the quantity, or keep it and raise the face');
      s.bid = { q, f, pid };
      s.history.push({ pid, q, f });
      s.last = { pid, type: 'bid', q, f };
      s.turn = (s.turn + 1) % s.alive.length;
      s.deadline = ctx.now + s.turnMs;
      return;
    }
    if (a.type === 'liar') {
      need(s.bid, 'Nobody has bid yet');
      return reveal(s, ctx, pid);
    }
    need(false, 'Unknown action');
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'bidding') {
      const pid = s.alive[s.turn];
      if (s.bid) liarsDice.act(s, pid, { type: 'liar' }, ctx);
      else liarsDice.act(s, pid, { type: 'bid', q: 1, f: s.wild ? 2 : 1 }, ctx);
      s.last.auto = true;
      return true;
    }
    if (s.phase === 'reveal') {
      nextRound(s, ctx);
      return true;
    }
    if (s.phase === 'results') {
      startMatch(s, ctx);
      return true;
    }
    return false;
  },

  view(s, pid) {
    const showAll = s.phase === 'reveal' || s.phase === 'results';
    const v = {
      phase: s.phase,
      round: s.round,
      wild: s.wild,
      pot: s.pot,
      bid: s.bid,
      history: s.history.slice(-12),
      turn: s.phase === 'bidding' ? s.alive[s.turn] : null,
      deadline: s.deadline,
      total: totalDice(s),
      reveal: s.revealInfo || null,
      last: s.last,
      champion: s.champion || null,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({
        pid: p,
        count: s.dice[p]?.length || 0,
        out: !s.alive.includes(p),
        dice: showAll ? s.revealDice?.[p] || null : null,
      })),
    };
    if (pid && s.dice[pid]) v.you = { dice: s.dice[pid] };
    return v;
  },
};

const totalDice = (s) => s.alive.reduce((t, p) => t + s.dice[p].length, 0);
const roll = (n) => Array.from({ length: n }, () => 1 + randInt(6));

function startMatch(s, ctx) {
  const seated = s.seats.filter((p) => ctx.isSeated(p));
  if (seated.length < 2) {
    s.phase = 'over';
    s.deadline = null;
    return;
  }
  s.match++;
  s.round = 0;
  s.pot = 0;
  s.antes = {};
  s.champion = null;
  s.nextReady = [];
  s.dice = {};
  for (const p of seated) {
    const amt = Math.min(s.ante, ctx.ledger.get(p));
    if (amt > 0) {
      ctx.ledger.debit(p, amt, `Liar's Dice match ${s.match}`);
      s.pot += amt;
      s.antes[p] = amt;
    }
    s.dice[p] = [0, 0, 0, 0, 0];
  }
  s.alive = seated;
  s.starter = 0;
  nextRound(s, ctx);
}

function nextRound(s, ctx) {
  // players who left the room forfeit
  s.alive = s.alive.filter((p) => ctx.isSeated(p) && s.dice[p].length > 0);
  if (s.alive.length <= 1) return endMatch(s, ctx, s.alive[0]);
  s.round++;
  for (const p of s.alive) s.dice[p] = roll(s.dice[p].length).sort();
  s.bid = null;
  s.history = [];
  s.revealInfo = null;
  s.revealDice = null;
  s.phase = 'bidding';
  s.turn = Math.min(s.starter, s.alive.length - 1);
  s.deadline = ctx.now + s.turnMs;
}

function reveal(s, ctx, caller) {
  const { q, f, pid: bidder } = s.bid;
  let count = 0;
  for (const p of s.alive) for (const d of s.dice[p]) if (d === f || (s.wild && d === 1)) count++;
  const loser = count >= q ? caller : bidder;
  s.revealDice = Object.fromEntries(s.alive.map((p) => [p, s.dice[p].slice()]));
  s.dice[loser].pop();
  s.revealInfo = { caller, bidder, q, f, count, loser, eliminated: s.dice[loser].length === 0 };
  s.last = { pid: caller, type: 'liar' };
  // loser starts the next round (or the player after them if eliminated)
  const remaining = s.alive.filter((p) => s.dice[p].length > 0);
  const li = s.alive.indexOf(loser);
  let start = loser;
  if (!s.dice[loser].length) {
    for (let k = 1; k <= s.alive.length; k++) {
      const p = s.alive[(li + k) % s.alive.length];
      if (s.dice[p].length) {
        start = p;
        break;
      }
    }
  }
  s.starter = Math.max(0, remaining.indexOf(start));
  s.alive = remaining;
  if (remaining.length <= 1) {
    s.phase = 'reveal';
    return endMatch(s, ctx, remaining[0], true);
  }
  s.phase = 'reveal';
  s.deadline = ctx.now + REVEAL_MS;
}

function endMatch(s, ctx, winner, keepReveal) {
  s.champion = winner || null;
  if (winner && s.pot > 0) ctx.ledger.credit(winner, s.pot, `Liar's Dice match ${s.match}`, `dice:${ctx.gameKey}:${s.match}`);
  summarize(
    s,
    'dice',
    Object.keys(s.dice).map((p) => ({ pid: p, net: (p === winner ? s.pot : 0) - (s.antes[p] || 0), won: p === winner })),
    { pot: s.pot }
  );
  if (!keepReveal) s.revealInfo = s.revealInfo || null;
  enterResults(s, ctx, 14000);
}
