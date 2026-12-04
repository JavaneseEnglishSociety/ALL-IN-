// chat.jsx — room chat + quick reactions.
import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Emote, EMOTES } from './art.jsx';
import { play } from './sound.js';

export function ReactionBar({ send }) {
  const last = useRef(0);
  return (
    <div className="reaction-bar" aria-label="Quick reactions">
      {EMOTES.map((e) => (
        <button
          key={e.id}
          type="button"
          title={e.label}
          onClick={() => {
            if (Date.now() - last.current < 800) return;
            last.current = Date.now();
            play('click');
            send({ type: 'react', r: e.id });
          }}
        >
          <Emote r={e.id} size={30} />
        </button>
      ))}
    </div>
  );
}

export function Chat({ chat, players, me, send, compact }) {
  const [text, setText] = useState('');
  const list = useRef(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat?.length]);
  const submit = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    send({ type: 'chat', text: t });
    setText('');
  };
  return (
    <div className={`chat ${compact ? 'compact' : ''}`}>
      <div className="chat-list" ref={list}>
        {(chat || []).map((m) =>
          m.sys ? (
            <p key={m.id} className="chat-sys">
              {m.text}
            </p>
          ) : (
            <p key={m.id} className={`chat-msg ${m.pid === me ? 'mine' : ''}`}>
              <b style={{ color: players[m.pid]?.color || 'var(--ivory)' }}>{players[m.pid]?.name || 'Someone'}</b>
              <span>{m.text}</span>
            </p>
          )
        )}
        {!chat?.length && <p className="chat-sys">Say hello. Be nice to the dealer.</p>}
      </div>
      <form className="chat-input" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={240} placeholder="Message the table" aria-label="Chat message" />
        <button type="submit" aria-label="Send" disabled={!text.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
