// room.js — RoomManager + GameStateManager (HOST ONLY).
//
// The host owns the one true copy of the room: players, settings, the chip
// ledger and the running game's full state (including deck order and every
// hidden card). Clients only ever receive `viewFor(pid)`, which combines the
// public room state with the engine's per-player view.

import { Ledger, GameError } from './economy.js';
import { ENGINES } from './games.js';
import { usd } from './money.js';

export const DEFAULT_SETTINGS = {
  roomName: '',
  game: 'poker',
  startingChips: usd(1000),
  smallBlind: usd(5),
  bigBlind: usd(10),
  minBet: usd(5),
  maxBet: usd(500),
  ante: usd(10),
  turnSeconds: 30,
  maxPlayers: 8,
  insurance: true,
  onesWild: true,
  unoTarget: 500,
  spectators: true,
  privacy: 'open', // 'open' = anyone with the code joins, 'approve' = host approves each join
  rotation: false,
  rotationGames: ['poker', 'blackjack', 'uno'],
  roundsPerGame: 5,
};

const clampInt = (v, lo, hi, d) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

export function sanitizeSettings(input, prev = DEFAULT_SETTINGS) {
  const s = { ...prev };
  const i = input || {};
  if (typeof i.roomName === 'string') s.roomName = i.roomName.slice(0, 28);
  if (ENGINES[i.game]) s.game = i.game;
  s.startingChips = clampInt(i.startingChips ?? s.startingChips, usd(10), usd(1000000), s.startingChips);
  s.bigBlind = clampInt(i.bigBlind ?? s.bigBlind, usd(1), usd(100000), s.bigBlind);
  s.smallBlind = clampInt(i.smallBlind ?? s.smallBlind, 1, s.bigBlind, Math.floor(s.bigBlind / 2));
  s.minBet = clampInt(i.minBet ?? s.minBet, usd(1), usd(100000), s.minBet);
  s.maxBet = clampInt(i.maxBet ?? s.maxBet, s.minBet, usd(1000000), s.maxBet);
  s.ante = clampInt(i.ante ?? s.ante, 0, usd(100000), s.ante);
  s.turnSeconds = clampInt(i.turnSeconds ?? s.turnSeconds, 10, 120, s.turnSeconds);
  s.maxPlayers = clampInt(i.maxPlayers ?? s.maxPlayers, 2, 8, s.maxPlayers);
  s.unoTarget = clampInt(i.unoTarget ?? s.unoTarget, 100, 1000, s.unoTarget);
  s.roundsPerGame = clampInt(i.roundsPerGame ?? s.roundsPerGame, 1, 50, s.roundsPerGame);
  for (const k of ['insurance', 'onesWild', 'spectators', 'rotation']) if (typeof i[k] === 'boolean') s[k] = i[k];
  if (i.privacy === 'open' || i.privacy === 'approve') s.privacy = i.privacy;
  if (Array.isArray(i.rotationGames)) {
    const g = i.rotationGames.filter((x) => ENGINES[x]);
    if (g.length) s.rotationGames = [...new Set(g)].slice(0, 9);
  }
  return s;
}

const cleanText = (t, n) => String(t ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export class RoomManager {
  constructor({ code, hostProfile, hostSidHash, settings, restore }) {
    if (restore) {
      Object.assign(this, restore);
      this.ledger = new Ledger(restore.ledger);
      this.events = [];
      return;
    }
    this.code = code;
    this.gen = 0;
    this.settings = sanitizeSettings(settings);
    this.players = {};
    this.order = [];
    this.nextPid = 1;
    this.chat = [];
    this.pending = [];
    this.banned = [];
    this.phase = 'lobby';
    this.game = null;
    this.gameCount = 0;
    this.history = [];
    this.notice = null;
    this.ledger = new Ledger();
    this.events = [];
    this.lastAid = {};
    const r = this.addPlayer(hostSidHash, hostProfile, false);
    this.hostPid = r.pid;
    this.players[r.pid].ready = true;
    this.safeBal = this.ledger.snapshot();
  }

  toJSON() {
    const { events, ...rest } = this;
    return { ...rest, ledger: this.ledger.toJSON() };
  }

  // ───────────── membership ─────────────
  addPlayer(sidHash, profile, spectator) {
    const existing = Object.values(this.players).find((p) => p.sidHash === sidHash);
    if (existing) {
      existing.connected = true;
      if (profile) Object.assign(existing, cleanProfile(profile));
      return { pid: existing.pid, rejoined: true };
    }
    const pid = 'p' + this.nextPid++;
    this.players[pid] = {
      pid,
      sidHash,
      ...cleanProfile(profile),
      connected: true,
      ready: false,
      spectator: !!spectator,
      joinedAt: Date.now(),
    };
    this.order.push(pid);
    if (!spectator) this.ledger.setSeat(pid, this.settings.startingChips, 'Starting chips');
    this.safeBal = { ...this.safeBal, [pid]: this.ledger.get(pid) };
    // late joiners take a seat at the next deal
    if (!spectator && this.game && this.game.state.seats && !this.game.state.seats.includes(pid)) this.game.state.seats.push(pid);
    this.sys(`${this.players[pid].name} joined`);
    return { pid };
  }

  /** Called by the network layer for a new connection. */
  requestJoin(sidHash, profile, wantSpectator) {
    if (this.banned.includes(sidHash)) return { error: 'You were removed from this room' };
    const known = Object.values(this.players).find((p) => p.sidHash === sidHash);
    if (known) return this.addPlayer(sidHash, profile);
    const seated = Object.values(this.players).filter((p) => !p.spectator).length;
    let spectator = !!wantSpectator;
    if (!spectator && seated >= this.settings.maxPlayers) {
      if (!this.settings.spectators) return { error: 'Room is full' };
      spectator = true;
    }
    if (spectator && !this.settings.spectators) return { error: 'Spectators are not allowed' };
    if (this.settings.privacy === 'approve') {
      if (!this.pending.some((p) => p.sidHash === sidHash))
        this.pending.push({ sidHash, profile: cleanProfile(profile), spectator, at: Date.now() });
      return { pending: true };
    }
    return this.addPlayer(sidHash, profile, spectator);
  }

  setConnected(pid, on) {
    const p = this.players[pid];
    if (!p || p.connected === on) return;
    p.connected = on;
    this.sys(`${p.name} ${on ? 'reconnected' : 'lost connection'}`);
  }

  removePlayer(pid, why) {
    const p = this.players[pid];
    if (!p || pid === this.hostPid) return;
    delete this.players[pid];
    this.order = this.order.filter((x) => x !== pid);
    this.sys(`${p.name} ${why || 'left'}`);
  }

  isSeated = (pid) => {
    const p = this.players[pid];
    return !!p && !p.spectator;
  };

  sys(text) {
    const m = { id: Date.now() + Math.random(), sys: true, text, t: Date.now() };
    this.chat.push(m);
    if (this.chat.length > 80) this.chat.shift();
    this.events.push({ kind: 'chat', msg: m });
  }

  // ───────────── messages from players ─────────────
  handle(pid, m) {
    const p = this.players[pid];
    if (!p) throw new GameError('Not in this room');
    const isHost = pid === this.hostPid;
    switch (m.type) {
      case 'chat': {
        const text = cleanText(m.text, 240);
        if (!text) return;
        const msg = { id: Date.now() + Math.random(), pid, text, t: Date.now() };
        this.chat.push(msg);
        if (this.chat.length > 80) this.chat.shift();
        this.events.push({ kind: 'chat', msg });
        return;
      }
      case 'react': {
        const r = ['laugh', 'shock', 'sus', 'nice', 'gg', 'fire'].includes(m.r) ? m.r : null;
        if (r) this.events.push({ kind: 'react', pid, r });
        return;
      }
      case 'ready':
        p.ready = !!m.on;
        return;
      case 'leave':
        if (isHost) throw new GameError('The host closes the room instead');
        this.removePlayer(pid, 'left the room');
        return;
      case 'spectate':
        if (this.phase !== 'lobby') throw new GameError('Change seats between games');
        if (!m.on) {
          const seated = Object.values(this.players).filter((x) => !x.spectator).length;
          if (seated >= this.settings.maxPlayers) throw new GameError('Table is full');
          if (!(pid in this.ledger.bal)) this.ledger.setSeat(pid, this.settings.startingChips, 'Starting chips');
        } else if (isHost) throw new GameError('The host keeps a seat');
        p.spectator = !!m.on;
        p.ready = false;
        return;
      case 'profile':
        Object.assign(p, cleanProfile({ ...p, ...m.profile }));
        return;
      case 'act':
        return this.gameAct(pid, m);
    }
    // host-only controls
    if (!isHost) throw new GameError('Only the host can do that');
    switch (m.type) {
      case 'settings':
        this.settings = sanitizeSettings(m.settings, this.settings);
        return;
      case 'start':
        return this.startGame(m.game || this.settings.game);
      case 'end':
        return this.endGame('Host ended the game');
      case 'rematch': {
        const id = this.game?.id || this.settings.game;
        this.endGame(null);
        for (const pid of this.order) {
          const pl = this.players[pid];
          if (!pl.spectator) {
            this.ledger.setSeat(pid, this.settings.startingChips, 'Rematch — fresh starting chips');
            pl.ready = true;
          }
        }
        this.safeBal = this.ledger.snapshot();
        this.sys('Rematch — everyone back to the starting chips');
        return this.startGame(id);
      }
      case 'kick': {
        const t = this.players[m.target];
        if (!t || m.target === this.hostPid) throw new GameError('Cannot remove that player');
        this.banned.push(t.sidHash);
        this.removePlayer(m.target, 'was removed by the host');
        this.events.push({ kind: 'kicked', pid: m.target });
        return;
      }
      case 'approve':
      case 'deny': {
        const i = this.pending.findIndex((x) => x.sidHash === m.sidHash);
        if (i < 0) return;
        const [req] = this.pending.splice(i, 1);
        if (m.type === 'approve') {
          const r = this.addPlayer(req.sidHash, req.profile, req.spectator);
          this.events.push({ kind: 'approved', sidHash: req.sidHash, pid: r.pid });
        } else this.events.push({ kind: 'denied', sidHash: req.sidHash });
        return;
      }
      case 'resetChips':
        if (this.phase !== 'lobby') throw new GameError('Reset chips from the room lobby');
        for (const id of this.order) if (!this.players[id].spectator) this.ledger.setSeat(id, this.settings.startingChips, 'Host reset to starting chips');
        this.safeBal = this.ledger.snapshot();
        this.sys('Host reset everyone to the starting chips');
        return;
      default:
        throw new GameError('Unknown request');
    }
  }

  // ───────────── game lifecycle (GameStateManager) ─────────────
  ctx() {
    return {
      ledger: this.ledger,
      settings: this.settings,
      now: Date.now(),
      isSeated: this.isSeated,
      gameKey: `${this.gen}.${this.gameCount}`,
    };
  }

  startGame(id) {
    const eng = ENGINES[id];
    if (!eng) throw new GameError('Unknown game');
    const seats = this.order.filter((pid) => this.players[pid] && !this.players[pid].spectator && this.players[pid].connected);
    if (seats.length < eng.minPlayers) throw new GameError(`${eng.name} needs at least ${eng.minPlayers} players`);
    if (seats.length > eng.maxPlayers) throw new GameError(`${eng.name} seats at most ${eng.maxPlayers}`);
    const notReady = seats.filter((pid) => !this.players[pid].ready && pid !== this.hostPid);
    if (notReady.length) throw new GameError(`Waiting for ${notReady.map((x) => this.players[x].name).join(', ')} to ready up`);
    this.gameCount++;
    this.settings.game = id;
    const ctx = this.ctx();
    this.safeBal = this.ledger.snapshot();
    this.game = { id, key: ctx.gameKey, roundsPlayed: 0, state: eng.create({ ...ctx, seats }) };
    this.phase = 'game';
    this.notice = null;
    this.events.push({ kind: 'sound', s: 'shuffle' });
    this.sys(`${eng.name} started`);
  }

  endGame(why) {
    if (!this.game) return;
    const eng = ENGINES[this.game.id];
    // a hand still in progress is voided: everyone gets back what they put in
    if (!this.nothingCommitted()) {
      for (const [pid, bal] of Object.entries(this.safeBal)) if (this.players[pid] && !this.players[pid].spectator) this.ledger.setSeat(pid, bal, 'Hand voided');
      this.sys('Unfinished round voided — chips restored to the start of that round');
    }
    this.game = null;
    this.phase = 'lobby';
    for (const p of Object.values(this.players)) if (p.pid !== this.hostPid) p.ready = false;
    if (why) this.sys(`${eng.name} ended. ${why}.`);
  }

  /** True when every balance equals the last settled snapshot (no chips on the table). */
  nothingCommitted() {
    return Object.entries(this.safeBal).every(([pid, b]) => !this.players[pid] || this.ledger.get(pid) === b);
  }

  gameAct(pid, m) {
    if (!this.game) throw new GameError('No game running');
    if (!this.isSeated(pid)) throw new GameError('Spectators cannot play');
    const aid = Number(m.aid) || 0;
    if (aid && aid <= (this.lastAid[pid] || 0)) return; // duplicate / replayed action
    if (aid) this.lastAid[pid] = aid;
    const eng = ENGINES[this.game.id];
    const before = this.game.state.summaryId;
    eng.act(this.game.state, pid, m.a || {}, this.ctx());
    this.afterChange(before);
  }

  tick() {
    if (!this.game) return false;
    const eng = ENGINES[this.game.id];
    const before = this.game.state.summaryId;
    const prevPhase = this.game.state.phase;
    let changed = false;
    try {
      changed = eng.tick(this.game.state, this.ctx());
    } catch (e) {
      console.warn('tick error', e);
    }
    if (changed) this.afterChange(before, prevPhase);
    // game rotation: switch once a round is settled and enough rounds were played
    if (this.settings.rotation && this.game && this.game.roundsPlayed >= this.settings.roundsPerGame &&
        ['betting', 'results', 'over'].includes(this.game.state.phase) && this.isRotationPoint()) {
      const list = this.settings.rotationGames;
      const nextId = list[(list.indexOf(this.game.id) + 1) % list.length];
      const prev = this.game.id;
      this.endGame(null);
      try {
        for (const p of Object.values(this.players)) p.ready = true;
        this.startGame(nextId);
        this.sys(`Rotation: ${ENGINES[prev].name} → ${ENGINES[nextId].name}`);
      } catch (e) {
        this.sys(`Rotation paused: ${e.message}`);
      }
      return true;
    }
    return changed;
  }

  isRotationPoint() {
    const st = this.game.state;
    return st.phase === 'over' || (st.phase === 'results' && st.deadline && Date.now() >= st.deadline - 300) ||
      (st.phase === 'betting' && this.nothingCommitted());
  }

  afterChange(beforeSummary) {
    const st = this.game?.state;
    if (!st) return;
    if (st.summaryId && st.summaryId !== beforeSummary && st.summary) {
      this.game.roundsPlayed++;
      this.safeBal = this.ledger.snapshot();
      const rec = { ...st.summary, at: Date.now(), names: Object.fromEntries(st.summary.entries.map((e) => [e.pid, this.players[e.pid]?.name || '?'])) };
      this.history.unshift(rec);
      this.history = this.history.slice(0, 30);
      this.events.push({ kind: 'round', rec });
    }
  }

  // ───────────── views ─────────────
  publicRoom() {
    return {
      code: this.code,
      gen: this.gen,
      hostPid: this.hostPid,
      settings: this.settings,
      phase: this.phase,
      gameId: this.game?.id || null,
      order: this.order,
      players: this.order.map((pid) => {
        const p = this.players[pid];
        return {
          pid, name: p.name, avatar: p.avatar, color: p.color, connected: p.connected,
          ready: p.ready, spectator: p.spectator, sidHash: p.sidHash,
          bal: this.ledger.get(pid),
        };
      }),
      safeBal: this.safeBal,
      pending: this.pending.map((x) => ({ sidHash: x.sidHash, name: x.profile.name, spectator: x.spectator })),
      chat: this.chat.slice(-60),
      history: this.history.slice(0, 12),
      notice: this.notice,
    };
  }

  viewFor(pid, publicRoom = this.publicRoom()) {
    const p = this.players[pid];
    let game = null;
    if (this.game) {
      const eng = ENGINES[this.game.id];
      try {
        game = eng.view(this.game.state, p && !p.spectator ? pid : null);
      } catch (e) {
        console.warn('view error', e);
      }
    }
    return { room: publicRoom, game, you: pid };
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}

function cleanProfile(p) {
  return {
    name: cleanText(p?.name, 16) || 'Player',
    avatar: Number.isInteger(p?.avatar) ? Math.max(0, Math.min(11, p.avatar)) : 0,
    color: /^#[0-9a-f]{6}$/i.test(p?.color || '') ? p.color : '#8c2a2f',
  };
}
