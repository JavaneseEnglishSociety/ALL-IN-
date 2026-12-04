// table.jsx — shared table furniture: seat layout, nameplates, bet controls
// with a draggable chip rack, flying-chip win animation, reaction bubbles.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Chip, ChipStack, Emote } from './art.jsx';
import { DENOMS, rp, rpShort, snap, usd } from './money.js';
import { TimerRing } from './ui.jsx';
import { play } from './sound.js';

/** Rotate seats so `me` sits at the bottom, then spread around an ellipse. */
export function seatLayout(pids, me, { rx = 44, ry = 38, cy = 49 } = {}) {
  if (typeof window !== 'undefined' && window.innerWidth < 700) {
    // narrow screens: push seats to the rim so the centre stays readable
    rx = Math.min(39, rx);
    ry = Math.min(44, ry + 5);
  }
  const n = pids.length;
  const start = Math.max(0, pids.indexOf(me));
  const out = {};
  for (let k = 0; k < n; k++) {
    const pid = pids[(start + k) % n];
    const a = (Math.PI / 2) + (k * 2 * Math.PI) / Math.max(n, 2);
    out[pid] = { x: 50 + rx * Math.cos(a), y: cy + ry * Math.sin(a), a };
  }
  return out;
}

export function useRoomPlayers(view) {
  return useMemo(() => Object.fromEntries((view?.room?.players || []).map((p) => [p.pid, p])), [view?.room?.players]);
}

export function Seat({ p, pos, active, deadline, total, tags = [], dim, children, youPid, cardsSlot, won, className = '' }) {
  if (!p) return null;
  return (
    <div className={`seat ${active ? 'active' : ''} ${dim ? 'dim' : ''} ${p.pid === youPid ? 'me' : ''} ${won ? 'won' : ''} ${pos.y < 45 ? 'upper' : ''} ${pos.x < 42 ? 'leftside' : ''} ${className}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
      {cardsSlot && <div className="seat-cards">{cardsSlot}</div>}
      <div className="seat-core">
        <TimerRing deadline={active ? deadline : null} total={total} size={54}>
          <Avatar avatar={p.avatar} color={p.color} name={p.name} size={46} />
        </TimerRing>
        <div className="nameplate">
          <span className="np-name">
            {p.name}
            {!p.connected && <i className="np-off" title="Disconnected" />}
          </span>
          <span className="np-bal">{rpShort(p.bal)}</span>
        </div>
        {tags.length > 0 && (
          <div className="seat-tags">
            {tags.map((t) => (
              <span key={t} className={`tag tag-${t.toLowerCase().replace(/[^a-z]/g, '')}`}>
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

/** Chips in front of a seat, placed on the line between the seat and the pot. */
export function BetSpot({ pos, amount, k = 0.4, label }) {
  if (!pos || !amount) return null;
  const x = pos.x + (50 - pos.x) * k;
  const y = pos.y + (50 - pos.y) * k;
  return (
    <div className="bet-spot" style={{ left: `${x}%`, top: `${y}%` }} key={amount}>
      <ChipStack amount={amount} size={20} max={6} />
      <span>{label || rpShort(amount)}</span>
    </div>
  );
}

export function DealerButton({ pos }) {
  if (!pos) return null;
  const x = pos.x + (pos.x < 42 ? -7.5 : 7.5);
  const y = pos.y + 7;
  return (
    <div className="dealer-btn" style={{ left: `${x}%`, top: `${y}%` }}>
      D
    </div>
  );
}

/** Chips flying from the pot to each winner when a round settles. */
export function WinFlight({ winners, layout, from = { x: 50, y: 46 }, keyId }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!winners?.length) return;
    setShow(true);
    play('chips');
    const t = setTimeout(() => setShow(false), 1600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyId]);
  if (!show) return null;
  return (
    <div className="winflight" aria-hidden>
      {winners.flatMap((pid) => {
        const to = layout[pid];
        if (!to) return [];
        return Array.from({ length: 7 }, (_, i) => (
          <span
            key={pid + i}
            className="fly-chip"
            style={{
              left: `${from.x}%`,
              top: `${from.y}%`,
              '--fx': `${from.x}%`,
              '--fy': `${from.y}%`,
              '--ex': `${to.x}%`,
              '--ey': `${to.y}%`,
              '--d': `${i * 60}ms`,
              '--rx': `${(i % 3) * 8 - 8}px`,
            }}
          >
            <Chip i={[3, 1, 2, 4, 0, 5, 1][i]} size={22} />
          </span>
        ));
      })}
    </div>
  );
}

export function Reactions({ reacts, layout, players }) {
  return (
    <div className="react-layer" aria-live="polite">
      {reacts.map((r) => {
        const pos = layout[r.pid];
        if (!pos) return null;
        return (
          <div key={r.id} className="react-bubble" style={{ left: `${pos.x}%`, top: `${pos.y}%` }} title={players[r.pid]?.name}>
            <Emote r={r.r} size={40} />
          </div>
        );
      })}
    </div>
  );
}

// ───────────── betting ─────────────
/**
 * Bet amount picker: click chips, drag chips onto the bet slip, quick buttons
 * or the slider. Validation still happens on the host.
 */
export function BetPicker({ value, setValue, min, max, quick = [], step = usd(1) }) {
  const slip = useRef(null);
  const [drag, setDrag] = useState(null);
  const clamp = (v) => Math.max(0, Math.min(max, Math.round(v)));
  const add = (amt) => {
    play('chip');
    setValue(clamp((value || 0) + amt));
  };

  const startDrag = (i) => (e) => {
    e.preventDefault();
    const pt = { x: e.clientX, y: e.clientY };
    setDrag({ i, ...pt, moved: false });
    const move = (ev) => setDrag((d) => d && { ...d, x: ev.clientX, y: ev.clientY, moved: d.moved || Math.hypot(ev.clientX - pt.x, ev.clientY - pt.y) > 6 });
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag((d) => {
        const r = slip.current?.getBoundingClientRect();
        const inside = r && ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 20 && ev.clientY <= r.bottom + 20;
        if (!d?.moved || inside) add(DENOMS[i]);
        return null;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const sliderMin = Math.min(min, max);
  return (
    <div className="betpicker">
      <div className="chip-rack" aria-label="Chip rack — click or drag onto the bet">
        {DENOMS.map((d, i) => (
          <button key={i} type="button" className="rack-chip" disabled={d > max} onPointerDown={startDrag(i)} title={`Add ${rp(d)}`}>
            <Chip i={i} size={40} />
          </button>
        ))}
      </div>
      <div className={`bet-slip ${drag?.moved ? 'drop-ready' : ''}`} ref={slip}>
        <ChipStack amount={value} size={22} max={8} />
        <div className="bs-amt">
          <b>{rp(value || 0)}</b>
          <small>{value ? '' : 'Drop chips here'}</small>
        </div>
        {value > 0 && (
          <button type="button" className="bs-clear" onClick={() => setValue(0)}>
            Clear
          </button>
        )}
      </div>
      <input
        type="range"
        className="bet-slider"
        min={sliderMin}
        max={max}
        step={Math.max(1, Math.min(step, Math.floor((max - sliderMin) / 50) || 1))}
        value={Math.max(sliderMin, Math.min(max, value || sliderMin))}
        onChange={(e) => setValue(+e.target.value)}
        aria-label="Bet amount"
      />
      <div className="quick-bets">
        {quick.map((q) => (
          <button key={q.label} type="button" disabled={q.value <= 0 || q.value > max} onClick={() => (play('chip'), setValue(clamp(q.value)))}>
            {q.label}
          </button>
        ))}
      </div>
      {drag?.moved && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <Chip i={drag.i} size={44} />
        </div>
      )}
    </div>
  );
}

export const snapBet = (v, min) => Math.max(min, snap(v, usd(1)));

/** Floating results banner shared by round-based games. */
export function RoundBanner({ title, lines = [], tone = 'neutral', onNext, nextLabel = 'Next round', deadline, waiting }) {
  return (
    <div className={`round-banner tone-${tone}`}>
      <h4>{title}</h4>
      {lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
      {onNext && (
        <div className="rb-actions">
          <button className="btn btn-gold btn-sm" onClick={onNext}>
            {nextLabel}
          </button>
          {waiting && <small>{waiting}</small>}
          {deadline && <AutoIn deadline={deadline} />}
        </div>
      )}
    </div>
  );
}

function AutoIn({ deadline }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return <small className="auto-in">auto in {n}s</small>;
}
