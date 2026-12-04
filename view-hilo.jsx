// view-hilo.jsx — Higher or Lower: shared prediction rounds with true odds.
import React, { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, Equal, Flame } from 'lucide-react';
import { PlayingCard, CardBack, Avatar } from './art.jsx';
import { BetPicker, RoundBanner } from './table.jsx';
import { Btn, Countdown } from './ui.jsx';
import { rp, rpShort } from './money.js';
import { play } from './sound.js';

export default function HiloView({ view, send, players }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const bal = players[me]?.bal || 0;
  const mine = g.players.find((p) => p.pid === me);
  const [amt, setAmt] = useState(g.min);
  useEffect(() => {
    if (g.phase === 'reveal') play('flip');
  }, [g.phase]);
  const choose = (pick, ride) => act({ type: 'predict', pick, amount: amt, ride });

  return (
    <div className="game-area hilo">
      <div className="table-wrap">
        <div className="table felt-hilo">
          <div className="hilo-cards">
            <div className="hilo-slot">
              <small>Showing</small>
              <PlayingCard key={`c${g.round}`} card={g.card} size="xl" deal={1} />
            </div>
            <div className="hilo-vs">→</div>
            <div className="hilo-slot">
              <small>Next</small>
              {g.next ? <PlayingCard key={`n${g.round}`} card={g.next} size="xl" className="flipin" /> : <CardBack size="xl" />}
            </div>
          </div>
          <div className="hilo-history">
            {g.history.map((c, i) => (
              <PlayingCard key={i} card={c} size="sm" />
            ))}
          </div>
          <div className="hilo-players">
            {g.players.map((p) => {
              const pl = players[p.pid];
              if (!pl) return null;
              return (
                <div key={p.pid} className={`hilo-p ${p.result ? (p.result.win ? 'won' : 'lost') : ''}`}>
                  <Avatar avatar={pl.avatar} color={pl.color} name={pl.name} size={36} />
                  <div>
                    <b>{pl.name}</b>
                    <small>
                      {p.pick ? `${p.pick.pick} · ${rpShort(p.pick.amount)}` : p.locked ? 'locked in' : 'thinking…'}
                      {p.streak > 1 && (
                        <span className="streak">
                          <Flame size={12} /> {p.streak}
                        </span>
                      )}
                    </small>
                    {p.result && <em>{p.result.win ? `+${rpShort(p.result.back)}${p.result.bonus ? ` (streak +${rpShort(p.result.bonus)})` : ''}` : 'missed'}</em>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="hud">
        {g.phase === 'betting' && mine && !mine.locked && (
          <div className="actions">
            <div className="act-row">
              <Btn kind="felt" size="lg" disabled={!g.odds.higher} onClick={() => choose('higher')}>
                <ArrowUp size={18} /> Higher <small>×{g.odds.higher || '—'}</small>
              </Btn>
              <Btn kind="dark" size="lg" onClick={() => choose('equal')}>
                <Equal size={18} /> Equal <small>×{g.odds.equal}</small>
              </Btn>
              <Btn kind="wine" size="lg" disabled={!g.odds.lower} onClick={() => choose('lower')}>
                <ArrowDown size={18} /> Lower <small>×{g.odds.lower || '—'}</small>
              </Btn>
              <Countdown deadline={g.deadline} />
            </div>
            {mine.lastReturn > 0 && (
              <div className="act-row ride-row">
                <span className="hud-note">Let it ride — stake your last win of {rp(mine.lastReturn)}:</span>
                <Btn kind="gold" disabled={!g.odds.higher} onClick={() => choose('higher', true)}>Ride higher</Btn>
                <Btn kind="gold" disabled={!g.odds.lower} onClick={() => choose('lower', true)}>Ride lower</Btn>
              </div>
            )}
            <BetPicker
              value={amt}
              setValue={setAmt}
              min={g.min}
              max={Math.min(g.max, bal)}
              quick={[
                { label: 'Min', value: g.min },
                { label: '×2', value: amt * 2 },
                { label: 'Max', value: Math.min(g.max, bal) },
              ]}
            />
            <p className="hud-note">Multipliers come from the real probability against the showing card (each next card is drawn from a full deck) less a 3% house edge. Correct calls in a row add a streak bonus on your profit.</p>
          </div>
        )}
        {g.phase === 'betting' && mine?.locked && <p className="hud-wait">Locked in — waiting for the table</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={g.next.r > g.card.r ? 'Higher' : g.next.r < g.card.r ? 'Lower' : 'Equal!'}
            lines={[mine?.result ? (mine.result.win ? `You collect ${rp(mine.result.back)}` : 'Missed') : 'You sat this one out']}
            tone={mine?.result?.win ? 'win' : mine?.result ? 'lose' : 'neutral'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting…' : 'Next card'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}
