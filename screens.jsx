// screens.jsx — main lobby, game library, profile & statistics, settings,
// room creation form.
import React, { useEffect, useMemo, useState } from 'react';
import { Play, Plus, LogIn, Zap, LibraryBig, UserRound, Settings2, Volume2, VolumeX, Trophy, Flame, Users, Clock } from 'lucide-react';
import { Logo, Avatar, AVATAR_COLORS, PlayingCard, CardBack, Chip, ChipStack, Die, UnoCard } from './art.jsx';
import { Btn, Modal, Toggle, Seg, MoneyField, VirtualNote } from './ui.jsx';
import { LIBRARY, gameMeta } from './games.js';
import { DEFAULT_SETTINGS } from './room.js';
import { rp, rpShort, usd, USD_IDR, RATE_DATE } from './money.js';
import { load, setProfile, setPrefs, favoriteGame, resetStats } from './store.js';
import { setAmbience } from './sound.js';

// ───────────── mini illustrations used in the library / carousel ─────────────
export function GameArt({ id }) {
  switch (id) {
    case 'poker':
      return (
        <div className="gart gart-poker">
          <PlayingCard card={{ r: 14, s: 's' }} size="sm" style={{ transform: 'rotate(-10deg)' }} />
          <PlayingCard card={{ r: 13, s: 'h' }} size="sm" style={{ transform: 'rotate(8deg) translate(-14px, 2px)' }} />
          <ChipStack amount={usd(160)} size={18} max={5} />
        </div>
      );
    case 'allin':
      return (
        <div className="gart gart-allin">
          <CardBack size="sm" style={{ transform: 'rotate(-12deg)' }} />
          <CardBack size="sm" style={{ transform: 'rotate(0deg) translate(-16px,-4px)' }} />
          <PlayingCard card={{ r: 7, s: 'd' }} size="sm" style={{ transform: 'rotate(12deg) translate(-30px, 0)' }} />
          <span className="spark-dot" />
        </div>
      );
    case 'uno':
      return (
        <div className="gart gart-uno">
          <UnoCard card={{ c: 'r', v: '7' }} size="xs" style={{ transform: 'rotate(-14deg)' }} />
          <UnoCard card={{ c: 'b', v: 'rev' }} size="xs" style={{ transform: 'rotate(0) translate(-12px,-6px)' }} />
          <UnoCard card={{ c: 'w', v: 'wd4' }} size="xs" style={{ transform: 'rotate(14deg) translate(-24px,0)' }} />
        </div>
      );
    case 'blackjack':
      return (
        <div className="gart">
          <PlayingCard card={{ r: 14, s: 'c' }} size="sm" style={{ transform: 'rotate(-6deg)' }} />
          <PlayingCard card={{ r: 12, s: 'd' }} size="sm" style={{ transform: 'rotate(6deg) translate(-18px, 4px)' }} />
          <Chip i={3} size={30} />
        </div>
      );
    case 'dice':
      return (
        <div className="gart">
          <Die v={5} size={34} style={{ transform: 'rotate(-12deg)' }} />
          <Die v={2} size={34} style={{ transform: 'rotate(10deg)' }} />
          <Die hidden size={34} />
        </div>
      );
    case 'cheat':
      return (
        <div className="gart">
          {[0, 1, 2].map((i) => (
            <CardBack key={i} size="sm" style={{ transform: `rotate(${i * 9 - 9}deg) translate(${-i * 16}px, 0)` }} />
          ))}
        </div>
      );
    case 'roulette':
      return (
        <div className="gart gart-roulette">
          <svg viewBox="-50 -50 100 100" width="74" height="74" aria-hidden>
            {Array.from({ length: 18 }, (_, i) => (
              <path key={i} d="M0 0 L0 -46 A46 46 0 0 1 15.7 -43.2z" fill={i === 0 ? '#2f6b4a' : i % 2 ? '#8c2a2f' : '#161413'} transform={`rotate(${i * 20})`} />
            ))}
            <circle r="26" fill="#2a1a11" stroke="#c9a55b" />
            <circle r="5" fill="#c9a55b" />
            <circle cx="0" cy="-36" r="4" fill="#efe6d2" />
          </svg>
        </div>
      );
    case 'baccarat':
      return (
        <div className="gart">
          <PlayingCard card={{ r: 9, s: 'h' }} size="sm" style={{ transform: 'rotate(-8deg)' }} />
          <PlayingCard card={{ r: 8, s: 's' }} size="sm" style={{ transform: 'rotate(8deg) translate(-12px, 2px)' }} />
        </div>
      );
    case 'hilo':
      return (
        <div className="gart">
          <PlayingCard card={{ r: 6, s: 'c' }} size="sm" />
          <span className="hilo-arrow">↑↓</span>
          <CardBack size="sm" />
        </div>
      );
    default:
      return null;
  }
}

// ───────────── first-run profile ─────────────
export function ProfileEditor({ onDone, initial }) {
  const [name, setName] = useState(initial?.name || '');
  const [avatar, setAvatar] = useState(initial?.avatar ?? 0);
  const [color, setColor] = useState(initial?.color || AVATAR_COLORS[0]);
  const ok = name.trim().length >= 2;
  return (
    <div className="profile-editor">
      <div className="pe-preview">
        <Avatar avatar={avatar} color={color} name={name || '?'} size={96} />
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 16))} placeholder="Your table name" autoFocus aria-label="Name" />
      </div>
      <div className="pe-grid">
        {Array.from({ length: 12 }, (_, i) => (
          <button key={i} className={avatar === i ? 'on' : ''} onClick={() => setAvatar(i)} aria-label={`Medallion ${i + 1}`}>
            <Avatar avatar={i} color={color} name={name || '?'} size={48} />
          </button>
        ))}
      </div>
      <div className="pe-colors">
        {AVATAR_COLORS.map((c) => (
          <button key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Colour ${c}`} />
        ))}
      </div>
      <Btn
        kind="gold"
        size="lg"
        disabled={!ok}
        onClick={() => {
          setProfile({ name: name.trim(), avatar, color });
          onDone?.();
        }}
      >
        Save profile
      </Btn>
      <p className="fine">Stored only in this browser. No account, no email.</p>
    </div>
  );
}

// ───────────── create room form ─────────────
export function CreateRoomForm({ onCreate, initialGame = 'poker', busy }) {
  const [s, setS] = useState({ ...DEFAULT_SETTINGS, game: initialGame, roomName: `${load().profile.name || 'My'}'s table` });
  const set = (k) => (v) => setS((o) => ({ ...o, [k]: v }));
  const g = s.game;
  return (
    <div className="create-form">
      <label className="field">
        <span className="field-label">Room name</span>
        <input value={s.roomName} onChange={(e) => set('roomName')(e.target.value.slice(0, 28))} />
      </label>
      <div className="field">
        <span className="field-label">First game</span>
        <div className="game-pick">
          {LIBRARY.map((x) => (
            <button key={x.id} className={g === x.id ? 'on' : ''} onClick={() => set('game')(x.id)} style={{ '--acc': x.accent }}>
              <b>{x.title}</b>
              <small>{x.players}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="form-cols">
        <MoneyField label="Starting chips" value={s.startingChips} onChange={set('startingChips')} />
        {['poker'].includes(g) && <MoneyField label="Small blind" value={s.smallBlind} onChange={set('smallBlind')} />}
        {['poker'].includes(g) && <MoneyField label="Big blind" value={s.bigBlind} onChange={set('bigBlind')} />}
        {['allin', 'uno', 'dice', 'cheat'].includes(g) && <MoneyField label="Ante" value={s.ante} onChange={set('ante')} hint={s.ante ? rp(s.ante) : 'No ante — play for points'} />}
        {['blackjack', 'roulette', 'baccarat', 'hilo'].includes(g) && <MoneyField label="Minimum bet" value={s.minBet} onChange={set('minBet')} />}
        {['blackjack', 'roulette', 'baccarat', 'hilo'].includes(g) && <MoneyField label="Maximum bet" value={s.maxBet} onChange={set('maxBet')} />}
      </div>
      <div className="form-cols">
        <label className="field">
          <span className="field-label">Max players</span>
          <Seg value={s.maxPlayers} onChange={set('maxPlayers')} options={[2, 4, 6, 8].map((n) => ({ value: n, label: String(n) }))} />
        </label>
        <label className="field">
          <span className="field-label">Who can join</span>
          <Seg value={s.privacy} onChange={set('privacy')} options={[{ value: 'open', label: 'Anyone with code' }, { value: 'approve', label: 'I approve' }]} />
        </label>
      </div>
      <div className="form-cols toggles">
        <Toggle label="Allow spectators" on={s.spectators} onChange={set('spectators')} />
        {g === 'blackjack' && <Toggle label="Insurance" on={s.insurance} onChange={set('insurance')} />}
        {g === 'dice' && <Toggle label="Ones are wild" on={s.onesWild} onChange={set('onesWild')} />}
        <Toggle label="Rotate games" on={s.rotation} onChange={set('rotation')} />
      </div>
      <p className="fine">
        Stakes are shown in Rupiah from classic dollar tables at 1 USD = {rp(USD_IDR)} ({RATE_DATE}). Defaults: {rp(usd(1000))} start, {rpShort(usd(5))}/{rpShort(usd(10))} blinds. Every setting can be changed later from the room lobby.
      </p>
      <Btn kind="gold" size="lg" disabled={busy} onClick={() => onCreate(s)}>
        {busy ? 'Opening room…' : 'Open the room'}
      </Btn>
    </div>
  );
}

// ───────────── settings ─────────────
export function SettingsPanel() {
  const [p, setP] = useState(load().prefs);
  const upd = (k) => (v) => {
    const n = setPrefs({ [k]: v }).prefs;
    setP(n);
    if (k === 'ambience') setAmbience(v);
    if (k === 'reducedMotion') document.documentElement.classList.toggle('reduce-motion', v);
  };
  return (
    <div className="settings-panel">
      <Toggle label="Sound effects" on={p.sound} onChange={upd('sound')} />
      <label className="field">
        <span className="field-label">Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => upd('volume')(+e.target.value)} />
      </label>
      <Toggle label="Table ambience (quiet room tone)" on={p.ambience} onChange={upd('ambience')} />
      <Toggle label="Reduce motion" on={p.reducedMotion} onChange={upd('reducedMotion')} />
      <VirtualNote />
    </div>
  );
}

// ───────────── profile & stats ─────────────
export function ProfileScreen({ onEdit }) {
  const [, force] = useState(0);
  const { profile, stats } = load();
  const fav = favoriteGame(stats);
  const pct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
  const per = (id) => stats.perGame[id] || { played: 0, won: 0, net: 0 };
  return (
    <div className="profile-screen">
      <header className="ps-head">
        <Avatar avatar={profile.avatar} color={profile.color} name={profile.name} size={96} />
        <div>
          <h2>{profile.name}</h2>
          <p>{fav ? `Favourite: ${gameMeta(fav)?.title}` : 'No rounds played yet'}</p>
          <Btn kind="dark" size="sm" onClick={onEdit}>
            Edit profile
          </Btn>
        </div>
      </header>
      <div className="stat-grid">
        <Stat label="Rounds played" v={stats.played} />
        <Stat label="Rounds won" v={stats.won} />
        <Stat label="Win rate" v={`${pct}%`} />
        <Stat label="Biggest pot" v={rpShort(stats.biggestPot)} />
        <Stat label="Win streak" v={stats.streak} sub={`best ${stats.bestStreak}`} />
        <Stat label="Net (virtual)" v={rpShort(stats.net)} tone={stats.net >= 0 ? 'good' : 'bad'} />
        <Stat label="Hold'em wins" v={per('poker').won} />
        <Stat label="UNO wins" v={per('uno').won} />
        <Stat label="Blackjack wins" v={per('blackjack').won} />
      </div>
      <section className="ps-games">
        <h3>By game</h3>
        <table className="by-game">
          <thead>
            <tr>
              <th>Game</th>
              <th>Played</th>
              <th>Won</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {LIBRARY.map((g) => (
              <tr key={g.id}>
                <td>{g.title}</td>
                <td>{per(g.id).played}</td>
                <td>{per(g.id).won}</td>
                <td className={per(g.id).net >= 0 ? 'good' : 'bad'}>{rpShort(per(g.id).net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="ps-recent">
        <h3>Recent matches</h3>
        {!stats.recent.length && <p className="fine">Your settled rounds will appear here.</p>}
        {stats.recent.slice(0, 15).map((r, i) => (
          <div key={i} className={`recent-row ${r.won ? 'won' : ''}`}>
            <span>{gameMeta(r.game)?.title}</span>
            <span className="fine">{r.with.filter(Boolean).join(', ') || 'house'}</span>
            <b className={r.net >= 0 ? 'good' : 'bad'}>{r.net >= 0 ? '+' : ''}{rpShort(r.net)}</b>
            <time>{new Date(r.at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</time>
          </div>
        ))}
      </section>
      <p className="fine local-note">
        Statistics are kept in this browser only. There is no account system, so they do not follow you to other devices and are lost if you clear site data.{' '}
        <button
          className="link-btn"
          onClick={() => {
            if (confirm('Reset all local statistics?')) {
              resetStats();
              force((x) => x + 1);
            }
          }}
        >
          Reset statistics
        </button>
      </p>
    </div>
  );
}

function Stat({ label, v, sub, tone }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <small>{label}</small>
      <b>{v}</b>
      {sub && <em>{sub}</em>}
    </div>
  );
}

// ───────────── library ─────────────
export function LibraryScreen({ onPick }) {
  return (
    <div className="library">
      <h2>Game library</h2>
      <p className="fine">Nine tables. Open a room with any of them and switch games from the room lobby without anyone leaving.</p>
      <div className="lib-grid">
        {LIBRARY.map((g) => (
          <article key={g.id} className="lib-card" style={{ '--acc': g.accent }}>
            <GameArt id={g.id} />
            <div>
              <small>{g.kind} · {g.players} players</small>
              <h3>{g.title}</h3>
              <p>{g.blurb}</p>
              <Btn kind="dark" size="sm" onClick={() => onPick(g.id)}>
                Open a room with {g.title}
              </Btn>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

// ───────────── main lobby ─────────────
export function MainMenu({ session, go }) {
  const [code, setCode] = useState('');
  const [creating, setCreating] = useState(null);
  const [busy, setBusy] = useState(false);
  const { stats } = load();
  const featured = LIBRARY[0];
  const join = () => session.joinRoom(code);

  const create = async (settings) => {
    setBusy(true);
    await session.createRoom(settings);
    setBusy(false);
    setCreating(null);
  };
  const quick = () => create({ ...DEFAULT_SETTINGS, game: 'poker', roomName: `${load().profile.name}'s quick table` });

  const pasteInvite = (txt) => {
    const m = String(txt).match(/room=([A-Za-z0-9]{4,8})/) || String(txt).match(/^\s*([A-Za-z0-9]{4,8})\s*$/);
    if (m) setCode(m[1].toUpperCase());
  };

  return (
    <div className="menu">
      <section className="menu-center">
        <div className="hero">
          <div className="hero-copy">
            <small>Tonight's table</small>
            <h1>
              Private rooms.
              <br />
              <em>Real</em> rules. Play chips.
            </h1>
            <p>Hold'em, UNO, Blackjack and six more — for two to eight friends, connected browser to browser. Nobody pays, nobody cashes out, everybody talks trash.</p>
            <div className="hero-actions">
              <Btn kind="gold" size="xl" onClick={() => setCreating(featured.id)}>
                <Plus size={18} /> Create room
              </Btn>
              <Btn kind="felt" size="xl" onClick={quick} disabled={busy}>
                <Zap size={18} /> Quick play
              </Btn>
            </div>
            <form
              className="join-row"
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                onPaste={(e) => {
                  e.preventDefault();
                  pasteInvite(e.clipboardData.getData('text'));
                }}
                placeholder="ROOM CODE"
                aria-label="Room code"
                className="code-input"
              />
              <Btn kind="dark" type="submit" disabled={code.length < 4}>
                <LogIn size={16} /> Join
              </Btn>
              <Btn kind="ghost" type="button" disabled={code.length < 4} onClick={() => session.joinRoom(code, { spectator: true })}>
                Watch
              </Btn>
            </form>
          </div>
          <div className="hero-table" aria-hidden>
            <div className="ht-felt">
              <div className="ht-cards">
                {[{ r: 14, s: 's' }, { r: 13, s: 's' }, { r: 12, s: 'h' }, { r: 11, s: 's' }, { r: 10, s: 's' }].map((c, i) => (
                  <PlayingCard key={i} card={c} size="md" style={{ animationDelay: `${i * 120}ms` }} className="float" />
                ))}
              </div>
              <div className="ht-chips">
                <ChipStack amount={usd(1680)} size={30} max={7} />
                <ChipStack amount={usd(560)} size={30} max={6} />
              </div>
            </div>
          </div>
        </div>

        <div className="recent-games">
          <h3>
            <Clock size={15} /> Recently played
          </h3>
          {stats.recent.length ? (
            <div className="rg-row">
              {[...new Map(stats.recent.map((r) => [r.game, r])).values()].slice(0, 4).map((r) => (
                <button key={r.game} className="rg-item" onClick={() => setCreating(r.game)}>
                  <GameArt id={r.game} />
                  <span>{gameMeta(r.game)?.title}</span>
                  <small className={r.net >= 0 ? 'good' : 'bad'}>
                    last {r.net >= 0 ? '+' : ''}
                    {rpShort(r.net)}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p className="fine">Nothing yet. Open a room and send the code to a friend.</p>
          )}
        </div>
      </section>

      <aside className="menu-right">
        <div className="panel">
          <h4>
            <Users size={15} /> People you've played with
          </h4>
          {stats.people.length ? (
            stats.people.slice(0, 6).map((p) => (
              <div key={p.name} className="person">
                <span className="dot" />
                {p.name}
                <time>{relTime(p.at)}</time>
              </div>
            ))
          ) : (
            <p className="fine">There are no accounts, so there is no online list. Players you share a table with will show up here, on this device.</p>
          )}
        </div>
        <div className="panel">
          <h4>Got an invite?</h4>
          <p className="fine">Paste the link or code into the room code box. Invite links open the room directly.</p>
        </div>
        <div className="panel">
          <h4>
            <Trophy size={15} /> Recent activity
          </h4>
          {stats.recent.slice(0, 5).map((r, i) => (
            <div key={i} className="activity">
              <span>{gameMeta(r.game)?.title}</span>
              <b className={r.net >= 0 ? 'good' : 'bad'}>
                {r.net >= 0 ? '+' : ''}
                {rpShort(r.net)}
              </b>
            </div>
          ))}
          {!stats.recent.length && <p className="fine">Settled rounds appear here.</p>}
        </div>
      </aside>

      <section className="carousel">
        <div className="car-head">
          <h3>The tables</h3>
          <div className="car-stats">
            <span>
              <b>{stats.played}</b> rounds
            </span>
            <span>
              <b>{stats.played ? Math.round((stats.won / stats.played) * 100) : 0}%</b> won
            </span>
            <span>
              <Flame size={13} /> <b>{stats.bestStreak}</b> best streak
            </span>
          </div>
        </div>
        <div className="car-track">
          {LIBRARY.map((g) => (
            <button key={g.id} className="car-card" style={{ '--acc': g.accent }} onClick={() => setCreating(g.id)}>
              <GameArt id={g.id} />
              <small>{g.kind}</small>
              <b>{g.title}</b>
              <span>{g.players}</span>
            </button>
          ))}
        </div>
      </section>

      {creating && (
        <Modal title="Open a room" wide onClose={() => !busy && setCreating(null)}>
          <CreateRoomForm onCreate={create} initialGame={creating} busy={busy} />
        </Modal>
      )}
    </div>
  );
}

function relTime(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
