// shell.jsx — in-game frame: top bar, chat drawer, reactions, game-over screen.
import React, { useState } from 'react';
import { MessageSquare, Volume2, VolumeX, LogOut, DoorOpen, Eye } from 'lucide-react';
import { Logo } from './art.jsx';
import { Btn, VirtualNote } from './ui.jsx';
import { Chat, ReactionBar } from './chat.jsx';
import { gameMeta } from './games.js';
import { rp, rpShort } from './money.js';
import { load, setPrefs } from './store.js';
import PokerView from './view-poker.jsx';
import AllInView from './view-allin.jsx';
import BlackjackView from './view-blackjack.jsx';
import UnoView from './view-uno.jsx';
import DiceView from './view-dice.jsx';
import CheatView from './view-cheat.jsx';
import RouletteView from './view-roulette.jsx';
import BaccaratView from './view-baccarat.jsx';
import HiloView from './view-hilo.jsx';

const VIEWS = { poker: PokerView, allin: AllInView, blackjack: BlackjackView, uno: UnoView, dice: DiceView, cheat: CheatView, roulette: RouletteView, baccarat: BaccaratView, hilo: HiloView };

export default function GameShell({ session, view, players, reacts }) {
  const { room, game, you } = view;
  const isHost = room.hostPid === you;
  const [chatOpen, setChatOpen] = useState(load().prefs.chatOpen && window.innerWidth > 1100);
  const [sound, setSound] = useState(load().prefs.sound);
  const [unread, setUnread] = useState(0);
  const lastChat = React.useRef(room.chat.length);
  React.useEffect(() => {
    if (!chatOpen && room.chat.length > lastChat.current) setUnread((u) => u + room.chat.length - lastChat.current);
    lastChat.current = room.chat.length;
  }, [room.chat.length, chatOpen]);
  const View = VIEWS[room.gameId];
  const me = players[you];
  const meta = gameMeta(room.gameId);

  return (
    <div className={`shell game-${room.gameId}`}>
      <header className="topbar">
        <Logo size={0.7} />
        <div className="tb-game">
          <b>{meta?.title}</b>
          <small>
            {room.settings.roomName} · code <span className="mono">{room.code}</span>
          </small>
        </div>
        <div className="tb-bal" title={rp(me?.bal || 0)}>
          {me?.spectator ? (
            <span>
              <Eye size={14} /> Spectating
            </span>
          ) : (
            <>
              <small>Your chips</small>
              <b>{rp(me?.bal || 0)}</b>
            </>
          )}
        </div>
        <VirtualNote compact />
        <div className="tb-actions">
          <button
            className="icon-btn"
            onClick={() => {
              setSound(!sound);
              setPrefs({ sound: !sound });
            }}
            aria-label={sound ? 'Mute' : 'Unmute'}
          >
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              setChatOpen(!chatOpen);
              setUnread(0);
              setPrefs({ chatOpen: !chatOpen });
            }}
            aria-label="Chat"
          >
            <MessageSquare size={18} />
            {unread > 0 && <i className="badge">{unread}</i>}
          </button>
          {isHost ? (
            <Btn kind="ghost" size="sm" onClick={() => confirm('End this game and return everyone to the room lobby? An unfinished round is voided and refunded.') && session.send({ type: 'end' })}>
              <DoorOpen size={15} /> Lobby
            </Btn>
          ) : (
            <Btn kind="ghost" size="sm" onClick={() => confirm('Leave this room?') && session.leave()}>
              <LogOut size={15} /> Leave
            </Btn>
          )}
        </div>
      </header>

      {(session.status === 'reconnecting' || session.status === 'migrating') && (
        <div className="conn-banner">{session.status === 'migrating' ? 'The host dropped — moving the room to a new host…' : 'Connection lost — reconnecting to the host…'}</div>
      )}

      <div className={`shell-body ${chatOpen ? 'chat-open' : ''}`}>
        <main className="stage">
          {game && game.phase === 'over' ? (
            <GameOver view={view} players={players} isHost={isHost} send={session.send} />
          ) : game && View ? (
            <View view={view} send={session.send} players={players} reacts={reacts} prefs={load().prefs} />
          ) : (
            <div className="hud-wait">Loading table…</div>
          )}
        </main>
        {chatOpen && (
          <aside className="chat-drawer">
            <ReactionBar send={session.send} />
            <Chat chat={room.chat} players={players} me={you} send={session.send} />
          </aside>
        )}
      </div>
      {!chatOpen && (
        <div className="floating-reacts">
          <ReactionBar send={session.send} />
        </div>
      )}
    </div>
  );
}

function GameOver({ view, players, isHost, send }) {
  const { room } = view;
  const ranking = room.players.filter((p) => !p.spectator).sort((a, b) => b.bal - a.bal);
  const start = room.settings.startingChips;
  return (
    <div className="game-over">
      <h2>Table closed</h2>
      <p>{view.game.winner ? `${players[view.game.winner]?.name} has every chip on the table.` : 'Not enough players with chips to continue.'}</p>
      <ol className="final-rank">
        {ranking.map((p, i) => (
          <li key={p.pid} className={i === 0 ? 'first' : ''}>
            <span>{i + 1}</span>
            <b>{p.name}</b>
            <em>{rp(p.bal)}</em>
            <small className={p.bal - start >= 0 ? 'good' : 'bad'}>
              {p.bal - start >= 0 ? '+' : ''}
              {rpShort(p.bal - start)}
            </small>
          </li>
        ))}
      </ol>
      {isHost ? (
        <div className="go-actions">
          <Btn kind="gold" size="lg" onClick={() => send({ type: 'rematch' })}>
            Rematch with fresh chips
          </Btn>
          <Btn kind="dark" size="lg" onClick={() => send({ type: 'end' })}>
            Back to the room lobby
          </Btn>
        </div>
      ) : (
        <p className="fine">The host will start a rematch or take everyone back to the lobby.</p>
      )}
    </div>
  );
}
