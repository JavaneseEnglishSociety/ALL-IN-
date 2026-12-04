# ALL IN

Private multiplayer card and casino party games for 2–8 friends, played browser-to-browser over PeerJS. Players use virtual chips only.

**Games:** Texas Hold'em · ALL IN (house original) · UNO · Blackjack · Liar's Dice · Cheat · Roulette · Baccarat · Higher or Lower

## Chips are play tokens, not money

- Every player has their own balance. It exists only inside a running room and the room's host controls it.
- Nothing can be bought, deposited, cashed out, gifted, traded or transferred between players. The ledger (`economy.js`) has **no transfer function**. A player's balance changes only when they place a bet or when a game round is settled.
- Amounts are shown in **Rupiah** for realism. The game takes classic dollar table stakes and converts them at a frozen rate of **1 USD = Rp18.300** (mid-market rate, 3 Dec 2026). Chip denominations $1 / $5 / $25 / $100 / $500 / $1000 become Rp18.300 / Rp91.500 / Rp457.500 / Rp1.830.000 / Rp9.150.000 / Rp18.300.000. The defaults are Rp18.300.000 starting chips with Rp91.500 / Rp183.000 blinds. The rate never updates live, because the chips are not money.

## Run it

```bash
npm install
npm run dev          # local development
npm run build        # dist/  → upload to GitHub Pages or any static host
SINGLE=1 npm run build   # dist-single/index.html → one self-contained file
```

All source files sit flat in this folder.

### Deploy to GitHub Pages
Run `npm run build`, then publish the contents of `dist/`. You can also publish `dist-single/index.html` on its own as `index.html`. Paths are relative, so the game works from a sub-path such as `/all-in/`.

## How multiplayer works

- **Host-authoritative.** The room creator's browser runs `RoomManager` (`room.js`) and every game engine (`games-*.js`). Other players send requests like "raise to X" or "play card 17". The host validates each one: whose turn it is, the game phase, card ownership, the bet amount and the available chips.
- **Private information stays private.** Each engine's `view(state, pid)` builds a fresh public view and adds only that player's own cards or dice. Deck order, the shoe, other players' hole cards and hidden dice never leave the host.
- **PeerJS broker.** By default, the free public PeerJS server introduces players to each other, and game traffic then flows directly between browsers. For LAN play or a self-hosted `peerjs` server, open the site once with `?peer=host:port` (or `?peer=default` to switch back).
- **Resilience:**
  - Duplicate or replayed actions are dropped (action ids).
  - Stale snapshots are ignored (sequence numbers).
  - Invalid messages are rejected.
  - Players are rate-limited.
  - Heartbeats detect silent drops.
- **Reconnect.** A player who reloads rejoins the same seat with the same chips, via a saved session id that is SHA-256-hashed before it is sent. If the host reloads within 15 minutes, their saved room is restored and everyone reconnects.
- **Host migration.** If the host disappears for good, the earliest-joined remaining player rebuilds the room from the last public snapshot. Hidden information lived only on the old host, so an unfinished round cannot be resumed honestly. It is voided, and balances return to the last settled snapshot.

### Security note
This protects the game from a cheating *player*, not from a cheating *host*. The host's browser holds the deck and the ledger, and with no trusted central server a determined host could alter their own copy. ALL IN is built for casual private rooms between friends.

## Statistics
Profiles, match history and statistics are stored in **this browser only** (LocalStorage). There are no accounts, so they do not sync across devices, and clearing site data erases them.

## File map

| File | Role |
|---|---|
| `money.js` | Rupiah conversion and formatting, chip denominations |
| `cards.js` | Crypto-random shuffle, Hold'em / 3-card / Blackjack / Baccarat evaluators, shoes |
| `economy.js` | Ledger (BettingEngine), bet checks, side pots, pot awards |
| `gamekit.js` | Engine contract and shared helpers |
| `games-*.js` | One host-side engine per game |
| `games.js` | Registry and library metadata |
| `room.js` | RoomManager / GameStateManager: players, settings, rotation, rematch, views |
| `net.js` | PeerConnectionManager, HostManager, ClientManager, EventManager, migration |
| `session.js` | React hook tying networking to the UI |
| `store.js`, `sound.js` | Local profile/stats, synthesised sound effects |
| `art.jsx`, `ui.jsx`, `table.jsx`, `chat.jsx` | Graphics, primitives, table furniture, chat |
| `screens.jsx`, `room-lobby.jsx`, `shell.jsx`, `view-*.jsx`, `App.jsx` | Screens and game tables |
| `styles.css` | The design system |

## ALL IN — house rules
1. Everyone antes and gets three private cards. One shared card, the **Spark**, is turned face up.
2. Your hand is the best three cards out of your three plus the Spark, ranked Straight Flush › Trips › Straight › Flush › Pair › High Card.
3. There is one no-limit betting round (side pots apply). When you bet, you can **claim** a hand rank, truthfully or as a bluff.
4. **Challenge** the latest claim on your turn. You match the bet, then the claimant's cards are shown. If the claim was true, you fold. If it was a bluff, they fold.
5. Each player has two **tokens** per hand, usable one per turn:
   - **Peek** at an opponent's card
   - **Expose** one of an opponent's cards to the table
   - **Swap** the Spark (once per hand)
   - **Shield** yourself from Expose and Challenge
   - **Double** the current bet
6. The best hand at showdown wins the pot.
