// games-blackjack.js — multi-seat Blackjack vs a shared house dealer.
// Dealer stands on soft 17, blackjack pays 3:2, dealer peeks for blackjack,
// double on any first two cards, split up to 4 hands, split aces get one card.
import { makeShoe, drawShoe, bjValue, isBlackjack } from './cards.js';
import { checkBet } from './economy.js';
import { TURN_MS, need, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const BET_MS = 25000;

export const blackjack = {
  id: 'blackjack',
  name: 'Blackjack',
  minPlayers: 1,
  maxPlayers: 7,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      shoe: makeShoe(6),
      round: 0,
      min: ctx.settings.minBet,
      max: ctx.settings.maxBet,
      insuranceOn: !!ctx.settings.insurance,
      turnMs: ctx.settings.turnSeconds * 1000 || TURN_MS,
    };
    startBetting(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => ctx.isSeated(p)))) startBetting(s, ctx);
      return;
    }
    if (s.phase === 'betting') {
      need(s.seats.includes(pid), 'Not seated');
      if (a.type === 'bet') {
        need(!s.bets[pid], 'Bet already placed');
        const amt = checkBet(a.amount, { min: s.min, max: s.max, balance: ctx.ledger.get(pid) });
        ctx.ledger.debit(pid, amt, `Blackjack round ${s.round}`);
        s.bets[pid] = amt;
      } else if (a.type === 'sitout') {
        s.sitout[pid] = true;
      } else need(false, 'Place a bet');
      if (bettingDone(s, ctx)) deal(s, ctx);
      return;
    }
    if (s.phase === 'insurance') {
      need(s.hands[pid] && !(pid in s.insDecided), 'No insurance decision needed');
      if (a.type === 'insure') {
        const cost = Math.floor(s.bets[pid] / 2);
        need(cost > 0 && ctx.ledger.get(pid) >= cost, 'Not enough chips for insurance');
        ctx.ledger.debit(pid, cost, `Blackjack insurance ${s.round}`);
        s.insurance[pid] = cost;
      }
      s.insDecided[pid] = true;
      if (Object.keys(s.hands).every((p) => s.insDecided[p])) afterInsurance(s, ctx);
      return;
    }
    need(s.phase === 'play', 'Not your turn');
    const cur = s.order[s.turn];
    need(cur && cur.pid === pid, 'Not your turn');
    const hand = s.hands[pid][cur.h];
    switch (a.type) {
      case 'hit':
        hand.cards.push(drawShoe(s.shoe));
        if (bjValue(hand.cards).total >= 21) hand.done = true;
        break;
      case 'stand':
        hand.done = true;
        break;
      case 'double': {
        need(hand.cards.length === 2 && !hand.splitAces, 'Double only on first two cards');
        need(ctx.ledger.get(pid) >= hand.bet, 'Not enough chips to double');
        ctx.ledger.debit(pid, hand.bet, `Blackjack double ${s.round}`);
        hand.bet *= 2;
        hand.doubled = true;
        hand.cards.push(drawShoe(s.shoe));
        hand.done = true;
        break;
      }
      case 'split': {
        need(canSplit(s, pid, hand, ctx), 'Cannot split this hand');
        ctx.ledger.debit(pid, hand.bet, `Blackjack split ${s.round}`);
        const second = { cards: [hand.cards.pop()], bet: hand.bet, split: true };
        hand.split = true;
        const aces = hand.cards[0].r === 14;
        hand.cards.push(drawShoe(s.shoe));
        second.cards.push(drawShoe(s.shoe));
        if (aces) {
          hand.splitAces = second.splitAces = true;
          hand.done = second.done = true;
        }
        s.hands[pid].splice(cur.h + 1, 0, second);
        rebuildOrder(s, pid, cur.h);
        break;
      }
      default:
        need(false, 'Unknown action');
    }
    s.last = { pid, type: a.type };
    if (hand.done) nextTurn(s, ctx);
    else s.deadline = ctx.now + s.turnMs;
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'betting') {
      if (Object.keys(s.bets).length) deal(s, ctx);
      else s.deadline = ctx.now + BET_MS;
      return true;
    }
    if (s.phase === 'insurance') {
      for (const p of Object.keys(s.hands)) s.insDecided[p] = true;
      afterInsurance(s, ctx);
      return true;
    }
    if (s.phase === 'play') {
      const cur = s.order[s.turn];
      s.hands[cur.pid][cur.h].done = true;
      s.last = { pid: cur.pid, type: 'stand', auto: true };
      nextTurn(s, ctx);
      return true;
    }
    if (s.phase === 'dealer') {
      dealerStep(s, ctx);
      return true;
    }
    if (s.phase === 'results') {
      startBetting(s, ctx);
      return true;
    }
    return false;
  },

  view(s, pid) {
    const hideHole = s.phase !== 'dealer' && s.phase !== 'results' && !s.dealerRevealed;
    const v = {
      phase: s.phase,
      round: s.round,
      min: s.min,
      max: s.max,
      deadline: s.deadline,
      insuranceOn: s.insuranceOn,
      dealer: {
        cards: s.dealer ? (hideHole ? [s.dealer[0], null] : s.dealer) : [],
        total: s.dealer && !hideHole ? bjValue(s.dealer).total : s.dealer ? bjValue([s.dealer[0]]).total : 0,
      },
      turn: s.phase === 'play' && s.order[s.turn] ? s.order[s.turn] : null,
      reshuffled: !!s.shoe.reshuffled,
      last: s.last,
      nextReady: s.nextReady || [],
      players: s.seats.map((p) => ({
        pid: p,
        bet: s.bets?.[p] || 0,
        sitout: !!s.sitout?.[p],
        insurance: s.insurance?.[p] || 0,
        hands: (s.hands?.[p] || []).map((h) => ({
          cards: h.cards,
          bet: h.bet,
          total: bjValue(h.cards).total,
          soft: bjValue(h.cards).soft,
          done: !!h.done,
          doubled: !!h.doubled,
          result: h.result || null,
          payout: h.payout || 0,
        })),
      })),
    };
    if (pid && s.phase === 'play') {
      const cur = s.order[s.turn];
      if (cur && cur.pid === pid) {
        const h = s.hands[pid][cur.h];
        v.you = { canDouble: h.cards.length === 2 && !h.splitAces, canSplit: canSplitView(s, pid, h) };
      }
    }
    if (pid && s.phase === 'insurance' && s.hands[pid] && !s.insDecided[pid]) v.you = { insurance: Math.floor(s.bets[pid] / 2) };
    return v;
  },
};

function startBetting(s, ctx) {
  s.round++;
  s.phase = 'betting';
  s.bets = {};
  s.sitout = {};
  s.hands = {};
  s.order = [];
  s.dealer = null;
  s.dealerRevealed = false;
  s.insurance = {};
  s.insDecided = {};
  s.last = null;
  s.shoe.reshuffled = false;
  s.deadline = ctx.now + BET_MS;
  for (const p of s.seats) if (!ctx.isSeated(p) || ctx.ledger.get(p) < Math.min(s.min, 1)) s.sitout[p] = true;
  const canPlay = s.seats.filter((p) => ctx.isSeated(p) && ctx.ledger.get(p) > 0);
  if (!canPlay.length) {
    s.phase = 'over';
    s.deadline = null;
  }
}

function bettingDone(s, ctx) {
  const waiting = s.seats.filter((p) => ctx.isSeated(p) && !s.bets[p] && !s.sitout[p] && ctx.ledger.get(p) > 0);
  return waiting.length === 0 && Object.keys(s.bets).length > 0;
}

function deal(s, ctx) {
  const players = s.seats.filter((p) => s.bets[p]);
  for (const p of players) s.hands[p] = [{ cards: [], bet: s.bets[p] }];
  s.dealer = [];
  for (let r = 0; r < 2; r++) {
    for (const p of players) s.hands[p][0].cards.push(drawShoe(s.shoe));
    s.dealer.push(drawShoe(s.shoe));
  }
  for (const p of players) if (isBlackjack(s.hands[p][0].cards)) s.hands[p][0].done = true;
  if (s.insuranceOn && s.dealer[0].r === 14) {
    s.phase = 'insurance';
    s.deadline = ctx.now + 12000;
    return;
  }
  afterInsurance(s, ctx);
}

function afterInsurance(s, ctx) {
  const up = s.dealer[0].r;
  if ((up === 14 || up >= 10) && isBlackjack(s.dealer)) {
    s.dealerRevealed = true;
    return settle(s, ctx);
  }
  s.order = [];
  for (const p of s.seats) if (s.hands[p]) s.order.push({ pid: p, h: 0 });
  s.turn = -1;
  s.phase = 'play';
  nextTurn(s, ctx);
}

function rebuildOrder(s, pid, h) {
  s.order.splice(s.turn + 1, 0, { pid, h: h + 1 });
  // later entries for this player shift index
  for (let i = s.turn + 2; i < s.order.length; i++) if (s.order[i].pid === pid) s.order[i].h++;
}

function nextTurn(s, ctx) {
  // move to the next unfinished hand
  for (let i = Math.max(0, s.turn); i < s.order.length; i++) {
    const o = s.order[i];
    if (!s.hands[o.pid][o.h].done) {
      s.turn = i;
      s.deadline = ctx.now + s.turnMs;
      return;
    }
  }
  s.phase = 'dealer';
  s.dealerRevealed = true;
  s.deadline = ctx.now + 900;
}

function dealerStep(s, ctx) {
  const anyLive = Object.values(s.hands).some((hs) => hs.some((h) => bjValue(h.cards).total <= 21 && !(isBlackjack(h.cards) && !h.split)));
  const v = bjValue(s.dealer);
  if (anyLive && (v.total < 17)) {
    s.dealer.push(drawShoe(s.shoe));
    s.deadline = ctx.now + 850;
    return;
  }
  settle(s, ctx);
}

function settle(s, ctx) {
  const dv = bjValue(s.dealer).total;
  const dBJ = isBlackjack(s.dealer);
  const entries = [];
  for (const [p, hands] of Object.entries(s.hands)) {
    let returned = 0;
    let staked = 0;
    hands.forEach((h, i) => {
      staked += h.bet;
      const pv = bjValue(h.cards).total;
      const pBJ = isBlackjack(h.cards) && !h.split;
      let pay = 0;
      let result;
      if (pBJ && dBJ) (pay = h.bet), (result = 'push');
      else if (pBJ) (pay = h.bet + Math.floor((h.bet * 3) / 2)), (result = 'blackjack');
      else if (dBJ) (pay = 0), (result = 'lose');
      else if (pv > 21) (pay = 0), (result = 'bust');
      else if (dv > 21 || pv > dv) (pay = h.bet * 2), (result = 'win');
      else if (pv === dv) (pay = h.bet), (result = 'push');
      else (pay = 0), (result = 'lose');
      h.result = result;
      h.payout = pay;
      returned += pay;
      ctx.ledger.credit(p, pay, `Blackjack round ${s.round}`, `bj:${ctx.gameKey}:${s.round}:${p}:${i}`);
    });
    const ins = s.insurance[p] || 0;
    if (ins) {
      staked += ins;
      const insPay = dBJ ? ins * 3 : 0;
      returned += insPay;
      ctx.ledger.credit(p, insPay, `Blackjack insurance ${s.round}`, `bj:${ctx.gameKey}:${s.round}:${p}:ins`);
    }
    entries.push({ pid: p, net: returned - staked, won: returned > staked });
  }
  summarize(s, 'blackjack', entries, { pot: entries.reduce((a, e) => a + Math.max(0, e.net), 0) });
  enterResults(s, ctx);
}

function cardVal(c) {
  return c.r === 14 ? 11 : Math.min(c.r, 10);
}

function canSplit(s, pid, h, ctx) {
  return canSplitView(s, pid, h) && ctx.ledger.get(pid) >= h.bet;
}
function canSplitView(s, pid, h) {
  return h.cards.length === 2 && cardVal(h.cards[0]) === cardVal(h.cards[1]) && s.hands[pid].length < 4 && !h.splitAces;
}
