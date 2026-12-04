// games-poker.js — Texas Hold'em (host-authoritative, no-limit, side pots).
import { makeDeck, shuffle, bestPokerHand, cmpScore } from './cards.js';
import { buildPots, awardPots } from './economy.js';
import { TURN_MS, need, intOf, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const STREETS = ['preflop', 'flop', 'turn', 'river'];

export const poker = {
  id: 'poker',
  name: "Texas Hold'em",
  minPlayers: 2,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      hand: 0,
      dealerIdx: -1,
      sb: ctx.settings.smallBlind,
      bb: ctx.settings.bigBlind,
      turnMs: ctx.settings.turnSeconds * 1000 || TURN_MS,
      phase: 'idle',
    };
    startHand(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, live(s, ctx))) startHand(s, ctx);
      return;
    }
    need(STREETS.includes(s.phase), 'Not a betting round');
    need(s.seats[s.turn] === pid, 'Not your turn');
    const bal = ctx.ledger.get(pid);
    const toCall = s.currentBet - (s.bet[pid] || 0);
    switch (a.type) {
      case 'fold':
        s.folded[pid] = true;
        break;
      case 'check':
        need(toCall === 0, 'You must call or fold');
        break;
      case 'call': {
        need(toCall > 0, 'Nothing to call');
        put(s, ctx, pid, Math.min(toCall, bal));
        break;
      }
      case 'raise': {
        need(!s.locked[pid], 'Raise not reopened — call or fold');
        const to = intOf(a.to);
        const add = to - (s.bet[pid] || 0);
        need(add > 0 && add <= bal, 'Not enough chips');
        const isAllIn = add === bal;
        need(to > s.currentBet, 'Raise must exceed the current bet');
        const full = to - s.currentBet >= s.minRaise;
        need(full || isAllIn, `Minimum raise is to ${s.currentBet + s.minRaise}`);
        put(s, ctx, pid, add);
        if (full) {
          s.minRaise = to - s.currentBet;
          s.locked = {};
        } else {
          // short all-in: players who already acted may only call or fold
          for (const p of s.seats) if (s.acted[p] && p !== pid) s.locked[p] = true;
        }
        s.currentBet = to;
        for (const p of s.seats) if (p !== pid) s.acted[p] = false;
        break;
      }
      case 'allin': {
        need(bal > 0, 'No chips');
        const to = (s.bet[pid] || 0) + bal;
        if (to <= s.currentBet) put(s, ctx, pid, bal);
        else return poker.act(s, pid, { type: 'raise', to }, ctx);
        break;
      }
      default:
        need(false, 'Unknown action');
    }
    s.acted[pid] = true;
    s.last = { pid, type: a.type, amount: s.bet[pid] || 0 };
    advance(s, ctx);
  },

  tick(s, ctx) {
    if (STREETS.includes(s.phase) && deadlinePassed(s, ctx)) {
      const pid = s.seats[s.turn];
      const toCall = s.currentBet - (s.bet[pid] || 0);
      poker.act(s, pid, { type: toCall > 0 ? 'fold' : 'check' }, ctx);
      s.last.auto = true;
      return true;
    }
    if (s.phase === 'runout' && deadlinePassed(s, ctx)) {
      if (s.board.length < 5) {
        dealStreet(s);
        s.deadline = ctx.now + 1300;
      } else showdown(s, ctx);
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
      board: s.board || [],
      pot,
      sb: s.sb,
      bb: s.bb,
      currentBet: s.currentBet,
      minRaiseTo: s.currentBet + s.minRaise,
      turn: STREETS.includes(s.phase) ? s.seats[s.turn] : null,
      deadline: s.deadline,
      dealer: s.seats[s.dealerIdx],
      sbPid: s.sbPid,
      bbPid: s.bbPid,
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
        contrib: s.contrib?.[p] || 0,
        // hole cards are public ONLY after a showdown reveal
        cards: s.shown?.[p] || null,
        cardCount: s.dealt?.[p] ? 2 : 0,
      })),
    };
    if (pid && s.hole?.[pid]) {
      v.you = {
        hole: s.hole[pid],
        toCall: Math.max(0, s.currentBet - (s.bet[pid] || 0)),
        locked: !!s.locked?.[pid],
        best: s.board.length >= 3 ? bestPokerHand([...s.hole[pid], ...s.board]).name : null,
      };
    }
    return v;
  },
};

function live(s, ctx) {
  return s.seats.filter((p) => s.dealt?.[p] && ctx.isSeated(p));
}

function put(s, ctx, pid, amt) {
  if (amt <= 0) return;
  ctx.ledger.debit(pid, amt, `Hold'em hand ${s.hand}`);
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
  s.board = [];
  s.hole = {};
  s.dealt = {};
  s.folded = {};
  s.allinFlag = {};
  s.bet = {};
  s.contrib = {};
  s.acted = {};
  s.locked = {};
  s.shown = {};
  s.results = null;
  s.last = null;
  s.nextReady = [];
  for (const p of eligible) s.dealt[p] = true;
  const inHand = (p) => s.dealt[p];
  s.dealerIdx = s.seats.indexOf(nextSeat(s, s.dealerIdx, inHand));
  const heads = eligible.length === 2;
  const sbP = heads ? s.seats[s.dealerIdx] : nextSeat(s, s.dealerIdx, inHand);
  const bbP = nextSeat(s, s.seats.indexOf(sbP), inHand);
  s.sbPid = sbP;
  s.bbPid = bbP;
  put(s, ctx, sbP, Math.min(s.sb, ctx.ledger.get(sbP)));
  put(s, ctx, bbP, Math.min(s.bb, ctx.ledger.get(bbP)));
  for (let r = 0; r < 2; r++) for (const p of rotation(s, s.dealerIdx)) if (inHand(p)) (s.hole[p] ||= []).push(s.deck.pop());
  s.currentBet = s.bb;
  s.minRaise = s.bb;
  s.phase = 'preflop';
  s.turn = s.seats.indexOf(bbP);
  advanceTurn(s, ctx, true);
}

function nextSeat(s, fromIdx, pred) {
  for (let k = 1; k <= s.seats.length; k++) {
    const p = s.seats[(fromIdx + k + s.seats.length) % s.seats.length];
    if (pred(p)) return p;
  }
  return null;
}

function rotation(s, fromIdx) {
  const out = [];
  for (let k = 1; k <= s.seats.length; k++) out.push(s.seats[(fromIdx + k) % s.seats.length]);
  return out;
}

const canAct = (s, p) => s.dealt[p] && !s.folded[p] && !s.allinFlag[p];

function advance(s, ctx) {
  const contenders = s.seats.filter((p) => s.dealt[p] && !s.folded[p]);
  if (contenders.length === 1) return finishUncontested(s, ctx, contenders[0]);
  const actors = s.seats.filter((p) => canAct(s, p));
  const roundDone = actors.every((p) => s.acted[p] && (s.bet[p] || 0) === s.currentBet);
  if (!roundDone) return advanceTurn(s, ctx, false);
  // betting round complete
  if (actors.length <= 1) {
    // no more betting possible — run out the board with pacing
    s.phase = 'runout';
    s.deadline = ctx.now + 900;
    return;
  }
  if (s.phase === 'river') return showdown(s, ctx);
  dealStreet(s);
  s.phase = STREETS[STREETS.indexOf(s.phase) + 1];
  s.bet = {};
  s.currentBet = 0;
  s.minRaise = s.bb;
  s.acted = {};
  s.locked = {};
  s.turn = s.dealerIdx;
  advanceTurn(s, ctx, false);
}

function dealStreet(s) {
  s.deck.pop(); // burn
  if (s.board.length === 0) s.board.push(s.deck.pop(), s.deck.pop(), s.deck.pop());
  else s.board.push(s.deck.pop());
}

function advanceTurn(s, ctx) {
  const p = nextSeat(s, s.turn, (q) => canAct(s, q) && !(s.acted[q] && (s.bet[q] || 0) === s.currentBet));
  if (p == null) {
    // everyone remaining is all-in or matched
    s.phase = 'runout';
    s.deadline = ctx.now + 900;
    return;
  }
  s.turn = s.seats.indexOf(p);
  s.deadline = ctx.now + s.turnMs;
}

function finishUncontested(s, ctx, winner) {
  const pot = Object.values(s.contrib).reduce((a, b) => a + b, 0);
  ctx.ledger.credit(winner, pot, `Hold'em hand ${s.hand} (uncontested)`, `poker:${ctx.gameKey}:${s.hand}:${winner}`);
  s.results = { pots: [{ amount: pot, winners: [winner] }], hands: {}, won: { [winner]: pot } };
  finish(s, ctx, { [winner]: pot });
}

function showdown(s, ctx) {
  while (s.board.length < 5) dealStreet(s);
  const liveSet = new Set(s.seats.filter((p) => s.dealt[p] && !s.folded[p]));
  const hands = {};
  for (const p of liveSet) {
    hands[p] = bestPokerHand([...s.hole[p], ...s.board]);
    s.shown[p] = s.hole[p];
  }
  const pots = buildPots(s.contrib, liveSet);
  const order = rotation(s, s.dealerIdx);
  const won = awardPots(pots, (p) => hands[p].score, cmpScore, order);
  for (const [p, amt] of Object.entries(won))
    ctx.ledger.credit(p, amt, `Hold'em hand ${s.hand}`, `poker:${ctx.gameKey}:${s.hand}:${p}`);
  s.results = {
    pots: pots.map((p) => ({ amount: p.amount, winners: p.winners || [] })),
    hands: Object.fromEntries(Object.entries(hands).map(([p, h]) => [p, { name: h.name, cards: h.cards }])),
    won,
  };
  finish(s, ctx, won);
}

function finish(s, ctx, won) {
  const pot = Object.values(s.contrib).reduce((a, b) => a + b, 0);
  summarize(
    s,
    'poker',
    s.seats.filter((p) => s.dealt[p]).map((p) => ({ pid: p, net: (won[p] || 0) - (s.contrib[p] || 0), won: !!won[p] })),
    { pot }
  );
  enterResults(s, ctx);
}
