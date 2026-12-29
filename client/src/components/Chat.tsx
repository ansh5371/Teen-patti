import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { REACTIONS } from '../lib/reactions';
import { useSolo } from '../lib/mode';
import { sendChat, sendReaction } from '../lib/net';
import { setChatPanel, useStore } from '../lib/store';
import { Avatar } from './ornaments';
import { Icon, IconButton, ICONS } from './ui';

function Messages() {
  const chat = useStore((s) => s.chat);
  const you = useStore((s) => s.view?.youId);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (end.current) end.current.scrollTop = end.current.scrollHeight; }, [chat]);
  return (
    <div ref={end} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-3" aria-live="polite">
      {chat.map((m) => m.playerId === null ? (
        <p key={m.id} className="py-1 text-sm text-mist">{m.text}</p>
      ) : (
        <div key={m.id} className={`flex items-end gap-2 py-1 ${m.playerId === you ? 'flex-row-reverse' : ''}`}>
          <Avatar name={m.name} avatar={m.avatar} size={28} />
          <div className={`max-w-[78%] rounded-2xl px-3 py-1.5 leading-snug break-words ${m.playerId === you ? 'bg-wine' : 'bg-black/35'}`}>
            {m.playerId !== you && <div className="text-sm font-semibold text-gilt">{m.name}</div>}
            {m.text}
          </div>
        </div>
      ))}
    </div>
  );
}

function Composer() {
  const solo = useSolo();
  const [text, setText] = useState('');
  return (
    <div className="border-t border-gold/25 p-3">
      <div className="mb-2 grid grid-cols-8">
        {REACTIONS.map((e) => (
          <button key={e} type="button" aria-label={`React ${e}`} onClick={() => sendReaction(e)}
            className="h-12 cursor-pointer rounded-xl text-2xl transition-transform hover:bg-gilt/10 active:scale-75">{e}</button>
        ))}
      </div>
      {!solo && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) sendChat(text); setText(''); }}>
        <input id="chat-input" className="field" aria-label="Message" placeholder="Message the table" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-gold w-12 flex-none px-0" aria-label="Send"><Icon d={ICONS.send} /></button>
      </form>}
    </div>
  );
}

/** Permanent right-hand column on desktop. */
export function ChatPanel() {
  return (
    <aside className="panel z-20 flex w-80 flex-none flex-col border-y-0 border-r-0">
      <div className="flex items-center justify-between pt-2 pr-2 pl-4">
        <h2 className="font-display text-2xl text-gilt">Table talk</h2>
        <IconButton label="Hide chat" onClick={() => setChatPanel(false)}><Icon d="M9 5l7 7-7 7" /></IconButton>
      </div>
      <Messages />
      <Composer />
    </aside>
  );
}

/** Slides over the table everywhere else. */
export function ChatDrawer() {
  const open = useStore((s) => s.chatOpen);
  const close = () => useStore.setState({ chatOpen: false, unread: 0 });
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && close()}>
          <motion.div role="dialog" aria-label="Table talk" className="panel flex h-[72dvh] w-full flex-col rounded-t-3xl md:h-full md:w-96 md:rounded-none"
            style={{ paddingBottom: 'var(--safe-b)' }} initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
            <div className="flex items-center justify-between pt-2 pr-2 pl-4">
              <h2 className="font-display text-2xl text-gilt">Table talk</h2>
              <IconButton label="Close chat" onClick={close}><Icon d="M6 6l12 12M18 6L6 18" /></IconButton>
            </div>
            <Messages />
            <Composer />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
