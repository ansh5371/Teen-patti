import { motion } from 'framer-motion';
import { useState } from 'react';
import type { RoomView, Settings } from '../../../server/src/protocol';
import { fmt } from '../lib/hooks';
import { PAGE, PAGE_URL, usePass, useSolo } from '../lib/mode';
import { act, leaveRoom } from '../lib/net';
import { toast, useStore } from '../lib/store';
import { ChatDrawer } from './Chat';
import { Avatar } from './Faces';
import { Divider } from './ornaments';
import { LeaderboardSheet } from './Leaderboard';
import { RulesSheet } from './Sheets';
import { VARIANTS, variantOf } from '../lib/variants';
import { copyText, Icon, ICONS } from './ui';

export const inviteLink = (code: string, game = 'Teen Patti') => (PAGE ? `${PAGE_URL}#${code}` : `${location.origin}/r/${code}${game === 'Andar Bahar' ? '?g=andar' : ''}`);
export async function invite(code: string, game = 'Teen Patti'): Promise<void> {
  const url = inviteLink(code, game);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: game, text: `Join my ${game} table: ${code}`, url });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  toast((await copyText(url)) ? 'Link copied' : `Share this link: ${url}`);
}

const STEPS = {
  boot: [1, 2, 5, 10, 20, 50, 100, 200, 500],
  stackX: [50, 100, 200, 500, 1000],
  maxBetX: [16, 32, 64, 128, 256],
  potLimitX: [100, 200, 300, 500, 1000],
  turnSeconds: [10, 15, 20, 30, 45, 60],
  maxBlindTurns: [1, 2, 3, 4, 6, 8, 0],
} as const;

function Stepper({ label, hint, k, s, editable }: {
  label: string; hint?: string; k: keyof typeof STEPS; s: Settings; editable: boolean;
}) {
  const list = STEPS[k] as readonly number[];
  const i = list.indexOf(s[k]);
  const text = k === 'maxBlindTurns' ? (s[k] || 'No limit') : k === 'turnSeconds' ? `${s[k]} s` : fmt(k === 'boot' ? s.boot : s.boot * s[k]);
  const go = (d: number) => act({ type: 'settings', settings: { ...s, [k]: list[i + d] } });
  const btn = 'btn btn-quiet w-12 px-0 text-2xl';
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="leading-tight">{label}{hint && <div className="text-sm text-mist">{hint}</div>}</div>
      <div className="flex items-center gap-1">
        {editable && <button type="button" className={btn} aria-label={`Lower ${label}`} disabled={i <= 0} onClick={() => go(-1)}>−</button>}
        <span className="w-[72px] text-center text-lg leading-tight font-bold text-gilt tabular-nums">{text}</span>
        {editable && <button type="button" className={btn} aria-label={`Raise ${label}`} disabled={i >= list.length - 1} onClick={() => go(1)}>+</button>}
      </div>
    </div>
  );
}

function Toggle({ label, hint, k, s, editable }: {
  label: string; hint: string; k: 'seenRaise' | 'allowRebuy'; s: Settings; editable: boolean;
}) {
  return (
    <label className={`flex min-h-12 items-center justify-between gap-3 py-1.5 ${editable ? 'cursor-pointer' : ''}`}>
      <span className="leading-tight">{label}<span className="block text-sm text-mist">{hint}</span></span>
      <input type="checkbox" className="peer sr-only" checked={s[k]} disabled={!editable}
        onChange={(e) => act({ type: 'settings', settings: { ...s, [k]: e.target.checked } })} />
      <span className="relative h-8 w-14 flex-none rounded-full bg-black/40 ring-1 ring-gold/50 transition-colors peer-checked:bg-wine peer-focus-visible:ring-3 peer-focus-visible:ring-gilt after:absolute after:top-1 after:left-1 after:h-6 after:w-6 after:rounded-full after:bg-mist after:transition-transform peer-checked:after:translate-x-6 peer-checked:after:bg-gilt" />
    </label>
  );
}

export function Lobby({ view }: { view: RoomView }) {
  const solo = useSolo();
  const pass = usePass();
  const [rules, setRules] = useState(false);
  const blocked = useStore((x) => x.hostBlocked);
  const me = view.players.find((p) => p.id === view.youId)!;
  const seated = view.players.filter((p) => p.seat !== null);
  const watching = view.players.filter((p) => p.seat === null);
  const online = seated.filter((p) => p.connected);
  const holdout = online.find((p) => !p.ready && !p.isHost);
  const block = online.length < 2 ? 'Waiting for one more player' : holdout ? `Waiting for ${holdout.name} to be ready` : '';
  const s = view.settings;
  const unread = useStore((x) => x.unread);
  const [board, setBoard] = useState(false);

  return (
    <main className="room flex h-full flex-col" style={{ paddingTop: 'var(--safe-t)' }}>
      <div className="scroll-thin flex-1 overflow-y-auto px-4">
        <div className="mx-auto max-w-4xl py-4 lg:py-10">
          <header className="text-center">
            {solo ? <h1 className="font-display text-5xl text-gilt">Your table</h1> : <>
            <p className="text-lg text-mist">Your table code</p>
            <button type="button" onClick={async () => toast((await copyText(view.code)) ? 'Code copied' : view.code)} aria-label={`Copy code ${view.code}`}
              className="font-display min-h-12 cursor-pointer text-[clamp(46px,13vw,84px)] leading-none tracking-[0.12em] text-gilt" style={{ textShadow: '0 2px 0 #8f5d18' }}>
              {view.code}
            </button></>}
            <Divider className="mx-auto mt-3 w-56" />
            {!solo && <button type="button" className="btn btn-onyx mt-3" onClick={() => invite(view.code)}><Icon d={ICONS.share} />Invite friends</button>}
            <button type="button" className="btn btn-quiet mt-3 ml-2" onClick={() => setRules(true)}><Icon d={ICONS.help} />Rules</button>
            {PAGE && !solo && me.isHost && (
              <p className="mx-auto mt-3 max-w-lg text-mist">
                {blocked ? 'Your access to this page is view-only, so you can’t host. Ask its owner to open the table.' : 'Friends who can open this page see your table in their list. Keep this page open: the game runs here, and closing it ends the table.'}
              </p>
            )}
            {view.board.some((r) => r.played) && <button type="button" className="btn btn-quiet mt-3 ml-2" onClick={() => setBoard(true)}><Icon d={ICONS.trophy} />Leaderboard</button>}
          </header>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <section className="panel rounded-3xl p-4">
              <h2 className="font-display mb-2 text-2xl text-gilt">Players <span className="text-lg text-mist">{seated.length} of 6</span></h2>
              <ul>
                {seated.map((p) => (
                  <motion.li layout key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-h-15 items-center gap-3 py-1.5">
                    <div className={p.connected ? '' : 'opacity-40'}><Avatar name={p.name} avatar={p.avatar} size={46} /></div>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="truncate text-lg font-semibold">{p.name}{p.id === view.youId && <span className="font-normal text-mist"> (you)</span>}</div>
                      <div className="text-sm text-mist">{fmt(p.chips)} chips</div>
                    </div>
                    <span className={!p.connected ? 'text-mist' : p.isHost ? 'text-gilt' : p.ready ? 'text-gilt' : 'text-mist'}>
                      {pass ? '' : p.bot ? 'Computer' : !p.connected ? 'Offline' : p.isHost ? 'Host' : p.ready ? 'Ready' : 'Not ready'}
                    </span>
                    {me.isHost && p.id !== me.id && (
                      <button type="button" className="btn btn-quiet px-3 text-sm" onClick={() => act({ type: 'kick', playerId: p.id })}>Remove</button>
                    )}
                  </motion.li>
                ))}
              </ul>
              {!solo && seated.length < 6 && <p className="mt-1 text-mist">{6 - seated.length} open {seated.length === 5 ? 'seat' : 'seats'}. Friends can also join mid-game.</p>}
              {watching.length > 0 && <p className="mt-2 text-mist">Watching: {watching.map((p) => p.name).join(', ')}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {me.seat === null
                  ? seated.length < 6 && <button type="button" className="btn btn-onyx" onClick={() => act({ type: 'takeSeat' })}>Take a seat</button>
                  : !solo && !(PAGE && me.isHost) && <button type="button" className="btn btn-quiet" onClick={() => act({ type: 'standUp' })}>Just watch</button>}
                {!pass && me.isHost && seated.length < 6 && <button type="button" className="btn btn-quiet" onClick={() => act({ type: 'addBot' })}>Add computer player</button>}
                <button type="button" className="btn btn-quiet" onClick={leaveRoom}>{PAGE && me.isHost ? 'Close table' : 'Leave'}</button>
              </div>
            </section>

            <section className="panel rounded-3xl p-4">
              <h2 className="font-display mb-2 text-2xl text-gilt">Table rules</h2>
              {!me.isHost && <p className="mb-1 text-mist">Set by the host.</p>}
              <div className="mb-1 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Variation">
                {VARIANTS.map((v) => (
                  <button key={v.id} type="button" role="radio" aria-checked={s.variant === v.id} disabled={!me.isHost} className={`btn px-1 ${s.variant === v.id ? 'btn-gold' : 'btn-quiet'}`}
                    onClick={() => act({ type: 'settings', settings: { ...s, variant: v.id } })}>{v.name}</button>
                ))}
              </div>
              <p className="mb-2 leading-snug text-mist">{variantOf(s.variant).what}</p>
              <Stepper label="Boot" hint="Everyone's ante" k="boot" s={s} editable={me.isHost} />
              <Stepper label="Starting chips" k="stackX" s={s} editable={me.isHost} />
              <Stepper label="Biggest bet" hint="Seen. Blind is half" k="maxBetX" s={s} editable={me.isHost} />
              <Stepper label="Pot limit" hint="Then everyone shows" k="potLimitX" s={s} editable={me.isHost} />
              {!pass && <Stepper label="Turn time" k="turnSeconds" s={s} editable={me.isHost} />}
              <Stepper label="Blind turns" hint="Then your cards open" k="maxBlindTurns" s={s} editable={me.isHost} />
              <Toggle label="Seen players can raise" hint="Bet 4× the stake, not just 2×" k="seenRaise" s={s} editable={me.isHost} />
              <Toggle label="Rebuys" hint="Out of chips? Take a fresh stack" k="allowRebuy" s={s} editable={me.isHost} />
              {me.isHost && view.handNo > 0 && (
                <button type="button" className="btn btn-quiet mt-2 w-full" onClick={() => act({ type: 'resetChips' })}>Reset chips and leaderboard</button>
              )}
            </section>
          </div>
        </div>
      </div>

      <footer className="border-t border-gold/30 bg-ink/90 px-4 pt-3" style={{ paddingBottom: 'calc(12px + var(--safe-b))' }}>
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <button type="button" aria-label={`Chat${unread ? `, ${unread} new` : ''}`} className="btn btn-quiet relative w-13 px-0" onClick={() => useStore.setState({ chatOpen: true, unread: 0 })}>
            <Icon d={ICONS.chat} />
            {unread > 0 && <span className="absolute -top-1 -right-1 h-5 min-w-5 rounded-full bg-ruby px-1 text-xs leading-5 text-white">{unread}</span>}
          </button>
          {me.isHost ? (
            <button type="button" className="btn btn-gold min-h-14 flex-1 text-lg" disabled={!!block} onClick={() => act({ type: 'start' })}>{block || 'Deal the cards'}</button>
          ) : me.seat !== null ? (
            <button type="button" className={`btn min-h-14 flex-1 text-lg ${me.ready ? 'btn-onyx' : 'btn-gold'}`} onClick={() => act({ type: 'ready', ready: !me.ready })}>
              {me.ready ? 'Ready. Waiting for the host' : "I'm ready"}
            </button>
          ) : <p className="flex-1 text-center text-mist">You're watching this table</p>}
        </div>
        <p className="mt-2 text-center text-sm text-mist">Virtual chips only, for fun.</p>
      </footer>
      <ChatDrawer />
      <RulesSheet open={rules} onClose={() => setRules(false)} view={view} />
      <LeaderboardSheet open={board} onClose={() => setBoard(false)} view={view} />
    </main>
  );
}
