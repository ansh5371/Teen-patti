import type { BetKind, Card, GameEvent, LegalActions, ResultReason, Variant } from '../protocol.js';
import { shuffledDeck } from './cards.js';
import { compareHands, evaluate, findWinners } from './handRank.js';

/** A move the rules don't allow. The message is shown to the player. */
export class RuleError extends Error {}

export interface HandConfig {
  variant?: Variant;
  boot: number;
  maxBet: number;
  potLimit: number;
  seenRaise: boolean;
  /** 0 = unlimited */
  maxBlindTurns: number;
}

export interface HandPlayer {
  id: string;
  name: string;
  chips: number;
  cards: Card[];
  status: 'blind' | 'seen' | 'packed';
  /** Stays true after packing, so you can keep looking at what you folded */
  hasLooked: boolean;
  invested: number;
  blindTurns: number;
  lastAction: string | null;
}

export interface HandResult {
  reason: ResultReason;
  winners: { id: string; name: string; amount: number }[];
  /** Whose cards everyone may now see */
  revealed: string[];
  handName: string | null;
}

/**
 * ONE HAND of Teen Patti, from boot to payout.
 *
 * Pure rules: no sockets, no clocks, no knowledge of rooms. The Room calls
 * methods here and broadcasts whatever changed. Any illegal move throws a
 * RuleError and changes nothing.
 *
 * THE STAKE. `stake` is always held in BLIND units. A blind player bets 1× or
 * 2× the stake; a seen player bets exactly double what a blind player would
 * (2× or 4×). So when a blind player bets 20 the stake becomes 20, but when a
 * seen player bets 40 the stake also becomes 20. Playing blind is half price.
 */
export class TeenPattiHand {
  readonly players: HandPlayer[];
  pot = 0;
  stake: number;
  turnIndex = 0;
  /** Goes up every time somebody new has to decide; stale clicks don't match it */
  turnId = 1;
  sideShow: { from: string; to: string } | null = null;
  result: HandResult | null = null;
  private events: GameEvent[] = [];

  constructor(
    seated: { id: string; name: string; chips: number }[],
    private readonly dealerIndex: number,
    private readonly cfg: HandConfig,
    deck: Card[] = shuffledDeck(),
  ) {
    if (seated.length < 2) throw new RuleError('Need at least 2 players');
    if (seated.some((p) => p.chips < cfg.boot)) throw new RuleError('A player cannot cover the boot');
    this.stake = cfg.boot;
    this.players = seated.map((p) => ({
      ...p, cards: [], status: 'blind', hasLooked: false, invested: 0, blindTurns: 0, lastAction: null,
    }));

    // BOOT: everyone antes the same amount before any card is dealt, so there
    // is always something in the middle worth fighting for.
    for (const p of this.players) this.pay(p, cfg.boot, 'boot', false);

    // One card at a time round the table, starting left of the dealer.
    const n = this.players.length;
    for (let round = 0; round < 3; round++) {
      for (let i = 1; i <= n; i++) this.players[(dealerIndex + i) % n].cards.push(deck.pop()!);
    }
    this.events.push({ type: 'deal', handNo: 0 });
    this.turnIndex = (dealerIndex + 1) % n;
  }

  // ───────────────────────── queries ─────────────────────────

  get active(): HandPlayer[] {
    return this.players.filter((p) => p.status !== 'packed');
  }

  /** Whoever must act now. During a side show request that is the person asked. */
  get toAct(): HandPlayer | null {
    if (this.result) return null;
    return this.sideShow ? this.get(this.sideShow.to) : this.players[this.turnIndex];
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  legalFor(id: string): LegalActions | null {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.status === 'packed' || this.result) return null;

    const legal: LegalActions = {
      see: p.status === 'blind',
      pack: false, call: null, raise: null, show: null, showHint: null, sideShow: null, sideShowHint: null, allIn: null,
    };
    if (this.sideShow || this.players[this.turnIndex] !== p) return legal;

    legal.pack = true;
    const seen = p.status === 'seen';
    const unit = seen ? 2 : 1;
    const call = this.stake * unit;
    if (p.chips < call) {
      legal.allIn = p.chips;
      return legal;
    }
    legal.call = call;

    // The table limit is written in chaal (seen) terms, and stake × 2 is the
    // chaal price, so this one check caps blind and seen players alike.
    const raiseAllowed = this.stake * 2 * 2 <= this.cfg.maxBet && p.chips >= call * 2;
    if (raiseAllowed && (!seen || this.cfg.seenRaise)) legal.raise = call * 2;

    if (this.active.length === 2) {
      // A seen player may not force a show on a blind one: the blind player has
      // paid half price for that protection, and is the only one who can end it.
      const other = this.active.find((x) => x !== p)!;
      if (seen && other.status === 'blind') legal.showHint = `${other.name} is still blind`;
      else legal.show = call;
    } else if (seen) {
      const prev = this.previousActive(this.turnIndex);
      if (prev.status === 'seen') legal.sideShow = call;
      else legal.sideShowHint = `${prev.name} is still blind`;
    }
    return legal;
  }

  // ───────────────────────── moves ─────────────────────────

  /** Look at your cards. Allowed at any time; there is no going back to blind. */
  see(id: string): void {
    const p = this.get(id);
    if (this.result || p.status !== 'blind') throw new RuleError('You have already seen your cards');
    p.status = 'seen';
    p.hasLooked = true;
    this.events.push({ type: 'seen', playerId: id });
  }

  bet(id: string, raise: boolean): void {
    const { p, legal } = this.onTurn(id);
    const amount = raise ? legal.raise : legal.call;
    if (amount === null) throw new RuleError(raise ? 'You cannot raise here' : 'Not enough chips');
    const seen = p.status === 'seen';
    this.pay(p, amount, seen ? 'chaal' : 'blind', raise);
    this.stake = seen ? amount / 2 : amount;
    if (!seen) p.blindTurns++;
    if (!this.potLimitReached()) this.advance();
  }

  pack(id: string, auto = false): void {
    const { p } = this.onTurn(id);
    this.fold(p, auto);
    if (!this.lastStanding()) this.advance();
  }

  /**
   * SHOW: only when exactly two players remain. The caller pays one more call
   * and both hands go face up. Identical hands split the pot. A seen player
   * can't ask a blind one (see legalFor).
   */
  show(id: string): void {
    const { p, legal } = this.onTurn(id);
    if (legal.show === null) throw new RuleError(legal.showHint ?? 'A show needs exactly two players left');
    this.pay(p, legal.show, 'show', false);
    this.showdown('show');
  }

  /**
   * ALL-IN: you cannot cover the call, so your remaining chips go in and every
   * player still in shows at once for the whole pot. (House rule: Teen Patti bets
   * are not matched like poker bets, so there are no side pots.)
   */
  allIn(id: string): void {
    const { p, legal } = this.onTurn(id);
    if (legal.allIn === null) throw new RuleError('You can still cover the bet');
    this.pay(p, legal.allIn, 'allin', false);
    this.showdown('all-in');
  }

  /**
   * SIDE SHOW, part 1: a seen player pays the normal chaal and asks the previous
   * active player (who must be seen too) to compare cards in private. The turn
   * then hangs on that player's answer. Needs three or more players; with two
   * left it would simply be a show.
   */
  askSideShow(id: string): void {
    const { p, legal } = this.onTurn(id);
    if (legal.sideShow === null) throw new RuleError(legal.sideShowHint ?? 'No side show available');
    const target = this.previousActive(this.turnIndex);
    this.pay(p, legal.sideShow, 'sideshow', false);
    if (this.potLimitReached()) return;
    this.sideShow = { from: p.id, to: target.id };
    this.turnId++;
    this.events.push({ type: 'sideshow', stage: 'asked', from: p.id, to: target.id, loser: null });
  }

  /**
   * SIDE SHOW, part 2: the answer. Declining costs nothing. Accepting makes the
   * weaker hand pack; on an exact tie the one who ASKED packs. Either way play
   * moves on to the player after the asker, who has already paid this turn.
   */
  answerSideShow(id: string, accept: boolean): void {
    if (!this.sideShow || this.sideShow.to !== id) throw new RuleError('Nobody asked you for a side show');
    const from = this.get(this.sideShow.from);
    const to = this.get(id);
    this.sideShow = null;
    if (accept) {
      const loser = compareHands(from.cards, to.cards, this.cfg.variant) > 0 ? to : from;
      this.events.push({ type: 'sideshow', stage: 'accepted', from: from.id, to: to.id, loser: loser.id });
      this.events.push({
        type: 'sideshowReveal',
        loserId: loser.id,
        hands: [from, to].map((x) => ({
          playerId: x.id, name: x.name, cards: x.cards, handName: evaluate(x.cards, this.cfg.variant).name,
        })),
      });
      this.fold(loser, false);
      loser.lastAction = 'Lost side show';
    } else {
      this.events.push({ type: 'sideshow', stage: 'declined', from: from.id, to: to.id, loser: null });
    }
    // turnIndex still points at the asker, even if they just packed.
    if (!this.lastStanding()) this.advance();
  }

  /** The clock ran out: decline a pending side show, otherwise pack. */
  timeout(): string | null {
    const p = this.toAct;
    if (!p) return null;
    if (this.sideShow) this.answerSideShow(p.id, false);
    else this.pack(p.id, true);
    return p.id;
  }

  /** Someone left the table mid-hand. Works out of turn, unlike pack(). */
  forfeit(id: string): void {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.status === 'packed' || this.result) return;
    const wasTheirTurn = this.players[this.turnIndex] === p;
    const pending = this.sideShow;
    this.fold(p, true);
    if (pending && (pending.from === id || pending.to === id)) this.sideShow = null;
    if (this.lastStanding()) return;
    // Asker left: the turn moves on. Person asked left: the asker has already
    // paid for this turn, so it moves on as well.
    if (wasTheirTurn || (pending && !this.sideShow)) this.advance();
  }

  // ───────────────────────── internals ─────────────────────────

  private get(id: string): HandPlayer {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new RuleError('You are not in this hand');
    return p;
  }

  private onTurn(id: string): { p: HandPlayer; legal: LegalActions } {
    const p = this.get(id);
    if (this.result) throw new RuleError('The hand is over');
    if (this.sideShow) throw new RuleError('Waiting for the side show answer');
    if (this.players[this.turnIndex] !== p) throw new RuleError('It is not your turn');
    return { p, legal: this.legalFor(id)! };
  }

  private pay(p: HandPlayer, amount: number, kind: BetKind, raise: boolean): void {
    p.chips -= amount;
    p.invested += amount;
    this.pot += amount;
    const label = { boot: 'Boot', blind: 'Blind', chaal: 'Chaal', show: 'Show', sideshow: 'Side show', allin: 'All in' }[kind];
    p.lastAction = kind === 'boot' ? null : `${raise && kind === 'chaal' ? 'Raise' : label} ${amount}`;
    this.events.push({ type: 'bet', playerId: p.id, amount, kind, raise });
  }

  private fold(p: HandPlayer, auto: boolean): void {
    p.status = 'packed';
    p.lastAction = auto ? 'Timed out' : 'Pack';
    this.events.push({ type: 'pack', playerId: p.id, auto });
  }

  private nextActiveIndex(from: number, step: 1 | -1): number {
    const n = this.players.length;
    let i = from;
    do i = (i + step + n) % n;
    while (this.players[i].status === 'packed');
    return i;
  }

  private previousActive(from: number): HandPlayer {
    return this.players[this.nextActiveIndex(from, -1)];
  }

  private advance(): void {
    this.turnIndex = this.nextActiveIndex(this.turnIndex, 1);
    this.turnId++;
    // BLIND LIMIT: out of blind turns, so the cards open and seen prices apply.
    const p = this.players[this.turnIndex];
    if (p.status === 'blind' && this.cfg.maxBlindTurns && p.blindTurns >= this.cfg.maxBlindTurns) this.see(p.id);
  }

  private lastStanding(): boolean {
    if (this.active.length > 1) return false;
    this.finish('last-standing', this.active, false);
    return true;
  }

  /** POT LIMIT: the bet that reaches it ends the betting and everyone shows. */
  private potLimitReached(): boolean {
    if (this.pot < this.cfg.potLimit) return false;
    this.showdown('pot-limit');
    return true;
  }

  /** An exact tie splits the pot. */
  private showdown(reason: ResultReason): void {
    this.finish(reason, findWinners(this.active, this.cfg.variant), true);
  }

  private finish(reason: ResultReason, winners: HandPlayer[], reveal: boolean): void {
    const share = Math.floor(this.pot / winners.length);
    // Indivisible chips go one each, clockwise from the dealer's left.
    let odd = this.pot - share * winners.length;
    const n = this.players.length;
    const fromDealer = (p: HandPlayer) => (this.players.indexOf(p) - this.dealerIndex - 1 + n) % n;
    winners = [...winners].sort((a, b) => fromDealer(a) - fromDealer(b));
    this.result = {
      reason,
      winners: winners.map((w) => {
        const amount = share + (odd-- > 0 ? 1 : 0);
        w.chips += amount;
        return { id: w.id, name: w.name, amount };
      }),
      revealed: reveal ? this.active.map((p) => p.id) : [],
      handName: reveal ? evaluate(winners[0].cards, this.cfg.variant).name : null,
    };
    this.sideShow = null;
    this.events.push({ type: 'result' });
  }
}
