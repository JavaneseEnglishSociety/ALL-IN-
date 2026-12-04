// money.js — Rupiah display for VIRTUAL chips.
//
// ALL IN chips are play tokens. They have NO cash value, cannot be bought,
// sold, cashed out, gifted or transferred between players. The Rupiah labels
// exist only so that amounts "feel" like real-world table stakes: every
// classic dollar denomination is converted at the mid-market rate below.
//
// Rate source: mid-market USD/IDR, 3 December 2026 (≈ 04:06 WIB).
// The rate is frozen into the game on purpose — chips are not money and never
// track the live market.

export const USD_IDR = 18300;
export const RATE_DATE = '3 Dec 2026';

// Dollar denominations used by casino chip sets, converted to Rupiah.
export const USD_DENOMS = [1, 5, 25, 100, 500, 1000];
export const DENOMS = USD_DENOMS.map((d) => d * USD_IDR);

export const usd = (dollars) => Math.round(dollars * USD_IDR);

// Chip colours per denomination (index matches DENOMS)
export const CHIP_STYLE = [
  { base: '#e9e1cf', edge: '#7d7468', ink: '#2b2722' }, // $1   ivory
  { base: '#8c2a2f', edge: '#e9e1cf', ink: '#f3ead8' }, // $5   burgundy
  { base: '#2f5d46', edge: '#e9e1cf', ink: '#f3ead8' }, // $25  felt green
  { base: '#1d1d22', edge: '#c9a55b', ink: '#e7cf94' }, // $100 black/gold
  { base: '#4b3a6b', edge: '#e9e1cf', ink: '#f3ead8' }, // $500 plum
  { base: '#b38a3e', edge: '#2a241b', ink: '#211b12' }, // $1000 gold
];

const nf = new Intl.NumberFormat('id-ID');

/** Full Rupiah: Rp18.300.000 */
export function rp(n) {
  const v = Math.round(n || 0);
  return (v < 0 ? '−Rp' : 'Rp') + nf.format(Math.abs(v));
}

/** Compact Rupiah for tight spaces: Rp18,3 jt / Rp1,8 M / Rp91,5 rb */
export function rpShort(n) {
  const v = Math.abs(Math.round(n || 0));
  const s = n < 0 ? '−' : '';
  const fmt = (x) => {
    const r = x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
    return nf.format(r);
  };
  if (v >= 1e12) return `${s}Rp${fmt(v / 1e12)} T`;
  if (v >= 1e9) return `${s}Rp${fmt(v / 1e9)} M`;
  if (v >= 1e6) return `${s}Rp${fmt(v / 1e6)} jt`;
  if (v >= 1e3) return `${s}Rp${fmt(v / 1e3)} rb`;
  return `${s}Rp${nf.format(v)}`;
}

/** Short chip face label: 18,3rb / 1,83jt */
export function chipLabel(n) {
  const v = Math.round(n);
  const f = (x) => nf.format(x >= 100 ? Math.round(x) : Math.round(x * 100) / 100);
  if (v >= 1e6) return f(v / 1e6) + 'jt';
  if (v >= 1e3) return f(v / 1e3) + 'rb';
  return String(v);
}

/** Break an amount into chip denominations (largest first) for stack display. */
export function toChips(amount, maxChips = 14) {
  let left = Math.max(0, Math.round(amount));
  const out = [];
  for (let i = DENOMS.length - 1; i >= 0 && out.length < maxChips; i--) {
    while (left >= DENOMS[i] && out.length < maxChips) {
      out.push(i);
      left -= DENOMS[i];
    }
  }
  if (out.length === 0 && amount > 0) out.push(0);
  return out;
}

/** Round a Rupiah amount down to a "clean" multiple (used for bet sliders). */
export function snap(amount, step = usd(1)) {
  return Math.floor(amount / step) * step;
}
