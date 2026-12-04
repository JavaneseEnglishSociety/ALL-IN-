// economy.js — BettingEngine + chip ledger (HOST ONLY).
//
// Every balance change in ALL IN goes through this ledger. It is the only code
// that can change a balance, and it deliberately has NO transfer method:
// chips can only leave a player as a bet (debit) and only come back as the
// settled result of a game round (credit). There is no way for one player to
// send, gift or trade chips to another, and nothing here connects to money.

export class GameError extends Error {}

export class Ledger {
  constructor(data) {
    this.bal = { ...(data?.bal || {}) };
    this.log = (data?.log || []).slice(-400);
    this.keys = new Set(data?.keys || []);
    this.seq = data?.seq || 0;
  }

  toJSON() {
    return { bal: this.bal, log: this.log.slice(-400), keys: [...this.keys].slice(-2000), seq: this.seq };
  }

  get(pid) {
    return this.bal[pid] || 0;
  }

  /** Room-level seat balance (starting chips / host reset). Not a transfer. */
  setSeat(pid, amount, reason) {
    const v = Math.max(0, Math.floor(amount));
    const d = v - this.get(pid);
    this.bal[pid] = v;
    this._entry(pid, d, reason);
  }

  /** Take a bet from a player. Throws if invalid — never goes negative. */
  debit(pid, amount, reason) {
    const a = Math.floor(amount);
    if (!Number.isFinite(a) || a <= 0) throw new GameError('Invalid amount');
    if (a > this.get(pid)) throw new GameError('Not enough chips');
    this.bal[pid] = this.get(pid) - a;
    this._entry(pid, -a, reason);
    return a;
  }

  /**
   * Pay a settled result to a player. `key` must be unique per payout
   * (e.g. "poker:17:pot0:p3") — a repeated key is ignored, so a duplicated
   * message or a re-run of settlement can never pay twice.
   */
  credit(pid, amount, reason, key) {
    const a = Math.floor(amount);
    if (!key) throw new Error('payout key required');
    if (this.keys.has(key)) return false;
    if (!Number.isFinite(a) || a < 0) throw new GameError('Invalid payout');
    this.keys.add(key);
    if (a === 0) return true;
    this.bal[pid] = this.get(pid) + a;
    this._entry(pid, a, reason);
    return true;
  }

  _entry(pid, delta, reason) {
    this.log.push({ n: ++this.seq, pid, delta, reason, bal: this.get(pid), t: Date.now() });
    if (this.log.length > 500) this.log.splice(0, this.log.length - 400);
  }

  snapshot() {
    return { ...this.bal };
  }
}

/** Validate a requested bet against table limits and the player's balance. */
export function checkBet(amount, { min = 0, max = Infinity, balance }) {
  const a = Math.floor(Number(amount));
  if (!Number.isFinite(a) || a <= 0) throw new GameError('Enter a bet');
  if (a > balance) throw new GameError('Not enough chips');
  if (a < min && a < balance) throw new GameError('Below table minimum');
  if (a > max) throw new GameError('Above table maximum');
  return a;
}

/**
 * Split contributions into main / side pots.
 * contrib: { pid: totalPutIn }, live: Set of pids still eligible (not folded).
 */
export function buildPots(contrib, live) {
  const levels = [...new Set(Object.values(contrib).filter((v) => v > 0))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const lvl of levels) {
    let amount = 0;
    const eligible = [];
    for (const [pid, c] of Object.entries(contrib)) {
      if (c > prev) amount += Math.min(c, lvl) - prev;
      if (c >= lvl && live.has(pid)) eligible.push(pid);
    }
    if (amount > 0) {
      if (eligible.length === 0 && pots.length) pots[pots.length - 1].amount += amount;
      else pots.push({ amount, eligible });
    }
    prev = lvl;
  }
  // merge consecutive pots with identical eligibility
  const merged = [];
  for (const p of pots) {
    const last = merged[merged.length - 1];
    if (last && last.eligible.join() === p.eligible.join()) last.amount += p.amount;
    else merged.push({ ...p });
  }
  return merged;
}

/**
 * Award pots. rank(pid) returns a comparable score array; cmp compares two.
 * order: seat order starting left of the dealer, for odd-chip remainders.
 * Returns { pid: amountWon }.
 */
export function awardPots(pots, rank, cmp, order) {
  const won = {};
  pots.forEach((pot) => {
    const el = pot.eligible;
    if (!el.length) return;
    let best = [];
    for (const pid of el) {
      if (!best.length) best = [pid];
      else {
        const d = cmp(rank(pid), rank(best[0]));
        if (d > 0) best = [pid];
        else if (d === 0) best.push(pid);
      }
    }
    const share = Math.floor(pot.amount / best.length);
    let rem = pot.amount - share * best.length;
    const sorted = best.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
    for (const pid of sorted) {
      won[pid] = (won[pid] || 0) + share + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    }
    pot.winners = sorted;
  });
  return won;
}
