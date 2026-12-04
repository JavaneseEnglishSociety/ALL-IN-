// view-allin.jsx — ALL IN (house original): 3 cards + the Spark, claims,
// challenges and rule-bending tokens.
import React, { useEffect, useMemo, useState } from 'react';
import { Eye, ScanEye, Shuffle, Shield, Swords, ChevronsUp } from 'lucide-react';
import { PlayingCard, CardBack, ChipStack } from './art.jsx';
import { Seat, BetSpot, DealerButton, WinFlight, Reactions, BetPicker, RoundBanner, seatLayout } from './table.jsx';
import { Btn, Modal } from './ui.jsx';
import { rp, rpShort } from './money.js';
import { useActionSounds, labelFor, usePrev } from './view-poker.jsx';
import { play } from './sound.js';

const CLAIMS = ['—', 'Pair', 'Flush', 'Straight', 'Trips', 'Straight Flush'];
const RANKING = ['Straight Flush', 'Trips', 'Straight', 'Flush', 'Pair', 'High Card'];

export default function AllInView({ view, send, players, reacts }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const pids = g.players.map((p) => p.pid);
  const layout = useMemo(() => seatLayout(pids, me), [pids.join(), me]);
  const mine = g.players.find((p) => p.pid === me);
  const y = g.you;
  const myTurn = g.turn === me;
  const bal = players[me]?.bal || 0;
  const [amt, setAmt] = useState(0);
  const [claim, setClaim] = useState(0);
  const [targeting, setTargeting] = useState(null); // 'peek' | 'expose'
  const [rules, setRules] = useState(false);
  const prevSpark = usePrev(g.spark && `${g.spark.r}${g.spark.s}`);
  useActionSounds(g, me);
  useEffect(() => {
    if (prevSpark && g.spark && prevSpark !== `${g.spark.r}${g.spark.s}`) play('flip');
  }, [g.spark?.r, g.spark?.s]);
  useEffect(() => {
    if (myTurn) setAmt(Math.min(g.minRaiseTo - (mine?.bet || 0), bal));
    if (!myTurn) setTargeting(null);
  }, [myTurn, g.minRaiseTo]);

  const won = g.results?.won || {};
  const winners = Object.keys(won);
  const myBet = mine?.bet || 0;
  const raiseTo = myBet + (amt || 0);
  const tokensLeft = mine?.tokens || 0;
  const canToken = myTurn && tokensLeft > 0 && !y?.tokenUsed;
  const claimant = g.claim && g.players.find((p) => p.pid === g.claim.pid);
  const canChallenge = myTurn && g.claim && g.claim.pid !== me && claimant && !claimant.folded && !claimant.shield;

  const pickTarget = (pid) => {
    if (!targeting || pid === me) return;
    act({ type: 'token', kind: targeting, target: pid });
    setTargeting(null);
  };

  return (
    <div className="game-area allin">
      <div className="table-wrap">
        <div className="table felt-allin">
          <div className="table-rail" />
          <div className="table-felt">
            <div className="felt-mark">ALL IN · ante {rpShort(g.ante)}</div>
            <div className="spark-zone">
              <div className="spark-label">The Spark{g.swapUsed ? ' · swapped' : ''}</div>
              {g.spark && <PlayingCard key={`${g.hand}${g.spark.r}${g.spark.s}`} card={g.spark} size="lg" deal={1} glow />}
            </div>
            <div className="pot">
              <ChipStack amount={g.pot - g.players.reduce((t, p) => t + p.bet, 0)} size={24} max={9} />
              <div>
                <small>Pot</small>
                <b>{rp(g.pot)}</b>
              </div>
            </div>
            {g.claim && (
              <div className="claim-plate">
                <b>{players[g.claim.pid]?.name}</b> claims <em>{CLAIMS[g.claim.rank]} or better</em>
                {claimant?.shield && <span className="tag tag-shield">Shielded</span>}
              </div>
            )}
          </div>
          {g.players.map((p) => {
            const pl = players[p.pid];
            const tags = [];
            if (p.folded) tags.push('Fold');
            if (p.allin) tags.push('All-in');
            if (p.shield) tags.push('Shield');
            if (!p.dealt) tags.push('Out');
            const targetable = targeting && p.pid !== me && p.dealt && !p.folded && !(targeting === 'expose' && p.shield);
            return (
              <Seat
                key={p.pid}
                p={pl}
                pos={layout[p.pid]}
                youPid={me}
                active={g.turn === p.pid}
                deadline={g.deadline}
                total={(view.room.settings.turnSeconds || 30) * 1000}
                tags={tags}
                dim={p.folded || !p.dealt}
                won={!!won[p.pid] && g.phase === 'results'}
                className={targetable ? 'targetable' : ''}
                cardsSlot={
                  p.pid !== me && p.dealt ? (
                    <div className="mini-hand" onClick={() => targetable && pickTarget(p.pid)}>
                      {p.cards.map((c, i) => (c ? <PlayingCard key={i} card={c} size="sm" /> : <CardBack key={`${g.hand}${i}`} size="sm" deal={60 + i * 90} />))}
                      <span className="token-pips" title="Tokens left">
                        {Array.from({ length: p.tokens }, (_, i) => <i key={i} />)}
                      </span>
                      {g.results?.hands?.[p.pid] && <span className="hand-name">{g.results.hands[p.pid].name}</span>}
                    </div>
                  ) : null
                }
              >
                {targetable && (
                  <button className="target-btn" onClick={() => pickTarget(p.pid)}>
                    {targeting === 'peek' ? 'Peek' : 'Expose'}
                  </button>
                )}
              </Seat>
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
              {g.last.claim ? ` · claims ${CLAIMS[g.last.claim]}` : ''}
            </div>
          )}
        </div>
        <div className="side-feed">
          {g.challengeLog.map((c, i) => (
            <p key={'c' + i} className={c.truthful ? 'ok' : 'bad'}>
              <Swords size={13} /> {players[c.by]?.name} challenged {players[c.against]?.name}'s {CLAIMS[c.claim]} — {c.truthful ? 'it was true' : 'it was a bluff'}. {players[c.loser]?.name} folds.
            </p>
          ))}
          {g.feed.map((f, i) => (
            <p key={'f' + i}>
              {players[f.pid]?.name} used <b>{f.kind}</b>
              {f.target ? ` on ${players[f.target]?.name}` : ''}
            </p>
          ))}
        </div>
      </div>

      <div className="hud">
        <div className="my-hand">
          {y?.hole ? y.hole.map((c, i) => <PlayingCard key={`${g.hand}-h${i}`} card={c} size="xl" deal={120 + i * 120} dim={mine?.folded} />) : <div className="hud-note">Watching</div>}
          <div className="hand-side">
            {y?.best && !mine?.folded && <div className="best-hand">{y.best}</div>}
            <div className="token-count">
              {tokensLeft} token{tokensLeft === 1 ? '' : 's'} left
            </div>
            {y?.peeks?.map((pk, i) => (
              <div key={i} className="peek-note">
                <Eye size={13} /> {players[pk.target]?.name}: <PlayingCard card={pk.card} size="sm" />
              </div>
            ))}
            <button className="link-btn" onClick={() => setRules(true)}>
              How ALL IN works
            </button>
          </div>
        </div>

        {g.phase === 'results' && (
          <RoundBanner
            title={winners.length === 1 ? `${players[winners[0]]?.name} wins ${rp(won[winners[0]])}` : 'Split pot'}
            lines={Object.entries(g.results?.hands || {}).map(([pid, h]) => `${players[pid]?.name}: ${h.name}`)}
            tone={won[me] ? 'win' : mine?.dealt ? 'lose' : 'neutral'}
            onNext={mine?.dealt ? () => act({ type: 'next' }) : null}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'Deal next hand'}
            deadline={g.deadline}
          />
        )}

        {myTurn && y && (
          <div className="actions">
            <div className="token-row">
              <Btn kind={targeting === 'peek' ? 'gold' : 'dark'} disabled={!canToken} onClick={() => setTargeting(targeting === 'peek' ? null : 'peek')}>
                <Eye size={15} /> Peek
              </Btn>
              <Btn kind={targeting === 'expose' ? 'gold' : 'dark'} disabled={!canToken} onClick={() => setTargeting(targeting === 'expose' ? null : 'expose')}>
                <ScanEye size={15} /> Expose
              </Btn>
              <Btn kind="dark" disabled={!canToken || g.swapUsed} onClick={() => act({ type: 'token', kind: 'swap' })}>
                <Shuffle size={15} /> Swap Spark
              </Btn>
              <Btn kind="dark" disabled={!canToken || mine?.shield} onClick={() => act({ type: 'token', kind: 'shield' })}>
                <Shield size={15} /> Shield
              </Btn>
              <Btn kind="dark" disabled={!canToken} onClick={() => act({ type: 'double', claim: claim || undefined })}>
                <ChevronsUp size={15} /> Double
              </Btn>
              {targeting && <span className="hud-note">Pick an opponent on the table</span>}
            </div>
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
              {canChallenge && (
                <Btn kind="wine" size="lg" onClick={() => act({ type: 'challenge' })}>
                  <Swords size={16} /> Challenge {players[g.claim.pid]?.name}
                </Btn>
              )}
              {bal > y.toCall && (
                <Btn kind="gold" size="lg" disabled={!amt} onClick={() => act(raiseTo >= myBet + bal ? { type: 'allin', claim: claim || undefined } : { type: 'raise', to: raiseTo, claim: claim || undefined })}>
                  {raiseTo >= myBet + bal ? 'All in' : `${g.currentBet ? 'Raise to' : 'Bet'} ${rpShort(raiseTo)}`}
                </Btn>
              )}
            </div>
            {bal > y.toCall && (
              <>
                <label className="claim-pick">
                  <span>Claim with your bet</span>
                  <select value={claim} onChange={(e) => setClaim(+e.target.value)}>
                    <option value={0}>No claim</option>
                    {[1, 2, 3, 4, 5].map((r) => (
                      <option key={r} value={r}>
                        I hold {CLAIMS[r]} or better
                      </option>
                    ))}
                  </select>
                </label>
                <BetPicker
                  value={amt}
                  setValue={setAmt}
                  min={Math.min(g.minRaiseTo - myBet, bal)}
                  max={bal}
                  quick={[
                    { label: 'Min', value: g.minRaiseTo - myBet },
                    { label: '½ pot', value: Math.floor(g.pot / 2) + y.toCall },
                    { label: 'Pot', value: g.pot + y.toCall * 2 },
                    { label: 'Max', value: bal },
                  ]}
                />
              </>
            )}
          </div>
        )}
        {!myTurn && g.turn && <p className="hud-wait">Waiting for <b>{players[g.turn]?.name}</b></p>}
      </div>
      {rules && (
        <Modal title="How ALL IN works" onClose={() => setRules(false)}>
          <div className="rules">
            <p>Everyone antes and gets three private cards. One shared card, <b>the Spark</b>, is turned face up. Your hand is the best three cards out of your three plus the Spark.</p>
            <p className="rank-line">{RANKING.join(' › ')}</p>
            <p>There is one betting round. When you bet or raise you can <b>claim</b> a hand ("Trips or better"). Claims can be bluffs.</p>
            <p><b>Challenge</b> the latest claim on your turn: you match the bet, then the claimant's cards are shown. If the claim was true you fold; if it was a bluff, they fold.</p>
            <p>You have <b>two tokens</b> per hand, one per turn: <b>Peek</b> at a random card of an opponent, <b>Expose</b> one of their cards to everyone, <b>Swap</b> the Spark (once per hand), raise a <b>Shield</b> against Expose and Challenge, or <b>Double</b> the current bet.</p>
            <p>Best hand at showdown takes the pot.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
