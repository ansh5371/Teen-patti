import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../src/protocol.js';
import { RuleError, TeenPattiHand, type HandConfig } from '../src/game/hand.js';

const R: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
const h = (s: string): Card[] =>
  s.split(' ').map((c) => ({ rank: (R[c[0]] ?? Number(c[0])) as Rank, suit: c[1] as Suit }));

const CFG: HandConfig = { boot: 10, maxBet: 320, potLimit: 100_000, seenRaise: true, maxBlindTurns: 0 };
/** Players a, b, c… with fixed cards. The last one deals, so 'a' acts first. */
function table(hands: string[], cfg: Partial<HandConfig> = {}, chips: number[] = []) {
  const n = hands.length;
  const cards = hands.map(h);
  const deck: Card[] = [];
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) deck.push(cards[i][r]);
  const t = new TeenPattiHand(
    hands.map((_, i) => ({ id: 'abcdef'[i], name: 'ABCDEF'[i], chips: chips[i] ?? 1000 })),
    n - 1, { ...CFG, ...cfg }, deck.reverse(),
  );
  const chip = (id: string) => t.players.find((p) => p.id === id)!.chips;
  return { t, chip };
}
const TRAIL = 'AS AH AD', PAIR = '4S 4H KD', HIGH = '2S 7H JD', HIGH_TWIN = '2C 7D JH';

describe('boot', () => {
  it('takes the ante from everyone and starts left of the dealer', () => {
    const { t, chip } = table([TRAIL, PAIR, HIGH]);
    expect(t.pot).toBe(30);
    expect([chip('a'), chip('b'), chip('c')]).toEqual([990, 990, 990]);
    expect(t.toAct?.id).toBe('a');
    expect(t.players[0].cards).toEqual(h(TRAIL));
  });
});

describe('blind and seen stakes', () => {
  it('charges a seen player double and keeps the stake in blind units', () => {
    const { t } = table([TRAIL, PAIR, HIGH]);
    expect(t.legalFor('a')).toMatchObject({ call: 10, raise: 20 });
    t.bet('a', true); // blind 20 → stake 20
    expect(t.stake).toBe(20);
    t.see('b');
    expect(t.legalFor('b')).toMatchObject({ call: 40, raise: 80 });
    t.bet('b', false); // chaal 40 → stake still 20
    expect(t.stake).toBe(20);
    expect(t.legalFor('c')).toMatchObject({ call: 20, raise: 40 });
  });
  it('respects the table limit for blind and seen alike', () => {
    const { t } = table([TRAIL, PAIR], { maxBet: 40 });
    t.bet('a', true); // stake 20, so chaal is now 40: at the limit
    expect(t.legalFor('b')).toMatchObject({ call: 20, raise: null });
    expect(() => t.bet('b', true)).toThrow(RuleError);
  });
  it('can switch seen raises off', () => {
    const { t } = table([TRAIL, PAIR], { seenRaise: false });
    t.see('a');
    expect(t.legalFor('a')).toMatchObject({ call: 20, raise: null });
  });
  it('rejects moves out of turn without changing anything', () => {
    const { t, chip } = table([TRAIL, PAIR]);
    expect(() => t.bet('b', false)).toThrow('not your turn');
    expect(chip('b')).toBe(990);
  });
});

describe('blind limit', () => {
  it('opens the cards once the blind turns are used up', () => {
    const { t } = table([TRAIL, PAIR], { maxBlindTurns: 2 });
    for (let i = 0; i < 4; i++) t.bet(t.toAct!.id, false);
    expect(t.players.map((p) => p.status)).toEqual(['seen', 'blind']);
    expect(t.legalFor('a')).toMatchObject({ call: 20, see: false });
  });
});

describe('show', () => {
  it('needs exactly two players', () => {
    const { t } = table([TRAIL, PAIR, HIGH]);
    expect(() => t.show('a')).toThrow(RuleError);
  });
  it('costs one call, reveals both hands and pays the better one', () => {
    const { t, chip } = table([HIGH, PAIR]);
    t.show('a');
    expect(t.result).toMatchObject({ reason: 'show', revealed: ['a', 'b'], winners: [{ id: 'b', amount: 30 }] });
    expect([chip('a'), chip('b')]).toEqual([980, 1020]);
  });
  it('splits the pot on an exact tie', () => {
    const { t } = table([HIGH, HIGH_TWIN]);
    t.show('a');
    expect(t.result!.winners).toMatchObject([{ id: 'a', amount: 15 }, { id: 'b', amount: 15 }]);
  });
  it('lets only the blind player ask when one is blind and one is seen', () => {
    const { t } = table([HIGH, PAIR]);
    t.see('a');
    expect(t.legalFor('a')).toMatchObject({ show: null, showHint: 'B is still blind' });
    expect(() => t.show('a')).toThrow('still blind');
    t.bet('a', false);
    expect(t.legalFor('b')).toMatchObject({ show: 10 });
    t.see('b');
    expect(t.legalFor('b')).toMatchObject({ show: 20 });
  });
});

describe('side show', () => {
  const setup = (hands: string[], seen = 'ab') => {
    const x = table(hands);
    for (const s of seen) x.t.see(s);
    x.t.bet('a', false);
    return x;
  };
  it('makes the weaker hand pack, then play moves past the asker', () => {
    const { t, chip } = setup([PAIR, TRAIL, HIGH]);
    t.askSideShow('b');
    expect(chip('b')).toBe(970); // boot 10 + chaal 20
    expect(t.toAct?.id).toBe('a');
    t.answerSideShow('a', true);
    expect(t.players[0].status).toBe('packed');
    expect(t.toAct?.id).toBe('c');
  });
  it('packs the asker when they are weaker, or on a tie', () => {
    for (const hands of [[TRAIL, PAIR, HIGH], [HIGH, HIGH_TWIN, PAIR]]) {
      const { t } = setup(hands);
      t.askSideShow('b');
      t.answerSideShow('a', true);
      expect(t.players[1].status).toBe('packed');
      expect(t.toAct?.id).toBe('c');
    }
  });
  it('changes nothing when declined, and a timeout counts as declining', () => {
    for (const decline of [(t: TeenPattiHand) => t.answerSideShow('a', false), (t: TeenPattiHand) => t.timeout()]) {
      const { t } = setup([PAIR, TRAIL, HIGH]);
      t.askSideShow('b');
      decline(t);
      expect(t.active).toHaveLength(3);
      expect(t.toAct?.id).toBe('c');
    }
  });
  it('is refused if the previous player is blind or only two are left', () => {
    const { t } = setup([PAIR, TRAIL, HIGH], 'b');
    expect(() => t.askSideShow('b')).toThrow('still blind');
    const two = table([PAIR, TRAIL]);
    two.t.see('a'); two.t.see('b');
    expect(() => two.t.askSideShow('a')).toThrow(RuleError);
  });
  it('blocks other moves while waiting for the answer', () => {
    const { t } = setup([PAIR, TRAIL, HIGH]);
    t.askSideShow('b');
    expect(() => t.bet('b', false)).toThrow(RuleError);
    expect(() => t.answerSideShow('c', true)).toThrow(RuleError);
  });
  it('survives either party leaving mid-request', () => {
    for (const id of ['a', 'b']) {
      const { t } = setup([PAIR, TRAIL, HIGH, HIGH_TWIN]);
      t.askSideShow('b');
      t.forfeit(id);
      expect(t.sideShow).toBeNull();
      expect(t.toAct?.id).toBe('c');
    }
  });
});

describe('ending the hand', () => {
  it('pays the last one standing without revealing cards', () => {
    const { t, chip } = table([TRAIL, PAIR, HIGH]);
    t.pack('a'); t.pack('b');
    expect(t.result).toMatchObject({ reason: 'last-standing', revealed: [], winners: [{ id: 'c', amount: 30 }] });
    expect(chip('c')).toBe(1020);
  });
  it('forces a show when the pot limit is reached', () => {
    const { t } = table([HIGH, PAIR, TRAIL], { potLimit: 40 });
    t.bet('a', false);
    expect(t.result).toMatchObject({ reason: 'pot-limit', winners: [{ id: 'c', amount: 40 }] });
  });
  it('splits an exact tie on a forced show, chip by chip', () => {
    const { t } = table([HIGH, HIGH_TWIN, '2D 3H 5C'], { potLimit: 40, boot: 9 });
    t.bet('a', false); t.bet('b', false);
    expect(t.pot).toBe(45);
    expect(t.result!.winners.map((w) => w.amount)).toEqual([23, 22]);
    // Same hands, but B deals: the odd chip now goes to A, after C and past the dealer.
    const deck = [HIGH, HIGH_TWIN, '2D 3H 5C'].map(h);
    const order = [2, 0, 1];
    const cards = [0, 1, 2].flatMap((r) => order.map((i) => deck[i][r])).reverse();
    const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id, chips: 100 }));
    const u = new TeenPattiHand(seats, 1, { ...CFG, boot: 9, potLimit: 28 }, cards);
    u.bet('c', false); u.result ?? u.bet('a', false);
    expect(u.result!.winners.map((w) => w.id)).toEqual(['a', 'b']);
  });
  it('lets a short stack go all in, which forces a show', () => {
    const { t, chip } = table([TRAIL, PAIR], {}, [15, 1000]);
    expect(t.legalFor('a')).toMatchObject({ call: null, show: null, allIn: 5 });
    t.allIn('a');
    expect(t.result).toMatchObject({ reason: 'all-in' });
    expect(chip('a')).toBe(25);
  });
});

it('never creates or loses a chip across 3,000 random hands', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const endings = new Set<string>();
  for (let g = 0; g < 3000; g++) {
    const n = 2 + Math.floor(rnd() * 5);
    const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, chips: 10 + Math.floor(rnd() * 600) }));
    const total = seats.reduce((s, p) => s + p.chips, 0);
    const t = new TeenPattiHand(seats, g % n, { boot: 10, maxBet: 160, potLimit: 1500, seenRaise: true, maxBlindTurns: g % 5 });
    for (let step = 0; !t.result; step++) {
      expect(step).toBeLessThan(500);
      const id = t.toAct!.id;
      expect(t.toAct!.status).not.toBe('packed');
      if (rnd() < 0.02) { t.forfeit(`p${Math.floor(rnd() * n)}`); continue; }
      if (t.sideShow) { t.answerSideShow(id, rnd() < 0.6); continue; }
      const l = t.legalFor(id)!;
      if (l.see && rnd() < 0.4) { t.see(id); continue; }
      const x = rnd();
      if (l.allIn !== null) x < 0.5 ? t.allIn(id) : t.pack(id);
      else if (l.sideShow !== null && x < 0.3) t.askSideShow(id);
      else if (l.show !== null && x < 0.2) t.show(id);
      else if (l.raise !== null && x < 0.5) t.bet(id, true);
      else if (x < 0.9) t.bet(id, false);
      else t.pack(id);
    }
    endings.add(t.result.reason);
    expect(t.players.reduce((s, p) => s + p.chips, 0)).toBe(total);
    expect(t.players.every((p) => p.chips >= 0)).toBe(true);
    expect(t.result.winners.reduce((s, w) => s + w.amount, 0)).toBe(t.pot);
  }
  expect([...endings].sort()).toEqual(['all-in', 'last-standing', 'pot-limit', 'show']);
});
