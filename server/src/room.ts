import { randomBytes, randomUUID } from 'node:crypto';
import type {
  Action, BoardRow, ChatMessage, GameEvent, HandRecord, PlayerView, RoomView, ServerToClient, Settings,
} from './protocol.js';
import { MAX_SEATS, REACTIONS } from './protocol.js';
import { seatBot } from './bots.js';
import { evaluate } from './game/handRank.js';
import { RuleError, TeenPattiHand } from './game/hand.js';

/** How a room talks to one connected browser. Sockets in production, a fake in tests. */
export interface Connection {
  send<K extends keyof ServerToClient>(event: K, ...args: Parameters<ServerToClient[K]>): void;
}

interface Member {
  id: string; // public
  token: string; // secret: proves this is the same person after a reconnect
  name: string;
  avatar: number;
  seat: number | null;
  chips: number;
  ready: boolean;
  sittingOut: boolean;
  conn: Connection | null;
  offlineSince: number;
  timeouts: number;
  bot: boolean;
  stats: Stats;
}

/** Session ledger. `buyIn` is every chip handed out, so chips - buyIn is profit. */
interface Stats {
  buyIn: number;
  topUps: number;
  played: number;
  won: number;
  streak: number;
  bestStreak: number;
  biggestPot: number;
}
const freshStats = (buyIn: number): Stats => ({
  buyIn, topUps: 0, played: 0, won: 0, streak: 0, bestStreak: 0, biggestPot: 0,
});

export const DEFAULT_SETTINGS: Settings = {
  boot: 10, stackX: 200, maxBetX: 64, potLimitX: 300, turnSeconds: 20, maxBlindTurns: 4, seenRaise: true, allowRebuy: true, variant: 'classic',
};

const DEAL_MS = 2200; // the first player's clock waits for the deal animation
const SIDE_SHOW_SECONDS = 15;
const REVEAL_MS = 3000; // after a side show, the next clock waits while the two look
const HISTORY = 20;
const UNTIMED = 86_400;
const RESULT_MS = 9000;
const HOST_GRACE_MS = 20_000;
const SEAT_GRACE_MS = 5 * 60_000;
const SPECTATOR_GRACE_MS = 60_000;
const MAX_MEMBERS = 30;

/** Table-level state: who sits where, whose clock is running, who may see what. */
export class Room {
  readonly members = new Map<string, Member>();
  settings: Settings = { ...DEFAULT_SETTINGS };
  phase: 'lobby' | 'hand' | 'result' = 'lobby';
  hostId = '';
  handNo = 0;
  emptySince = Date.now();
  /** Everyone shares one phone: nobody should lose a hand while it's being passed */
  untimed = false;
  private hand: TeenPattiHand | null = null;
  private dealerSeat = -1;
  private turnEndsAt = 0;
  private turnTimer: NodeJS.Timeout | null = null;
  private armedTurn = '';
  private nextHandAt: number | null = null;
  private nextTimer: NodeJS.Timeout | null = null;
  private history: HandRecord[] = [];
  /** Final lines of people who left, so the scoreboard still adds up */
  private departed: BoardRow[] = [];
  private chat: ChatMessage[] = [];
  private chatId = 0;

  constructor(readonly code: string) {}

  // ───────────────────────── coming and going ─────────────────────────

  join(p: { name: string; avatar: number; spectate?: boolean; bot?: boolean }, conn: Connection): Member {
    if (this.members.size >= MAX_MEMBERS) throw new RuleError('This room is full');
    if (!p.spectate && !p.bot && this.freeSeat() === null) this.makeRoom();
    const seat = p.spectate ? null : this.freeSeat();
    const m: Member = {
      id: randomUUID().slice(0, 8),
      token: randomBytes(24).toString('base64url'),
      name: this.uniqueName(p.name),
      avatar: p.avatar,
      seat,
      chips: this.startingChips,
      ready: this.phase !== 'lobby',
      sittingOut: false,
      conn,
      offlineSince: 0,
      timeouts: 0,
      bot: !!p.bot,
      stats: freshStats(this.startingChips),
    };
    this.members.set(m.id, m);
    if (!this.hostId) this.hostId = m.id;
    conn.send('chatHistory', this.chat);
    this.say(seat === null ? `${m.name} is watching` : `${m.name} joined the table`);
    this.resumeIfPossible();
    this.broadcast();
    return m;
  }

  /** Same person, new connection: they get the same seat, chips and cards back. */
  rejoin(token: string, conn: Connection): Member | null {
    const m = [...this.members.values()].find((x) => x.token === token);
    if (!m) return null;
    if (m.conn && m.conn !== conn) m.conn.send('bye', { reason: 'replaced' });
    const wasOffline = !m.conn;
    m.conn = conn;
    m.timeouts = 0;
    conn.send('chatHistory', this.chat);
    if (wasOffline) this.say(`${m.name} is back`);
    this.resumeIfPossible();
    this.broadcast();
    return m;
  }

  /** Lost connection. The seat is held and the turn clock keeps running. */
  disconnect(id: string, conn: Connection): void {
    const m = this.members.get(id);
    if (!m || m.conn !== conn) return; // an old tab closing after a newer one took over
    m.conn = null;
    m.offlineSince = Date.now();
    if (m.seat !== null) this.say(`${m.name} lost connection. Holding their seat.`);
    this.broadcast();
  }

  leave(id: string, reason = 'left the table'): void {
    const m = this.members.get(id);
    if (!m) return;
    this.members.delete(id);
    if (m.stats.played) this.departed.push({ ...this.boardRow(m), left: true });
    this.say(`${m.name} ${reason}`);
    if (this.hostId === id) this.passHost();
    this.hand?.forfeit(id);
    this.afterMove();
  }

  /** Housekeeping, called every few seconds by the registry. */
  tick(now = Date.now()): void {
    const online = this.anyoneHere;
    if (online) this.emptySince = now;
    const host = this.members.get(this.hostId);
    if (online && (!host || (!host.conn && now - host.offlineSince > HOST_GRACE_MS))) {
      this.passHost();
      this.broadcast();
    }
    if (!online) return; // keep every seat while the whole table is away
    for (const m of [...this.members.values()]) {
      const grace = m.seat === null ? SPECTATOR_GRACE_MS : SEAT_GRACE_MS;
      if (!m.conn && now - m.offlineSince > grace) this.leave(m.id, 'was away too long and lost the seat');
    }
  }

  /** One person against `rivals` computer players, dealt straight away. */
  playComputer(id: string, rivals: number): void {
    this.settings = { ...this.settings, turnSeconds: 30 };
    for (let i = 0; i < rivals; i++) seatBot(this);
    for (const m of this.members.values()) m.ready = true;
    this.act(id, { type: 'start' });
  }

  close(): void {
    this.clearTimers();
  }

  // ───────────────────────── player actions ─────────────────────────

  act(id: string, a: Action): void {
    const m = this.members.get(id);
    if (!m) throw new RuleError('You are no longer at this table');
    m.timeouts = 0;

    switch (a.type) {
      // Host controls
      case 'start':
        this.requireHost(id);
        this.startFromLobby();
        break;
      case 'settings':
        this.requireHost(id);
        this.requireLobby();
        this.settings = a.settings;
        // Before the first hand nobody has won or lost, so stacks just follow the setting.
        if (this.handNo === 0) this.freshStacks();
        break;
      case 'kick': {
        this.requireHost(id);
        const target = this.members.get(a.playerId);
        if (!target || target.id === id) throw new RuleError('No such player');
        target.conn?.send('bye', { reason: 'kicked' });
        this.leave(target.id, 'was removed by the host');
        return;
      }
      case 'toLobby':
        this.requireHost(id);
        if (this.phase === 'hand') throw new RuleError('Finish this hand first');
        this.goToLobby();
        break;
      case 'resetChips':
        this.requireHost(id);
        this.requireLobby();
        this.freshStacks();
        this.handNo = 0;
        this.history = [];
        this.departed = [];
        this.say('Chips and leaderboard reset');
        break;
      case 'addBot':
        this.requireHost(id);
        if (this.freeSeat() === null) throw new RuleError('All six seats are taken');
        seatBot(this);
        return;
      case 'topUp': {
        this.requireHost(id);
        const target = this.members.get(a.playerId);
        if (!target || target.seat === null) throw new RuleError('No such player');
        if (this.inHand(target.id)) throw new RuleError(`Wait until ${target.name} is out of this hand`);
        this.addStack(target);
        break;
      }

      // Seat controls
      case 'ready':
        this.requireLobby();
        m.ready = a.ready;
        break;
      case 'takeSeat': {
        if (m.seat !== null) throw new RuleError('You are already seated');
        if (this.freeSeat() === null) this.makeRoom();
        const seat = this.freeSeat();
        if (seat === null) throw new RuleError('All six seats are taken');
        m.seat = seat;
        m.ready = this.phase !== 'lobby';
        m.sittingOut = false;
        this.say(`${m.name} took a seat`);
        break;
      }
      case 'standUp':
        if (m.seat === null) break;
        this.hand?.forfeit(id);
        this.syncChips();
        m.seat = null;
        m.ready = false;
        this.say(`${m.name} is now watching`);
        break;
      case 'sitOut':
        m.sittingOut = a.value;
        break;
      case 'rebuy':
        if (!this.settings.allowRebuy) throw new RuleError('Rebuys are off at this table');
        if (this.inHand(id) || m.chips >= this.settings.boot) throw new RuleError('You still have chips');
        this.addStack(m);
        break;

      // Moves in the hand
      case 'see':
        this.liveHand().see(id);
        break;
      default:
        // A double tap or a click that raced the clock carries an old turnId.
        if (a.turnId !== this.liveHand().turnId) throw new RuleError('Too late, the turn has moved on');
        this.move(id, a);
    }
    this.afterMove();
  }

  private move(id: string, a: Extract<Action, { turnId: number }>): void {
    const h = this.liveHand();
    switch (a.type) {
      case 'bet': return h.bet(id, a.raise);
      case 'pack': return h.pack(id);
      case 'show': return h.show(id);
      case 'allIn': return h.allIn(id);
      case 'sideShow': return h.askSideShow(id);
      case 'sideShowReply': return h.answerSideShow(id, a.accept);
    }
  }

  say(text: string): void {
    this.post({ playerId: null, name: 'Dealer', avatar: 0, text });
  }

  chatFrom(id: string, text: string): void {
    const m = this.members.get(id);
    if (m) this.post({ playerId: id, name: m.name, avatar: m.avatar, text });
  }

  react(id: string, emoji: string): void {
    if (this.members.has(id) && REACTIONS.includes(emoji)) {
      for (const m of this.members.values()) m.conn?.send('reaction', { playerId: id, emoji });
    }
  }

  // ───────────────────────── running hands ─────────────────────────

  private startFromLobby(): void {
    this.requireLobby();
    const seated = this.seated().filter((m) => m.conn);
    if (seated.length < 2) throw new RuleError('Need at least 2 players to start');
    const waiting = seated.find((m) => !m.ready && m.id !== this.hostId);
    if (waiting) throw new RuleError(`Waiting for ${waiting.name} to be ready`);
    for (const m of this.seated()) {
      m.ready = true;
      m.sittingOut = false;
    }
    if (this.eligible().length < 2) throw new RuleError('Two players need enough chips for the boot');
    this.startHand();
  }

  private startHand(): void {
    this.nextHandAt = null;
    if (this.nextTimer) clearTimeout(this.nextTimer);
    const players = this.eligible();
    // The dealer button moves clockwise to the next player in this hand.
    const dealer = players.find((m) => m.seat! > this.dealerSeat) ?? players[0];
    this.dealerSeat = dealer.seat!;
    this.handNo++;
    this.phase = 'hand';
    this.hand = new TeenPattiHand(
      players.map((m) => ({ id: m.id, name: m.name, chips: m.chips })),
      players.indexOf(dealer),
      {
        variant: this.settings.variant,
        boot: this.settings.boot,
        maxBet: this.settings.boot * this.settings.maxBetX,
        potLimit: this.settings.boot * this.settings.potLimitX,
        seenRaise: this.settings.seenRaise,
        maxBlindTurns: this.settings.maxBlindTurns,
      },
    );
    this.afterMove(DEAL_MS);
  }

  /** The single path after anything changes: sync chips, re-arm the clock, tell everyone. */
  private afterMove(extraMs = 0): void {
    const h = this.hand;
    const events = h?.drainEvents() ?? [];
    if (events.some((e) => e.type === 'sideshowReveal')) extraMs += REVEAL_MS;
    if (h && this.phase === 'hand') {
      this.syncChips();
      if (h.result) {
        this.finishHand(h);
      } else {
        const turn = `${this.handNo}:${h.turnId}`;
        if (turn !== this.armedTurn) {
          this.armedTurn = turn;
          const ms = this.clockSeconds(h) * 1000 + extraMs;
          this.turnEndsAt = Date.now() + ms;
          if (this.turnTimer) clearTimeout(this.turnTimer);
          this.turnTimer = setTimeout(() => this.onTimeout(turn), ms);
        }
      }
    }
    this.resumeIfPossible();
    this.broadcast(events);
  }

  private onTimeout(turn: string): void {
    if (!this.hand || turn !== this.armedTurn || this.phase !== 'hand') return;
    const id = this.hand.timeout();
    const m = id ? this.members.get(id) : null;
    // Two missed turns running means nobody is there, so stop dealing them in.
    if (m && ++m.timeouts >= 2) {
      m.sittingOut = true;
      this.say(`${m.name} is away and will sit out`);
    }
    this.afterMove();
  }

  private finishHand(h: TeenPattiHand): void {
    this.phase = 'result';
    this.armedTurn = '';
    if (this.turnTimer) clearTimeout(this.turnTimer);
    const { winners, handName, reason } = h.result!;
    for (const p of h.players) {
      const s = this.members.get(p.id)?.stats;
      if (!s) continue;
      const won = winners.some((w) => w.id === p.id);
      s.played++;
      s.streak = won ? s.streak + 1 : 0;
      if (won) {
        s.won++;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        s.biggestPot = Math.max(s.biggestPot, h.pot);
      }
    }
    this.history.unshift({ handNo: this.handNo, pot: h.pot, winners: winners.map((w) => w.name), reason, handName });
    this.history.length = Math.min(this.history.length, HISTORY);
    for (const w of winners) this.say(`${w.name} wins ${w.amount.toLocaleString('en-IN')}${handName ? ` with ${handName}` : ''}`);
    this.scheduleNext(RESULT_MS);
  }

  private scheduleNext(ms: number): void {
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.nextHandAt = null;
    if (this.eligible().length < 2) return;
    this.nextHandAt = Date.now() + ms;
    this.nextTimer = setTimeout(() => {
      this.nextHandAt = null;
      if (this.phase !== 'result') return;
      if (this.eligible().length >= 2) this.startHand();
      else this.broadcast();
    }, ms);
  }

  /** Between hands with too few players, a join, rebuy or reconnect restarts the game. */
  private resumeIfPossible(): void {
    if (this.phase !== 'result') return;
    if (this.eligible().length < 2) {
      if (this.nextTimer) clearTimeout(this.nextTimer);
      this.nextHandAt = null;
    } else if (this.nextHandAt === null) {
      this.scheduleNext(4000);
    }
  }

  private goToLobby(): void {
    this.clearTimers();
    this.phase = 'lobby';
    this.hand = null;
    for (const m of this.members.values()) m.ready = false;
  }

  private clearTimers(): void {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.nextHandAt = null;
    this.armedTurn = '';
  }

  private syncChips(): void {
    if (this.phase !== 'hand' || !this.hand) return;
    for (const p of this.hand.players) {
      const m = this.members.get(p.id);
      if (m && m.seat !== null) m.chips = p.chips;
    }
  }

  // ───────────────────────── what each person may see ─────────────────────────

  private broadcast(events: GameEvent[] = []): void {
    for (const m of this.members.values()) {
      if (!m.conn) continue;
      const mine = events
        // A side show is private: only the two players in it get the cards.
        .filter((e) => e.type !== 'sideshowReveal' || e.hands.some((h) => h.playerId === m.id))
        .map((e) => (e.type === 'deal' ? { ...e, handNo: this.handNo } : e));
      m.conn.send('state', { view: this.viewFor(m.id), events: mine });
    }
  }

  /**
   * THE ANTI-CHEAT BOUNDARY. This is the only place cards enter a message, and
   * each viewer gets a separately built view. Cards are included when either:
   *   • they are your own, and you have chosen to see them (or the hand is over)
   *   • the hand ended in a show and they were part of it
   * A blind player's browser is not even told their OWN cards, so nothing in
   * dev tools can give anyone an edge.
   */
  viewFor(viewerId: string): RoomView {
    const h = this.phase === 'lobby' ? null : this.hand;
    const over = h?.result ?? null;

    const players: PlayerView[] = [...this.members.values()]
      .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
      .map((m) => {
        const p = m.seat === null ? undefined : h?.players.find((x) => x.id === m.id);
        const maySee = !!p && (over?.revealed.includes(m.id) || (m.id === viewerId && (p.hasLooked || !!over)));
        return {
          id: m.id, name: m.name, avatar: m.avatar, seat: m.seat, chips: m.chips,
          connected: !!m.conn, bot: m.bot, ready: m.ready, sittingOut: m.sittingOut, isHost: m.id === this.hostId,
          status: p?.status ?? 'waiting',
          invested: p?.invested ?? 0,
          lastAction: p?.lastAction ?? null,
          hasCards: !!p,
          cards: maySee ? p!.cards : null,
          handName: maySee ? evaluate(p!.cards, this.settings.variant).name : null,
        };
      });

    const toAct = h?.toAct ?? null;
    return {
      code: this.code,
      phase: this.phase,
      settings: this.settings,
      youId: viewerId,
      players,
      handNo: this.handNo,
      pot: h?.pot ?? 0,
      stake: h?.stake ?? this.settings.boot,
      dealerId: h ? (this.seated().find((m) => m.seat === this.dealerSeat)?.id ?? null) : null,
      turn: h && toAct
        ? { playerId: toAct.id, turnId: h.turnId, endsAt: this.turnEndsAt, seconds: this.clockSeconds(h) }
        : null,
      sideShow: h?.sideShow ?? null,
      legal: h?.legalFor(viewerId) ?? null,
      result: h && over
        ? { reason: over.reason, winners: over.winners, handName: over.handName, pot: h.pot, nextHandAt: this.nextHandAt }
        : null,
      board: this.board(),
      history: this.history,
      now: Date.now(),
    };
  }

  // ───────────────────────── small helpers ─────────────────────────

  private clockSeconds(h: TeenPattiHand): number {
    if (this.untimed) return UNTIMED;
    return h.sideShow ? SIDE_SHOW_SECONDS : this.settings.turnSeconds;
  }

  private addStack(m: Member): void {
    m.chips += this.startingChips;
    // Someone who packed is still part of the live hand, which holds its own chip count.
    const p = this.phase === 'hand' ? this.hand?.players.find((x) => x.id === m.id) : undefined;
    if (p) p.chips = m.chips;
    m.stats.buyIn += this.startingChips;
    m.stats.topUps++;
    this.say(`${m.name} gets ${this.startingChips.toLocaleString('en-IN')} more chips`);
  }

  private freshStacks(): void {
    for (const m of this.members.values()) {
      m.chips = this.startingChips;
      m.stats = freshStats(m.chips);
    }
  }

  private boardRow(m: Member): BoardRow {
    const { buyIn, ...rest } = m.stats;
    return { id: m.id, name: m.name, avatar: m.avatar, bot: m.bot, chips: m.chips, net: m.chips - buyIn, ...rest, left: false };
  }

  private board(): BoardRow[] {
    const here = [...this.members.values()].filter((m) => m.seat !== null || m.stats.played).map((m) => this.boardRow(m));
    return [...here, ...this.departed].sort((a, b) => b.net - a.net || b.won - a.won);
  }

  private get startingChips(): number {
    return this.settings.boot * this.settings.stackX;
  }

  private seated(): Member[] {
    return [...this.members.values()].filter((m) => m.seat !== null).sort((a, b) => a.seat! - b.seat!);
  }

  /** Computer players don't count: they shouldn't keep an empty table going. */
  private get anyoneHere(): boolean {
    return [...this.members.values()].some((m) => m.conn && !m.bot);
  }
  get hasPeople(): boolean {
    return [...this.members.values()].some((m) => !m.bot);
  }

  /** A person takes priority over a computer player when all six seats are taken. */
  private makeRoom(): void {
    const bots = this.seated().filter((m) => m.bot);
    const idle = bots.find((m) => !this.inHand(m.id)) ?? bots[0];
    if (idle) this.leave(idle.id, 'gives up the seat');
  }

  private eligible(): Member[] {
    if (!this.anyoneHere) return [];
    return this.seated().filter((m) => m.conn && !m.sittingOut && m.chips >= this.settings.boot);
  }

  private freeSeat(): number | null {
    const taken = new Set(this.seated().map((m) => m.seat));
    for (let s = 0; s < MAX_SEATS; s++) if (!taken.has(s)) return s;
    return null;
  }

  private uniqueName(name: string): string {
    const names = new Set([...this.members.values()].map((m) => m.name.toLowerCase()));
    let out = name;
    for (let i = 2; names.has(out.toLowerCase()); i++) out = `${name} ${i}`;
    return out;
  }

  private inHand(id: string): boolean {
    return this.phase === 'hand' && !!this.hand?.players.some((p) => p.id === id && p.status !== 'packed');
  }

  private liveHand(): TeenPattiHand {
    if (this.phase !== 'hand' || !this.hand) throw new RuleError('No hand is being played');
    return this.hand;
  }

  private passHost(): void {
    const next = this.seated().find((m) => m.conn && !m.bot && m.id !== this.hostId)
      ?? [...this.members.values()].find((m) => m.conn && !m.bot && m.id !== this.hostId);
    this.hostId = next?.id ?? '';
    if (next) this.say(`${next.name} is now the host`);
  }

  private requireHost(id: string): void {
    if (id !== this.hostId) throw new RuleError('Only the host can do that');
  }

  private requireLobby(): void {
    if (this.phase !== 'lobby') throw new RuleError('Only possible in the lobby');
  }

  private post(m: Omit<ChatMessage, 'id' | 'at'>): void {
    const msg: ChatMessage = { ...m, id: ++this.chatId, at: Date.now() };
    this.chat.push(msg);
    if (this.chat.length > 60) this.chat.shift();
    for (const x of this.members.values()) x.conn?.send('chat', msg);
  }
}
