// games.js — game registry + library metadata.
import { poker } from './games-poker.js';
import { blackjack } from './games-blackjack.js';
import { uno } from './games-uno.js';
import { liarsDice } from './games-dice.js';
import { cheat } from './games-cheat.js';
import { roulette } from './games-roulette.js';
import { hilo } from './games-hilo.js';
import { baccarat } from './games-baccarat.js';
import { allIn } from './games-allin.js';

export const ENGINES = { poker, blackjack, uno, dice: liarsDice, cheat, roulette, hilo, baccarat, allin: allIn };

export const LIBRARY = [
  { id: 'poker', title: "Texas Hold'em", kind: 'Cards · Betting', blurb: 'No-limit, side pots, real showdowns. The centrepiece of the room.', players: '2–8', accent: '#2f5d46' },
  { id: 'allin', title: 'ALL IN', kind: 'House original', blurb: 'Three cards, one Spark, claims you can be called on, and tokens that bend the rules.', players: '2–8', accent: '#8c2a2f' },
  { id: 'uno', title: 'UNO', kind: 'Party · Cards', blurb: 'Full deck, Wild Draw Four challenges, and getting caught without calling UNO.', players: '2–8', accent: '#b8892f' },
  { id: 'blackjack', title: 'Blackjack', kind: 'House table', blurb: 'Six-deck shoe. Double, split, insurance. Dealer stands on soft 17.', players: '1–7', accent: '#23473a' },
  { id: 'dice', title: "Liar's Dice", kind: 'Bluffing · Dice', blurb: 'Five hidden dice each. Bid high, call liar, lose a die.', players: '2–8', accent: '#5a3b2a' },
  { id: 'cheat', title: 'Cheat', kind: 'Bluffing · Cards', blurb: 'Lay cards face down and lie with a straight face. Anyone can call it.', players: '3–8', accent: '#4b3a6b' },
  { id: 'roulette', title: 'Roulette', kind: 'House table', blurb: 'Single-zero European wheel. Inside and outside bets.', players: '1–8', accent: '#6e1f25' },
  { id: 'baccarat', title: 'Baccarat', kind: 'House table', blurb: 'Punto banco with the full third-card tableau.', players: '1–8', accent: '#1f3a4d' },
  { id: 'hilo', title: 'Higher or Lower', kind: 'Quick fire', blurb: 'Call the next card. True odds, streak bonuses.', players: '1–8', accent: '#3d4a2a' },
];

export const gameMeta = (id) => LIBRARY.find((g) => g.id === id);
