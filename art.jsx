// art.jsx — the game's custom graphics: cards, card backs, chips, avatars,
// emotes, dice, UNO cards and the ALL IN mark. Everything is SVG/CSS — no
// emoji artwork, no image files.
import React from 'react';
import { rankLabel, isRed } from './cards.js';
import { CHIP_STYLE, DENOMS, chipLabel, toChips } from './money.js';

// ───────────── suits ─────────────
const SUIT_PATH = {
  s: 'M50 6C38 26 10 40 10 62c0 13 10 22 22 22 7 0 12-3 15-7-1 7-4 13-9 17h24c-5-4-8-10-9-17 3 4 8 7 15 7 12 0 22-9 22-22C90 40 62 26 50 6z',
  h: 'M50 92C40 80 8 60 8 34 8 20 19 9 32 9c8 0 14 4 18 11 4-7 10-11 18-11 13 0 24 11 24 25 0 26-32 46-42 58z',
  d: 'M50 4 86 50 50 96 14 50z',
  c: 'M50 8c-11 0-20 9-20 20 0 4 1 8 3 11-3-2-6-3-10-3C12 36 4 45 4 56s8 20 19 20c8 0 14-4 18-10-1 9-5 17-11 22h40c-6-5-10-13-11-22 4 6 10 10 18 10 11 0 19-9 19-20s-8-20-19-20c-4 0-7 1-10 3 2-3 3-7 3-11 0-11-9-20-20-20z',
};
export function Suit({ s, size = 14, color }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="suit" aria-hidden>
      <path d={SUIT_PATH[s]} fill={color || (isRed(s) ? 'var(--card-red)' : 'var(--card-black)')} />
    </svg>
  );
}
const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

// pip layouts for number cards (x%, y%, flipped)
const PIPS = {
  2: [[50, 18], [50, 82, 1]],
  3: [[50, 18], [50, 50], [50, 82, 1]],
  4: [[30, 18], [70, 18], [30, 82, 1], [70, 82, 1]],
  5: [[30, 18], [70, 18], [50, 50], [30, 82, 1], [70, 82, 1]],
  6: [[30, 18], [70, 18], [30, 50], [70, 50], [30, 82, 1], [70, 82, 1]],
  7: [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [30, 82, 1], [70, 82, 1]],
  8: [[30, 18], [70, 18], [50, 34], [30, 50], [70, 50], [50, 66, 1], [30, 82, 1], [70, 82, 1]],
  9: [[30, 16], [70, 16], [30, 39], [70, 39], [50, 50], [30, 61, 1], [70, 61, 1], [30, 84, 1], [70, 84, 1]],
  10: [[30, 16], [70, 16], [50, 28], [30, 39], [70, 39], [30, 61, 1], [70, 61, 1], [50, 72, 1], [30, 84, 1], [70, 84, 1]],
};

/** A playing card. card = {r,s} or null (face down). */
export function PlayingCard({ card, size = 'md', className = '', style, deal, onClick, selected, dim, glow }) {
  if (!card) return <CardBack size={size} className={className} style={style} deal={deal} />;
  const red = isRed(card.s);
  const face = card.r >= 11 && card.r <= 13;
  return (
    <div
      className={`pcard pcard-${size} ${red ? 'red' : ''} ${deal ? 'dealt' : ''} ${selected ? 'sel' : ''} ${dim ? 'dim' : ''} ${glow ? 'glow' : ''} ${onClick ? 'clickable' : ''} ${className}`}
      style={{ ...style, '--deal-delay': deal ? `${deal}ms` : undefined }}
      onClick={onClick}
      role={onClick ? 'button' : 'img'}
      aria-label={`${rankLabel(card.r)} of ${SUIT_NAME[card.s]}`}
    >
      <div className="pc-corner tl">
        <span className="pc-rank">{rankLabel(card.r)}</span>
        <Suit s={card.s} size={size === 'sm' ? 9 : 12} />
      </div>
      <div className="pc-corner br">
        <span className="pc-rank">{rankLabel(card.r)}</span>
        <Suit s={card.s} size={size === 'sm' ? 9 : 12} />
      </div>
      <div className="pc-center">
        {face ? (
          <div className="pc-face">
            <svg viewBox="0 0 60 84" className="pc-face-frame" aria-hidden>
              <rect x="3" y="3" width="54" height="78" rx="3" fill="none" stroke="currentColor" strokeWidth="1" opacity=".55" />
              <rect x="7" y="7" width="46" height="70" rx="2" fill="none" stroke="currentColor" strokeWidth=".6" opacity=".35" />
              <path d="M30 14l4 6 6-3-2 7H22l-2-7 6 3z" fill="var(--gold)" opacity=".9" />
              <path d="M10 42h40M30 30v24" stroke="currentColor" strokeWidth=".5" opacity=".25" />
            </svg>
            <span className="pc-face-letter">{rankLabel(card.r)}</span>
            <Suit s={card.s} size={size === 'sm' ? 10 : 16} />
          </div>
        ) : card.r === 14 ? (
          <Suit s={card.s} size={size === 'lg' ? 46 : size === 'sm' ? 18 : 32} />
        ) : size === 'sm' ? (
          <Suit s={card.s} size={18} />
        ) : (
          <div className="pc-pips">
            {PIPS[card.r].map(([x, y, f], i) => (
              <span key={i} style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%,-50%) ${f ? 'rotate(180deg)' : ''}` }}>
                <Suit s={card.s} size={size === 'lg' ? 15 : 11} />
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CardBack({ size = 'md', className = '', style, deal }) {
  return (
    <div
      className={`pcard pcard-${size} back ${deal ? 'dealt' : ''} ${className}`}
      style={{ ...style, '--deal-delay': deal ? `${deal}ms` : undefined }}
      aria-label="face-down card"
    >
      <svg viewBox="0 0 60 84" preserveAspectRatio="none" className="cb-art" aria-hidden>
        <defs>
          <pattern id="cbp" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#6d1f25" />
            <path d="M0 4h8M4 0v8" stroke="#8c2a2f" strokeWidth="1.4" />
            <circle cx="4" cy="4" r="1" fill="#c9a55b" opacity=".55" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="60" height="84" fill="#5a1a1f" />
        <rect x="4" y="4" width="52" height="76" rx="2" fill="url(#cbp)" stroke="#c9a55b" strokeOpacity=".6" strokeWidth=".8" />
        <circle cx="30" cy="42" r="11" fill="#5a1a1f" stroke="#c9a55b" strokeWidth=".8" />
        <text x="30" y="45.5" textAnchor="middle" fontSize="8.5" fontFamily="Fraunces, Georgia, serif" fill="#e7cf94" fontWeight="700">AI</text>
      </svg>
    </div>
  );
}

// ───────────── chips ─────────────
export function Chip({ i = 0, size = 34, className = '', onPointerDown, onClick, title, style }) {
  const st = CHIP_STYLE[i];
  const inserts = Array.from({ length: 6 }, (_, k) => k * 60);
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`chip ${className}`}
      onPointerDown={onPointerDown}
      onClick={onClick}
      style={style}
      role={onClick ? 'button' : 'img'}
      aria-label={title || chipLabel(DENOMS[i])}
    >
      <circle cx="50" cy="50" r="48" fill={st.base} />
      {inserts.map((a) => (
        <rect key={a} x="44" y="2" width="12" height="16" rx="2" fill={st.edge} transform={`rotate(${a} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="35" fill="none" stroke={st.edge} strokeWidth="2" strokeDasharray="4 3" opacity=".8" />
      <circle cx="50" cy="50" r="29" fill={st.base} stroke="rgba(0,0,0,.25)" strokeWidth="1.5" />
      <text x="50" y="56" textAnchor="middle" fontSize={chipLabel(DENOMS[i]).length > 5 ? 15 : 18} fontWeight="800" fill={st.ink} fontFamily="Manrope, system-ui, sans-serif">
        {chipLabel(DENOMS[i])}
      </text>
      <circle cx="50" cy="50" r="48" fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="2" />
    </svg>
  );
}

/** A small physical-looking stack (or two) representing an amount. */
export function ChipStack({ amount, size = 22, max = 10, className = '' }) {
  const chips = toChips(amount, max * 2);
  if (!amount) return null;
  const cols = [chips.slice(0, max), chips.slice(max)].filter((c) => c.length);
  return (
    <div className={`chipstack ${className}`} aria-hidden>
      {cols.map((col, ci) => (
        <div className="cs-col" key={ci} style={{ height: size + (col.length - 1) * 3.2 }}>
          {col.map((d, k) => (
            <span key={k} className="cs-chip" style={{ bottom: k * 3.2 }}>
              <Chip i={d} size={size} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

// ───────────── avatars: twelve art-deco medallions ─────────────
const MOTIFS = [
  (c) => <g>{Array.from({ length: 12 }, (_, i) => <path key={i} d="M50 50 L47 4 L53 4z" fill={c} opacity=".5" transform={`rotate(${i * 30} 50 50)`} />)}</g>,
  (c) => <g fill="none" stroke={c} strokeWidth="4" opacity=".55">{[0, 1, 2, 3].map((i) => <path key={i} d={`M0 ${30 + i * 14} L50 ${10 + i * 14} L100 ${30 + i * 14}`} />)}</g>,
  (c) => <g fill="none" stroke={c} strokeWidth="3.5" opacity=".5">{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M0 ${22 + i * 14} q12 -8 25 0 t25 0 t25 0 t25 0`} />)}</g>,
  (c) => <g fill={c} opacity=".45">{Array.from({ length: 25 }, (_, i) => <rect key={i} x={(i % 5) * 22 - 4} y={Math.floor(i / 5) * 22 - 4} width="10" height="10" transform={`rotate(45 ${(i % 5) * 22 + 1} ${Math.floor(i / 5) * 22 + 1})`} />)}</g>,
  (c) => <g fill="none" stroke={c} strokeWidth="3" opacity=".5">{[10, 20, 30, 40].map((r) => <circle key={r} cx="50" cy="50" r={r} />)}</g>,
  (c) => <g fill={c} opacity=".45">{[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d="M50 100 L40 10 A40 40 0 0 1 60 10z" transform={`rotate(${-54 + i * 18} 50 100)`} />)}</g>,
  (c) => <g fill={c} opacity=".4">{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={i * 18} y="0" width="8" height="100" transform="rotate(20 50 50)" />)}</g>,
  (c) => <g fill={c} opacity=".5">{Array.from({ length: 36 }, (_, i) => <circle key={i} cx={(i % 6) * 18 + 5} cy={Math.floor(i / 6) * 18 + 5} r="3.2" />)}</g>,
  (c) => <g><circle cx="58" cy="44" r="30" fill={c} opacity=".45" /><circle cx="70" cy="36" r="26" fill="var(--av-bg)" /></g>,
  (c) => <g fill={c} opacity=".5"><path d="M50 8l10 30h32l-26 19 10 31-26-19-26 19 10-31L8 38h32z" /></g>,
  (c) => <g stroke={c} strokeWidth="2.5" opacity=".45">{[0, 1, 2, 3, 4, 5].map((i) => <g key={i}><path d={`M${i * 18} 0v100`} /><path d={`M0 ${i * 18}h100`} /></g>)}</g>,
  (c) => <g fill={c} opacity=".45">{[0, 1, 2, 3].map((i) => <path key={i} d={`M${i * 28 - 6} 100 L${i * 28 + 8} 60 L${i * 28 + 22} 100z`} />)}{[0, 1, 2].map((i) => <path key={'u' + i} d={`M${i * 28 + 8} 0 L${i * 28 + 22} 40 L${i * 28 + 36} 0z`} />)}</g>,
];

export function Avatar({ avatar = 0, color = '#8c2a2f', name = '?', size = 44, ring, className = '' }) {
  const id = `av${avatar}${color.slice(1)}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`avatar ${ring ? 'ring-' + ring : ''} ${className}`} style={{ '--av-bg': '#1a1816' }} aria-label={name}>
      <defs>
        <clipPath id={id}>
          <circle cx="50" cy="50" r="46" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="49" fill="#1a1816" />
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill="#1a1816" />
        {MOTIFS[avatar % MOTIFS.length](color)}
      </g>
      <circle cx="50" cy="50" r="46" fill="none" stroke={color} strokeWidth="2.5" />
      <circle cx="50" cy="50" r="22" fill="#141312" stroke={color} strokeOpacity=".7" strokeWidth="1.5" />
      <text x="50" y="58" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="24" fontWeight="600" fill="#efe6d2">
        {(name || '?').trim().charAt(0).toUpperCase()}
      </text>
    </svg>
  );
}

export const AVATAR_COLORS = ['#8c2a2f', '#2f5d46', '#b38a3e', '#4b3a6b', '#1f4f6b', '#a4552c', '#5c6b2f', '#7a6a58'];

// ───────────── logo ─────────────
export function Logo({ size = 1 }) {
  return (
    <div className="logo" style={{ fontSize: `${size}em` }}>
      <svg viewBox="0 0 64 64" className="logo-mark" aria-hidden>
        <circle cx="32" cy="32" r="30" fill="#6d1f25" />
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x="29" y="2" width="6" height="8" rx="1" fill="#efe6d2" transform={`rotate(${i * 45} 32 32)`} />
        ))}
        <circle cx="32" cy="32" r="20" fill="#141312" stroke="#c9a55b" strokeWidth="1.5" />
        <path d={SUIT_PATH.s} transform="translate(20 19) scale(.24)" fill="#c9a55b" />
      </svg>
      <span className="logo-word">
        ALL<em>IN</em>
      </span>
    </div>
  );
}

// ───────────── emotes ─────────────
export const EMOTES = [
  { id: 'laugh', label: 'Laugh' },
  { id: 'shock', label: 'Shock' },
  { id: 'sus', label: 'Suspicious' },
  { id: 'nice', label: 'Nice' },
  { id: 'gg', label: 'GG' },
  { id: 'fire', label: 'On fire' },
];
export function Emote({ r, size = 34 }) {
  const s = { stroke: '#211b16', strokeWidth: 5, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
  const body = {
    laugh: (<g {...s}><path d="M30 42q6-7 12 0M58 42q6-7 12 0" /><path d="M30 58q20 22 40 0z" fill="#211b16" /></g>),
    shock: (<g {...s}><circle cx="37" cy="42" r="5" fill="#211b16" /><circle cx="63" cy="42" r="5" fill="#211b16" /><ellipse cx="50" cy="66" rx="8" ry="10" fill="#211b16" /></g>),
    sus: (<g {...s}><path d="M28 40h16M56 40h16" /><circle cx="40" cy="45" r="3" fill="#211b16" /><circle cx="68" cy="45" r="3" fill="#211b16" /><path d="M38 66h24" /></g>),
    nice: (<g {...s}><path d="M32 52l12 12 24-28" strokeWidth="7" /></g>),
    gg: (<text x="50" y="62" textAnchor="middle" fontSize="34" fontWeight="900" fontFamily="Fraunces, Georgia, serif" fill="#211b16">GG</text>),
    fire: (<path d="M50 20c4 14 18 20 18 38a18 18 0 0 1-36 0c0-9 5-14 8-18 1 6 4 9 7 10-2-10 0-20 3-30z" fill="#211b16" />),
  }[r];
  const bg = { laugh: '#e7cf94', shock: '#efe6d2', sus: '#c9a55b', nice: '#9fc4a6', gg: '#e9e1cf', fire: '#e2a072' }[r] || '#efe6d2';
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="emote" aria-label={r}>
      <circle cx="50" cy="50" r="46" fill={bg} stroke="#211b16" strokeWidth="3" />
      {body}
    </svg>
  );
}

// ───────────── dice ─────────────
const DPIPS = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]] };
export function Die({ v, size = 44, rolling, hidden, hl, className = '', style }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`die ${rolling ? 'rolling' : ''} ${hl ? 'hl' : ''} ${className}`} style={style} aria-label={hidden ? 'hidden die' : `die ${v}`}>
      <rect x="4" y="4" width="92" height="92" rx="20" fill={hidden ? '#2a2724' : '#efe6d2'} stroke={hl ? '#c9a55b' : 'rgba(0,0,0,.4)'} strokeWidth={hl ? 6 : 3} />
      {hidden ? (
        <text x="50" y="64" textAnchor="middle" fontSize="40" fill="#5f5850" fontFamily="Fraunces, Georgia, serif">?</text>
      ) : (
        (DPIPS[v] || []).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="9" fill={v === 1 ? '#8c2a2f' : '#1c1a18'} />)
      )}
    </svg>
  );
}

// ───────────── UNO ─────────────
const UNO_COLOR = { r: '#c2413a', y: '#e0b23c', g: '#3f8a57', b: '#2f6fae', w: '#1c1a18' };
const UNO_LABEL = { skip: '⊘', rev: '⇄', d2: '+2', wild: 'W', wd4: '+4' };
export const unoColorHex = (c) => UNO_COLOR[c];

function UnoSymbol({ v, big }) {
  if (v === 'skip')
    return (
      <svg viewBox="0 0 40 40" width={big ? 40 : 14} height={big ? 40 : 14} aria-hidden>
        <circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" strokeWidth="5" />
        <path d="M10 30L30 10" stroke="currentColor" strokeWidth="5" />
      </svg>
    );
  if (v === 'rev')
    return (
      <svg viewBox="0 0 40 40" width={big ? 40 : 14} height={big ? 40 : 14} aria-hidden>
        <path d="M8 16h20l-6-6M32 24H12l6 6" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return <span>{UNO_LABEL[v] || v}</span>;
}

export function UnoCard({ card, back, size = 'md', onClick, playable, dim, deal, className = '', style }) {
  if (back || !card)
    return (
      <div className={`uno uno-${size} uno-back ${deal ? 'dealt' : ''} ${className}`} style={style}>
        <div className="uno-oval">
          <svg viewBox="0 0 60 30" className="uno-back-word" aria-hidden>
            <text x="30" y="20" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontStyle="italic" fontWeight="800" fontSize="15" fill="#e7cf94">
              ALL IN
            </text>
          </svg>
        </div>
      </div>
    );
  const wild = card.c === 'w';
  return (
    <div
      className={`uno uno-${size} ${wild ? 'wild' : ''} ${playable ? 'playable' : ''} ${dim ? 'dim' : ''} ${deal ? 'dealt' : ''} ${onClick ? 'clickable' : ''} ${className}`}
      style={{ '--uc': UNO_COLOR[card.c], ...style }}
      onClick={onClick}
      role={onClick ? 'button' : 'img'}
      aria-label={`${wild ? '' : { r: 'red', y: 'yellow', g: 'green', b: 'blue' }[card.c] + ' '}${card.v}`}
    >
      {wild && (
        <svg viewBox="0 0 100 140" className="uno-wildbg" preserveAspectRatio="none" aria-hidden>
          <path d="M50 70 L50 0 L100 0 L100 70z" fill={UNO_COLOR.r} />
          <path d="M50 70 L100 70 L100 140 L50 140z" fill={UNO_COLOR.y} />
          <path d="M50 70 L50 140 L0 140 L0 70z" fill={UNO_COLOR.g} />
          <path d="M50 70 L0 70 L0 0 L50 0z" fill={UNO_COLOR.b} />
        </svg>
      )}
      <span className="uno-corner tl"><UnoSymbol v={card.v} /></span>
      <span className="uno-corner br"><UnoSymbol v={card.v} /></span>
      <div className="uno-oval">
        <span className="uno-big"><UnoSymbol v={card.v} big /></span>
      </div>
    </div>
  );
}
