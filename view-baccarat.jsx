// view-baccarat.jsx — Punto Banco table with bead road.
import React, { useEffect, useState } from 'react';
import { PlayingCard, Chip, ChipStack } from './art.jsx';
import { RoundBanner } from './table.jsx';
import { Btn, Countdown } from './ui.jsx';
import { DENOMS, rp, rpShort } from './money.js';
import { play } from './sound.js';
import { usePrev } from './view-poker.jsx';

const SPOTS = [
  { id: 'player', label: 'Player', pays: '1 : 1' },
  { id: 'tie', label: 'Tie', pays: '8 : 1' },
  { id: 'banker', label: 'Banker', pays: '0.95 : 1' },
];

export default function BaccaratView({ view, send, players }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const bal = players[me]?.bal || 0;
  const [chip, setChip] = useState(() => Math.max(0, DENOMS.findIndex((d) => d >= view.game.min)));
  const mine = g.players.find((p) => p.pid === me);
  const betting = g.phase === 'betting';
  const n = g.player.length + g.banker.length;
  const prevN = usePrev(n);
  useEffect(() => {
    if (prevN !== undefined && n > prevN) play('flip');
  }, [n]);
  const chipVal = Math.max(DENOMS[chip], g.min);
  const totals = (spot) => g.players.reduce((t, p) => t + (p.bets[spot] || 0), 0);
  const myStake = Object.values(mine?.bets || {}).reduce((t, v) => t + v, 0);

  return (
    <div className="game-area baccarat">
      <div className="table-wrap">
        <div className="table felt-bac">
          <div className="bac-hands">
            {['player', 'banker'].map((side) => {
              const cards = side === 'player' ? g.player : g.banker;
              const tot = side === 'player' ? g.pTotal : g.bTotal;
              return (
                <div key={side} className={`bac-side ${g.outcome === side ? 'win' : ''}`}>
                  <h5>
                    {side === 'player' ? 'Player' : 'Banker'} {cards.length > 0 && <b>{tot}</b>}
                  </h5>
                  <div className="bac-cards">
                    {cards.map((c, i) => (
                      <PlayingCard key={`${g.round}-${side}-${i}`} card={c} size="lg" deal={1} className={i === 2 ? 'third' : ''} />
                    ))}
                    {!cards.length && [0, 1].map((i) => <div key={i} className="card-slot" />)}
                  </div>
                </div>
              );
            })}
          </div>
          {g.outcome === 'tie' && <div className="bac-tie">Tie</div>}
          {g.natural && <div className="bac-natural">Natural</div>}
          <div className="bac-spots">
            {SPOTS.map((s) => (
              <button key={s.id} className={`bac-spot ${s.id} ${g.outcome === s.id ? 'win' : ''}`} disabled={!betting} onClick={() => (play('chip'), act({ type: 'bet', spot: s.id, amount: Math.min(chipVal, g.max) }))}>
                <span className="bs-label">{s.label}</span>
                <span className="bs-pays">{s.pays}</span>
                {mine?.bets[s.id] > 0 && (
                  <span className="bs-mine">
                    <ChipStack amount={mine.bets[s.id]} size={20} max={6} />
                    {rpShort(mine.bets[s.id])}
                  </span>
                )}
                {totals(s.id) - (mine?.bets[s.id] || 0) > 0 && <span className="bs-others">table {rpShort(totals(s.id) - (mine?.bets[s.id] || 0))}</span>}
              </button>
            ))}
          </div>
          <div className="bead-road" aria-label="Bead road">
            {g.roads.map((r, i) => (
              <span key={i} className={`bead ${r}`}>
                {r[0].toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="hud">
        {betting && (
          <div className="actions">
            <div className="act-row">
              <div className="chip-rack small">
                {DENOMS.map((d, i) => (
                  <button key={i} className={`rack-chip ${chip === i ? 'on' : ''}`} disabled={d > Math.min(bal, g.max) || d < g.min} onClick={() => (play('chip'), setChip(i))}>
                    <Chip i={i} size={36} />
                  </button>
                ))}
              </div>
              <span className="hud-note">Click a betting spot to place {rp(chipVal)}</span>
            </div>
            <div className="act-row">
              <span className="hud-title">
                Your stake {rp(myStake)} <Countdown deadline={g.deadline} />
              </span>
              <Btn kind="dark" disabled={!myStake} onClick={() => act({ type: 'clear' })}>
                Take back bets
              </Btn>
              <Btn kind="gold" size="lg" disabled={g.ready.includes(me)} onClick={() => act({ type: 'deal' })}>
                {g.ready.includes(me) ? 'Ready — waiting' : 'Deal'}
              </Btn>
            </div>
          </div>
        )}
        {g.phase === 'dealing' && <p className="hud-wait">Dealing by the tableau…</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={g.outcome === 'tie' ? `Tie ${g.pTotal}–${g.bTotal}` : `${g.outcome === 'player' ? 'Player' : 'Banker'} wins ${Math.max(g.pTotal, g.bTotal)} to ${Math.min(g.pTotal, g.bTotal)}`}
            lines={[mine && myStake ? (mine.won ? `You collect ${rp(mine.won)}` : 'Not this coup') : 'No stake this coup']}
            tone={mine?.won > myStake ? 'win' : myStake ? 'lose' : 'neutral'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'Next coup'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}
