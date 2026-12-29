import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ANDAR_CHIPS, ANDAR_PAYS, type AndarPlayer, type AndarView, type Card, type Side, type Spot } from '../../../server/src/protocol';
import { fmt, useCountdown, useMedia, useSize } from '../lib/hooks';
import type { Pt } from '../lib/layout';
import { houseLine, houseRefill, type Line } from '../lib/lines';
import { SOLO_CODE } from '../lib/mode';
import { andarAct, leaveRoom } from '../lib/net';
import { sound } from '../lib/sound';
import { disk, nextId, useStore } from '../lib/store';
import { hush, say, spokenFor, warmUp } from '../lib/voice';
import { Doors, GoldDust } from './Ambience';
import { ChipStacks, Count, RoundChip } from './Chips';
import { Portrait, TONE, type Mood } from './Dealer';
import { Avatar } from './Faces';
import { Confetti } from './Fx';
import { invite } from './Lobby';
import { TableFelt } from './ornaments';
import { cardLabel, PlayingCard } from './PlayingCard';
import { SoundSheet } from './Sheets';
import { Icon, IconButton, ICONS, Sheet } from './ui';

const SIDE: Record<Side, string> = { andar: 'Andar', bahar: 'Bahar' };
const COUNTS: [Spot, string][] = [['c5', '1 to 5'], ['c10', '6 to 10'], ['c20', '11 to 20'], ['c21', '21 up']];
const staked = (p: AndarPlayer) => Object.values(p.bets).reduce((n, x) => n + x, 0);

/** What the dealer is saying, aloud and in his bubble. */
function useDealer(view: AndarView, me: AndarPlayer): { line: (Line & { id: number }) | null; mood: Mood } {
  const [line, setLine] = useState<(Line & { id: number }) | null>(null);
  const [mood, setMood] = useState<Mood>('calm');
  const was = useRef<{ round: number; phase: string; n: number; topUps: number }>({ round: 0, phase: '', n: 0, topUps: me.topUps });
  const timer = useRef(0);
  const speak = (l: Line, m: Mood = 'calm') => {
    clearTimeout(timer.current);
    setLine({ ...l, id: nextId() });
    setMood(m);
    const ms = l.clip ? spokenFor(l.clip, l.who) : 0;
    if (l.clip) void say(l.clip, l.who);
    timer.current = window.setTimeout(() => { setLine(null); setMood('calm'); }, Math.max(ms + 500, 1600 + l.text.length * 45));
  };
  useEffect(() => { warmUp(); return () => { clearTimeout(timer.current); hush(); }; }, []);
  const n = view.andar.length + view.bahar.length;
  useEffect(() => {
    const w = was.current;
    was.current = { round: view.round, phase: view.phase, n, topUps: me.topUps };
    if (me.topUps > w.topUps) return speak(houseRefill(me.topUps, me.name), 'smirk');
    if (view.phase === 'bet' && w.round !== view.round) {
      sound.flip(0.5);
      const t = setTimeout(() => speak(houseLine('abOpen', { c: cardLabel(view.joker).replace(/^./, (x) => x.toUpperCase()) })), w.round ? 300 : 1300);
      return () => clearTimeout(t);
    }
    if (view.phase === 'deal' && w.phase !== 'deal') return speak(houseLine('abClose'));
    if (n > w.n) sound.card();
    if (view.phase === 'deal' && n === 19) return speak(houseLine('abLong'), 'dealing');
    if (view.phase === 'done' && w.phase !== 'done') {
      sound.flip(0.1);
      const mine = staked(me) > 0;
      const s = SIDE[view.winner!];
      const t = setTimeout(() => {
        if (mine) sound.win(me.won > 0);
        speak(!mine ? { text: `${s} takes it`, tone: 'quiet' } : me.won > 0 ? houseLine('abWin', { s, a: fmt(me.won) }) : houseLine('abLose', { s }), !mine ? 'calm' : me.won > 0 ? 'cheer' : 'smirk');
      }, 650);
      return () => clearTimeout(t);
    }
  }, [view.round, view.phase, n, me.topUps]);
  return { line, mood: view.phase === 'deal' ? 'dealing' : mood };
}

/** Chips resting on a bet. */
const Resting = ({ amount, big }: { amount: number; big: boolean }) => (
  <motion.span className="flex flex-col items-center" initial={{ y: 40, scale: 1.5, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ type: 'spring', stiffness: 380, damping: 24 }}>
    <ChipStacks amount={amount} scale={big ? 0.72 : 0.5} />
    <b className="plate -mt-1 rounded-full px-2 text-sm leading-5 text-gilt">{fmt(amount)}</b>
  </motion.span>
);

function Lane({ side, cards, view, me, big, roomy, flat, w, onBet, laneRef }: {
  side: Side; cards: Card[]; view: AndarView; me: AndarPlayer; big: boolean; roomy: boolean; flat: boolean; w: number; onBet: () => void; laneRef?: (el: HTMLButtonElement | null) => void;
}) {
  const cw = big ? 68 : roomy ? 54 : 45;
  const step = cw * 0.74;
  const mine = me.bets[side] ?? 0;
  const won = view.winner === side;
  const lost = !!view.winner && !won;
  const space = w - (big ? 300 : 116) - (mine ? (big ? 110 : 62) : 0);
  const over = Math.max(0, cards.length * step + cw * 0.3 - space);
  const others = view.players.filter((p) => p.id !== me.id && p.bets[side]);
  const next = view.phase === 'deal' && (view.andar.length === view.bahar.length ? 'andar' : 'bahar') === side;
  return (
    <button ref={laneRef} type="button" onClick={onBet} disabled={view.phase !== 'bet' || me.ready} aria-label={`Bet on ${SIDE[side]}. Pays ${ANDAR_PAYS[side]} times${mine ? `. You have ${fmt(mine)} on it` : ''}`}
      className={`lane relative flex w-full items-center overflow-hidden rounded-2xl text-left transition-[opacity,box-shadow] duration-500 ${big ? 'h-[126px] px-6' : `${roomy ? 'h-[112px]' : flat ? 'h-[68px]' : 'h-[88px]'} px-3`} ${won ? 'lane-won' : lost ? 'opacity-50' : next ? 'lane-next' : ''} ${view.phase === 'bet' && !me.ready ? 'cursor-pointer active:brightness-125' : ''}`}>
      <span className={`flex-none leading-none ${big ? 'w-44' : 'w-[88px]'}`}>
        <span className={`font-display block text-gilt ${big ? 'text-5xl' : 'text-[27px]'}`}>{SIDE[side]}</span>
        <span className={`mt-1 block text-ivory/80 ${big ? 'text-base' : 'text-[13px]'}`}>Pays {ANDAR_PAYS[side]}×</span>
        {others.length > 0 && (
          <span className="mt-1 flex">{others.slice(0, 4).map((p) => <span key={p.id} className="-mr-1.5" title={`${p.name}: ${fmt(p.bets[side]!)}`}><Avatar avatar={p.avatar} size={big ? 30 : 22} /></span>)}</span>
        )}
      </span>
      <span className="relative h-full min-w-0 flex-1" style={{ maskImage: over ? 'linear-gradient(90deg, transparent, #000 40px)' : undefined, WebkitMaskImage: over ? 'linear-gradient(90deg, transparent, #000 40px)' : undefined }}>
        <motion.span className="absolute top-1/2 left-0" animate={{ x: -over }} transition={{ type: 'spring', stiffness: 260, damping: 30 }}>
          {cards.map((c, i) => {
            const hit = won && i === cards.length - 1;
            return (
              <motion.span key={`${view.round}${i}`} className="absolute" style={{ left: i * step, top: -cw * 0.7, zIndex: hit ? 50 : i }}
                initial={{ y: side === 'andar' ? -190 : -290, x: 60, rotate: 120, opacity: 0 }} animate={{ y: hit ? -2 : 0, x: 0, rotate: ((i * 7) % 5) - 2, opacity: 1, scale: hit ? 1.14 : 1 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
                <PlayingCard card={c} faceUp width={`${cw}px`} small won={hit} />
              </motion.span>
            );
          })}
        </motion.span>
      </span>
      <AnimatePresence>{mine > 0 && <span className="flex-none pl-1.5"><Resting key={mine} amount={mine} big={big} /></span>}</AnimatePresence>
    </button>
  );
}

function Friends({ list, view }: { list: AndarPlayer[]; view: AndarView }) {
  if (!list.length) return null;
  return (
    <ul className="flex max-w-full gap-2 overflow-x-auto px-4 py-2" aria-label="Friends at the table">
      {list.map((p) => (
        <li key={p.id} className={`plate flex flex-none items-center gap-2 rounded-full py-1 pr-3.5 pl-1 leading-tight ${p.ready ? 'plate-turn' : ''} ${p.connected ? '' : 'opacity-50'}`} style={{ filter: 'none' }}>
          <Avatar avatar={p.avatar} size={36} />
          <span><b className="block max-w-24 truncate text-sm">{p.name}</b><span className="text-[13px] text-gilt">{view.phase === 'done' && p.won ? `Won ${fmt(p.won)}` : view.phase === 'bet' && p.ready ? 'Ready' : fmt(p.chips)}</span></span>
        </li>
      ))}
    </ul>
  );
}

export function AndarBahar({ view }: { view: AndarView }) {
  const me = view.players.find((p) => p.id === view.youId)!;
  const friends = view.players.filter((p) => p.id !== me.id);
  const company = view.players.filter((p) => p.connected).length > 1;
  const muted = useStore((s) => s.muted);
  const [ref, { w, h }] = useSize();
  const [chip, setChip] = useState<number>(() => disk.get('abChip', 100));
  const [sheet, setSheet] = useState<'rules' | 'sound' | 'leave' | null>(null);
  const { line, mood } = useDealer(view, me);
  const lanes = useRef<Partial<Record<Side, HTMLButtonElement | null>>>({});
  const stage = useRef<HTMLElement | null>(null);
  const closes = useCountdown(view.closesAt);
  const next = useCountdown(view.nextAt);

  const big = w >= 820 && h >= 520;
  const tight = !big && h < 560;
  const roomy = !big && h > 610;
  const flat = useMedia('(max-height: 520px) and (orientation: landscape)'); // a phone on its side
  const cw = flat ? Math.min(w - 90, 860) : Math.min(w - (big ? 150 : 40), big ? 880 : 620);
  const lw = flat ? cw - 172 : cw;
  const bets = staked(me);
  const chips = me.chips;
  const pick = ANDAR_CHIPS.includes(chip) && chip <= chips ? chip : [...ANDAR_CHIPS].reverse().find((c) => c <= chips) ?? 0;
  const bet = (spot: Spot) => {
    if (view.phase !== 'bet' || me.ready || !pick) return;
    sound.chips(pick >= 500 ? 'raise' : 'bet');
    void andarAct({ type: 'bet', spot, amount: pick });
  };
  const burst = useMemo<Pt | null>(() => {
    const el = view.phase === 'done' && me.won > 0 ? lanes.current[view.winner!] : null;
    if (!el || !stage.current) return null;
    const a = el.getBoundingClientRect();
    const b = stage.current.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
  }, [view.phase, view.round]);
  const broke = chips < ANDAR_CHIPS[0] && !bets;
  const dealt = view.andar.length + view.bahar.length;

  return (
    <div className="room relative flex h-full flex-col overflow-hidden" style={{ paddingTop: 'var(--safe-t)' }}>
      <GoldDust />
      <Doors />
      <header className="relative z-30 flex h-13 flex-none items-center gap-1 pr-1 pl-2 sm:h-14 sm:px-4">
        <IconButton label="Leave the table" onClick={() => setSheet('leave')}><Icon d="M14 6l-6 6 6 6" /></IconButton>
        <span className="font-display foil foil-still text-2xl whitespace-nowrap sm:text-3xl">Andar Bahar</span>
        {(big || flat) && <Friends list={friends} view={view} />}
        <div className="ml-auto flex">
          {view.code !== SOLO_CODE && <button type="button" className="btn btn-quiet gap-1.5 px-3 text-base max-sm:bg-transparent max-sm:shadow-none" onClick={() => invite(view.code, 'Andar Bahar')} aria-label={`Invite friends to table ${view.code}`}><span className="max-sm:hidden">Invite</span><Icon d={ICONS.share} size={20} /></button>}
          <IconButton label="How to play" onClick={() => setSheet('rules')}><Icon d={ICONS.help} /></IconButton>
          <IconButton label="Sound" onClick={() => setSheet('sound')}><Icon d={muted ? ICONS.soundOff : ICONS.soundOn} /></IconButton>
        </div>
      </header>

      <section ref={(el) => { ref(el); stage.current = el; }} className="relative min-h-0 flex-1" data-testid="ab-stage">
        {w > 0 && (
          <>
            <div className="absolute overflow-hidden" style={{ inset: 0 }}>
              <div className="absolute" style={{ left: big ? 24 : 4, top: flat ? -30 : tight ? 16 : big ? 26 : 40 }}><TableFelt w={Math.round(w - (big ? 48 : 8))} h={Math.round(h + (big ? 130 : 190)) /* its near edge runs under the controls */} compact={!big} /></div>
            </div>
            <div className="scroll-thin absolute inset-0 flex flex-col items-center overflow-x-hidden overflow-y-auto">
              <div className={`m-auto flex items-center ${flat ? 'gap-4' : 'flex-col'} ${big ? 'pt-3 pb-4' : 'py-1'}`} style={{ width: cw }}>
                {/* The dealer, the joker, and how the last rounds fell */}
                <div className={flat ? 'flex w-39 flex-none flex-wrap items-center justify-center gap-2' : 'grid w-full grid-cols-[1fr_auto_1fr] items-center'}>
                  <div className="justify-self-center" style={{ width: tight ? 70 : big ? 108 : 88 }}>
                    <motion.div className="rounded-full" animate={{ scale: line ? 1.07 : 1, boxShadow: line ? '0 0 28px 7px rgb(246 205 110 / .55)' : '0 6px 16px 0 rgb(0 0 0 / .5)' }}><Portrait mood={mood} talking={!!line} /></motion.div>
                  </div>
                  <div className="relative isolate flex flex-col items-center">
                    <span className="absolute -inset-x-12 -inset-y-6 -z-10" style={{ background: 'radial-gradient(closest-side, rgb(255 214 130 / .5), transparent)' }} />
                    <motion.div key={view.round} initial={{ rotateY: 180, y: -70, opacity: 0 }} animate={{ rotateY: 0, y: 0, opacity: 1 }} transition={{ duration: 0.75, delay: 0.25, ease: [0.3, 0, 0.2, 1] }}>
                      <PlayingCard card={view.joker} faceUp width={tight ? '62px' : big ? '92px' : '80px'} small won={view.phase === 'done'} />
                    </motion.div>
                    <span className={`plate -mt-2 rounded-full px-3 leading-5 font-semibold text-gilt ${big ? 'text-base' : 'text-[13px]'}`} style={{ zIndex: 1 }}>{view.phase === 'bet' ? 'Joker' : `${dealt} ${dealt === 1 ? 'card' : 'cards'}`}</span>
                  </div>
                  <div className={flat ? 'hidden' : 'justify-self-center text-center'} aria-label={`Last winners: ${view.history.map((s) => SIDE[s]).join(', ') || 'none yet'}`}>
                    {view.history.length > 0 && <>
                      <div className={`mb-1 text-ivory/80 ${big ? 'text-base' : 'text-[13px]'}`}>Last rounds</div>
                      <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
                        {view.history.slice(big ? -18 : -12).map((s, i) => <span key={i} className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ring-1 ring-gilt/60 ${s === 'andar' ? 'bg-ruby text-white' : 'bg-[#123f6b] text-white'}`}>{s === 'andar' ? 'A' : 'B'}</span>)}
                      </div>
                    </>}
                  </div>
                </div>

                <div className="flex min-w-0 flex-col items-center" style={{ width: lw }}>
                <div className={`grid w-full place-items-center ${flat ? 'h-8' : tight ? 'h-11' : big ? 'h-14' : 'h-13'}`} role="status" aria-live="polite">
                  <AnimatePresence mode="wait">
                    {line && <motion.div key={line.id} initial={{ opacity: 0, scale: 0.6, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      className={`max-w-full rounded-xl px-4 py-1 text-center leading-tight text-balance ${big ? 'text-xl' : tight ? 'text-sm' : 'text-[15px]'} ${TONE[line.tone]}`}>{line.text}</motion.div>}
                  </AnimatePresence>
                </div>

                <div className={`flex w-full flex-col ${big ? 'gap-3' : 'gap-2'}`}>
                  {(['andar', 'bahar'] as Side[]).map((s) => <Lane key={s} side={s} cards={view[s]} view={view} me={me} big={big} roomy={roomy} flat={flat} w={lw} onBet={() => bet(s)} laneRef={(el) => { lanes.current[s] = el; }} />)}
                </div>

                <div className={`w-full ${tight ? 'mt-1.5' : 'mt-3'}`}>
                  {!tight && <div className={`mb-1 text-center text-ivory/85 ${big ? 'text-base' : 'text-sm'}`}>How many cards will it take?</div>}
                  <div className="grid grid-cols-4 gap-2">
                    {COUNTS.map(([spot, name]) => {
                      const on = me.bets[spot] ?? 0;
                      return (
                        <button key={spot} type="button" onClick={() => bet(spot)} disabled={view.phase !== 'bet' || me.ready} aria-label={`Bet on ${name} cards. Pays ${ANDAR_PAYS[spot]} times`}
                          className={`lane relative rounded-xl px-1 text-center leading-tight transition-opacity duration-500 ${big ? 'py-2.5' : 'py-1.5'} ${view.count === spot ? 'lane-won' : view.count ? 'opacity-50' : ''}`}>
                          <span className={`block font-semibold ${big ? 'text-lg' : 'text-[15px]'} whitespace-nowrap`}>{name}</span>
                          <span className={`block ${big ? 'text-base' : 'text-[13px]'} ${on ? 'font-bold text-gilt' : 'text-ivory/75'}`}>{on ? `${fmt(on)} on it` : `Pays ${ANDAR_PAYS[spot]}×`}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                </div>
                {!big && !flat && <Friends list={friends} view={view} />}
              </div>
            </div>
            <Confetti at={burst} />
          </>
        )}
      </section>

      <section aria-label="Your chips and bets" className="relative z-30 flex-none rounded-t-3xl border-t border-gold/60 bg-gradient-to-b from-[#2f2027] to-ink px-3 pt-3 short:pt-1.5 shadow-[0_-12px_30px_rgb(0_0_0/.45)]" style={{ paddingBottom: 'calc(12px + var(--safe-b))' }}>
        <div className={flat ? 'flex items-center gap-4' : 'mx-auto max-w-3xl'}>
        <div className="flex flex-none items-center gap-2 sm:gap-5">
          <div className="flex flex-none items-center gap-2"><Avatar avatar={me.avatar} size={48} /><div className="min-w-13 leading-tight"><div className="hidden max-w-32 truncate font-semibold sm:block">{me.name}</div><div className="text-lg font-bold text-gilt sm:text-xl"><Count value={chips} /></div></div></div>
          <div className="ml-auto flex sm:gap-2" role="radiogroup" aria-label="Chip to bet with">
            {ANDAR_CHIPS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={pick === c} aria-label={`${c} chip`} disabled={c > chips || view.phase !== 'bet'} onClick={() => { setChip(c); disk.set('abChip', c); sound.chips('lay'); }}
                className={`grid h-13 w-[clamp(42px,12.200vw,50px)] cursor-pointer place-items-center rounded-full transition-transform duration-200 disabled:opacity-35 ${pick === c ? '-translate-y-1.5 scale-110' : 'scale-90 opacity-80'}`}>
                <span className="rounded-full" style={{ boxShadow: pick === c ? '0 0 0 2px #f6de9c, 0 0 16px 4px rgb(246 205 110 / .6)' : undefined }}><RoundChip amount={c} size={44} /></span>
              </button>
            ))}
          </div>
        </div>
        <div className={`flex min-w-0 flex-1 items-center gap-2 ${flat ? 'min-h-12' : 'mt-2.5 min-h-14'}`}>
          {broke && view.phase !== 'deal' && !me.won ? <button type="button" className="btn btn-gold min-h-14 flex-1 text-lg" onClick={() => andarAct({ type: 'rebuy' })}>Buy a fresh stack</button>
            : view.phase === 'deal' ? <p className="flex-1 text-center text-lg text-mist">{bets ? `${fmt(bets)} riding on this one` : 'Watching this round'}</p>
            : view.phase === 'done' ? (company
              ? <p className="flex-1 text-center text-lg text-mist">Next round in {next}</p>
              : <button type="button" className="btn btn-gold min-h-14 flex-1 text-lg" onClick={() => andarAct({ type: 'next' })}>Next round</button>)
            : me.ready ? <><p className="flex-1 text-center text-lg text-mist">Waiting for the others{view.closesAt ? `, ${closes}` : ''}</p><button type="button" className="btn btn-quiet" onClick={() => andarAct({ type: 'clear' })}>Take back</button></>
            : <>
                {bets > 0 ? <button type="button" className="btn btn-onyx min-h-14 flex-1" onClick={() => andarAct({ type: 'clear' })}>Clear</button>
                  : <button type="button" className="btn btn-onyx min-h-14 flex-1" disabled={!me.canRepeat} onClick={() => { sound.chips('bet'); void andarAct({ type: 'repeat' }); }}>Same again</button>}
                <button type="button" className="btn btn-gold min-h-14 flex-[1.7] text-lg" disabled={!bets && !company} onClick={() => andarAct({ type: 'ready' })}>
                  {bets ? `Deal for ${fmt(bets)}` : company ? 'Sit this one out' : 'Tap a side to bet'}{view.closesAt ? ` (${closes})` : ''}
                </button>
              </>}
        </div>
        </div>
      </section>

      <SoundSheet open={sheet === 'sound'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'leave'} onClose={() => setSheet(null)} title="Leave the table?">
        <p className="mb-4 leading-snug text-mist">Your {fmt(chips)} chips stay behind. A new table starts you on 2,000.</p>
        <div className="flex gap-2"><button type="button" className="btn btn-quiet flex-1" onClick={() => setSheet(null)}>Stay</button><button type="button" className="btn btn-ruby flex-1" onClick={leaveRoom}>Leave</button></div>
      </Sheet>
      <Sheet open={sheet === 'rules'} onClose={() => setSheet(null)} title="Andar Bahar">
        <div className="space-y-3 leading-snug">
          <p>Munim ji turns up one card, the joker. Then he deals one card at a time, first to Andar, then to Bahar, and so on.</p>
          <p>The side that gets a card of the <b className="text-gilt">same number</b> as the joker wins. Suits don't matter.</p>
          <p>Bet on either side, or on how many cards it will take. You can do both.</p>
          <table className="w-full"><tbody>{([['andar', 'Andar'], ['bahar', 'Bahar'], ...COUNTS.map(([s, n]) => [s, `${n} cards`])] as [Spot, string][]).map(([s, n]) => <tr key={s} className="border-t border-gold/20"><td className="py-1.5">{n}</td><td className="py-1.5 text-right text-gilt">100 brings back {Math.round(100 * ANDAR_PAYS[s])}</td></tr>)}</tbody></table>
          <p className="text-mist">Andar gets the first card, so it wins a little more often and pays a little less.</p>
          <p className="text-mist">With friends, the round starts once everyone is ready. After the first person is ready, the rest have 12 seconds.</p>
          <p className="text-mist">Virtual chips only, for fun.</p>
        </div>
      </Sheet>
    </div>
  );
}
