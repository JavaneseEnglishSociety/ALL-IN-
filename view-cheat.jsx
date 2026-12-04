// view-cheat.jsx — Cheat: face-down plays, a call window, public reveals.
import React, { useEffect, useMemo, useState } from 'react';
import { PlayingCard, CardBack, Avatar } from './art.jsx';
import { Reactions, RoundBanner, seatLayout } from './table.jsx';
import { Btn, Countdown, TimerRing } from './ui.jsx';
import { rp } from './money.js';
import { rankLabel } from './cards.js';
import { play } from './sound.js';
import { usePrev } from './view-poker.jsx';

const plural = (r) => ({ 14: 'Aces', 11: 'Jacks', 12: 'Queens', 13: 'Kings' }[r] || `${r}s`);

export default function CheatView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const pids = g.players.filter((p) => p.playing || p.count).map((p) => p.pid);
  const layout = useMemo(() => seatLayout(pids, me, { rx: 42, ry: 36, cy: 46 }), [pids.join(), me]);
  const [sel, setSel] = useState([]);
  const myTurn = g.turn === me;
  const total = (view.room.settings.turnSeconds || 30) * 1000;
  const prevPile = usePrev(g.pileCount);
  useEffect(() => {
    if (prevPile !== undefined && g.pileCount > prevPile) play('deal');
  }, [g.pileCount]);
  useEffect(() => {
    if (g.callResult) play(g.callResult.lied ? 'alert' : 'flip');
  }, [JSON.stringify(g.callResult)]);
  useEffect(() => {
    setSel([]);
    if (myTurn) play('turn');
  }, [myTurn, g.required]);

  const hand = g.you?.hand || [];
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 4 ? s : [...s, id]));
  const canCall = g.phase === 'window' && g.lastPlay && g.lastPlay.pid !== me && !g.passed.includes(me) && g.players.find((p) => p.pid === me)?.playing;
  const cr = g.callResult;

  return (
    <div className="game-area cheat-game">
      <div className="table-wrap">
        <div className="table felt-cheat">
          <div className="cheat-center">
            <div className="req-rank">
              <small>Now playing</small>
              <b>{plural(g.required)}</b>
            </div>
            <div className="cheat-pile">
              {Array.from({ length: Math.min(g.pileCount, 14) }, (_, i) => (
                <CardBack key={i} size="md" style={{ transform: `translate(-50%,-50%) rotate(${((i * 47) % 40) - 20}deg) translate(${(i % 3) * 3}px, ${-i}px)` }} />
              ))}
              <span className="pile-count">{g.pileCount} in the pile</span>
            </div>
            {g.lastPlay && g.phase === 'window' && (
              <div className="claim-plate">
                <b>{players[g.lastPlay.pid]?.name}</b> says: “{g.lastPlay.n} {g.lastPlay.n === 1 ? rankLabel(g.lastPlay.claim) : plural(g.lastPlay.claim)}”
                <Countdown deadline={g.deadline} />
              </div>
            )}
            {cr && g.phase !== 'window' && (
              <div className={`call-result ${cr.lied ? 'caught' : 'honest'}`}>
                <p>
                  {players[cr.caller]?.name} called it on {players[cr.against]?.name} — {cr.lied ? 'caught lying!' : 'they were honest.'} <b>{players[cr.taker]?.name}</b> picks up {cr.pile} cards.
                </p>
                <div className="cr-cards">
                  {cr.cards.map((c, i) => (
                    <PlayingCard key={i} card={c} size="sm" deal={1 + i * 80} />
                  ))}
                </div>
              </div>
            )}
            {g.pot > 0 && <div className="uno-pot">Pot {rp(g.pot)}</div>}
          </div>
          {pids.map((pid) => {
            const pl = players[pid];
            const p = g.players.find((x) => x.pid === pid);
            const pos = layout[pid];
            if (!pl || pid === me) return null;
            return (
              <div key={pid} className={`uno-seat ${g.turn === pid ? 'active' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                <div className="cheat-fan">
                  {Array.from({ length: Math.min(p.count, 10) }, (_, i) => (
                    <CardBack key={i} size="xs" style={{ transform: `rotate(${(i - Math.min(p.count, 10) / 2) * 7}deg)` }} />
                  ))}
                </div>
                <TimerRing deadline={g.turn === pid ? g.deadline : null} total={total} size={48}>
                  <Avatar avatar={pl.avatar} color={pl.color} name={pl.name} size={40} />
                </TimerRing>
                <div className="uno-plate">
                  <b>{pl.name}</b>
                  <small>{p.count} cards</small>
                </div>
                {g.phase === 'window' && g.passed.includes(pid) && <span className="pass-flag">lets it go</span>}
              </div>
            );
          })}
          <Reactions reacts={reacts} layout={layout} players={players} />
        </div>
        <div className="side-feed">
          {g.log.map((l, i) => (
            <p key={i}>
              {players[l.pid]?.name}: {l.n} × {rankLabel(l.claim)}
            </p>
          ))}
        </div>
      </div>

      <div className="hud">
        {canCall && (
          <div className="call-window">
            <Btn kind="wine" size="xl" onClick={() => act({ type: 'call' })}>
              Bullshit!
            </Btn>
            <Btn kind="dark" onClick={() => act({ type: 'pass' })}>
              Let it go
            </Btn>
          </div>
        )}
        <div className="cheat-hand">
          {hand.map((c, i) => (
            <PlayingCard
              key={c.id}
              card={c}
              size="lg"
              selected={sel.includes(c.id)}
              onClick={myTurn && g.phase === 'play' ? () => toggle(c.id) : undefined}
              style={{ marginLeft: i ? `calc(-1 * min(44px, max(10px, ${Math.max(0, hand.length - 8) * 2.4}px + 18px)))` : 0, zIndex: i }}
            />
          ))}
          {!hand.length && <p className="hud-note">{g.phase === 'results' ? '' : 'Watching'}</p>}
        </div>
        {myTurn && g.phase === 'play' && (
          <div className="actions">
            <div className="act-row">
              <span className="hud-title">
                Lay 1–4 cards face down as <b>{plural(g.required)}</b> — the truth is optional
              </span>
              <Btn kind="gold" size="lg" disabled={!sel.length} onClick={() => act({ type: 'play', ids: sel })}>
                Play {sel.length || ''} as {plural(g.required)}
              </Btn>
            </div>
          </div>
        )}
        {g.phase === 'play' && !myTurn && <p className="hud-wait">{players[g.turn]?.name} is choosing cards…</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={`${players[g.winner]?.name || 'Nobody'} emptied their hand`}
            lines={[g.pot ? `Wins the ${rp(g.pot)} pot` : 'Wins the match']}
            tone={g.winner === me ? 'win' : 'lose'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'New match'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}
