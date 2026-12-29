import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RoomView } from '../../../server/src/protocol';
import { fmt, useCountdown, useMedia, useSize } from '../lib/hooks';
import { layoutTable, opponentsOf, type Pt } from '../lib/layout';
import { sound, toggleMute } from '../lib/sound';
import { setChatPanel, useStore } from '../lib/store';
import { ChatDrawer, ChatPanel } from './Chat';
import { ChipStacks, Count } from './Chips';
import { Dealer } from './Dealer';
import { SideShowDuel } from './SideShowDuel';
import { Dock } from './Dock';
import { ChipFlights, Confetti } from './Fx';
import { useSolo } from '../lib/mode';
import { Handover } from './Handover';
import { invite } from './Lobby';
import { LeaderboardSheet } from './Leaderboard';
import { TableFelt } from './ornaments';
import { PlayingCard } from './PlayingCard';
import { Seat } from './Seat';
import { MenuSheet, RulesSheet, SoundSheet } from './Sheets';
import { variantOf } from '../lib/variants';
import { Icon, IconButton, ICONS } from './ui';
import { Doors, GoldDust, Rays } from './Ambience';

const REASON = { 'last-standing': 'Everyone else packed', show: '', 'pot-limit': 'Pot limit reached', 'all-in': 'All in' };

export function Game({ view }: { view: RoomView }) {
  const solo = useSolo();
  const [ref, { w, h }] = useSize();
  const desktop = useMedia('(min-width: 1024px)');
  const muted = useStore((s) => s.muted);
  const unread = useStore((s) => s.unread);
  const chatPanel = useStore((s) => s.chatPanel);
  const [sheet, setSheet] = useState<'rules' | 'menu' | 'board' | 'sound' | null>(null);

  // Desktop shortcuts. Moves click the matching on-screen button, so a key can
  // never do something the button wouldn't.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const on = e.target as HTMLElement;
      if (on.closest('input, textarea')) return;
      const pressing = (e.key === ' ' || e.key === 'Enter') && on.closest('button');
      if (pressing) return;
      const key = e.key === ' ' ? 'C' : e.key.toUpperCase();
      if (key === 'L') return setSheet((s) => (s === 'board' ? null : 'board'));
      if (key === 'M') return toggleMute();
      if (document.querySelector('[role=dialog]')) return;
      if (key === 'ENTER' && desktop) {
        e.preventDefault();
        setChatPanel(true);
        requestAnimationFrame(() => document.getElementById('chat-input')?.focus());
        return;
      }
      const btn = document.querySelector<HTMLButtonElement>(`[data-hotkey="${CSS.escape(key)}"]:not(:disabled)`);
      if (btn) {
        e.preventDefault();
        btn.click();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop]);

  const me = view.players.find((p) => p.id === view.youId)!;
  const opponents = opponentsOf(view.players, view.youId);
  const lay = useMemo(() => layoutTable(w, h, opponents.length), [w, h, opponents.length]);

  /**
   * The server settles a hand in an instant. On screen the cards turn over
   * first, THEN the pot is paid. Until `awarded`, winners show their old total.
   */
  const [awarded, setAwarded] = useState(0);
  const over = view.phase === 'result' ? view.result : null;
  const settled = !!over && awarded === view.handNo;
  const wasShown = !!over && over.reason !== 'last-standing';
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => {
      setAwarded(view.handNo);
      sound.win(over.winners.some((x) => x.id === view.youId));
    }, wasShown ? 1700 : 650);
    return () => clearTimeout(t);
  }, [!!over, view.handNo]);
  const winOf = (id: string) => over?.winners.find((x) => x.id === id)?.amount ?? 0;
  const chipsOf = (id: string, chips: number) => (settled ? chips : chips - winOf(id));

  const where = useCallback((id: string): Pt | null => {
    if (id === view.youId) return lay.me;
    const i = opponents.findIndex((p) => p.id === id);
    return i < 0 ? null : lay.seats[i];
  }, [lay, view]);
  const award = useMemo(() => (settled ? over!.winners : null), [settled, view.handNo]);
  const burst = useMemo(() => (settled ? where(over!.winners[0].id) : null), [settled, view.handNo]);

  // Dealing order: clockwise, starting with the player after the dealer.
  const inHand = view.players.filter((p) => p.hasCards).sort((a, b) => a.seat! - b.seat!);
  const d = inHand.findIndex((p) => p.id === view.dealerId);
  const orderOf = (id: string) => (inHand.findIndex((p) => p.id === id) - d - 1 + inHand.length) % (inHand.length || 1);

  // One pool of lamplight, gliding to whoever everyone is watching.
  const lit = settled ? over!.winners[0].id : over ? null : view.turn?.playerId ?? null;
  const lamp = lit ? where(lit) : null;
  const lampR = lay.compact ? 150 : 250;

  return (
    <div className="room relative flex h-full overflow-hidden" style={{ paddingTop: 'var(--safe-t)' }}>
      <GoldDust />
      <Doors />
      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="z-30 flex h-13 flex-none items-center gap-1 pr-1 pl-2 sm:h-14 sm:px-4">
          {solo ? <span className="font-display pl-1 text-2xl text-gilt">Teen Patti</span> : <button type="button" className="btn btn-quiet gap-1.5 px-3 text-base tracking-wider" onClick={() => invite(view.code)} aria-label={`Invite friends to table ${view.code}`}>
            {view.code}<Icon d={ICONS.share} size={17} />
          </button>}
          <span className="ml-2 truncate text-mist max-[400px]:hidden">{view.settings.variant !== 'classic' && `${variantOf(view.settings.variant).name}, `}Hand {view.handNo}</span>
          <div className="ml-auto flex">
            <IconButton label="Leaderboard" onClick={() => setSheet('board')}><Icon d={ICONS.trophy} /></IconButton>
            <IconButton label="Hand rankings and rules" onClick={() => setSheet('rules')}><Icon d={ICONS.help} /></IconButton>
            <IconButton label="Sound" onClick={() => setSheet('sound')}><Icon d={muted ? ICONS.soundOff : ICONS.soundOn} /></IconButton>
            <IconButton label="Table menu" onClick={() => setSheet('menu')}><Icon d={ICONS.menu} /></IconButton>
            {desktop && !chatPanel && (
              <IconButton label={`Show chat${unread ? `, ${unread} new` : ''}`} onClick={() => setChatPanel(true)}>
                <Icon d={ICONS.chat} />
                {unread > 0 && <span className="absolute top-0.5 right-0.5 h-5 min-w-5 rounded-full bg-ruby px-1 text-xs leading-5 text-white">{unread}</span>}
              </IconButton>
            )}
          </div>
        </header>

        <div ref={ref} className="relative min-h-0 flex-1" data-testid="stage">
          {w > 0 && (
            <>
              <div className="absolute" style={{ left: lay.table.x, top: lay.table.y }}>
                <TableFelt w={Math.round(lay.table.w)} h={Math.round(lay.table.h)} compact={lay.compact} />
              </div>
              <motion.div className="pointer-events-none absolute rounded-full" style={{ left: -lampR, top: -lampR, width: lampR * 2, height: lampR * 2, background: 'radial-gradient(closest-side, rgb(255 214 130 / .34), rgb(255 190 90 / .12) 45%, transparent)' }} aria-hidden
                initial={false} animate={{ x: lamp?.x ?? lay.pot.x, y: lamp?.y ?? lay.pot.y, opacity: lamp ? (settled ? 1 : 0.75) : 0.35 }} transition={{ type: 'spring', stiffness: 60, damping: 17 }} />

              <div className={`absolute ${settled ? 'z-[13]' : ''}`} style={{ left: lay.pot.x, top: lay.pot.y }}>
                <div className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
                  <AnimatePresence mode="wait">
                    {settled ? <ResultPlate key="result" view={view} compact={lay.compact} /> : (
                      <motion.div key="pot" className="flex flex-col items-center" exit={{ opacity: 0, scale: 0.7 }}>
                        <ChipStacks amount={view.pot} scale={lay.compact ? 0.72 : 1.05} />
                        <motion.div key={view.pot} initial={{ scale: 1.16, boxShadow: '0 0 34px 10px rgb(246 205 110 / .7)' }} animate={{ scale: 1, boxShadow: '0 0 0 0 rgb(246 205 110 / 0)' }} transition={{ duration: 0.55 }}
                          className="plate mt-1 rounded-full px-5 py-0.5 text-center leading-tight">
                          <span className={`font-display text-gilt ${lay.compact ? 'text-2xl' : 'text-4xl'}`} aria-label={`Pot ${view.pot}`}><Count value={view.pot} /></span>
                        </motion.div>
                        <div className={`mt-0.5 whitespace-nowrap text-ivory/85 ${lay.compact ? 'text-[13px]' : 'text-base'}`}>Stake {fmt(view.stake)}</div>
                        {view.settings.variant !== 'classic' && <div className={`font-semibold whitespace-nowrap text-gilt ${lay.compact ? 'text-[13px] leading-4' : 'text-base'}`}>{variantOf(view.settings.variant).short}</div>}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <AnimatePresence>
                {opponents.map((p, i) => (
                  <Seat key={p.id} p={p} view={view} at={lay.seats[i]} from={lay.dealer} centre={lay.w / 2} order={orderOf(p.id)} dealtCount={inHand.length}
                    compact={lay.compact} chips={chipsOf(p.id, p.chips)} won={settled && winOf(p.id) > 0} isDealer={view.dealerId === p.id} />
                ))}
              </AnimatePresence>
              {opponents.length === 0 && <p className="absolute inset-x-0 top-[20%] text-center text-lg text-gilt">Share the code to bring friends back</p>}

              <ChipFlights where={where} pot={lay.pot} award={award} size={lay.compact ? 24 : 34} />
              <Confetti at={burst} />
              <Dealer lay={lay} />
              <SideShowDuel view={view} lay={lay} where={where} />
              <SideShowReveal />
              <AnimatePresence>{settled && view.settings.variant === 'classic' && <RoyalHand key={view.handNo} name={over!.handName ?? ''} />}</AnimatePresence>

              {!desktop && (
                <button type="button" aria-label={`Chat${unread ? `, ${unread} new` : ''}`} onClick={() => useStore.setState({ chatOpen: true, unread: 0 })}
                  className="btn btn-onyx absolute top-1 right-2 z-30 sm:top-auto sm:bottom-2 short:top-auto short:bottom-2 h-12 w-12 rounded-full px-0">
                  <Icon d={ICONS.chat} />
                  {unread > 0 && <span className="absolute -top-1 -right-1 h-5 min-w-5 rounded-full bg-ruby px-1 text-xs leading-5 text-white">{unread}</span>}
                </button>
              )}
            </>
          )}
        </div>

        <Dock key={me.id} throwFrom={{ x: lay.dealer.x - lay.w / 2, y: lay.dealer.y - lay.h - 40 }} view={view} me={me} chips={chipsOf(me.id, me.chips)} order={orderOf(me.id)} dealtCount={inHand.length} won={settled && winOf(me.id) > 0} />
      </main>

      {desktop ? chatPanel && <ChatPanel /> : <ChatDrawer />}
      <LeaderboardSheet open={sheet === 'board'} onClose={() => setSheet(null)} view={view} />
      <Handover />
      <SoundSheet open={sheet === 'sound'} onClose={() => setSheet(null)} />
      <RulesSheet open={sheet === 'rules'} onClose={() => setSheet(null)} view={view} />
      <MenuSheet open={sheet === 'menu'} onClose={() => setSheet(null)} view={view} />
    </div>
  );
}

/** The two hands people talk about for weeks get the whole table to themselves for a moment. */
function RoyalHand({ name }: { name: string }) {
  const title = name.startsWith('Trail') ? 'Trail' : name.startsWith('Pure') ? 'Pure sequence' : '';
  const [show, setShow] = useState(!!title);
  useEffect(() => { const t = setTimeout(() => setShow(false), 2300); return () => clearTimeout(t); }, []);
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="pointer-events-none absolute inset-0 z-[38] grid place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ background: 'radial-gradient(closest-side, rgb(12 8 10 / .96), rgb(12 8 10 / .4))' }}>
          <div className="relative isolate px-4 text-center">
            <Rays size={560} />
            <motion.div className="font-display foil text-[clamp(58px,13vw,150px)] leading-none" initial={{ scale: 2.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 190, damping: 15 }}>{title}</motion.div>
            <motion.div className="mt-2 text-xl font-semibold text-gilt" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>{name.replace(/^Trail of |^Pure Sequence /, title === 'Trail' ? 'Three ' : '')}</motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ResultPlate({ view, compact }: { view: RoomView; compact: boolean }) {
  const r = view.result!;
  const n = useCountdown(r.nextHandAt);
  const mine = r.winners.some((x) => x.id === view.youId);
  const who = r.winners.length > 1 ? `${r.winners.map((x) => x.name).join(' and ')} split` : mine ? 'You win' : `${r.winners[0].name} wins`;
  return (
    <motion.div role="status" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      className="relative isolate">
      <Rays size={compact ? 320 : 540} />
      <div className={`plate rounded-2xl text-center ${compact ? 'w-max max-w-44 px-4 py-2' : 'w-max max-w-96 px-8 py-3'}`}>
      <div className={`leading-tight font-semibold ${compact ? 'text-base' : 'text-xl'}`}>{who}</div>
      <div className={`font-display foil leading-none ${compact ? 'text-4xl' : 'text-6xl'}`}>{fmt(r.pot)}</div>
      {(r.handName || REASON[r.reason]) && <div className={`mt-0.5 leading-tight text-ivory/90 ${compact ? 'text-[13px]' : ''}`}>{r.handName ?? REASON[r.reason]}</div>}
      {r.nextHandAt && !compact && <div className="text-sm text-mist">Next hand in {n}</div>}
      </div>
    </motion.div>
  );
}

/** Private: the server only sends this to the two players who compared. */
function SideShowReveal() {
  const r = useStore((s) => s.sideReveal);
  const you = useStore((s) => s.view?.youId);
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => useStore.setState({ sideReveal: null }), 4500);
    return () => clearTimeout(t);
  }, [r]);
  const lost = r?.loserId === you;
  return (
    <AnimatePresence>
      {r && (
        <motion.button type="button" className="absolute inset-0 z-[35] grid cursor-pointer place-items-center bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => useStore.setState({ sideReveal: null })}>
          <motion.div className="panel rounded-3xl px-4 py-3 text-center" initial={{ scale: 0.8 }} animate={{ scale: 1 }}>
            <div className="font-display text-2xl text-gilt">{lost ? 'You pack' : 'You stay in'}</div>
            <div className="mt-2 flex gap-4 sm:gap-8">
              {r.hands.map((h) => (
                <div key={h.playerId} className={h.playerId === r.loserId ? 'opacity-55' : ''}>
                  <div className="mb-1 truncate font-semibold">{h.playerId === you ? 'You' : h.name}</div>
                  <div className="flex justify-center gap-1">{h.cards.map((c, i) => <PlayingCard key={i} card={c} faceUp small width={`clamp(38px, 11vw, 60px)`} won={h.playerId !== r.loserId} />)}</div>
                  <div className="mt-1 text-sm">{h.handName}</div>
                </div>
              ))}
            </div>
            <div className="mt-1 text-sm text-mist">Only you two can see this</div>
          </motion.div>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
