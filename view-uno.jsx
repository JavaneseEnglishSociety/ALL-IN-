// view-uno.jsx — UNO: curved hand, drag-or-click to play, colour picker,
// UNO call / catch, Wild Draw Four challenge.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, RotateCcw } from 'lucide-react';
import { UnoCard, Avatar, unoColorHex } from './art.jsx';
import { Reactions, RoundBanner, seatLayout } from './table.jsx';
import { Btn, TimerRing } from './ui.jsx';
import { rp } from './money.js';
import { play } from './sound.js';
import { usePrev } from './view-poker.jsx';

const CNAME = { r: 'Red', y: 'Yellow', g: 'Green', b: 'Blue' };

export default function UnoView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const y = g.you;
  const pids = g.players.map((p) => p.pid);
  const layout = useMemo(() => seatLayout(pids, me, { rx: 42, ry: 36, cy: 46 }), [pids.join(), me]);
  const [wild, setWild] = useState(null);
  const [drag, setDrag] = useState(null);
  const pile = useRef(null);
  const myTurn = g.turn === me;
  const playable = new Set(y?.playable || []);
  const total = (view.room.settings.turnSeconds || 30) * 1000;

  const topKey = g.top ? g.top.id : null;
  const prevTop = usePrev(topKey);
  const prevLast = usePrev(JSON.stringify(g.last));
  useEffect(() => {
    if (prevTop !== undefined && topKey !== prevTop) play('flip');
  }, [topKey]);
  useEffect(() => {
    if (prevLast !== undefined && JSON.stringify(g.last) !== prevLast && g.last?.type === 'draw') play('deal');
    if (g.last?.type === 'catch' && JSON.stringify(g.last) !== prevLast) play('alert');
  }, [JSON.stringify(g.last)]);
  useEffect(() => {
    if (myTurn) play('turn');
  }, [myTurn]);

  const tryPlay = (card) => {
    if (!myTurn || !playable.has(card.id)) return;
    if (card.c === 'w') setWild(card);
    else act({ type: 'play', id: card.id });
  };

  const startDrag = (card) => (e) => {
    if (!myTurn || !playable.has(card.id)) return;
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    const move = (ev) => {
      moved = moved || Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8;
      if (moved) setDrag({ card, x: ev.clientX, y: ev.clientY });
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (!moved) return tryPlay(card);
      const r = pile.current?.getBoundingClientRect();
      if (r && ev.clientX > r.left - 40 && ev.clientX < r.right + 40 && ev.clientY > r.top - 40 && ev.clientY < r.bottom + 40) tryPlay(card);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const hand = y?.hand || [];
  const spread = Math.min(9, 70 / Math.max(1, hand.length));
  const vuln = g.unoVuln && g.unoVuln !== me ? g.unoVuln : null;

  return (
    <div className="game-area uno-game">
      <div className="table-wrap">
        <div className="table felt-uno" style={{ '--cur': unoColorHex(g.color) }}>
          <div className="uno-center">
            <div className={`dir-ring ${g.dir === 1 ? 'cw' : 'ccw'}`}>{g.dir === 1 ? <RotateCw size={28} /> : <RotateCcw size={28} />}</div>
            <button className={`uno-draw ${myTurn && y?.drawn == null ? 'can' : ''}`} onClick={() => myTurn && y?.drawn == null && act({ type: 'draw' })} aria-label="Draw a card">
              <UnoCard back size="lg" />
              <UnoCard back size="lg" className="stack2" />
              <span>{g.drawCount}</span>
            </button>
            <div className="uno-discard" ref={pile}>
              {g.top && <UnoCard key={g.top.id} card={g.top} size="lg" className="landed" />}
              <div className="cur-color" style={{ background: unoColorHex(g.color) }} title={`Colour: ${CNAME[g.color]}`}>
                {CNAME[g.color]}
              </div>
            </div>
            {g.ante > 0 && <div className="uno-pot">Pot {rp(g.pot)}</div>}
          </div>
          {g.players.map((p) => {
            const pl = players[p.pid];
            const pos = layout[p.pid];
            if (!pl || p.pid === me) return null;
            return (
              <div key={p.pid} className={`uno-seat ${g.turn === p.pid ? 'active' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                <div className="uno-fan">
                  {Array.from({ length: Math.min(p.count, 12) }, (_, i) => (
                    <UnoCard key={i} back size="xs" style={{ transform: `rotate(${(i - Math.min(p.count, 12) / 2) * 6}deg)` }} />
                  ))}
                </div>
                <TimerRing deadline={g.turn === p.pid ? g.deadline : null} total={total} size={48}>
                  <Avatar avatar={pl.avatar} color={pl.color} name={pl.name} size={40} />
                </TimerRing>
                <div className="uno-plate">
                  <b>{pl.name}</b>
                  <small>
                    {p.count} card{p.count === 1 ? '' : 's'} · {p.score} pts
                  </small>
                </div>
                {p.uno && <span className="uno-flag">UNO!</span>}
                {vuln === p.pid && (
                  <button className="catch-btn" onClick={() => act({ type: 'catch', target: p.pid })}>
                    Catch! +2
                  </button>
                )}
              </div>
            );
          })}
          <Reactions reacts={reacts} layout={layout} players={players} />
          {g.challengeResult && (
            <div className="uno-toast">
              {players[g.challengeResult.by]?.name} challenged {players[g.challengeResult.against]?.name}'s +4 — {g.challengeResult.success ? 'it was illegal, they draw 4' : 'it was legal, challenger draws 6'}
            </div>
          )}
          {g.last?.type === 'catch' && (
            <div className="uno-toast">
              {players[g.last.pid]?.name} caught {players[g.last.target]?.name} without UNO — +2
            </div>
          )}
        </div>
      </div>

      <div className="hud uno-hud">
        <div className="uno-hand" style={{ '--n': hand.length }}>
          {hand.map((c, i) => {
            const mid = (hand.length - 1) / 2;
            const off = i - mid;
            const can = myTurn && playable.has(c.id);
            return (
              <div
                key={c.id}
                className={`uno-hand-card ${can ? 'can' : ''} ${drag?.card.id === c.id ? 'dragging' : ''}`}
                style={{ transform: `translateX(${off * spread * 0.9}vmin) translateY(${Math.abs(off) * Math.abs(off) * 0.35}px) rotate(${off * (spread * 0.55)}deg)` }}
                onPointerDown={startDrag(c)}
              >
                <UnoCard card={c} size="lg" playable={can} dim={myTurn && !can} deal={1} />
              </div>
            );
          })}
        </div>
        <div className="uno-controls">
          {myTurn && y?.drawn == null && (
            <Btn kind="dark" onClick={() => act({ type: 'draw' })}>
              Draw a card
            </Btn>
          )}
          {myTurn && y?.drawn != null && (
            <Btn kind="dark" onClick={() => act({ type: 'pass' })}>
              Keep it &amp; pass
            </Btn>
          )}
          {hand.length > 0 && hand.length <= 2 && !y?.unoCalled && (myTurn || hand.length === 1) && (
            <Btn kind="gold" className="uno-call" onClick={() => act({ type: 'uno' })}>
              UNO!
            </Btn>
          )}
          {g.challenge && g.challenge.target === me && (
            <div className="challenge-box">
              <span>{players[g.challenge.by]?.name} played Wild Draw Four.</span>
              <Btn kind="wine" onClick={() => act({ type: 'challenge' })}>
                Challenge
              </Btn>
              <Btn kind="dark" onClick={() => act({ type: 'accept' })}>
                Draw 4
              </Btn>
            </div>
          )}
          {g.phase === 'play' && !myTurn && <p className="hud-wait">{players[g.turn]?.name}'s turn</p>}
          {myTurn && <p className="hud-wait mine">Your turn — match {CNAME[g.color]} or {labelV(g.top?.v)}</p>}
        </div>

        {g.phase === 'results' && (
          <RoundBanner
            title={g.champion ? `${players[g.champion]?.name} wins the match!` : `${players[g.winner]?.name} wins the round`}
            lines={[`+${g.roundPoints} points${g.pot ? ` · takes the ${rp(g.pot)} pot` : ''}`, `Match is to ${g.target} points`]}
            tone={g.winner === me ? 'win' : 'lose'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : g.champion ? 'New match' : 'Next round'}
            deadline={g.deadline}
          />
        )}
      </div>

      {wild && (
        <div className="color-pick" role="dialog" aria-label="Choose a colour">
          <p>Choose a colour</p>
          <div>
            {['r', 'y', 'g', 'b'].map((c) => (
              <button
                key={c}
                style={{ background: unoColorHex(c) }}
                onClick={() => {
                  act({ type: 'play', id: wild.id, color: c });
                  setWild(null);
                }}
              >
                {CNAME[c]}
              </button>
            ))}
          </div>
          <button className="link-btn" onClick={() => setWild(null)}>
            Cancel
          </button>
        </div>
      )}
      {drag && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <UnoCard card={drag.card} size="lg" />
        </div>
      )}
    </div>
  );
}

function labelV(v) {
  return { skip: 'Skip', rev: 'Reverse', d2: 'Draw Two', wild: 'a Wild', wd4: 'a Wild' }[v] || v;
}
