// cards.js — card engine: decks, cryptographic shuffling, hand evaluators.
// Runs on the HOST only for anything involving hidden information.

export const SUITS = ['s', 'h', 'd', 'c']; // spades hearts diamonds clubs
export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 11=J 12=Q 13=K 14=A
export const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankLabel = (r) => RANK_LABEL[r] || String(r);
export const isRed = (s) => s === 'h' || s === 'd';

/** Unbiased random integer in [0, n) using crypto. */
export function randInt(n) {
  if (n <= 0) return 0;
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const max = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    let x;
    do {
      c.getRandomValues(buf);
      x = buf[0];
    } while (x >= max);
    return x % n;
  }
  return Math.floor(Math.random() * n);
}

/** Fisher–Yates with crypto randomness. Returns a new array. */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeDeck(decks = 1) {
  const out = [];
  for (let d = 0; d < decks; d++)
    for (const s of SUITS) for (const r of RANKS) out.push({ r, s });
  return out;
}

export const cardKey = (c) => `${c.r}${c.s}`;

// ───────────────────────── Poker (5 of 7) ─────────────────────────
export const HAND_NAMES = [
  'High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight',
  'Flush', 'Full House', 'Four of a Kind', 'Straight Flush', 'Royal Flush',
];

function straightHigh(ranksDesc) {
  const u = [...new Set(ranksDesc)];
  if (u.includes(14)) u.push(1);
  let run = 1;
  for (let i = 1; i < u.length; i++) {
    if (u[i] === u[i - 1] - 1) {
      run++;
      if (run >= 5) return u[i] + 4;
    } else run = 1;
  }
  return 0;
}

/** Evaluate exactly 5 cards → [category, ...tiebreakers]. */
function eval5(cards) {
  const rs = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const sh = straightHigh(rs);
  const cnt = {};
  rs.forEach((r) => (cnt[r] = (cnt[r] || 0) + 1));
  const groups = Object.entries(cnt)
    .map(([r, n]) => [n, +r])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  if (flush && sh) return [sh === 14 ? 9 : 8, sh];
  if (groups[0][0] === 4) return [7, groups[0][1], groups[1][1]];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, groups[0][1], groups[1][1]];
  if (flush) return [5, ...rs];
  if (sh) return [4, sh];
  if (groups[0][0] === 3) return [3, groups[0][1], ...groups.slice(1).map((g) => g[1])];
  if (groups[0][0] === 2 && groups[1][0] === 2)
    return [2, groups[0][1], groups[1][1], groups[2][1]];
  if (groups[0][0] === 2) return [1, groups[0][1], ...groups.slice(1).map((g) => g[1])];
  return [0, ...rs];
}

export function cmpScore(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

function combos(arr, k) {
  const out = [];
  const rec = (start, pick) => {
    if (pick.length === k) return out.push(pick.slice());
    for (let i = start; i < arr.length; i++) {
      pick.push(arr[i]);
      rec(i + 1, pick);
      pick.pop();
    }
  };
  rec(0, []);
  return out;
}

/** Best 5-card poker hand from 5–7 cards. */
export function bestPokerHand(cards) {
  let best = null;
  for (const c of combos(cards, 5)) {
    const sc = eval5(c);
    if (!best || cmpScore(sc, best.score) > 0) best = { score: sc, cards: c };
  }
  return { ...best, name: HAND_NAMES[best.score[0]] };
}

// ───────────────────────── ALL IN (3 of 4) ─────────────────────────
// Standard three-card poker order (with only 3 cards, straights are rarer than
// flushes and trips are rarer than straights):
export const TRI_NAMES = ['High Card', 'Pair', 'Flush', 'Straight', 'Trips', 'Straight Flush'];

function eval3(cards) {
  const rs = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  let st = 0;
  if (rs[0] - 1 === rs[1] && rs[1] - 1 === rs[2]) st = rs[0];
  if (rs[0] === 14 && rs[1] === 3 && rs[2] === 2) st = 3; // A-2-3
  const trips = rs[0] === rs[1] && rs[1] === rs[2];
  if (flush && st) return [5, st];
  if (trips) return [4, rs[0]];
  if (st) return [3, st];
  if (flush) return [2, ...rs];
  if (rs[0] === rs[1]) return [1, rs[0], rs[2]];
  if (rs[1] === rs[2]) return [1, rs[1], rs[0]];
  return [0, ...rs];
}

export function bestTriHand(cards) {
  let best = null;
  for (const c of combos(cards, 3)) {
    const sc = eval3(c);
    if (!best || cmpScore(sc, best.score) > 0) best = { score: sc, cards: c };
  }
  return { ...best, name: TRI_NAMES[best.score[0]] };
}

// ───────────────────────── Blackjack / Baccarat ─────────────────────────
export function bjValue(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.r === 14) {
      aces++;
      total += 11;
    } else total += Math.min(c.r, 10);
  }
  while (total > 21 && aces) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards) => cards.length === 2 && bjValue(cards).total === 21;

export function bacValue(cards) {
  return cards.reduce((t, c) => t + (c.r === 14 ? 1 : c.r >= 10 ? 0 : c.r), 0) % 10;
}

/** A shoe that reshuffles at a cut card. Host-only object. */
export function makeShoe(decks) {
  return { cards: shuffle(makeDeck(decks)), decks, cut: Math.floor(52 * decks * 0.25) };
}
export function drawShoe(shoe) {
  if (shoe.cards.length <= shoe.cut) {
    shoe.cards = shuffle(makeDeck(shoe.decks));
    shoe.reshuffled = true;
  }
  return shoe.cards.pop();
}
