// session.js — React hook that owns the current room connection (host or client),
// host migration, reconnection with a saved session id, and event fan-out.
import { useCallback, useEffect, useRef, useState } from 'react';
import { HostManager, ClientManager, makeCode, sha256, successorOf, rebuildRoom } from './net.js';
import { RoomManager, DEFAULT_SETTINGS } from './room.js';
import { getProfile, recordRound, save, load } from './store.js';
import { play } from './sound.js';

const hostKey = (code) => `allin.host.${code}`;

export function useSession() {
  const [view, setView] = useState(null);
  const [status, setStatus] = useState('idle');
  const [ended, setEnded] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [reacts, setReacts] = useState([]);
  const mgr = useRef(null);
  const role = useRef(null);
  const viewRef = useRef(null);
  const migratedFrom = useRef(null);

  const toast = useCallback((text, tone = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const onEvents = useCallback((list) => {
    const me = viewRef.current?.you;
    for (const ev of list) {
      if (ev.kind === 'react') {
        const id = Math.random();
        setReacts((r) => [...r.slice(-8), { id, pid: ev.pid, r: ev.r }]);
        setTimeout(() => setReacts((r) => r.filter((x) => x.id !== id)), 2600);
      } else if (ev.kind === 'round') {
        const mine = ev.rec.entries.find((e) => e.pid === me);
        if (mine) {
          const others = ev.rec.entries.filter((e) => e.pid !== me).map((e) => ev.rec.names?.[e.pid]);
          recordRound(ev.rec, me, others);
          play(mine.won ? 'win' : mine.net < 0 ? 'lose' : 'chips');
        }
      } else if (ev.kind === 'chat' && !ev.msg.sys && ev.msg.pid !== me) play('chat');
      else if (ev.kind === 'sound') play(ev.s);
    }
  }, []);

  const wire = useCallback(
    (m, r) => {
      role.current = r;
      mgr.current = m;
      m.on('state', (v) => {
        viewRef.current = v;
        setView(v);
      });
      m.on('events', onEvents);
      m.on('error', (msg) => toast(msg, 'error'));
      m.on('status', setStatus);
      m.on('ended', (why) => {
        setEnded(why);
        setStatus('ended');
        save({ lastRoom: null });
      });
      m.on('hostLost', () => migrate());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onEvents, toast]
  );

  const startHost = useCallback(
    async (room) => {
      const m = new HostManager(room, { persistKey: hostKey(room.code) });
      wire(m, 'host');
      setStatus('connecting');
      await m.start();
      setStatus('connected');
      save({ lastRoom: { code: room.code, gen: room.gen, host: true } });
      history.replaceState(null, '', `?room=${room.code}`);
    },
    [wire]
  );

  const createRoom = useCallback(
    async (settings) => {
      const prof = getProfile();
      const code = makeCode();
      const room = new RoomManager({
        code,
        hostProfile: prof,
        hostSidHash: await sha256(prof.sid),
        settings: { ...DEFAULT_SETTINGS, ...settings },
      });
      setEnded(null);
      try {
        await startHost(room);
      } catch (e) {
        setStatus('idle');
        toast(netMessage(e), 'error');
      }
    },
    [startHost, toast]
  );

  const joinRoom = useCallback(
    async (code, { spectator = false, gen = 0 } = {}) => {
      const prof = getProfile();
      const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (c.length < 4) return toast('Enter a room code', 'error');
      setEnded(null);
      setStatus('connecting');
      const m = new ClientManager({ code: c, gen, sid: prof.sid, profile: prof, spectator });
      wire(m, 'client');
      try {
        await m.start();
        save({ lastRoom: { code: c, gen, host: false } });
        history.replaceState(null, '', `?room=${c}`);
      } catch (e) {
        setStatus('idle');
        toast(netMessage(e), 'error');
      }
    },
    [wire, toast]
  );

  // ── host migration (see net.js for why the unfinished round is voided)
  const migrate = useCallback(async () => {
    const v = viewRef.current;
    if (!v?.room) return;
    const room = v.room;
    if (migratedFrom.current === room.gen) {
      setEnded('The room closed after the host left.');
      setStatus('ended');
      return;
    }
    migratedFrom.current = room.gen;
    const next = successorOf(room);
    setStatus('migrating');
    try {
      mgr.current?.close?.();
    } catch {}
    if (next && next === v.you) {
      const r = rebuildRoom(room, v.you);
      try {
        await startHost(r);
        toast('The host left — you are now hosting this room', 'info');
      } catch (e) {
        setEnded('Could not take over the room: ' + netMessage(e));
        setStatus('ended');
      }
    } else if (next) {
      const prof = getProfile();
      const m = new ClientManager({ code: room.code, gen: room.gen + 1, sid: prof.sid, profile: prof, giveUpMs: 30000, patient: true });
      wire(m, 'client');
      try {
        await m.start();
      } catch (e) {
        setEnded(netMessage(e));
        setStatus('ended');
      }
    } else {
      setEnded('The host left and nobody was left to take over.');
      setStatus('ended');
    }
  }, [startHost, wire, toast]);

  const leave = useCallback(() => {
    if (role.current === 'host') mgr.current?.stop(true);
    else if (mgr.current) {
      const m = mgr.current;
      try {
        m.send({ type: 'leave' });
      } catch {}
      setTimeout(() => m.close(), 250);
    }
    mgr.current = null;
    role.current = null;
    viewRef.current = null;
    setView(null);
    setStatus('idle');
    setEnded(null);
    save({ lastRoom: null });
    history.replaceState(null, '', location.pathname);
  }, []);

  const send = useCallback((m) => {
    if (!mgr.current) return;
    if (role.current === 'host') mgr.current.local(m.type === 'act' ? { ...m, aid: 0 } : m);
    else mgr.current.send(m);
  }, []);

  // ── resume after a reload: host resumes the saved room, players rejoin by code
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('room');
    if (!code) return;
    const last = load().lastRoom;
    (async () => {
      const raw = localStorage.getItem(hostKey(code));
      if (raw && last?.host && last.code === code) {
        try {
          const saved = JSON.parse(raw);
          const mySid = await sha256(getProfile().sid);
          const r = saved.room;
          if (Date.now() - saved.at < 15 * 60 * 1000 && r.players[r.hostPid]?.sidHash === mySid) {
            for (const p of Object.values(r.players)) p.connected = p.pid === r.hostPid;
            const room = new RoomManager({ restore: r });
            room.sys('Host reconnected');
            await startHost(room);
            return;
          }
        } catch (e) {
          console.warn('resume failed', e);
        }
      }
      if (getProfile().name) joinRoom(code, { gen: last?.code === code ? last.gen || 0 : 0 });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { view, status, ended, toasts, reacts, createRoom, joinRoom, leave, send, toast, isHost: () => role.current === 'host' };
}

function netMessage(e) {
  const t = e?.type;
  if (t === 'peer-unavailable') return 'No room with that code is open right now';
  if (t === 'network' || t === 'server-error' || t === 'socket-error') return 'Could not reach the PeerJS broker — check your connection';
  if (t === 'browser-incompatible') return 'This browser does not support WebRTC';
  if (t === 'unavailable-id') return 'That room code is busy — try again';
  return e?.message || 'Connection failed';
}
