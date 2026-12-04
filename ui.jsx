// ui.jsx — shared interface primitives.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { play } from './sound.js';
import { rp, USD_IDR, RATE_DATE } from './money.js';

export function Btn({ children, kind = 'ghost', size, onClick, disabled, className = '', title, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={`btn btn-${kind} ${size ? 'btn-' + size : ''} ${className}`}
      disabled={disabled}
      title={title}
      onClick={(e) => {
        if (disabled) return;
        play('click');
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          <h3>{title}</h3>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Toggle({ on, onChange, label, disabled }) {
  return (
    <label className={`toggle ${disabled ? 'disabled' : ''}`}>
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={on} className={`tg ${on ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!on)}>
        <i />
      </button>
    </label>
  );
}

export function Seg({ value, options, onChange, disabled }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} disabled={disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Rupiah number input with a live formatted preview. */
export function MoneyField({ label, value, onChange, disabled, hint }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="money-input">
        <em>Rp</em>
        <input
          inputMode="numeric"
          value={txt}
          disabled={disabled}
          onChange={(e) => setTxt(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={() => onChange(Number(txt) || 0)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      <small>{hint || rp(value)}</small>
    </label>
  );
}

export function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

/** Countdown ring around content (turn timers). */
export function TimerRing({ deadline, total = 30000, size = 56, children }) {
  const now = useNow(200);
  const left = Math.max(0, (deadline || 0) - now);
  const frac = deadline ? Math.min(1, left / total) : 0;
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div className="timer-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <circle cx="50" cy="50" r={r} className="tr-bg" />
        {deadline ? <circle cx="50" cy="50" r={r} className={`tr-fg ${frac < 0.25 ? 'low' : ''}`} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} /> : null}
      </svg>
      <div className="tr-in">{children}</div>
    </div>
  );
}

export function Countdown({ deadline }) {
  const now = useNow(250);
  if (!deadline) return null;
  const s = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className={`countdown ${s <= 5 ? 'low' : ''}`}>{s}s</span>;
}

export function Toasts({ list }) {
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** The standing reminder that chips are play money. */
export function VirtualNote({ compact }) {
  return compact ? (
    <span className="vnote" title={`Amounts shown in Rupiah at 1 USD = ${rp(USD_IDR)} (${RATE_DATE}). Virtual chips only.`}>
      Virtual chips · no cash value
    </span>
  ) : (
    <p className="vnote-long">
      Chips are <b>virtual play tokens</b>. Amounts are shown in Rupiah using classic dollar table stakes converted at 1&nbsp;USD&nbsp;=&nbsp;{rp(USD_IDR)} ({RATE_DATE}). They have
      no cash value, cannot be bought, cashed out, gifted or transferred to another player, and reset when a room closes.
    </p>
  );
}
