// games-uno.js — UNO (official 108-card deck, Wild Draw Four challenge,
// UNO call + catch). Optional chip ante: the round winner takes the pot.
import { shuffle } from './cards.js';
import { TURN_MS, need, summarize, enterResults, readyNext, deadlinePassed } from './gamekit.js';

const COLORS = ['r', 'y', 'g', 'b'];

function makeUnoDeck() {
  const d = [];
  let id = 0;
  for (const c of COLORS) {
    d.push({ id: id++, c, v: '0' });
    for (let k = 0; k < 2; k++) {
      for (let n = 1; n <= 9; n++) d.push({ id: id++, c, v: String(n) });
      for (const v of ['skip', 'rev', 'd2']) d.push({ id: id++, c, v });
    }
  }
  for (let k = 0; k < 4; k++) {
    d.push({ id: id++, c: 'w', v: 'wild' });
    d.push({ id: id++, c: 'w', v: 'wd4' });
  }
  return d;
}

const points = (c) => (c.c === 'w' ? 50 : /^\d$/.test(c.v) ? +c.v : 20);

export const uno = {
  id: 'uno',
  name: 'UNO',
  minPlayers: 2,
  maxPlayers: 8,

  create(ctx) {
    const s = {
      seats: ctx.seats.slice(),
      round: 0,
      scores: Object.fromEntries(ctx.seats.map((p) => [p, 0])),
      ante: ctx.settings.ante,
      target: ctx.settings.unoTarget || 500,
      turnMs: ctx.settings.turnSeconds * 1000 || TURN_MS,
      starter: -1,
    };
    startRound(s, ctx);
    return s;
  },

  act(s, pid, a, ctx) {
    if (a.type === 'next') {
      if (readyNext(s, pid, s.seats.filter((p) => ctx.isSeated(p)))) startRound(s, ctx);
      return;
    }
    need(s.phase === 'play' || s.phase === 'challenge', 'Round is over');
    if (a.type === 'catch') return doCatch(s, pid, a.target);
    if (a.type === 'uno') return declareUno(s, pid);

    if (s.phase === 'challenge') {
      need(pid === s.challenge.target, 'Waiting for a challenge decision');
      return resolveChallenge(s, ctx, a.type === 'challenge');
    }
    need(s.seats[s.turn] === pid, 'Not your turn');
    s.unoVuln = s.unoVuln === pid ? pid : null; // the next player's action closes the catch window
    const hand = s.hands[pid];
    if (a.type === 'draw') {
      need(s.drawn == null, 'You already drew');
      const c = drawCards(s, 1)[0];
      if (!c) return endTurn(s, ctx, 1);
      hand.push(c);
      s.unoCalled[pid] = false;
      s.last = { pid, type: 'draw', n: 1 };
      if (playable(s, c)) {
        s.drawn = c.id;
        s.deadline = ctx.now + s.turnMs;
      } else endTurn(s, ctx, 1);
      return;
    }
    if (a.type === 'pass') {
      need(s.drawn != null, 'Draw first');
      s.last = { pid, type: 'pass' };
      return endTurn(s, ctx, 1);
    }
    need(a.type === 'play', 'Unknown action');
    const idx = hand.findIndex((c) => c.id === a.id);
    need(idx >= 0, 'You do not hold that card');
    const card = hand[idx];
    if (s.drawn != null) need(card.id === s.drawn, 'You may only play the card you drew');
    need(playable(s, card), 'That card does not match');
    if (card.c === 'w') need(COLORS.includes(a.color), 'Choose a colour');
    // legality of Wild Draw Four is judged against the hand BEFORE playing it
    const wd4Legal = card.v !== 'wd4' || !hand.some((c) => c.id !== card.id && c.c === s.color);
    const prevColor = s.color;
    hand.splice(idx, 1);
    s.discard.push(card);
    s.drawn = null;
    s.color = card.c === 'w' ? a.color : card.c;
    s.last = { pid, type: 'play', card, color: s.color };
    if (hand.length === 1 && !s.unoCalled[pid]) s.unoVuln = pid;
    if (hand.length !== 1) s.unoCalled[pid] = false;

    if (hand.length === 0) {
      // finishing card still hits the next player
      if (card.v === 'd2') giveCards(s, s.seats[step(s, 1)], 2);
      if (card.v === 'wd4') giveCards(s, s.seats[step(s, 1)], 4);
      return winRound(s, ctx, pid);
    }
    switch (card.v) {
      case 'skip':
        return endTurn(s, ctx, 2);
      case 'rev':
        s.dir *= -1;
        return endTurn(s, ctx, s.seats.length === 2 ? 2 : 1);
      case 'd2':
        giveCards(s, s.seats[step(s, 1)], 2);
        return endTurn(s, ctx, 2);
      case 'wd4':
        s.phase = 'challenge';
        s.challenge = { by: pid, target: s.seats[step(s, 1)], legal: wd4Legal, prevColor };
        s.deadline = ctx.now + 12000;
        return;
      default:
        return endTurn(s, ctx, 1);
    }
  },

  tick(s, ctx) {
    if (!deadlinePassed(s, ctx)) return false;
    if (s.phase === 'challenge') {
      resolveChallenge(s, ctx, false);
      return true;
    }
    if (s.phase === 'play') {
      const pid = s.seats[s.turn];
      if (s.drawn == null) {
        uno.act(s, pid, { type: 'draw' }, ctx);
        if (s.seats[s.turn] === pid && s.drawn != null) uno.act(s, pid, { type: 'pass' }, ctx);
      } else uno.act(s, pid, { type: 'pass' }, ctx);
      if (s.last) s.last.auto = true;
      return true;
    }
    if (s.phase === 'results') {
      startRound(s, ctx);
      return true;
    }
    return false;
  },

  view(s, pid) {
    const v = {
      phase: s.phase,
      round: s.round,
      top: s.discard[s.discard.length - 1],
      discardCount: s.discard.length,
      drawCount: s.draw.length,
      color: s.color,
      dir: s.dir,
      turn: s.phase === 'play' ? s.seats[s.turn] : null,
      deadline: s.deadline,
      ante: s.ante,
      pot: s.pot,
      target: s.target,
      last: s.last,
      unoVuln: s.unoVuln,
      winner: s.winner || null,
      champion: s.champion || null,
      roundPoints: s.roundPoints || 0,
      nextReady: s.nextReady || [],
      challenge: s.phase === 'challenge' ? { by: s.challenge.by, target: s.challenge.target } : null,
      challengeResult: s.challengeResult || null,
      players: s.seats.map((p) => ({
        pid: p,
        count: s.hands[p]?.length || 0,
        score: s.scores[p] || 0,
        uno: !!s.unoCalled[p] && (s.hands[p]?.length || 0) <= 1,
        cards: s.phase === 'results' ? s.hands[p] : null,
      })),
    };
    if (pid && s.hands[pid]) {
      v.you = {
        hand: s.hands[pid],
        drawn: s.drawn != null && s.seats[s.turn] === pid ? s.drawn : null,
        playable: s.seats[s.turn] === pid && s.phase === 'play'
          ? s.hands[pid].filter((c) => (s.drawn == null || c.id === s.drawn) && playable(s, c)).map((c) => c.id)
          : [],
        unoCalled: !!s.unoCalled[pid],
      };
    }
    return v;
  },
};

function startRound(s, ctx) {
  const seated = s.seats.filter((p) => ctx.isSeated(p));
  if (seated.length < 2) {
    s.phase = 'over';
    s.deadline = null;
    return;
  }
  if (s.champion) {
    // a new match after someone reached the target score
    s.scores = Object.fromEntries(s.seats.map((p) => [p, 0]));
    s.champion = null;
  }
  s.round++;
  s.pot = 0;
  s.inRound = seated;
  s.antes = {};
  if (s.ante > 0) {
    for (const p of seated) {
      const amt = Math.min(s.ante, ctx.ledger.get(p));
      if (amt > 0) {
        ctx.ledger.debit(p, amt, `UNO ante round ${s.round}`);
        s.pot += amt;
        s.antes[p] = amt;
      }
    }
  }
  s.draw = shuffle(makeUnoDeck());
  s.discard = [];
  s.hands = {};
  for (const p of s.seats) s.hands[p] = seated.includes(p) ? s.draw.splice(-7) : [];
  // the starting card must not be a wild
  let first;
  do {
    first = s.draw.pop();
    if (first.c === 'w') s.draw.unshift(first);
  } while (first.c === 'w');
  s.discard.push(first);
  s.color = first.c;
  s.dir = 1;
  s.unoCalled = {};
  s.unoVuln = null;
  s.drawn = null;
  s.winner = null;
  s.last = null;
  s.challengeResult = null;
  s.nextReady = [];
  s.phase = 'play';
  s.starter = nextSeated(s, s.starter);
  s.turn = s.starter;
  // effects of the first card apply to the first player
  if (first.v === 'skip') s.turn = step(s, 1);
  else if (first.v === 'rev') {
    s.dir = -1;
    if (s.seats.length === 2) s.turn = step(s, 1);
  } else if (first.v === 'd2') {
    giveCards(s, s.seats[s.turn], 2);
    s.turn = step(s, 1);
  }
  s.deadline = ctx.now + s.turnMs;
}

function nextSeated(s, from) {
  for (let k = 1; k <= s.seats.length; k++) {
    const i = (from + k + s.seats.length) % s.seats.length;
    if (s.inRound.includes(s.seats[i])) return i;
  }
  return 0;
}

/** Index of the player `n` steps away in the current direction, skipping non-players. */
function step(s, n) {
  let i = s.turn;
  for (let k = 0; k < n; k++) {
    do {
      i = (i + s.dir + s.seats.length) % s.seats.length;
    } while (!s.inRound.includes(s.seats[i]));
  }
  return i;
}

function playable(s, c) {
  const top = s.discard[s.discard.length - 1];
  if (c.c === 'w') return true;
  if (c.c === s.color) return true;
  return top.c !== 'w' && c.v === top.v;
}

function drawCards(s, n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    if (!s.draw.length) {
      const top = s.discard.pop();
      s.draw = shuffle(s.discard);
      s.discard = [top];
    }
    if (!s.draw.length) break;
    out.push(s.draw.pop());
  }
  return out;
}

function giveCards(s, pid, n) {
  s.hands[pid].push(...drawCards(s, n));
  s.unoCalled[pid] = false;
  if (s.unoVuln === pid) s.unoVuln = null;
}

function endTurn(s, ctx, n) {
  s.drawn = null;
  s.turn = step(s, n);
  s.deadline = ctx.now + s.turnMs;
}

function declareUno(s, pid) {
  const h = s.hands[pid] || [];
  need(h.length === 1 || (h.length === 2 && s.seats[s.turn] === pid), 'You can call UNO with two cards on your turn');
  s.unoCalled[pid] = true;
  if (s.unoVuln === pid) s.unoVuln = null;
  s.last = { pid, type: 'uno' };
}

function doCatch(s, pid, target) {
  need(target !== pid && s.unoVuln === target, 'Nobody to catch');
  giveCards(s, target, 2);
  s.last = { pid, type: 'catch', target };
}

function resolveChallenge(s, ctx, challenged) {
  const { by, target, legal, prevColor } = s.challenge;
  s.phase = 'play';
  if (challenged) {
    if (!legal) {
      // the Wild Draw Four was played illegally: the player who played it draws 4
      giveCards(s, by, 4);
      s.challengeResult = { by: target, against: by, success: true, prevColor };
      s.challenge = null;
      return endTurn(s, ctx, 1);
    }
    giveCards(s, target, 6);
    s.challengeResult = { by: target, against: by, success: false };
  } else {
    giveCards(s, target, 4);
    s.challengeResult = null;
  }
  s.challenge = null;
  endTurn(s, ctx, 2);
}

function winRound(s, ctx, pid) {
  const pts = s.seats.reduce((t, p) => t + (s.hands[p] || []).reduce((a, c) => a + points(c), 0), 0);
  s.scores[pid] = (s.scores[pid] || 0) + pts;
  s.roundPoints = pts;
  s.winner = pid;
  if (s.pot > 0) ctx.ledger.credit(pid, s.pot, `UNO round ${s.round}`, `uno:${ctx.gameKey}:${s.round}`);
  if (s.scores[pid] >= s.target) s.champion = pid;
  summarize(
    s,
    'uno',
    s.inRound.map((p) => ({ pid: p, net: (p === pid ? s.pot : 0) - (s.antes[p] || 0), won: p === pid })),
    { pot: s.pot }
  );
  enterResults(s, ctx, 12000);
}
