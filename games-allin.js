// games-allin.js — ALL IN, the house original.
//
// RULES
//  • Everyone antes. Each player gets 3 private cards; one shared card (the
//    Spark) is turned face up. Your hand is the best THREE cards from your
//    three + the Spark, ranked Straight Flush > Trips > Straight > Flush >
//    Pair > High Card.
//  • One no-limit betting round, starting left of the dealer (side pots apply).
//  • When you bet or raise you may make a CLAIM ("I hold at least Trips").
//    Claims are public and can be pure bluffs.
//  • CHALLENGE: on your turn you can challenge the latest standing claim. You
//    match the current bet, then the claimant's hand is revealed. If it is at
//    least what they claimed, you fold. If it falls short, they fold.
//  • Each player has 2 TOKENS per hand, one per turn, spent before acting:
//      Peek   – secretly see one random card of an opponent
//      Expose – an opponent shows one random card to the table
//      Swap   – burn the Spark and turn a new one (once per hand, table-wide)
//      Shield – you cannot be Exposed or Challenged this hand
//      Double – (a betting action) raise to twice the current bet
//  • Best hand at showdown wins.
import { makeDeck, shuffle, bestTriHand, cmpScore, TRI_NAMES, randInt } from './cards.js';
import { buildPots, awardPots } from './economy.js';
import { TURN_MS, need, intOf, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

export const TOKENS_PER_HAND = 2;
export const CLAIMS = TRI_NAMES; // index 1..5 are claimable

export const allIn = {
  id: 'allin',
  name: 'ALL IN',
  minPlayers: 2,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      hand: 0,
      dealerIdx: -1,
      ante: ctx.settings.ante,
      turnMs: ctx.settings.turnSeconds * 1000 || TURN_MS,
    };
    startHand(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => s.dealt?.[p] && ctx.isSeated(p)))) startHand(s, ctx);
      return;
    }
    need(s.phase === 'betting', 'Hand is not in play');
    need(s.seats[s.turn] === pid, 'Not your turn');
    if (a.type === 'token') return useToken(s, ctx, pid, a);

    const bal = ctx.ledger.get(pid);
    const toCall = s.currentBet - (s.bet[pid] || 0);
    let claim = null;
    if (a.claim != null) {
      claim = intOf(a.claim);
      need(claim >= 1 && claim <= 5, 'Unknown claim');
    }
    switch (a.type) {
      case 'fold':
        s.folded[pid] = true;
        break;
      case 'check':
        need(toCall === 0, 'You must call, raise or fold');
        break;
      case 'call':
        need(toCall > 0, 'Nothing to call');
        put(s, ctx, pid, Math.min(toCall, bal));
        break;
      case 'double':
      case 'raise': {
        let to;
        if (a.type === 'double') {
          need(s.tokens[pid] > 0 && !s.tokenTurn[pid], 'No token available');
          to = Math.max(s.currentBet * 2, s.ante * 2);
          to = Math.min(to, (s.bet[pid] || 0) + bal);
          s.tokens[pid]--;
          s.tokenTurn[pid] = true;
          s.feed.push({ pid, kind: 'double' });
        } else to = intOf(a.to);
        const add = to - (s.bet[pid] || 0);
        need(add > 0 && add <= bal, 'Not enough chips');
        need(to > s.currentBet, 'Raise must exceed the current bet');
        const allin = add === bal;
        need(to - s.currentBet >= s.minRaise || allin || a.type === 'double', `Minimum raise is to ${s.currentBet + s.minRaise}`);
        put(s, ctx, pid, add);
        s.minRaise = Math.max(s.minRaise, to - s.currentBet);
        s.currentBet = to;
        for (const p of s.seats) if (p !== pid) s.acted[p] = false;
        if (claim) s.claim = { pid, rank: claim };
        break;
      }
      case 'allin': {
        need(bal > 0, 'No chips');
        const to = (s.bet[pid] || 0) + bal;
        if (to <= s.currentBet) {
          put(s, ctx, pid, bal);
        } else return allIn.act(s, pid, { type: 'raise', to, claim: a.claim }, ctx);
        break;
      }
      case 'challenge': {
        const c = s.claim;
        need(c && c.pid !== pid && !s.folded[c.pid], 'No claim to challenge');
        need(!s.shield[c.pid], 'That player is shielded');
        if (toCall > 0) put(s, ctx, pid, Math.min(toCall, bal));
        const h = bestTriHand([...s.hole[c.pid], s.spark]);
        const truthful = h.score[0] >= c.rank;
        const loser = truthful ? pid : c.pid;
        s.folded[loser] = true;
        s.revealed[c.pid] = s.hole[c.pid].map((_, i) => i);
        s.challengeLog.push({ by: pid, against: c.pid, claim: c.rank, actual: h.score[0], truthful, loser });
        s.claim = null;
        break;
      }
      default:
        need(false, 'Unknown action');
    }
    s.acted[pid] = true;
    s.last = { pid, type: a.type, amount: s.bet[pid] || 0, claim };
    advance(s, ctx);
  },

  tick(s, ctx) {
    if (s.phase === 'betting' && deadlinePassed(s, ctx)) {
      const pid = s.seats[s.turn];
      const toCall = s.currentBet - (s.bet[pid] || 0);
      allIn.act(s, pid, { type: toCall > 0 ? 'fold' : 'check' }, ctx);
      s.last.auto = true;
      return true;
    }
    if (s.phase === 'results' && deadlinePassed(s, ctx)) {
      startHand(s, ctx);
      return true;
    }
    return false;
  },

  view(s, pid) {
    const pot = Object.values(s.contrib || {}).reduce((a, b) => a + b, 0);
    const v = {
      phase: s.phase,
      hand: s.hand,
      ante: s.ante,
      spark: s.spark || null,
      swapUsed: !!s.swapUsed,
      pot,
      currentBet: s.currentBet,
      minRaiseTo: s.currentBet + s.minRaise,
      turn: s.phase === 'betting' ? s.seats[s.turn] : null,
      deadline: s.deadline,
      dealer: s.seats[s.dealerIdx],
      claim: s.claim || null,
      challengeLog: s.challengeLog || [],
      feed: (s.feed || []).slice(-8),
      last: s.last,
      results: s.results || null,
      winner: s.winner || null,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({
        pid: p,
        dealt: !!s.dealt?.[p],
        folded: !!s.folded?.[p],
        allin: !!s.allinFlag?.[p],
        bet: s.bet?.[p] || 0,
        tokens: s.tokens?.[p] ?? 0,
        shield: !!s.shield?.[p],
        // only cards that were exposed, challenged or shown at showdown
        cards: s.hole?.[p] ? s.hole[p].map((c, i) => (s.revealed[p]?.includes(i) || s.shown?.[p] ? c : null)) : [],
      })),
    };
    if (pid && s.hole?.[pid]) {
      v.you = {
        hole: s.hole[pid],
        toCall: Math.max(0, s.currentBet - (s.bet[pid] || 0)),
        tokenUsed: !!s.tokenTurn?.[pid],
        peeks: s.peeks[pid] || [],
        best: s.spark ? bestTriHand([...s.hole[pid], s.spark]).name : null,
      };
    }
    return v;
  },
};

function put(s, ctx, pid, amt) {
  if (amt <= 0) return;
  ctx.ledger.debit(pid, amt, `ALL IN hand ${s.hand}`);
  s.bet[pid] = (s.bet[pid] || 0) + amt;
  s.contrib[pid] = (s.contrib[pid] || 0) + amt;
  if (ctx.ledger.get(pid) === 0) s.allinFlag[pid] = true;
}

function startHand(s, ctx) {
  const eligible = s.seats.filter((p) => ctx.ledger.get(p) > 0 && ctx.isSeated(p));
  if (eligible.length < 2) {
    s.phase = 'over';
    s.winner = eligible[0] || null;
    s.deadline = null;
    return;
  }
  s.hand++;
  s.deck = shuffle(makeDeck());
  Object.assign(s, {
    dealt: {}, hole: {}, folded: {}, allinFlag: {}, bet: {}, contrib: {}, acted: {},
    tokens: {}, tokenTurn: {}, shield: {}, revealed: {}, peeks: {}, shown: null,
    claim: null, challengeLog: [], feed: [], swapUsed: false, results: null, last: null, nextReady: [],
  });
  for (const p of eligible) {
    s.dealt[p] = true;
    s.tokens[p] = TOKENS_PER_HAND;
    s.revealed[p] = [];
    // ante goes to the pot but does not count as a bet in the betting round
    const amt = Math.min(s.ante, ctx.ledger.get(p));
    ctx.ledger.debit(p, amt, `ALL IN ante ${s.hand}`);
    s.contrib[p] = amt;
    if (ctx.ledger.get(p) === 0) s.allinFlag[p] = true;
  }
  for (let r = 0; r < 3; r++) for (const p of eligible) (s.hole[p] ||= []).push(s.deck.pop());
  s.spark = s.deck.pop();
  do s.dealerIdx = (s.dealerIdx + 1) % s.seats.length;
  while (!s.dealt[s.seats[s.dealerIdx]]);
  s.currentBet = 0;
  s.minRaise = s.ante;
  s.phase = 'betting';
  s.turn = s.dealerIdx;
  if (!nextTurn(s, ctx) || s.seats.filter((p) => canAct(s, p)).length === 0) showdown(s, ctx);
}

const canAct = (s, p) => s.dealt[p] && !s.folded[p] && !s.allinFlag[p];

function nextTurn(s, ctx) {
  for (let k = 1; k <= s.seats.length; k++) {
    const i = (s.turn + k) % s.seats.length;
    const p = s.seats[i];
    if (canAct(s, p) && !(s.acted[p] && (s.bet[p] || 0) === s.currentBet)) {
      s.turn = i;
      s.tokenTurn = {};
      s.deadline = ctx.now + s.turnMs;
      return true;
    }
  }
  return false;
}

function advance(s, ctx) {
  const contenders = s.seats.filter((p) => s.dealt[p] && !s.folded[p]);
  if (contenders.length === 1) return finish(s, ctx, { [contenders[0]]: totalPot(s) }, false);
  const actors = s.seats.filter((p) => canAct(s, p));
  const done = actors.every((p) => s.acted[p] && (s.bet[p] || 0) === s.currentBet);
  if (!done && nextTurn(s, ctx)) return;
  showdown(s, ctx);
}

const totalPot = (s) => Object.values(s.contrib).reduce((a, b) => a + b, 0);

function showdown(s, ctx) {
  const live = new Set(s.seats.filter((p) => s.dealt[p] && !s.folded[p]));
  const hands = {};
  for (const p of live) hands[p] = bestTriHand([...s.hole[p], s.spark]);
  const pots = buildPots(s.contrib, live);
  const order = [];
  for (let k = 1; k <= s.seats.length; k++) order.push(s.seats[(s.dealerIdx + k) % s.seats.length]);
  const won = awardPots(pots, (p) => hands[p].score, cmpScore, order);
  s.shown = Object.fromEntries([...live].map((p) => [p, true]));
  s.results = {
    hands: Object.fromEntries(Object.entries(hands).map(([p, h]) => [p, { name: h.name, cards: h.cards }])),
    pots: pots.map((p) => ({ amount: p.amount, winners: p.winners || [] })),
  };
  finish(s, ctx, won, true);
}

function finish(s, ctx, won, showdownDone) {
  for (const [p, amt] of Object.entries(won)) ctx.ledger.credit(p, amt, `ALL IN hand ${s.hand}`, `allin:${ctx.gameKey}:${s.hand}:${p}`);
  if (!showdownDone) s.results = { hands: {}, pots: [{ amount: totalPot(s), winners: Object.keys(won) }] };
  s.results.won = won;
  summarize(
    s,
    'allin',
    s.seats.filter((p) => s.dealt[p]).map((p) => ({ pid: p, net: (won[p] || 0) - (s.contrib[p] || 0), won: !!won[p] })),
    { pot: totalPot(s) }
  );
  enterResults(s, ctx);
}

function useToken(s, ctx, pid, a) {
  need(s.tokens[pid] > 0, 'No tokens left this hand');
  need(!s.tokenTurn[pid], 'One token per turn');
  const target = a.target;
  switch (a.kind) {
    case 'peek': {
      need(target !== pid && s.dealt[target] && !s.folded[target], 'Pick an opponent still in the hand');
      const idx = randInt(3);
      (s.peeks[pid] ||= []).push({ target, idx, card: s.hole[target][idx] });
      break;
    }
    case 'expose': {
      need(target !== pid && s.dealt[target] && !s.folded[target], 'Pick an opponent still in the hand');
      need(!s.shield[target], 'That player is shielded');
      const hidden = [0, 1, 2].filter((i) => !s.revealed[target].includes(i));
      need(hidden.length, 'All of their cards are already showing');
      s.revealed[target].push(hidden[randInt(hidden.length)]);
      break;
    }
    case 'swap':
      need(!s.swapUsed, 'The Spark was already swapped this hand');
      s.deck.pop(); // burn
      s.spark = s.deck.pop();
      s.swapUsed = true;
      break;
    case 'shield':
      need(!s.shield[pid], 'Already shielded');
      s.shield[pid] = true; // also makes this player's claims unchallengeable
      break;
    default:
      need(false, 'Unknown token');
  }
  s.tokens[pid]--;
  s.tokenTurn[pid] = true;
  s.feed.push({ pid, kind: a.kind, target: a.kind === 'peek' || a.kind === 'expose' ? target : undefined });
  s.deadline = ctx.now + s.turnMs;
}
