// net.js — PeerJS networking: PeerConnectionManager, HostManager, ClientManager,
// EventManager.
//
// ARCHITECTURE: host-authoritative. The room creator's browser runs the
// RoomManager (room.js) and every game engine. Other players connect to the
// host over WebRTC data channels brokered by the public PeerJS server and only
// send *requests* ("raise to X", "play card 17"). The host validates them and
// sends each player a personalised snapshot that contains only what that
// player is allowed to see.
//
// SECURITY NOTE: this protects against a cheating *player*, not a cheating
// *host*. The host's browser holds the deck, every hidden card and the chip
// ledger, and a determined host could modify their own copy of the code.
// There is no trusted central server — ALL IN is meant for casual private
// rooms between friends. Chips are virtual and worthless by design.

import Peer from 'peerjs';
import { RoomManager } from './room.js';
import { GameError } from './economy.js';

const PREFIX = 'allin-v1-';
export const hostPeerId = (code, gen = 0) => `${PREFIX}${code}${gen ? '-g' + gen : ''}`;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(len = 5) {
  const b = new Uint32Array(len);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}

export async function sha256(text) {
  if (crypto.subtle) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
  }
  // fallback for insecure contexts (plain http on a LAN): FNV-1a, still never sends the sid itself
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return 'f' + h.toString(16) + text.length;
}

export class EventManager {
  constructor() {
    this._h = {};
  }
  on(ev, fn) {
    (this._h[ev] ||= new Set()).add(fn);
    return () => this._h[ev].delete(fn);
  }
  emit(ev, ...args) {
    this._h[ev]?.forEach((fn) => {
      try {
        fn(...args);
      } catch (e) {
        console.error(e);
      }
    });
  }
}

/**
 * Broker options. Default: the free public PeerJS cloud broker. For LAN play or
 * a self-hosted `peerjs` server, open the site once with ?peer=host:port[/path]
 * (or ?peer=default to go back). The broker only introduces browsers to each
 * other — game traffic flows directly between players.
 */
export function brokerOptions() {
  let spec = null;
  try {
    const q = new URLSearchParams(location.search).get('peer');
    if (q) localStorage.setItem('allin.peer', q === 'default' ? '' : q);
    spec = localStorage.getItem('allin.peer') || null;
  } catch {}
  const base = { debug: 0 };
  if (!spec) return base;
  const m = spec.match(/^([^:/]+)(?::(\d+))?(\/.*)?$/);
  if (!m) return base;
  const port = +(m[2] || 443);
  return { ...base, host: m[1], port, path: m[3] || '/', secure: port === 443 };
}

export const PeerConnectionManager = {
  /** Open a Peer with a fixed id; retries while the broker still holds a stale id. */
  open(id, { retries = 8, delay = 2500 } = {}) {
    return new Promise((resolve, reject) => {
      let attempt = 0;
      const tryOpen = () => {
        const opts = brokerOptions();
        const peer = id ? new Peer(id, opts) : new Peer(opts);
        let settled = false;
        peer.on('open', () => {
          settled = true;
          resolve(peer);
        });
        peer.on('error', (err) => {
          if (settled) return;
          peer.destroy();
          if (err.type === 'unavailable-id' && attempt++ < retries) setTimeout(tryOpen, delay);
          else reject(err);
        });
      };
      tryOpen();
    });
  },
};

function validMsg(msg) {
  return msg && typeof msg === 'object' && typeof msg.t === 'string' && JSON.stringify(msg).length < 20000;
}

// ───────────────────────────── HOST ─────────────────────────────
export class HostManager extends EventManager {
  constructor(room, { persistKey } = {}) {
    super();
    this.room = room;
    this.conns = {}; // pid -> conn
    this.pendingConns = {}; // sidHash -> conn
    this.seen = {}; // pid -> last ping time
    this.bucket = new Map();
    this.seq = 0;
    this.persistKey = persistKey;
  }

  async start() {
    this.peer = await PeerConnectionManager.open(hostPeerId(this.room.code, this.room.gen));
    this.peer.on('connection', (conn) => this.accept(conn));
    this.peer.on('disconnected', () => {
      // lost the broker (not the players) — reconnect so new players can still join
      if (!this.peer.destroyed) setTimeout(() => !this.peer.destroyed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (e) => this.emit('netError', e));
    this.timer = setInterval(() => this.loop(), 250);
    this.broadcast();
  }

  accept(conn) {
    let pid = null;
    let sidHash = null;
    conn.on('data', async (msg) => {
      if (!validMsg(msg) || !this.allow(conn)) return;
      try {
        if (msg.t === 'hello') {
          if (typeof msg.sid !== 'string' || msg.sid.length < 8) return conn.close();
          sidHash = await sha256(msg.sid);
          const r = this.room.requestJoin(sidHash, msg.profile, !!msg.spectator);
          if (r.error) {
            conn.send({ t: 'denied', msg: r.error });
            setTimeout(() => conn.close(), 400);
            return;
          }
          if (r.pending) {
            this.pendingConns[sidHash] = conn;
            conn.send({ t: 'pending' });
            this.broadcast();
            return;
          }
          pid = r.pid;
          this.bind(pid, conn);
          return;
        }
        if (msg.t === 'ping') {
          if (pid) this.seen[pid] = Date.now();
          conn.send({ t: 'pong' });
          return;
        }
        if (msg.t === 'msg') {
          if (!pid) {
            // pending players get bound once approved
            const ap = Object.values(this.room.players).find((p) => p.sidHash === sidHash);
            if (!ap) return;
            pid = ap.pid;
          }
          if (!this.room.players[pid]) return conn.send({ t: 'kicked' });
          this.room.handle(pid, msg.m || {});
          this.broadcast();
        }
      } catch (e) {
        if (e instanceof GameError) conn.send({ t: 'err', msg: e.message, aid: msg?.m?.aid });
        else {
          console.error(e);
          conn.send({ t: 'err', msg: 'Something went wrong on the host' });
        }
      }
    });
    conn.on('close', () => {
      if (pid && this.conns[pid] === conn) {
        delete this.conns[pid];
        this.room.setConnected(pid, false);
        this.broadcast();
      }
      if (sidHash && this.pendingConns[sidHash] === conn) delete this.pendingConns[sidHash];
    });
  }

  bind(pid, conn) {
    const old = this.conns[pid];
    if (old && old !== conn) old.close();
    this.conns[pid] = conn;
    this.seen[pid] = Date.now();
    this.room.setConnected(pid, true);
    conn.send({ t: 'welcome', pid, code: this.room.code, gen: this.room.gen });
    this.broadcast();
  }

  allow(conn) {
    const now = Date.now();
    const b = this.bucket.get(conn) || { t: now, n: 0 };
    if (now - b.t > 1000) (b.t = now), (b.n = 0);
    b.n++;
    this.bucket.set(conn, b);
    return b.n <= 30;
  }

  /** Requests from the host's own UI go straight into the room. */
  local(m) {
    try {
      this.room.handle(this.room.hostPid, m);
      this.broadcast();
    } catch (e) {
      this.emit('error', e instanceof GameError ? e.message : 'Something went wrong');
      if (!(e instanceof GameError)) console.error(e);
      this.broadcast();
    }
  }

  loop() {
    const now = Date.now();
    let changed = false;
    // heartbeat timeout → mark disconnected (WebRTC close events are not always delivered)
    for (const [pid, conn] of Object.entries(this.conns)) {
      if (now - (this.seen[pid] || now) > 12000) {
        delete this.conns[pid];
        conn.close();
        this.room.setConnected(pid, false);
        changed = true;
      }
    }
    if (this.room.tick()) changed = true;
    if (changed) this.broadcast();
  }

  broadcast() {
    const pub = this.room.publicRoom();
    const seq = ++this.seq;
    for (const [pid, conn] of Object.entries(this.conns)) {
      if (!this.room.players[pid]) continue;
      if (conn.open) conn.send({ t: 'state', seq, ...this.room.viewFor(pid, pub) });
    }
    const events = this.room.drainEvents();
    const toBind = [];
    for (const ev of events) {
      if (ev.kind === 'kicked') {
        const c = this.conns[ev.pid];
        if (c) {
          c.send({ t: 'kicked' });
          delete this.conns[ev.pid];
          setTimeout(() => c.close(), 400);
        }
      } else if (ev.kind === 'approved') {
        const c = this.pendingConns[ev.sidHash];
        if (c) {
          delete this.pendingConns[ev.sidHash];
          toBind.push([ev.pid, c]);
        }
      } else if (ev.kind === 'denied') {
        const c = this.pendingConns[ev.sidHash];
        if (c) {
          c.send({ t: 'denied', msg: 'The host declined your request' });
          delete this.pendingConns[ev.sidHash];
          setTimeout(() => c.close(), 400);
        }
      }
    }
    const shared = events.filter((e) => ['chat', 'react', 'round', 'sound'].includes(e.kind));
    if (shared.length) for (const conn of Object.values(this.conns)) if (conn.open) conn.send({ t: 'events', list: shared });
    this.emit('state', { seq, ...this.room.viewFor(this.room.hostPid, pub) });
    if (shared.length) this.emit('events', shared);
    this.persist();
    for (const [pid, c] of toBind) this.bind(pid, c);
  }

  persist() {
    if (!this.persistKey) return;
    clearTimeout(this._pt);
    this._pt = setTimeout(() => {
      try {
        localStorage.setItem(this.persistKey, JSON.stringify({ at: Date.now(), room: this.room.toJSON() }));
      } catch {}
    }, 300);
  }

  stop(destroyRoom = true) {
    clearInterval(this.timer);
    for (const c of Object.values(this.conns)) {
      try {
        c.send({ t: 'closed' });
      } catch {}
    }
    setTimeout(() => this.peer?.destroy(), 300);
    if (destroyRoom && this.persistKey) localStorage.removeItem(this.persistKey);
  }
}

// ───────────────────────────── CLIENT ─────────────────────────────
export class ClientManager extends EventManager {
  constructor({ code, gen = 0, sid, profile, spectator, giveUpMs = 20000, patient = false }) {
    super();
    Object.assign(this, { code, gen, sid, profile, spectator, giveUpMs, patient });
    this.lastSeq = 0;
    this.aid = Date.now() * 100;
    this.closed = false;
    this.everConnected = false;
  }

  async start() {
    this.peer = await PeerConnectionManager.open(null);
    this.peer.on('error', (e) => {
      if (e.type === 'peer-unavailable' && !this.everConnected && !this.patient) {
        this.close();
        this.emit('ended', 'No room with that code is open right now');
      }
    });
    this.peer.on('disconnected', () => !this.closed && !this.peer.destroyed && setTimeout(() => this.peer.reconnect(), 1000));
    this.connect();
  }

  connect() {
    if (this.closed) return;
    this.emit('status', this.everConnected ? 'reconnecting' : 'connecting');
    const conn = this.peer.connect(hostPeerId(this.code, this.gen), { reliable: true, serialization: 'json' });
    this.conn = conn;
    const openTimer = setTimeout(() => {
      if (!conn.open) {
        conn.close();
        this.retry();
      }
    }, 7000);
    conn.on('open', () => {
      clearTimeout(openTimer);
      this.lostAt = null;
      conn.send({ t: 'hello', sid: this.sid, profile: this.profile, spectator: this.spectator });
      this.lastPong = Date.now();
      clearInterval(this.hb);
      this.hb = setInterval(() => {
        if (!conn.open) return;
        conn.send({ t: 'ping' });
        if (Date.now() - this.lastPong > 9000) {
          conn.close();
          this.retry();
        }
      }, 3000);
    });
    conn.on('data', (msg) => this.onData(msg));
    conn.on('close', () => {
      clearInterval(this.hb);
      if (this.conn === conn) this.retry();
    });
    conn.on('error', () => {});
  }

  retry() {
    if (this.closed || this.retrying) return;
    this.retrying = true;
    this.lostAt ||= Date.now();
    clearInterval(this.hb);
    if (Date.now() - this.lostAt > this.giveUpMs) {
      this.retrying = false;
      if (!this.everConnected && !this.patient) {
        this.close();
        this.emit('ended', 'Could not reach that room');
        return;
      }
      this.emit('status', 'lost');
      this.emit('hostLost');
      return;
    }
    this.emit('status', this.everConnected ? 'reconnecting' : 'connecting');
    setTimeout(() => {
      this.retrying = false;
      this.connect();
    }, 2000);
  }

  onData(msg) {
    if (!validMsg(msg)) return;
    switch (msg.t) {
      case 'pong':
        this.lastPong = Date.now();
        return;
      case 'welcome':
        this.everConnected = true;
        this.lastSeq = 0;
        this.lastPong = Date.now();
        this.emit('status', 'connected');
        this.emit('welcome', msg);
        return;
      case 'state':
        this.lastPong = Date.now();
        if (msg.seq <= this.lastSeq) return; // stale / out-of-order snapshot
        this.lastSeq = msg.seq;
        this.emit('state', msg);
        return;
      case 'events':
        if (Array.isArray(msg.list)) this.emit('events', msg.list);
        return;
      case 'err':
        this.emit('error', String(msg.msg || 'Rejected'));
        return;
      case 'pending':
        this.emit('status', 'pending');
        return;
      case 'denied':
        this.close();
        this.emit('ended', String(msg.msg || 'Could not join'));
        return;
      case 'kicked':
        this.close();
        this.emit('ended', 'You were removed from the room');
        return;
      case 'closed':
        this.close();
        this.emit('ended', 'The host closed the room');
        return;
    }
  }

  send(m) {
    if (!this.conn?.open) return this.emit('error', 'Not connected — retrying');
    if (m.type === 'act') m = { ...m, aid: ++this.aid };
    this.conn.send({ t: 'msg', m });
  }

  close() {
    this.closed = true;
    clearInterval(this.hb);
    try {
      this.conn?.close();
    } catch {}
    setTimeout(() => this.peer?.destroy(), 300);
  }
}

// ───────────────────────────── HOST MIGRATION ─────────────────────────────
/**
 * When the host vanishes, the first remaining player in join order rebuilds the
 * room from the last PUBLIC snapshot. Hidden information (deck, hole cards,
 * dice) only ever lived on the old host, so an unfinished round cannot be
 * resumed honestly: it is voided and balances return to the last settled
 * snapshot (`safeBal`) that every player already received.
 */
export function successorOf(room) {
  return room.order.find((pid) => pid !== room.hostPid && room.players.find((p) => p.pid === pid && p.connected)) || null;
}

export function rebuildRoom(room, myPid) {
  const players = {};
  for (const p of room.players) {
    if (p.pid === room.hostPid) continue;
    players[p.pid] = {
      pid: p.pid, sidHash: p.sidHash, name: p.name, avatar: p.avatar, color: p.color,
      connected: p.pid === myPid, ready: p.pid === myPid, spectator: p.spectator, joinedAt: 0,
    };
  }
  const bal = {};
  for (const pid of Object.keys(players)) bal[pid] = room.safeBal?.[pid] ?? 0;
  const restore = {
    code: room.code,
    gen: room.gen + 1,
    settings: room.settings,
    players,
    order: room.order.filter((x) => players[x]),
    nextPid: Math.max(0, ...room.order.map((x) => +x.slice(1))) + 1,
    chat: room.chat.slice(-40),
    pending: [],
    banned: [],
    phase: 'lobby',
    game: null,
    gameCount: 0,
    history: room.history || [],
    notice: 'The host left. This room moved to a new host; any unfinished round was voided and chips were restored to the last settled balance.',
    ledger: { bal, log: [], keys: [], seq: 0 },
    lastAid: {},
    hostPid: myPid,
    safeBal: bal,
  };
  const r = new RoomManager({ restore });
  r.sys('Host migrated — unfinished round voided');
  return r;
}
