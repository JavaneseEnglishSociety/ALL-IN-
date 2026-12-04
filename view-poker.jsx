// view-poker.jsx — Texas Hold'em table.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PlayingCard, CardBack, ChipStack } from './art.jsx';
import { Seat, BetSpot, DealerButton, WinFlight, Reactions, BetPicker, RoundBanner, seatLayout } from './table.jsx';
import { Btn } from './ui.jsx';
import { rp, rpShort } from './money.js';
import { play } from './sound.js';

export function usePrev(v) {
  const r = useRef();
  useEffect(() => {
    r.current = v;
  });
  return r.current;
}

/** Shared sound cues from the public `last` action + turn changes. */
export function useActionSounds(g, me) {
  const prevLast = usePrev(JSON.stringify(g?.last || null));
  const prevTurn = usePrev(g?.turn);
  useEffect(() => {
    const cur = JSON.stringify(g?.last || null);
    if (prevLast !== undefined && cur !== prevLast && g?.last) {
      const t = g.last.type;
      if (['call', 'raise', 'allin', 'bet', 'double'].includes(t)) play('chips');
      else if (t === 'check') play('click');
      else if (t === 'fold') play('flip');
    }
    if (g?.turn === me && prevTurn !== me && me) play('turn');
  });
}

export default function PokerView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const pids = g.players.map((p) => p.pid);
  const layout = useMemo(() => seatLayout(pids, me), [pids.join(), me]);
  const mine = g.players.find((p) => p.pid === me);
  const myTurn = g.turn === me;
  const y = g.you;
  const bal = players[me]?.bal || 0;
  const [amt, setAmt] = useState(0);
  const prevBoard = usePrev(g.board.length);
  useActionSounds(g, me);
  useEffect(() => {
    if (prevBoard !== undefined && g.board.length > prevBoard) play('deal');
  }, [g.board.length]);
  useEffect(() => {
    if (g.phase === 'preflop' && g.board.length === 0) play('shuffle');
  }, [g.hand]);
  useEffect(() => {
    if (myTurn) setAmt(Math.min(g.minRaiseTo - (mine?.bet || 0), bal));
  }, [myTurn, g.minRaiseTo]);

  const pot = g.pot;
  const committedNow = g.players.reduce((t, p) => t + p.bet, 0);
  const potCenter = pot - committedNow;
  const won = g.results?.won || {};
  const winners = Object.keys(won);
  const myBet = mine?.bet || 0;
  const raiseTo = myBet + (amt || 0);
  const canRaise = myTurn && y && !y.locked && bal > y.toCall;
  const resultsLines = g.phase === 'results' && g.results
    ? winners.map((pid) => {
        const h = g.results.hands?.[pid];
        return `${players[pid]?.name || 'Player'} wins ${rp(won[pid])}${h ? ` with ${h.name}` : ''}`;
      })
    : [];

  return (
    <div className="game-area poker">
      <div className="table-wrap">
        <div className="table felt-poker">
          <div className="table-rail" />
          <div className="table-felt">
            <div className="felt-mark">ALL IN · HOLD'EM · {rpShort(g.sb)}/{rpShort(g.bb)}</div>
            <div className="board">
              {[0, 1, 2, 3, 4].map((i) =>
                g.board[i] ? (
                  <PlayingCard
                    key={`${g.hand}-${i}`}
                    card={g.board[i]}
                    size="lg"
                    deal={i < 3 ? 1 + i * 90 : 1}
                    glow={g.phase === 'results' && Object.values(g.results?.hands || {}).some((h) => h.cards.some((c) => c.r === g.board[i].r && c.s === g.board[i].s))}
                  />
                ) : (
                  <div key={i} className="card-slot" />
                )
              )}
            </div>
            <div className="pot">
              <ChipStack amount={potCenter} size={24} max={9} />
              <div>
                <small>Pot</small>
                <b>{rp(pot)}</b>
              </div>
            </div>
          </div>
          {g.players.map((p) => {
            const pl = players[p.pid];
            const pos = layout[p.pid];
            const tags = [];
            if (p.pid === g.sbPid) tags.push('SB');
            if (p.pid === g.bbPid) tags.push('BB');
            if (p.folded) tags.push('Fold');
            if (p.allin) tags.push('All-in');
            if (!p.dealt) tags.push('Out');
            const showCards = p.cards;
            const hand = g.results?.hands?.[p.pid];
            return (
              <Seat
                key={p.pid}
                p={pl}
                pos={pos}
                youPid={me}
                active={g.turn === p.pid}
                deadline={g.deadline}
                total={(view.room.settings.turnSeconds || 30) * 1000}
                tags={tags}
                dim={p.folded || !p.dealt}
                won={!!won[p.pid] && g.phase === 'results'}
                cardsSlot={
                  p.pid !== me && p.dealt && !p.folded ? (
                    <div className="mini-hand">
                      {showCards ? showCards.map((c, i) => <PlayingCard key={i} card={c} size="sm" />) : [0, 1].map((i) => <CardBack key={`${g.hand}${i}`} size="sm" deal={60 + i * 120} />)}
                      {hand && <span className="hand-name">{hand.name}</span>}
                    </div>
                  ) : null
                }
              />
            );
          })}
          {g.players.map((p) => (
            <BetSpot key={'b' + p.pid} pos={layout[p.pid]} amount={p.bet} />
          ))}
          <DealerButton pos={layout[g.dealer]} />
          <WinFlight winners={g.phase === 'results' ? winners : []} layout={layout} keyId={`${g.hand}-${g.phase}`} />
          <Reactions reacts={reacts} layout={layout} players={players} />
          {g.last && g.last.pid !== me && g.phase !== 'results' && layout[g.last.pid] && (
            <div className="action-pop" key={JSON.stringify(g.last)} style={{ left: `${layout[g.last.pid].x}%`, top: `${layout[g.last.pid].y + (layout[g.last.pid].y < 45 ? 15 : -15)}%` }}>
              {labelFor(g.last)}
            </div>
          )}
        </div>
      </div>

      <div className="hud">
        <div className="my-hand">
          {y?.hole ? (
            y.hole.map((c, i) => <PlayingCard key={`${g.hand}-h${i}`} card={c} size="xl" deal={150 + i * 140} dim={mine?.folded} />)
          ) : (
            <div className="hud-note">{mine && !mine.dealt ? 'Sitting out — no chips' : 'Watching'}</div>
          )}
          {y?.best && !mine?.folded && <div className="best-hand">{y.best}</div>}
        </div>

        {g.phase === 'results' && (
          <RoundBanner
            title={winners.length === 1 ? `${players[winners[0]]?.name || 'Player'} takes it` : 'Split pot'}
            lines={resultsLines}
            tone={won[me] ? 'win' : mine?.dealt ? 'lose' : 'neutral'}
            onNext={mine?.dealt ? () => act({ type: 'next' }) : null}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'Deal next hand'}
            deadline={g.deadline}
          />
        )}

        {myTurn && y && (
          <div className="actions">
            <div className="act-row">
              <Btn kind="dark" size="lg" onClick={() => act({ type: 'fold' })}>
                Fold
              </Btn>
              {y.toCall === 0 ? (
                <Btn kind="felt" size="lg" onClick={() => act({ type: 'check' })}>
                  Check
                </Btn>
              ) : (
                <Btn kind="felt" size="lg" onClick={() => act({ type: 'call' })}>
                  Call {rpShort(Math.min(y.toCall, bal))}
                </Btn>
              )}
              {canRaise && (
                <Btn kind="gold" size="lg" disabled={!amt} onClick={() => act(raiseTo >= myBet + bal ? { type: 'allin' } : { type: 'raise', to: raiseTo })}>
                  {raiseTo >= myBet + bal ? 'All in' : `${g.currentBet ? 'Raise to' : 'Bet'} ${rpShort(raiseTo)}`}
                </Btn>
              )}
              <Btn kind="wine" size="lg" onClick={() => act({ type: 'allin' })}>
                All in {rpShort(bal)}
              </Btn>
            </div>
            {canRaise && (
              <BetPicker
                value={amt}
                setValue={setAmt}
                min={Math.min(g.minRaiseTo - myBet, bal)}
                max={bal}
                quick={[
                  { label: 'Min', value: g.minRaiseTo - myBet },
                  { label: '½ pot', value: Math.floor(pot / 2) + y.toCall },
                  { label: 'Pot', value: pot + y.toCall * 2 },
                  { label: 'Max', value: bal },
                ]}
              />
            )}
            {y.locked && <p className="hud-note">A short all-in did not reopen the betting — call or fold.</p>}
          </div>
        )}
        {!myTurn && g.turn && g.phase !== 'results' && (
          <p className="hud-wait">
            Waiting for <b>{players[g.turn]?.name}</b>
          </p>
        )}
        {g.phase === 'runout' && <p className="hud-wait">All in — running out the board</p>}
      </div>
    </div>
  );
}

export function labelFor(l) {
  if (!l) return '';
  const auto = l.auto ? ' (timed out)' : '';
  switch (l.type) {
    case 'fold': return 'Fold' + auto;
    case 'check': return 'Check' + auto;
    case 'call': return 'Call';
    case 'raise': return `Raise ${rpShort(l.amount)}`;
    case 'allin': return 'All in!';
    case 'double': return 'Double!';
    case 'challenge': return 'Challenge!';
    default: return l.type;
  }
}
