// view-blackjack.jsx — Blackjack table: house dealer on top, seats on an arc.
import React, { useEffect, useMemo, useState } from 'react';
import { PlayingCard, ChipStack, Avatar } from './art.jsx';
import { BetPicker, Reactions, RoundBanner } from './table.jsx';
import { Btn, Countdown, TimerRing } from './ui.jsx';
import { rp, rpShort } from './money.js';
import { play } from './sound.js';
import { usePrev } from './view-poker.jsx';

const RESULT = { blackjack: 'Blackjack 3:2', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };

export default function BlackjackView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const bal = players[me]?.bal || 0;
  const [amt, setAmt] = useState(g.min);
  const mine = g.players.find((p) => p.pid === me);
  const n = g.players.length;
  const layout = useMemo(() => {
    const o = {};
    g.players.forEach((p, i) => {
      const a = Math.PI * (0.86 - (0.72 * (i + 0.5)) / n);
      o[p.pid] = { x: 50 + 42 * Math.cos(a), y: 22 + 56 * Math.sin(a) };
    });
    return o;
  }, [g.players.map((p) => p.pid).join()]);
  const cardCount = g.dealer.cards.length + g.players.reduce((t, p) => t + p.hands.reduce((a, h) => a + h.cards.length, 0), 0);
  const prevCount = usePrev(cardCount);
  useEffect(() => {
    if (prevCount !== undefined && cardCount > prevCount) play('deal');
  }, [cardCount]);
  useEffect(() => {
    if (g.turn?.pid === me) play('turn');
  }, [g.turn?.pid, g.turn?.h]);
  useEffect(() => {
    if (g.phase === 'betting') setAmt((a) => Math.min(Math.max(a || g.min, g.min), Math.max(g.min, Math.min(g.max, bal))));
  }, [g.round]);

  const myTurn = g.turn?.pid === me;
  const placed = mine?.bet > 0;
  const total = (view.room.settings.turnSeconds || 30) * 1000;

  return (
    <div className="game-area blackjack">
      <div className="table-wrap">
        <div className="table felt-bj">
          <div className="bj-arc-text">BLACKJACK PAYS 3 TO 2 · DEALER STANDS ON SOFT 17{g.insuranceOn ? ' · INSURANCE PAYS 2 TO 1' : ''}</div>
          <div className="dealer-zone">
            <div className="dealer-plate">
              <span>Dealer</span>
              {g.dealer.cards.length > 0 && <b>{g.dealer.total}</b>}
            </div>
            <div className="dealer-cards">
              {g.dealer.cards.map((c, i) => (
                <PlayingCard key={`${g.round}-d${i}-${c ? 'u' : 'h'}`} card={c} size="lg" deal={i < 2 ? 200 + i * 300 : 1} />
              ))}
            </div>
            {g.reshuffled && <div className="shoe-note">Shoe reshuffled</div>}
          </div>
          {g.players.map((p) => {
            const pl = players[p.pid];
            const pos = layout[p.pid];
            if (!pl) return null;
            const active = g.turn?.pid === p.pid;
            return (
              <div key={p.pid} className={`bj-seat ${p.pid === me ? 'me' : ''} ${active ? 'active' : ''} ${p.sitout ? 'dim' : ''}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                <div className="bj-hands">
                  {p.hands.map((h, hi) => (
                    <div key={hi} className={`bj-hand ${active && g.turn.h === hi ? 'on' : ''} ${h.result ? 'res-' + h.result : ''}`}>
                      <div className="bj-cards">
                        {h.cards.map((c, ci) => (
                          <PlayingCard key={`${g.round}-${hi}-${ci}`} card={c} size="md" deal={ci < 2 && hi === 0 ? 100 + ci * 300 : 1} style={{ marginLeft: ci ? -38 : 0, marginTop: ci * -4 }} />
                        ))}
                      </div>
                      <div className="bj-total">
                        {h.soft && h.total < 21 ? `${h.total - 10}/${h.total}` : h.total}
                        {h.doubled && ' · ×2'}
                      </div>
                      {h.result && <div className={`bj-result ${h.result}`}>{RESULT[h.result]}{h.payout ? ` +${rpShort(h.payout)}` : ''}</div>}
                    </div>
                  ))}
                </div>
                <div className="bj-spot">{p.bet > 0 ? <ChipStack amount={p.bet} size={22} max={7} /> : <span className="spot-ring" />}</div>
                {p.insurance > 0 && <div className="ins-tag">Insured {rpShort(p.insurance)}</div>}
                <div className="bj-plate">
                  <TimerRing deadline={active ? g.deadline : null} total={total} size={40}>
                    <Avatar avatar={pl.avatar} color={pl.color} name={pl.name} size={34} />
                  </TimerRing>
                  <div>
                    <b>{pl.name}</b>
                    <small>{rpShort(pl.bal)}</small>
                  </div>
                </div>
              </div>
            );
          })}
          <Reactions reacts={reacts} layout={layout} players={players} />
        </div>
      </div>

      <div className="hud">
        {g.phase === 'betting' && mine && !mine.sitout && (
          <div className="actions">
            {!placed ? (
              <>
                <div className="act-row">
                  <span className="hud-title">
                    Place your bet <Countdown deadline={g.deadline} />
                  </span>
                  <Btn kind="gold" size="lg" disabled={!amt || amt < g.min} onClick={() => act({ type: 'bet', amount: amt })}>
                    Bet {rpShort(amt)}
                  </Btn>
                  <Btn kind="dark" onClick={() => act({ type: 'sitout' })}>
                    Sit out this round
                  </Btn>
                </div>
                <BetPicker
                  value={amt}
                  setValue={setAmt}
                  min={g.min}
                  max={Math.min(g.max, bal)}
                  quick={[
                    { label: 'Min', value: g.min },
                    { label: '×2', value: amt * 2 },
                    { label: '½ max', value: Math.floor(g.max / 2) },
                    { label: 'Max', value: Math.min(g.max, bal) },
                  ]}
                />
                <p className="hud-note">Table limits {rp(g.min)} – {rp(g.max)}</p>
              </>
            ) : (
              <p className="hud-wait">Bet placed — waiting for the table <Countdown deadline={g.deadline} /></p>
            )}
          </div>
        )}
        {g.phase === 'betting' && mine?.sitout && <p className="hud-wait">Sitting out this round</p>}
        {g.phase === 'insurance' && g.you?.insurance != null && (
          <div className="actions">
            <div className="act-row">
              <span className="hud-title">Dealer shows an Ace. Insurance?</span>
              <Btn kind="gold" disabled={bal < g.you.insurance} onClick={() => act({ type: 'insure' })}>
                Insure for {rpShort(g.you.insurance)}
              </Btn>
              <Btn kind="dark" onClick={() => act({ type: 'decline' })}>
                No insurance
              </Btn>
              <Countdown deadline={g.deadline} />
            </div>
          </div>
        )}
        {g.phase === 'play' && myTurn && (
          <div className="actions">
            <div className="act-row">
              <Btn kind="felt" size="lg" onClick={() => act({ type: 'hit' })}>
                Hit
              </Btn>
              <Btn kind="dark" size="lg" onClick={() => act({ type: 'stand' })}>
                Stand
              </Btn>
              <Btn kind="gold" size="lg" disabled={!g.you?.canDouble} onClick={() => act({ type: 'double' })}>
                Double
              </Btn>
              <Btn kind="wine" size="lg" disabled={!g.you?.canSplit} onClick={() => act({ type: 'split' })}>
                Split
              </Btn>
            </div>
          </div>
        )}
        {g.phase === 'play' && !myTurn && g.turn && <p className="hud-wait">Waiting for <b>{players[g.turn.pid]?.name}</b></p>}
        {g.phase === 'dealer' && <p className="hud-wait">Dealer plays…</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={mine?.hands?.length ? summaryTitle(mine, g) : 'Round over'}
            lines={g.players.filter((p) => p.hands.length).map((p) => `${players[p.pid]?.name}: ${p.hands.map((h) => RESULT[h.result]).join(', ')}`)}
            tone={mine?.hands?.some((h) => ['win', 'blackjack'].includes(h.result)) ? 'win' : mine?.hands?.length ? 'lose' : 'neutral'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'Next round'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}

function summaryTitle(p, g) {
  const dealerBJ = g.dealer.cards.length === 2 && g.dealer.total === 21;
  const paid = p.hands.reduce((t, h) => t + h.payout, 0) + (dealerBJ ? (p.insurance || 0) * 3 : 0);
  const staked = p.hands.reduce((t, h) => t + h.bet, 0) + (p.insurance || 0);
  const net = paid - staked;
  return net > 0 ? `You won ${rp(net)}` : net === 0 ? 'Push — bet returned' : `You lost ${rp(-net)}`;
}
