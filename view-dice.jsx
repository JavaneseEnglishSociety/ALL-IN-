// view-dice.jsx — Liar's Dice: leather cups, hidden dice, bid ladder.
import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Die, Avatar } from './art.jsx';
import { Reactions, RoundBanner, seatLayout } from './table.jsx';
import { Btn, TimerRing } from './ui.jsx';
import { rp } from './money.js';
import { play } from './sound.js';
import { usePrev } from './view-poker.jsx';

export default function DiceView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const pids = g.players.map((p) => p.pid);
  const layout = useMemo(() => seatLayout(pids, me, { rx: 40, ry: 36, cy: 47 }), [pids.join(), me]);
  const myTurn = g.turn === me;
  const minFace = g.wild ? 2 : 1;
  const [q, setQ] = useState(1);
  const [f, setF] = useState(minFace);
  const [rolling, setRolling] = useState(false);
  const prevRound = usePrev(g.round);
  const total = (view.room.settings.turnSeconds || 30) * 1000;

  useEffect(() => {
    if (prevRound !== undefined && g.round !== prevRound && g.phase === 'bidding') {
      setRolling(true);
      play('dice');
      const t = setTimeout(() => setRolling(false), 900);
      return () => clearTimeout(t);
    }
  }, [g.round, g.phase]);
  useEffect(() => {
    if (myTurn) {
      play('turn');
      if (g.bid) {
        if (g.bid.f < 6) (setQ(g.bid.q), setF(g.bid.f + 1));
        else (setQ(g.bid.q + 1), setF(minFace));
      } else (setQ(1), setF(minFace));
    }
  }, [myTurn, g.bid?.q, g.bid?.f]);
  useEffect(() => {
    if (g.phase === 'reveal') play('flip');
  }, [g.phase]);

  const valid = !g.bid || q > g.bid.q || (q === g.bid.q && f > g.bid.f);
  const rv = g.reveal;
  const counts = (d) => rv && (d === rv.f || (g.wild && d === 1));

  return (
    <div className="game-area dice-game">
      <div className="table-wrap">
        <div className="table felt-dice">
          <div className="bid-board">
            {g.bid ? (
              <>
                <small>{players[g.bid.pid]?.name} bids</small>
                <div className="bid-big">
                  <b>{g.bid.q}</b>
                  <span>×</span>
                  <Die v={g.bid.f} size={54} />
                </div>
              </>
            ) : (
              <small>{g.phase === 'bidding' ? `${players[g.turn]?.name} opens the bidding` : ''}</small>
            )}
            <p className="dice-meta">
              {g.total} dice in play{g.wild ? ' · ones are wild' : ''} · pot {rp(g.pot)}
            </p>
            {rv && (
              <div className={`reveal-line ${rv.count >= rv.q ? 'true' : 'false'}`}>
                {players[rv.caller]?.name} called liar. There {rv.count === 1 ? 'is' : 'are'} <b>{rv.count}</b> × {rv.f}
                {g.wild ? ' (with ones)' : ''}. <b>{players[rv.loser]?.name}</b> loses a die{rv.eliminated ? ' and is out' : ''}.
              </div>
            )}
          </div>
          {g.players.map((p) => {
            const pl = players[p.pid];
            const pos = layout[p.pid];
            if (!pl) return null;
            const isMe = p.pid === me;
            return (
              <div key={p.pid} className={`dice-seat ${g.turn === p.pid ? 'active' : ''} ${p.out ? 'out' : ''} ${isMe ? 'me' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                {!isMe && (
                  <div className="cup-row">
                    {p.dice
                      ? p.dice.map((d, i) => <Die key={i} v={d} size={26} hl={counts(d)} />)
                      : Array.from({ length: p.count }, (_, i) => <Die key={i} hidden size={22} rolling={rolling} />)}
                  </div>
                )}
                <TimerRing deadline={g.turn === p.pid ? g.deadline : null} total={total} size={50}>
                  <Avatar avatar={pl.avatar} color={pl.color} name={pl.name} size={42} />
                </TimerRing>
                <div className="dice-plate">
                  <b>{pl.name}</b>
                  <small>{p.out ? 'Out' : `${p.count} dice`}</small>
                </div>
              </div>
            );
          })}
          <Reactions reacts={reacts} layout={layout} players={players} />
        </div>
        <div className="side-feed">
          {g.history.map((h, i) => (
            <p key={i}>
              {players[h.pid]?.name}: {h.q} × {h.f}
            </p>
          ))}
        </div>
      </div>

      <div className="hud">
        <div className="my-dice">
          {g.you?.dice?.map((d, i) => (
            <Die key={`${g.round}-${i}`} v={d} size={58} rolling={rolling} hl={counts(d)} style={{ animationDelay: `${i * 60}ms` }} />
          ))}
          {!g.you?.dice?.length && <p className="hud-note">{g.players.find((p) => p.pid === me)?.out ? 'You are out — enjoy the show' : 'Watching'}</p>}
        </div>
        {myTurn && g.phase === 'bidding' && (
          <div className="actions">
            <div className="act-row bid-row">
              <div className="stepper">
                <button onClick={() => setQ(Math.max(1, q - 1))} aria-label="Fewer">
                  <Minus size={16} />
                </button>
                <b>{q}</b>
                <button onClick={() => setQ(Math.min(g.total, q + 1))} aria-label="More">
                  <Plus size={16} />
                </button>
              </div>
              <span className="times">×</span>
              <div className="face-pick">
                {[1, 2, 3, 4, 5, 6].map((v) => (
                  <button key={v} disabled={v < minFace} className={f === v ? 'on' : ''} onClick={() => setF(v)} aria-label={`Face ${v}`}>
                    <Die v={v} size={36} />
                  </button>
                ))}
              </div>
              <Btn kind="gold" size="lg" disabled={!valid} onClick={() => act({ type: 'bid', q, f })}>
                Bid {q} × {f}
              </Btn>
              {g.bid && (
                <Btn kind="wine" size="lg" onClick={() => act({ type: 'liar' })}>
                  Liar!
                </Btn>
              )}
            </div>
            {!valid && <p className="hud-note">Raise the quantity, or keep it and pick a higher face.</p>}
          </div>
        )}
        {g.phase === 'bidding' && !myTurn && <p className="hud-wait">{players[g.turn]?.name} is thinking…</p>}
        {g.phase === 'reveal' && <p className="hud-wait">Next roll shortly…</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={`${players[g.champion]?.name || 'Nobody'} wins Liar's Dice`}
            lines={[g.pot ? `Takes the ${rp(g.pot)} pot` : 'Bragging rights only']}
            tone={g.champion === me ? 'win' : 'lose'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'New match'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}
