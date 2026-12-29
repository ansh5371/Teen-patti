# Teen Patti

Real-time Teen Patti for 2–6 friends, on phones and desktops. React + TypeScript + Tailwind + Framer Motion on the front, Node + Express + Socket.IO behind it. Virtual chips only, for fun: no payments, no cash-out.


## Variations

The host picks one on the front page or in the lobby. **Classic**: strongest hand wins. **Muflis**: weakest hand wins. **AK47**: aces, kings, fours and sevens are wild. Hand ranking for all three is in `server/src/game/handRank.ts`.

## Andar Bahar

The second game, picked on the front page. The dealer turns up a joker, then deals to Andar and Bahar in turn until a card matches its rank. Bet on a side, on how many cards it takes, or both. One person can start alone and friends join by link at any time: with company, betting closes 12 seconds after the first person is ready and rounds start by themselves. The rules live in `server/src/andar.ts` (payouts in `protocol.ts`), and `server/test/andar.test.ts` checks that every bet returns between 94% and 100% over time.

## Play tonight

You need [Node.js](https://nodejs.org) 20.19+ (22 LTS is a good pick). In this folder:

```bash
npm run setup     # once: installs client and server
npm run play      # builds everything and opens the table on port 3001
```

Open http://localhost:3001. Then get your friends in:

**Same Wi-Fi.** The terminal prints a "Same Wi-Fi" address such as `http://192.168.1.7:3001`. If macOS asks whether to allow incoming connections, allow it. Open the game yourself at *that* address, so the invite link you copy works for everyone.

**Anywhere else.** Keep the game running and open a free tunnel in a second terminal:

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:3001
```

It prints an `https://….trycloudflare.com` address. Open the game there and share invite links from it. It works as long as your computer stays awake and both terminals stay open.

**Trying it alone?** Open the invite link in two or three tabs. Each tab is its own player, and refreshing a tab keeps its seat.

## Put it online for good

The whole game is one Node process on one port, so any host that runs Node or Docker and supports WebSockets will do.

- **Render:** push this folder to GitHub, then *New > Blueprint* and pick the repo. `render.yaml` does the rest. Free instances go to sleep when idle, so the first visit can be slow.
- **Railway, Fly.io, a VPS:** use the `Dockerfile`: `docker build -t teen-patti . && docker run -p 3001:3001 teen-patti`
- **Without Docker:** build with `npm run setup && npm run build`, start with `npm start`.

Vercel and Netlify can't run the server, because it needs long-lived connections. To host only the client there, set `VITE_SERVER_URL` when building it and `CLIENT_ORIGIN` on the server.

**Run one instance.** Tables live in memory, so restarting the server closes them, and two instances wouldn't share tables.

## Configuration

All optional. Copy `server/.env.example` to `server/.env`.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3001` | Port to listen on |
| `CLIENT_ORIGIN` | empty | Allowed client address, only if the client is hosted separately |
| `MAX_ROOMS` | `500` | Cap on simultaneous tables |
| `VITE_SERVER_URL` (client) | empty | Server address, only if hosted separately |

## Rules as implemented

Hands, best first: trail, pure sequence, sequence, colour, pair, high card. A-K-Q is the best run, A-2-3 second, then K-Q-J. K-A-2 is not a run. Suits never break ties.

- **Boot:** everyone antes before the deal.
- **Blind** bets 1× or 2× the stake. **Seen** players pay double: chaal is 2×, raise is 4×. The host can turn the 4× raise off.
- **Blind turns:** after 4 blind bets (the host can change this) your cards open by themselves and seen prices apply.
- **Side show:** with three or more players in, a seen player pays a chaal and asks the previous active player, who must also be seen, to compare privately. The weaker hand packs. On a tie, the asker packs. Declining is free.
- **Show:** with two left, pay one more call and compare. If one player is blind and the other seen, only the blind one can ask. An exact tie splits the pot.
- **Limits:** there is a biggest single bet (blind is capped at half), and a pot limit. The bet that reaches the pot limit forces everyone to show. Ties split the pot, and an odd chip goes to the first tied player clockwise from the dealer.
- **Short of chips:** go all in, which makes everyone show for the whole pot. There are no side pots.
- **Clock:** 20 seconds a turn by default, and 15 to answer a side show. When it runs out you pack, or decline the side show. Miss two turns in a row and you sit out until you tap "I'm back".
- **Dropped connection:** your seat, chips and cards are held for 5 minutes and you're put straight back. The host role passes on after 20 seconds.

## The one-page build

`build:page` makes a single HTML file for hosting as a Claude artifact with the `room` capability (`{"topics": {"deal": "interact"}}`). There's no server: the same `Room` class runs in the browser of whoever opens the table, and friends connect through the page's live room.

- `client/src/solo/live.ts` repeats dropped messages and keeps them in order.
- `client/src/solo/wire.ts` encrypts what each player is sent, because the live room delivers every message to everyone.
- The host's own browser holds all the cards, so a technical host could look. The server version has no such gap.
- If the host closes the page, the table ends.

## Computer players

Pick a number under *Or play with the computer* for an instant game, or let the host add them to any table from the lobby or the table menu. They live in `server/src/bots.ts` and decide from the same view a remote player is sent, so they can't see hidden cards. If a friend joins a full table, a computer player gives up its seat. They stop when no people are connected.

## The dealer

Munim ji deals, calls the game, congratulates winners and teases anyone who goes broke. He's scripted, not a chatbot. His script is `client/src/lib/munim-lines.json`: `t` is the caption, `v` the words he speaks.

His voice is a set of clips made with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), an open (Apache-2.0) neural voice model, packed into `client/src/assets/munim.bin`. He also calls out about 125 common first names, listed in `tools/names.tsv`. After changing what he says or adding a name, run `tools/make_voice.py` again.

## Leaderboard

The trophy icon shows everyone's net result, win rate, top-ups, biggest pot and streak, plus the last 20 hands. *Copy scoreboard* gives you plain text for the group chat. Net is chips minus everything a player was given, so topping up never improves a score. The host can top up a player from the table menu once they're out of the hand, or reset all chips and scores in the lobby.

## Keyboard shortcuts

`S` see cards, `Space` or `C` blind / chaal, `R` raise, `P` pack, `W` show, `V` side show, `L` leaderboard, `M` mute, `Enter` chat. They're off while you type.

## Look

Colours live at the top of `client/src/index.css`, and the table's in `TableFelt` in `client/src/components/ornaments.tsx`. Cards are black and gold; each player can switch their own card faces to ivory in the table menu.

## Cheating

The server shuffles (with a cryptographic RNG), deals and decides everything. Each player gets their own version of the table state. Other people's cards are not in it until a show, and **your own cards aren't either until you choose to see them**, so dev tools reveal nothing. `Room.viewFor` in `server/src/room.ts` is the one place this is decided, and `server/test/online.test.ts` checks it by reading every message each player receives.

## Development

```bash
npm install       # once, for the dev runner
npm run dev       # client on :5173, server on :3001, both reload on save
PAGE_URL=https://… npm --prefix client run build:page   # one-file build, see below
npm test          # hand rankings, betting rules, live-socket tests
```

```
server/src/
  protocol.ts        message types shared with the client
  game/handRank.ts   ranking and winner logic, pure functions
  game/hand.ts       one hand: boot, betting, side show, show, payout
  room.ts            seats, timers, reconnects, who may see what
  app.ts             Express + Socket.IO
  validate.ts        input checks and rate limits
client/src/
  lib/               socket, store, sound, table geometry
  components/        Home, Lobby, Game, Leaderboard, Seat, Dock (your hand + actions), Fx, Chat
```

## Credits

Chip and card recordings: Casino Audio by [Kenney](https://www.kenney.nl), CC0.
