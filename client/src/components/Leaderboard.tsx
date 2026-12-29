import type { BoardRow, HandRecord, RoomView } from '../../../server/src/protocol';
import { PASS_CODE, SOLO_CODE } from '../lib/mode';
import { fmt } from '../lib/hooks';
import { toast } from '../lib/store';
import { Avatar } from './ornaments';
import { copyText, Icon, ICONS, Sheet } from './ui';

const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const WHY = { show: 'show', 'pot-limit': 'pot limit', 'all-in': 'all in', 'last-standing': 'everyone else packed' };
const how = (h: HandRecord) => (h.handName ? `${h.handName}, ${WHY[h.reason]}` : 'Everyone else packed');

/** Plain text, so it survives being pasted into WhatsApp or Discord. */
function summary(view: RoomView): string {
  const rows = view.board.filter((r) => r.played);
  const big = [...rows].sort((a, b) => b.biggestPot - a.biggestPot)[0];
  const run = [...rows].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  return [
    view.code === SOLO_CODE || view.code === PASS_CODE ? '♠ Teen Patti' : `♠ Teen Patti, table ${view.code}`,
    ...rows.map((r, i) => `${i + 1}. ${r.name}  ${signed(r.net)}  (won ${r.won} of ${r.played}${r.topUps ? `, ${plural(r.topUps, 'top-up')}` : ''})`),
    big?.biggestPot ? `Biggest pot: ${big.name}, ${fmt(big.biggestPot)}` : '',
    run?.bestStreak > 1 ? `Best streak: ${run.name}, ${run.bestStreak} in a row` : '',
    'Virtual chips only, for fun.',
  ].filter(Boolean).join('\n');
}

export function LeaderboardSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: RoomView }) {
  const played = view.board.some((r) => r.played);
  const topPot = Math.max(0, ...view.board.map((r) => r.biggestPot));
  const badges = (r: BoardRow) => [
    topPot > 0 && r.biggestPot === topPot && `Biggest pot ${fmt(topPot)}`,
    r.streak >= 2 && `On a streak of ${r.streak}`,
  ].filter(Boolean) as string[];

  return (
    <Sheet open={open} onClose={onClose} title="Leaderboard">
      {!played && <p className="pb-2 text-mist">Results show up here after the first hand.</p>}
      <ol>
        {view.board.map((r, i) => (
          <li key={r.id} className={`flex items-center gap-3 border-t border-gold/20 py-2.5 first:border-0 ${r.left ? 'opacity-60' : ''}`}>
            <span className={`font-display w-6 flex-none text-center text-2xl ${i === 0 && r.net > 0 ? 'text-gilt' : 'text-mist'}`}>{i + 1}</span>
            <Avatar name={r.name} avatar={r.avatar} size={42} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-lg font-semibold">
                {r.name}<span className="text-sm font-normal text-mist">{r.id === view.youId ? ' (you)' : r.left ? ' (left)' : r.bot ? ' (computer)' : ''}</span>
              </div>
              <div className="text-sm text-mist">
                {r.played ? `Won ${r.won} of ${r.played} (${Math.round((r.won / r.played) * 100)}%)` : 'No hands yet'}{r.topUps > 0 && `, ${plural(r.topUps, 'top-up')}`}
              </div>
              {badges(r).map((b) => <span key={b} className="mt-1 mr-1.5 inline-block rounded-full bg-gold/20 px-2 text-[13px] leading-5 text-gilt ring-1 ring-gold/50">{b}</span>)}
            </div>
            <div className="flex-none text-right leading-tight">
              <div className={`text-xl font-bold tabular-nums ${r.net > 0 ? 'text-[#7ddf9b]' : r.net < 0 ? 'text-[#ff8a8a]' : 'text-mist'}`}>{signed(r.net)}</div>
              <div className="text-sm text-mist tabular-nums">{fmt(r.chips)} chips</div>
            </div>
          </li>
        ))}
      </ol>
      {played && (
        <>
          <button type="button" className="btn btn-gold mt-3 w-full"
            onClick={async () => toast((await copyText(summary(view))) ? 'Scoreboard copied' : 'Copying is blocked in this browser')}>
            <Icon d={ICONS.copy} size={19} />Copy scoreboard
          </button>
          <h3 className="font-display mt-6 text-xl text-gilt">Recent hands</h3>
          <ul>
            {view.history.map((h) => (
              <li key={h.handNo} className="flex items-baseline gap-3 border-t border-gold/20 py-2 leading-tight first:border-0">
                <span className="w-7 flex-none text-mist tabular-nums">{h.handNo}</span>
                <span className="min-w-0 flex-1"><b className="font-semibold">{h.winners.join(' and ')}</b><span className="block text-sm text-mist">{how(h)}</span></span>
                <span className="font-bold text-gilt tabular-nums">{fmt(h.pot)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-sm text-mist">Virtual chips only, for fun.</p>
        </>
      )}
    </Sheet>
  );
}
