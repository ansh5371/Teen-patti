import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Card } from '../../../server/src/protocol';
import { ONLINE_URL, PAGE } from '../lib/mode';
import { createRoom, joinRoom, openAndar, rejoin, savedSession } from '../lib/net';
import { disk, saveProfile, toast, useStore } from '../lib/store';
import { Arch, GoldDust } from './Ambience';
import { Avatar, COURT } from './Faces';
import { Divider, Mandala } from './ornaments';
import { PlayingCard } from './PlayingCard';
import { VARIANTS, variantOf } from '../lib/variants';
import { Icon, IconButton, Sheet } from './ui';

const PAIR: Card[] = [{ rank: 13, suit: 'S' }, { rank: 12, suit: 'H' }, { rank: 13, suit: 'D' }];
const TRAIL: Card[] = [{ rank: 14, suit: 'H' }, { rank: 14, suit: 'S' }, { rank: 14, suit: 'D' }];

export function Home() {
  const profile = useStore((s) => s.profile);
  const connected = useStore((s) => s.connected);
  const rivals = useStore((s) => s.rivals);
  const online = useStore((s) => s.online);
  const variant = useStore((s) => s.variant);
  const tables = useStore((s) => s.tables);
  // Invite links end in #ABC123 on the one-page build and /r/ABC123 on the server build.
  const invited = ONLINE_URL ? '' : (PAGE ? location.hash : location.pathname).match(/^(?:#|\/r\/)([A-Za-z0-9]{6})\/?$/)?.[1]?.toUpperCase() ?? '';
  const [code, setCode] = useState(invited);
  const game = useStore((s) => s.game);
  const andar = invited ? location.search.includes('g=andar') : game === 'andar';
  const title = andar ? 'Andar Bahar' : 'Teen Patti';
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(() => (PAGE ? null : savedSession()));
  const [passOpen, setPassOpen] = useState(false);
  const [dealt, setDealt] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDealt(true), 450);
    return () => clearTimeout(t);
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    if (!profile.name.trim()) {
      toast('Enter your name first');
      document.getElementById('name')?.focus();
      return;
    }
    setBusy(true);
    await fn();
    setBusy(false);
  };
  const join = () => run(async () => {
    if (code.length !== 6) return toast('The code has 6 characters');
    await joinRoom(code);
  });
  const joining = code.length > 0;
  const reachable = connected && (!PAGE || online === 'ready');

  return (
    <main className="room scroll-thin flex h-full flex-col items-center overflow-x-hidden overflow-y-auto px-5 py-6 lg:flex-row lg:justify-center lg:gap-20"
      style={{ paddingTop: 'calc(24px + var(--safe-t))', paddingBottom: 'calc(24px + var(--safe-b))' }}>
      <div className="pointer-events-none fixed inset-0"><GoldDust n={24} /></div>
      <div className="relative isolate mt-auto flex flex-col items-center lg:mb-auto lg:w-[520px] lg:pt-16">
        <Arch className="absolute -top-14 left-1/2 -z-20 w-[min(118vw,520px)] -translate-x-1/2 lg:-top-6 lg:w-[620px]" />
        <motion.svg viewBox="-100 -100 200 200" className="absolute top-[-6vh] left-1/2 -z-10 w-[min(92vw,400px)] opacity-30 lg:top-4 lg:w-[460px]" style={{ x: '-50%' }} animate={{ rotate: 360 }} transition={{ duration: 140, repeat: Infinity, ease: 'linear' }} fill="none" stroke="#f0cd7d" strokeWidth=".8" aria-hidden><Mandala /></motion.svg>
        <div className="relative mb-4 flex h-[clamp(104px,15vh,150px)] justify-center lg:mb-10 lg:h-[clamp(140px,24vh,270px)]">
          {(andar ? PAIR : TRAIL).map((c, i) => (
            <motion.div key={`${title}${i}`} className="mx-[-14px]" style={{ zIndex: i === 1 ? 2 : 1 }}
              initial={{ y: -60, opacity: 0, rotate: 0 }}
              animate={{ y: i === 1 ? -4 : 12, opacity: 1, rotate: (i - 1) * 13 }}
              transition={{ delay: i * 0.12, type: 'spring', stiffness: 140, damping: 15 }}>
              <PlayingCard card={c} faceUp={dealt} width="var(--hero)" delay={i * 0.14} />
            </motion.div>
          ))}
        </div>
        <h1 className="font-display foil pb-1 text-center text-[clamp(54px,8.4vw,108px)] leading-[0.98] whitespace-nowrap">{title}</h1>
        <Divider className="mt-2 w-60 lg:mt-4" />
        <p className="mt-1 text-center text-base text-balance text-mist lg:mt-2 lg:text-lg">{andar ? 'One joker, two sides. Call where its twin will land.' : 'Play your friends online, or practise against the computer.'}</p>
      </div>

      <form className="panel relative mt-4 mb-auto w-full max-w-sm rounded-3xl p-5 lg:mt-auto"
        onSubmit={(e) => { e.preventDefault(); void (joining ? join() : andar ? run(openAndar) : !ONLINE_URL && reachable && run(() => createRoom())); }}>
        {!invited && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-black/35 p-1 ring-1 ring-gold/30" role="tablist" aria-label="Choose a game">
            {([['teen', 'Teen Patti'], ['andar', 'Andar Bahar']] as const).map(([id, name]) => (
              <button key={id} type="button" role="tab" aria-selected={game === id} onClick={() => { useStore.setState({ game: id }); disk.set('game', id); }}
                className={`btn font-display px-1 text-lg font-normal ${game === id ? 'btn-gold' : 'text-gilt'}`}>{name}</button>
            ))}
          </div>
        )}
        {saved && (
          <button type="button" className="btn btn-onyx mb-5 w-full" disabled={busy || !connected}
            onClick={async () => {
              setBusy(true);
              if (!(await rejoin(saved))) {
                toast('That table has closed');
                setSaved(null);
              }
              setBusy(false);
            }}>
            Return to table {saved.code}
          </button>
        )}
        <label className="mb-1 block text-mist" htmlFor="name">Your name</label>
        <div className="flex items-center gap-3">
          <Avatar name={profile.name || '?'} avatar={profile.avatar} size={56} />
          <input id="name" className="field" maxLength={14} autoComplete="nickname" placeholder="What friends call you"
            value={profile.name} onChange={(e) => saveProfile({ name: e.target.value })} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-x-1 gap-y-1.5" role="radiogroup" aria-label="Who you are at the table">
          {COURT.map((who, i) => (
            <button key={who} type="button" role="radio" aria-checked={profile.avatar === i} onClick={() => saveProfile({ avatar: i })}
              className="flex cursor-pointer flex-col items-center gap-0.5">
              <span className={`rounded-full transition-all duration-300 ${profile.avatar === i ? 'scale-105 shadow-[0_0_0_2px_#f6de9c,0_0_20px_5px_rgb(246_205_110/.5)]' : 'opacity-75 hover:opacity-100'}`}><Avatar avatar={i} size="clamp(50px, 6.4vh, 58px)" /></span>
              <span className={`text-sm leading-tight ${profile.avatar === i ? 'font-semibold text-gilt' : 'text-mist'}`}>{who}</span>
            </button>
          ))}
        </div>

        {andar ? !invited && (
          <>
            <button type="button" className={`btn mt-5 min-h-14 w-full text-lg ${joining ? 'btn-quiet' : 'btn-gold'}`} disabled={busy || !connected} onClick={() => run(openAndar)}>{joining ? 'Open my own table' : 'Sit at the table'}</button>
            <p className="mt-2 text-sm leading-snug text-mist">{PAGE ? 'Here you play Munim ji by yourself.' : 'Start by yourself. Friends can join at any time with your invite link.'}</p>
            {PAGE && ONLINE_URL && <a className="btn btn-onyx mt-3 w-full" href={ONLINE_URL} target="_blank" rel="noopener">Play online with friends</a>}
          </>
        ) : <>
        {!joining && <>
          <div className="mt-5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Variation">
            {VARIANTS.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={variant === v.id} className={`btn px-1 ${variant === v.id ? 'btn-gold' : 'btn-quiet'}`}
                onClick={() => { useStore.setState({ variant: v.id }); disk.set('variant', v.id); }}>{v.name}</button>
            ))}
          </div>
          <p className="mt-1.5 text-center text-sm leading-snug text-mist">{variantOf(variant).what}</p>
        </>}
        {ONLINE_URL ? (
          <>
            <a className="btn btn-gold mt-5 min-h-14 w-full text-lg" href={ONLINE_URL} target="_blank" rel="noopener">Play online with friends</a>
            <p className="mt-2 text-sm leading-snug text-mist">Opens {ONLINE_URL.replace('https://', '')}. Everyone needs to be on that site, and codes from this page don't work there.</p>
          </>
        ) : (
          <>
        <button type="button" className={`btn mt-5 w-full text-lg ${joining || (PAGE && online === 'off') ? 'btn-quiet' : 'btn-gold'}`} disabled={busy || !reachable}
          onClick={() => run(() => createRoom())}>
          {PAGE ? 'Open a table for friends' : 'Open a new table'}
        </button>
        {PAGE && online === 'checking' && <p className="mt-2 text-sm text-mist" role="status">Connecting to online play…</p>}
        {PAGE && online === 'off' && (
          <p className="mt-2 text-sm leading-snug text-mist" role="status">
            Online tables don't work from a shared link. You need an email invitation from the page's owner. Together in one place? Play on one phone.
          </p>
        )}
          </>
        )}
        </>}
        {!andar && PAGE && <button type="button" className={`btn mt-3 w-full text-lg ${!ONLINE_URL && online === 'off' && !joining ? 'btn-gold' : 'btn-onyx'}`} onClick={() => setPassOpen(true)}>Play together on one phone</button>}
        {!ONLINE_URL && <>
        {!andar && tables.length > 0 && (
          <div className="mt-5">
            <h2 className="mb-1 text-mist">Open tables</h2>
            {tables.map((t) => (
              <div key={t.code} className="flex min-h-14 items-center gap-3 border-t border-gold/20 first-of-type:border-0">
                <div className="min-w-0 flex-1 leading-tight"><div className="truncate text-lg font-semibold">{t.host}'s table</div><div className="text-sm text-mist">{Math.min(6, t.seats)} of 6 seated</div></div>
                <button type="button" className="btn btn-gold" disabled={busy} onClick={() => run(() => joinRoom(t.code))}>Join</button>
              </div>
            ))}
          </div>
        )}
        <label className="mt-5 mb-1 block text-mist" htmlFor="code">{invited ? 'You were invited to table' : 'Or join with a code'}</label>
        <div className="flex gap-2">
          <input id="code" className="field font-bold tracking-[0.22em] uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
            maxLength={6} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="6 characters"
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          <button type="button" onClick={join} className={`btn ${joining ? 'btn-gold' : 'btn-onyx'}`} disabled={busy || !reachable}>Join</button>
        </div>
        </>}
          {!andar && <fieldset className="mt-6 border-t border-gold/30 pt-4">
            <legend className="sr-only">Play the computer</legend>
            <div className="mb-1 text-mist">Or play with the computer. How many players?</div>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-pressed={rivals === n} className={`btn flex-1 px-0 ${rivals === n ? 'bg-gold/30 text-gilt ring-2 ring-gold' : 'btn-quiet'}`}
                  onClick={() => { useStore.setState({ rivals: n }); disk.set('rivals', n); }}>{n}</button>
              ))}
              <button type="button" className="btn btn-onyx" disabled={busy || !connected} onClick={() => run(() => createRoom(true))}>Play</button>
            </div>
          </fieldset>}
        {!connected && <p className="mt-3 text-center text-mist" role="status">Connecting to the server…</p>}
        <p className="mt-4 text-center text-sm text-mist">Virtual chips only, for fun.</p>
      </form>
      <PassSheet open={passOpen} onClose={() => setPassOpen(false)} first={profile.name} />
    </main>
  );
}

/** Names for a game where one phone goes round the table. */
function PassSheet({ open, onClose, first }: { open: boolean; onClose: () => void; first: string }) {
  const [names, setNames] = useState<string[]>(() => disk.get('passNames', ['', '', '']));
  const shown = names.map((n, i) => (i === 0 && !n ? first : n));
  const filled = shown.map((n) => n.trim()).filter(Boolean);
  const put = (i: number, v: string) => setNames(names.map((n, j) => (j === i ? v : n)));
  return (
    <Sheet open={open} onClose={onClose} title="Who's playing?">
      <p className="mb-3 leading-snug text-mist">Pass the phone round. Everyone's cards stay hidden until they say they're holding it.</p>
      <form className="flex flex-col gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (filled.length < 2) return toast('Add at least two names');
        disk.set('passNames', filled);
        void createRoom(false, filled);
      }}>
        {names.map((_, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className="field" aria-label={`Player ${i + 1}`} placeholder={`Player ${i + 1}`} maxLength={14} autoComplete="off" value={shown[i]} onChange={(e) => put(i, e.target.value)} />
            {names.length > 2 && <IconButton label={`Remove player ${i + 1}`} onClick={() => setNames(names.filter((_, j) => j !== i))}><Icon d="M6 6l12 12M18 6L6 18" /></IconButton>}
          </div>
        ))}
        {names.length < 6 && <button type="button" className="btn btn-quiet" onClick={() => setNames([...names, ''])}>Add a player</button>}
        <button className="btn btn-gold mt-2 min-h-14 text-lg">Continue</button>
      </form>
    </Sheet>
  );
}
