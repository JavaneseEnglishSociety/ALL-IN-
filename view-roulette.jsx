// view-roulette.jsx — European wheel + betting layout.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chip } from './art.jsx';
import { RoundBanner } from './table.jsx';
import { Btn, Countdown, Seg } from './ui.jsx';
import { DENOMS, rp, rpShort } from './money.js';
import { RED, WHEEL } from './games-roulette.js';
import { play } from './sound.js';

const SEG = 360 / 37;
const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

function Wheel({ result, spinning, spinKey, reduced }) {
  const rot = useRef(0);
  const [angle, setAngle] = useState(0);
  const [ballKey, setBallKey] = useState(0);
  useEffect(() => {
    if (result == null || !spinning) return;
    const idx = WHEEL.indexOf(result);
    const target = -idx * SEG;
    const base = rot.current - (rot.current % 360);
    const next = base + 360 * 5 + ((target % 360) + 360) % 360;
    rot.current = next;
    setAngle(next);
    setBallKey((k) => k + 1);
    play('spin');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinKey]);
  return (
    <div className="wheel-wrap">
      <div className="wheel-bowl" />
      <svg viewBox="-110 -110 220 220" className="wheel" style={{ transform: `rotate(${angle}deg)`, transitionDuration: reduced ? '0.2s' : '6s' }}>
        <circle r="106" fill="#3a2418" />
        <circle r="100" fill="#251710" />
        {WHEEL.map((n, i) => {
          const a0 = ((i - 0.5) * SEG - 90) * (Math.PI / 180);
          const a1 = ((i + 0.5) * SEG - 90) * (Math.PI / 180);
          const r0 = 62, r1 = 96;
          const p = `M${r0 * Math.cos(a0)} ${r0 * Math.sin(a0)} L${r1 * Math.cos(a0)} ${r1 * Math.sin(a0)} A${r1} ${r1} 0 0 1 ${r1 * Math.cos(a1)} ${r1 * Math.sin(a1)} L${r0 * Math.cos(a1)} ${r0 * Math.sin(a1)} A${r0} ${r0} 0 0 0 ${r0 * Math.cos(a0)} ${r0 * Math.sin(a0)}z`;
          const mid = (i * SEG - 90) * (Math.PI / 180);
          return (
            <g key={n}>
              <path d={p} fill={{ green: '#2f6b4a', red: '#8c2a2f', black: '#161413' }[colorOf(n)]} stroke="#c9a55b" strokeWidth=".6" />
              <text x={86 * Math.cos(mid)} y={86 * Math.sin(mid)} fill="#efe6d2" fontSize="8" fontWeight="700" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${i * SEG} ${86 * Math.cos(mid)} ${86 * Math.sin(mid)})`} fontFamily="Manrope, sans-serif">
                {n}
              </text>
            </g>
          );
        })}
        <circle r="62" fill="#2a1a11" stroke="#c9a55b" strokeWidth="1" />
        <circle r="40" fill="#3a2418" />
        {[0, 1, 2, 3].map((k) => (
          <rect key={k} x="-3" y="-38" width="6" height="76" rx="3" fill="#c9a55b" transform={`rotate(${k * 45})`} />
        ))}
        <circle r="10" fill="#c9a55b" />
      </svg>
      <div className="wheel-pointer" />
      {result != null && (
        <div key={ballKey} className={`ball-orbit ${spinning && !reduced ? 'spin' : 'rest'}`}>
          <span className="ball" />
        </div>
      )}
    </div>
  );
}

const MODES = [
  { value: 'straight', label: 'Number' },
  { value: 'split', label: 'Split' },
  { value: 'street', label: 'Street' },
];

export default function RouletteView({ view, send, players, prefs }) {
  const g = view.game;
  const me = view.you;
  const act = (a) => send({ type: 'act', a });
  const bal = players[me]?.bal || 0;
  const [chip, setChip] = useState(() => Math.max(0, DENOMS.findIndex((d) => d >= view.game.min)));
  const [mode, setMode] = useState('straight');
  const [first, setFirst] = useState(null);
  const mine = g.players.find((p) => p.pid === me);
  const betting = g.phase === 'betting';
  const chipVal = Math.max(DENOMS[chip], g.min);

  useEffect(() => setFirst(null), [mode, g.round]);

  const place = (bet) => {
    if (!betting) return;
    play('chip');
    act({ type: 'bet', bet, amount: Math.min(chipVal, g.max) });
  };
  const clickNum = (n) => {
    if (mode === 'straight' || n === 0) return place({ type: 'straight', n });
    if (mode === 'street') return place({ type: 'street', row: Math.ceil(n / 3) });
    if (first == null) return setFirst(n);
    place({ type: 'split', a: first, b: n });
    setFirst(null);
  };

  // chips on the layout: mine in full colour, others as small counts
  const onCell = useMemo(() => {
    const m = {};
    for (const p of g.players)
      for (const b of p.bets) {
        const key = b.type === 'straight' ? `n${b.nums[0]}` : b.type === 'split' ? `s${b.nums.join('-')}` : b.type === 'street' ? `st${Math.ceil(b.nums[0] / 3)}` : b.type === 'dozen' ? `d${Math.ceil(b.nums[0] / 12)}` : b.type === 'column' ? `c${((b.nums[0] - 1) % 3) + 1}` : b.type;
        m[key] ||= { mine: 0, others: 0, win: b.win };
        m[key][p.pid === me ? 'mine' : 'others'] += b.amount;
      }
    return m;
  }, [g.players, me]);
  const Marker = ({ k }) => {
    const c = onCell[k];
    if (!c) return null;
    return (
      <span className={`cell-chip ${c.win ? 'win' : ''}`}>
        {c.mine > 0 && <Chip i={Math.max(0, DENOMS.findLastIndex((d) => d <= c.mine))} size={22} />}
        {c.others > 0 && <i>{rpShort(c.others)}</i>}
      </span>
    );
  };
  const myTotal = mine?.bets.reduce((t, b) => t + b.amount, 0) || 0;
  const hot = g.phase !== 'betting' && g.result != null ? g.result : null;

  return (
    <div className="game-area roulette">
      <div className="roulette-top">
        <Wheel result={g.result} spinning={g.phase === 'spinning'} spinKey={`${g.round}-${g.phase === 'spinning'}`} reduced={prefs?.reducedMotion} />
        <div className="roulette-side">
          <div className="history-strip">
            {g.history.slice().reverse().map((n, i) => (
              <span key={i} className={`hist ${colorOf(n)}`}>
                {n}
              </span>
            ))}
          </div>
          {g.phase === 'results' && (
            <div className={`result-num ${colorOf(g.result)}`}>
              <b>{g.result}</b>
              <span>{colorOf(g.result)}</span>
            </div>
          )}
          <div className="table-bets">
            {g.players.map((p) => (
              <p key={p.pid}>
                <b style={{ color: players[p.pid]?.color }}>{players[p.pid]?.name}</b> {p.bets.length ? `${p.bets.length} bet${p.bets.length > 1 ? 's' : ''} · ${rpShort(p.bets.reduce((t, b) => t + b.amount, 0))}` : 'no bets'}
                {g.ready.includes(p.pid) && betting && <em> · ready</em>}
                {g.phase === 'results' && p.won > 0 && <em className="won"> · won {rpShort(p.won)}</em>}
              </p>
            ))}
          </div>
        </div>
      </div>

      <div className={`layout ${betting ? '' : 'locked'}`}>
        <button className={`cell zero ${hot === 0 ? 'hot' : ''}`} onClick={() => clickNum(0)}>
          0<Marker k="n0" />
        </button>
        <div className="nums">
          {[3, 2, 1].map((rowTop) =>
            Array.from({ length: 12 }, (_, c) => {
              const n = c * 3 + rowTop;
              return (
                <button key={n} className={`cell ${colorOf(n)} ${first === n ? 'first' : ''} ${hot === n ? 'hot' : ''}`} onClick={() => clickNum(n)} style={{ gridRow: 4 - rowTop, gridColumn: c + 1 }}>
                  {n}
                  <Marker k={`n${n}`} />
                  {mode === 'street' && rowTop === 1 && <Marker k={`st${c + 1}`} />}
                </button>
              );
            })
          )}
        </div>
        <div className="cols">
          {[3, 2, 1].map((c) => (
            <button key={c} className="cell out" onClick={() => place({ type: 'column', c })}>
              2:1
              <Marker k={`c${c}`} />
            </button>
          ))}
        </div>
        <div className="dozens">
          {[1, 2, 3].map((d) => (
            <button key={d} className="cell out" onClick={() => place({ type: 'dozen', d })}>
              {['1st', '2nd', '3rd'][d - 1]} 12
              <Marker k={`d${d}`} />
            </button>
          ))}
        </div>
        <div className="outside">
          {[
            ['low', '1–18'],
            ['even', 'Even'],
            ['red', ''],
            ['black', ''],
            ['odd', 'Odd'],
            ['high', '19–36'],
          ].map(([t, l]) => (
            <button key={t} className={`cell out ${t === 'red' || t === 'black' ? 'diamond ' + t : ''}`} onClick={() => place({ type: t })}>
              {l || <i className="dmd" />}
              <Marker k={t} />
            </button>
          ))}
        </div>
        {Object.keys(onCell).some((k) => k.startsWith('s')) && (
          <div className="split-list">
            Splits:{' '}
            {Object.entries(onCell)
              .filter(([k]) => k.startsWith('s') && !k.startsWith('st'))
              .map(([k, v]) => (
                <span key={k} className={v.win ? 'win' : ''}>
                  {k.slice(1).replace('-', '/')} {v.mine ? rpShort(v.mine) : ''}
                </span>
              ))}
            {Object.entries(onCell)
              .filter(([k]) => k.startsWith('st'))
              .map(([k, v]) => (
                <span key={k} className={v.win ? 'win' : ''}>
                  Street {(+k.slice(2) - 1) * 3 + 1}–{+k.slice(2) * 3} {v.mine ? rpShort(v.mine) : ''}
                </span>
              ))}
          </div>
        )}
      </div>

      <div className="hud roulette-hud">
        {betting && (
          <div className="actions">
            <div className="act-row">
              <Seg value={mode} onChange={setMode} options={MODES} />
              <div className="chip-rack small">
                {DENOMS.map((d, i) => (
                  <button key={i} className={`rack-chip ${chip === i ? 'on' : ''}`} disabled={d > Math.min(bal, g.max) || d < g.min} onClick={() => (play('chip'), setChip(i))}>
                    <Chip i={i} size={36} />
                  </button>
                ))}
              </div>
              <span className="hud-note">
                {mode === 'split' ? (first == null ? 'Pick the first number' : `Now a number touching ${first}`) : mode === 'street' ? 'Click any number to bet its row of three' : `Chip ${rp(chipVal)}`}
              </span>
            </div>
            <div className="act-row">
              <span className="hud-title">
                On the table: {rp(myTotal)} <Countdown deadline={g.deadline} />
              </span>
              <Btn kind="dark" disabled={!myTotal} onClick={() => act({ type: 'clear' })}>
                Take back bets
              </Btn>
              <Btn kind="gold" size="lg" disabled={g.ready.includes(me)} onClick={() => act({ type: 'spin' })}>
                {g.ready.includes(me) ? 'Ready — waiting' : 'Ready to spin'}
              </Btn>
            </div>
            <p className="hud-note">
              Straight 35:1 · Split 17:1 · Street 11:1 · Dozen/Column 2:1 · Even-money 1:1 · Limits {rp(g.min)}–{rp(g.max)} per bet
            </p>
          </div>
        )}
        {g.phase === 'spinning' && <p className="hud-wait">No more bets…</p>}
        {g.phase === 'results' && (
          <RoundBanner
            title={`${g.result} ${colorOf(g.result)}`}
            lines={[mine?.won ? `You collect ${rp(mine.won)}` : myTotal ? 'Not this time' : 'You sat this spin out']}
            tone={mine?.won ? 'win' : myTotal ? 'lose' : 'neutral'}
            onNext={() => act({ type: 'next' })}
            nextLabel={g.nextReady.includes(me) ? 'Waiting for others…' : 'Place new bets'}
            deadline={g.deadline}
          />
        )}
      </div>
    </div>
  );
}
