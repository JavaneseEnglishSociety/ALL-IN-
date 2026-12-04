// App.jsx — top-level routing between the main lobby, room lobby and tables.
import React, { useEffect, useMemo, useState } from 'react';
import { Play, LibraryBig, UserRound, Settings2 } from 'lucide-react';
import { Logo, Avatar } from './art.jsx';
import { Btn, Modal, Toasts, VirtualNote } from './ui.jsx';
import { useSession } from './session.js';
import { MainMenu, LibraryScreen, ProfileScreen, SettingsPanel, ProfileEditor, CreateRoomForm } from './screens.jsx';
import RoomLobby from './room-lobby.jsx';
import GameShell from './shell.jsx';
import { load, subscribe } from './store.js';
import { setAmbience } from './sound.js';

export default function App() {
  const session = useSession();
  const [page, setPage] = useState('play');
  const [store, setStore] = useState(load());
  const [editProfile, setEditProfile] = useState(!load().profile.name);
  const [settings, setSettings] = useState(false);
  const [creating, setCreating] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribe(setStore), []);
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', !!store.prefs.reducedMotion);
    const start = () => {
      if (load().prefs.ambience) setAmbience(true);
      window.removeEventListener('pointerdown', start);
    };
    window.addEventListener('pointerdown', start);
  }, []);

  const { view, status, ended } = session;
  const players = useMemo(() => Object.fromEntries((view?.room?.players || []).map((p) => [p.pid, p])), [view?.room?.players]);
  const pendingJoin = new URLSearchParams(location.search).get('room');

  // first visit through an invite link: set up a name, then join
  const doneProfile = () => {
    setEditProfile(false);
    if (pendingJoin && status === 'idle') session.joinRoom(pendingJoin);
  };

  let content;
  if (view?.room && status !== 'ended') {
    content = view.room.phase === 'game' && view.game ? (
      <GameShell session={session} view={view} players={players} reacts={session.reacts} />
    ) : (
      <RoomLobby session={session} view={view} players={players} reacts={session.reacts} />
    );
  } else if (status === 'connecting' || status === 'pending' || status === 'migrating') {
    content = (
      <div className="connecting">
        <Logo size={1.4} />
        <div className="dealer-spin" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <p>{status === 'pending' ? 'Waiting for the host to let you in…' : status === 'migrating' ? 'Moving the room to a new host…' : 'Connecting to the table…'}</p>
        <Btn kind="ghost" onClick={session.leave}>
          Cancel
        </Btn>
      </div>
    );
  } else {
    content = (
      <div className="app-frame">
        <nav className="sidebar">
          <Logo />
          <ul>
            <li>
              <button className={page === 'play' ? 'on' : ''} onClick={() => setPage('play')}>
                <Play size={17} /> Play
              </button>
            </li>
            <li>
              <button className={page === 'library' ? 'on' : ''} onClick={() => setPage('library')}>
                <LibraryBig size={17} /> Game library
              </button>
            </li>
            <li>
              <button className={page === 'profile' ? 'on' : ''} onClick={() => setPage('profile')}>
                <UserRound size={17} /> Profile &amp; stats
              </button>
            </li>
            <li>
              <button onClick={() => setSettings(true)}>
                <Settings2 size={17} /> Settings
              </button>
            </li>
          </ul>
          <button className="me-card" onClick={() => setEditProfile(true)}>
            <Avatar avatar={store.profile.avatar} color={store.profile.color} name={store.profile.name} size={42} />
            <span>
              <b>{store.profile.name || 'Set your name'}</b>
              <small>
                {store.stats.played} rounds · {store.stats.won} won
              </small>
            </span>
          </button>
          <VirtualNote />
        </nav>
        <main className="page">
          {ended && (
            <div className="notice">
              {ended} <button className="link-btn" onClick={session.leave}>Dismiss</button>
            </div>
          )}
          {page === 'play' && <MainMenu session={session} go={setPage} />}
          {page === 'library' && <LibraryScreen onPick={(id) => setCreating(id)} />}
          {page === 'profile' && <ProfileScreen onEdit={() => setEditProfile(true)} />}
        </main>
      </div>
    );
  }

  return (
    <>
      {content}
      {editProfile && (
        <Modal title={store.profile.name ? 'Your profile' : 'Pull up a chair'} onClose={store.profile.name ? () => setEditProfile(false) : null}>
          <ProfileEditor initial={store.profile} onDone={doneProfile} />
        </Modal>
      )}
      {settings && (
        <Modal title="Settings" onClose={() => setSettings(false)}>
          <SettingsPanel />
        </Modal>
      )}
      {creating && (
        <Modal title="Open a room" wide onClose={() => !busy && setCreating(null)}>
          <CreateRoomForm
            initialGame={creating}
            busy={busy}
            onCreate={async (s) => {
              setBusy(true);
              await session.createRoom(s);
              setBusy(false);
              setCreating(null);
            }}
          />
        </Modal>
      )}
      <Toasts list={session.toasts} />
    </>
  );
}
