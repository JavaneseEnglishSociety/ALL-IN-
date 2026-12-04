// gamekit.js — shared helpers for host-side game engines.
//
// Engine contract (every file in games-*.js exports one):
//   id, name, minPlayers, maxPlayers
//   create(ctx)                 -> state          (ctx: { seats, ledger, settings, names, now })
//   act(state, pid, action, ctx)                  (throws GameError when invalid)
//   tick(state, ctx)            -> boolean        (timers: auto-actions, next round)
//   view(state, pid)            -> object         (pid === null for spectators)
// The view function is the ONLY way state leaves the host. It must build the
// public part from scratch and add private data for `pid` only — never deck
// order, never another player's hidden cards or dice.

import { GameError } from './economy.js';
export { GameError };

export const TURN_MS = 30000;
export const RESULT_MS = 9000;

export function nextIndex(arr, from, pred) {
  for (let k = 1; k <= arr.length; k++) {
    const i = (from + k) % arr.length;
    if (pred(arr[i], i)) return i;
  }
  return -1;
}

export function need(cond, msg) {
  if (!cond) throw new GameError(msg);
}

export function intOf(v) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) throw new GameError('Invalid number');
  return n;
}

/** Record the outcome of a round for stats/history (public, no hidden info). */
export function summarize(state, game, entries, extra = {}) {
  state.summaryId = (state.summaryId || 0) + 1;
  state.summary = { id: state.summaryId, game, entries, ...extra };
}

/** Results phase: everyone sees the outcome, then the next round starts. */
export function enterResults(state, ctx, ms = RESULT_MS) {
  state.phase = 'results';
  state.deadline = ctx.now + ms;
  state.nextReady = [];
}

export function readyNext(state, pid, seats) {
  need(state.phase === 'results', 'Round not finished');
  if (!state.nextReady.includes(pid)) state.nextReady.push(pid);
  return seats.every((p) => state.nextReady.includes(p));
}

export function deadlinePassed(state, ctx) {
  return state.deadline && ctx.now >= state.deadline;
}

export function publicSeat(ctx, pid) {
  return { pid, bal: ctx.ledger.get(pid) };
}
