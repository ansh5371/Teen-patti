import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { AndarBahar } from './components/AndarBahar';
import { Game } from './components/Game';
import { Home } from './components/Home';
import { Lobby } from './components/Lobby';
import { PAGE } from './lib/mode';
import { rejoin, tabSession } from './lib/net';
import { useStore } from './lib/store';

export function App() {
  const view = useStore((s) => s.view);
  const andar = useStore((s) => s.andar);
  const connected = useStore((s) => s.connected);
  const toast = useStore((s) => s.toast);
  // Refreshing /r/CODE while holding a seat there goes straight back to it.
  const [resuming, setResuming] = useState(() => {
    const s = tabSession();
    return !!s && (PAGE || location.pathname.toUpperCase() === `/R/${s.code}`);
  });
  useEffect(() => {
    if (!resuming || !connected) return;
    const s = tabSession();
    if (s) void rejoin(s).finally(() => setResuming(false));
    else setResuming(false);
  }, [resuming, connected]);

  return (
    <>
      {andar ? <AndarBahar view={andar} /> : view ? (view.phase === 'lobby' ? <Lobby view={view} /> : <Game view={view} />)
        : resuming ? <main className="room grid h-full place-items-center text-xl text-gilt" role="status">Taking you back to your seat…</main>
        : <Home />}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4" style={{ paddingTop: 'calc(60px + var(--safe-t))' }} role="status">
        {(view || andar) && !connected && <div className="rounded-full bg-ruby px-5 py-2 font-semibold shadow-xl">Reconnecting. Your seat is held.</div>}
        <AnimatePresence>
          {toast && (
            <motion.div key={toast.id} className="rounded-full bg-ivory px-5 py-2 text-center font-semibold text-[#35200a] shadow-xl"
              initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{toast.text}</motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
