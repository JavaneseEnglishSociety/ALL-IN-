// room-lobby.jsx — the waiting room: seats around a table, settings, ready-up.
import React, { useState } from 'react';
import { Copy, Link2, Crown, LogOut, UserX, Eye, Check, X, RotateCcw, Play } from 'lucide-react';
import { Avatar, Emote } from './art.jsx';
import { Btn, Toggle, Seg, MoneyField, VirtualNote } from './ui.jsx';
import { Chat, ReactionBar } from './chat.jsx';
import { LIBRARY, gameMeta, ENGINES } from './games.js';
import { rp, rpShort } from './money.js';
import { seatLayout } from './table.jsx';
import { GameArt } from './screens.jsx';

export default function RoomLobby({ session, view, players, reacts }) {
  const { room, you } = view;
  const me = players[you];
  const isHost = room.hostPid === you;
  const s = room.settings;
  const send = session.send;
  const [copied, setCopied] = useState(null);
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(what);
    setTimeout(() => setCopied(null), 1600);
  };
  const seated = room.players.filter((p) => !p.spectator);
  const spectators = room.players.filter((p) => p.spectator);
  const layout = seatLayout(seated.map((p) => p.pid), you, { rx: 40, ry: 34, cy: 50 });
  const set = (k) => (v) => send({ type: 'settings', settings: { [k]: v } });
  const eng = ENGINES[s.game];
  const notReady = seated.filter((p) => !p.ready && p.pid !== room.hostPid);
  const tooFew = seated.filter((p) => p.connected).length < eng.minPlayers;
  const g = s.game;

  return (
    <div className="room-lobby">
      <header className="rl-head">
        <div>
          <small>Room</small>
          <h2>{s.roomName || 'Private table'}</h2>
          <VirtualNote compact />
        </div>
        <div className="code-ticket">
          <small>Room code</small>
          <b>{room.code}</b>
          <div>
            <button onClick={() => copy('code', room.code)}>
              <Copy size={14} /> {copied === 'code' ? 'Copied' : 'Copy code'}
            </button>
            <button onClick={() => copy('link', link)}>
              <Link2 size={14} /> {copied === 'link' ? 'Copied' : 'Copy invite link'}
            </button>
          </div>
        </div>
      </header>

      {room.notice && <div className="notice">{room.notice}</div>}

      <div className="rl-body">
        <section className="rl-table">
          <div className="lobby-table">
            <div className="lt-felt">
              <div className="lt-center">
                <GameArt id={g} />
                <b>{gameMeta(g)?.title}</b>
                <small>
                  {seated.length}/{s.maxPlayers} seats · {gameMeta(g)?.players} players
                </small>
              </div>
            </div>
            {seated.map((p) => {
              const pos = layout[p.pid];
              return (
                <div key={p.pid} className={`lt-seat ${p.ready || p.pid === room.hostPid ? 'ready' : ''} ${!p.connected ? 'off' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                  <Avatar avatar={p.avatar} color={p.color} name={p.name} size={58} />
                  {p.pid === room.hostPid && (
                    <span className="crown" title="Host">
                      <Crown size={14} />
                    </span>
                  )}
                  <b>
                    {p.name}
                    {p.pid === you ? ' (you)' : ''}
                  </b>
                  <small>{rpShort(p.bal)}</small>
                  <span className="lt-status">{!p.connected ? 'reconnecting…' : p.pid === room.hostPid ? 'host' : p.ready ? 'ready' : 'not ready'}</span>
                  {isHost && p.pid !== you && (
                    <button className="kick" onClick={() => confirm(`Remove ${p.name} from the room?`) && send({ type: 'kick', target: p.pid })} title="Remove player">
                      <UserX size={14} />
                    </button>
                  )}
                  {reacts.filter((r) => r.pid === p.pid).map((r) => (
                    <span key={r.id} className="react-bubble inline">
                      <Emote r={r.r} size={36} />
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
          {spectators.length > 0 && (
            <div className="spectators">
              <Eye size={14} /> Watching: {spectators.map((p) => p.name).join(', ')}
            </div>
          )}
          {isHost && room.pending.length > 0 && (
            <div className="pending">
              {room.pending.map((p) => (
                <div key={p.sidHash} className="pending-row">
                  <span>
                    <b>{p.name}</b> wants to {p.spectator ? 'watch' : 'join'}
                  </span>
                  <Btn kind="felt" size="sm" onClick={() => send({ type: 'approve', sidHash: p.sidHash })}>
                    <Check size={14} /> Let in
                  </Btn>
                  <Btn kind="dark" size="sm" onClick={() => send({ type: 'deny', sidHash: p.sidHash })}>
                    <X size={14} /> Decline
                  </Btn>
                </div>
              ))}
            </div>
          )}
          <div className="rl-actions">
            {!isHost && !me?.spectator && (
              <Btn kind={me?.ready ? 'felt' : 'gold'} size="lg" onClick={() => send({ type: 'ready', on: !me?.ready })}>
                {me?.ready ? (
                  <>
                    <Check size={16} /> Ready
                  </>
                ) : (
                  "I'm ready"
                )}
              </Btn>
            )}
            {isHost && (
              <Btn kind="gold" size="lg" disabled={tooFew || notReady.length > 0} onClick={() => send({ type: 'start', game: g })}>
                <Play size={16} /> Start {gameMeta(g)?.title}
              </Btn>
            )}
            {isHost && (tooFew || notReady.length > 0) && (
              <span className="fine">
                {tooFew ? `${eng.name} needs ${eng.minPlayers}+ connected players` : `Waiting for ${notReady.map((p) => p.name).join(', ')}`}
              </span>
            )}
            {!isHost && <Btn kind="ghost" onClick={() => send({ type: 'spectate', on: !me?.spectator })}>{me?.spectator ? 'Take a seat' : 'Just watch'}</Btn>}
            <ReactionBar send={send} />
          </div>
          {room.history.length > 0 && (
            <div className="rl-history">
              <h4>Earlier tonight</h4>
              {room.history.slice(0, 5).map((h, i) => {
                const best = [...h.entries].sort((a, b) => b.net - a.net)[0];
                return (
                  <p key={i}>
                    {gameMeta(h.game)?.title}: <b>{h.names?.[best.pid]}</b> {best.net >= 0 ? '+' : ''}
                    {rpShort(best.net)}
                  </p>
                );
              })}
            </div>
          )}
        </section>

        <aside className="rl-side">
          <div className="panel">
            <h4>Game</h4>
            <div className="game-pick compact">
              {LIBRARY.map((x) => (
                <button key={x.id} className={g === x.id ? 'on' : ''} disabled={!isHost} onClick={() => set('game')(x.id)} style={{ '--acc': x.accent }}>
                  <b>{x.title}</b>
                  <small>{x.players}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="panel settings-mini">
            <h4>Table rules {isHost ? '' : <small>(set by host)</small>}</h4>
            <div className="form-cols">
              <MoneyField label="Starting chips" value={s.startingChips} onChange={set('startingChips')} disabled={!isHost} />
              {g === 'poker' && <MoneyField label="Small blind" value={s.smallBlind} onChange={set('smallBlind')} disabled={!isHost} />}
              {g === 'poker' && <MoneyField label="Big blind" value={s.bigBlind} onChange={set('bigBlind')} disabled={!isHost} />}
              {['allin', 'uno', 'dice', 'cheat'].includes(g) && <MoneyField label="Ante" value={s.ante} onChange={set('ante')} disabled={!isHost} hint={s.ante ? rp(s.ante) : 'No ante'} />}
              {['blackjack', 'roulette', 'baccarat', 'hilo'].includes(g) && <MoneyField label="Min bet" value={s.minBet} onChange={set('minBet')} disabled={!isHost} />}
              {['blackjack', 'roulette', 'baccarat', 'hilo'].includes(g) && <MoneyField label="Max bet" value={s.maxBet} onChange={set('maxBet')} disabled={!isHost} />}
            </div>
            <label className="field">
              <span className="field-label">Turn timer</span>
              <Seg value={s.turnSeconds} disabled={!isHost} onChange={set('turnSeconds')} options={[15, 30, 45, 60].map((n) => ({ value: n, label: `${n}s` }))} />
            </label>
            <label className="field">
              <span className="field-label">Seats</span>
              <Seg value={s.maxPlayers} disabled={!isHost} onChange={set('maxPlayers')} options={[2, 4, 6, 8].map((n) => ({ value: n, label: String(n) }))} />
            </label>
            <label className="field">
              <span className="field-label">Joining</span>
              <Seg value={s.privacy} disabled={!isHost} onChange={set('privacy')} options={[{ value: 'open', label: 'Anyone with code' }, { value: 'approve', label: 'Host approves' }]} />
            </label>
            <Toggle label="Spectators" on={s.spectators} disabled={!isHost} onChange={set('spectators')} />
            {g === 'blackjack' && <Toggle label="Insurance" on={s.insurance} disabled={!isHost} onChange={set('insurance')} />}
            {g === 'dice' && <Toggle label="Ones are wild" on={s.onesWild} disabled={!isHost} onChange={set('onesWild')} />}
            {g === 'uno' && (
              <label className="field">
                <span className="field-label">Match to</span>
                <Seg value={s.unoTarget} disabled={!isHost} onChange={set('unoTarget')} options={[200, 300, 500].map((n) => ({ value: n, label: `${n} pts` }))} />
              </label>
            )}
            <Toggle label="Game rotation" on={s.rotation} disabled={!isHost} onChange={set('rotation')} />
            {s.rotation && (
              <div className="rotation">
                <div className="rot-games">
                  {LIBRARY.map((x) => (
                    <label key={x.id} className={s.rotationGames.includes(x.id) ? 'on' : ''}>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={s.rotationGames.includes(x.id)}
                        onChange={(e) => set('rotationGames')(e.target.checked ? [...s.rotationGames, x.id] : s.rotationGames.filter((y) => y !== x.id))}
                      />
                      {x.title}
                    </label>
                  ))}
                </div>
                <label className="field">
                  <span className="field-label">Rounds per game</span>
                  <Seg value={s.roundsPerGame} disabled={!isHost} onChange={set('roundsPerGame')} options={[3, 5, 10].map((n) => ({ value: n, label: String(n) }))} />
                </label>
              </div>
            )}
            {isHost && (
              <Btn kind="ghost" size="sm" onClick={() => confirm('Reset every seated player to the starting chips?') && send({ type: 'resetChips' })}>
                <RotateCcw size={14} /> Reset everyone to starting chips
              </Btn>
            )}
          </div>
          <div className="panel chat-panel">
            <h4>Table talk</h4>
            <Chat chat={room.chat} players={players} me={you} send={send} />
          </div>
          <Btn kind="ghost" onClick={() => (isHost ? confirm('Close the room for everyone?') : true) && session.leave()}>
            <LogOut size={15} /> {isHost ? 'Close room' : 'Leave room'}
          </Btn>
        </aside>
      </div>
    </div>
  );
}
