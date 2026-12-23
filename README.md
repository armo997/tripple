# Tripple

A card game for four players in two teams, played in the browser with friends or bots. All hands are face up,
and the first team to hold 4 sets wins the deal. There is no game server, install or account.

Once published: **https://armo997.github.io/tripple/**

## How to play

**Goal.** You and the partner opposite you need 4 valid sets between you. Each set must sit within one player's cards.

| Set | Rule | Example (green is trump) |
| --- | --- | --- |
| Signs | Same color and number, all 3 signs | r1x r1∆ r1o |
| Run | Same color and sign, 3 numbers in a row | b4x b5x b6x |
| Colors | Same number and sign, the 3 set colors | r7∆ b7∆ y7∆ |

A card can be in at most 2 sets, and two sets can share 1 card only if they are of different types. The trump
color never counts in a set; trump cards are drawn as outlines on the table.

**On your turn** do one of these: swap a card with the market (2 per round), steal with a trump card (2 per round),
play a special card, or pass. Tap a card in your hand, tap a highlighted card, then press Play (or tap the target
again). Tap a greyed-out card to see why it isn't allowed.

- **Trump steal:** same sign, equal or lower number. The cards form a stack in front of the stealer until the round ends.
  Opponents can take the stack with a trump card at least as high as the active one; the holder's partner can use any.
- **Wild:** steals any set-color card, or a stack whose active card is a trump card.
- **Thief:** steals a Wild from an opponent's hand.
- **Shield:** reverses a Wild or Thief steal against your team.
- **Joker:** trade in a Wild, a Thief and a Shield before your move, and declare which card it is.

A round is 4 cycles without special cards. Then stolen cards join their holder's hand and the market is replaced.

**Ways to play**

- **Host a game:** pick a nickname and password, then share the link and the password. Add 0 to 3 bots, choose the
  timer and match length, and the game starts when all four seats are filled and everyone is ready.
- **Join a game:** open the link (or enter the room code), then enter a nickname and the password. If you drop out, join
  again with the same nickname to get your seat back.
- **Local game:** any mix of people and bots on one screen, no network needed.

The game runs in the **host's browser**. If the host closes the page, the game ends for everyone. On a phone, the host
should keep the page in the foreground, because phones pause background pages.

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests: rules, bots, room and host/guest protocol |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run preview` | Serve the built site |
| `npm run peer-server` | A local PeerServer on port 9000, to test online play without the internet |

To use the local PeerServer, create `.env.local`:

```
VITE_PEER_HOST=localhost
VITE_PEER_PORT=9000
VITE_PEER_PATH=/
```

## Publishing on GitHub Pages

`.github/workflows/pages.yml` tests, builds and publishes the site on every push to `main`. Pull requests are tested only.

Set this up once: in the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. Then push to
`main`, or start the workflow by hand from the Actions tab.

## How it's built

TypeScript, React and Vite, with PeerJS (WebRTC) for multiplayer.

| Folder | Contents |
| --- | --- |
| `src/engine` | The rules as pure functions: state and action in, new state out |
| `src/bots` | Easy and Normal bots; they see only what players see, never the deck |
| `src/session` | The room: lobby, turn timer, bots, match score. Used by online and local games |
| `src/net` | Host and guest protocol, and the PeerJS transport |
| `src/ui` | Screens |

The host's browser checks every move and sends the new state to the others. Guests never receive the deck order.
Browsers find each other through PeerJS's free public service, and game data then goes straight between them, or through
PeerJS's shared relay when a network blocks direct connections. Some strict networks may still fail. The host can, of
course, inspect their own browser, so play with people you trust.

## Rule details the spec left open

The six assumptions in the spec are built as written, and a match can be a single deal or best of 3 or 5. These further
details were decided while building:

- **Wild on your own team:** a player can take their partner's stack with a Wild. Nobody can shield that, since it isn't a
  steal against the other team. You can't take a stack you already hold.
- **Shielding a Thief** is possible until the round ends, and only while the Wild is still in the thief's hand.
- **Market swaps** may give or take special cards. That isn't "playing" them, so the cycle still counts.
- **Winning steal:** the deal ends as soon as the stolen card makes the 4th set, before the victim draws.
- **Tiebreak:** a card that is in two sets is compared once. If one team runs out of cards to compare, the other wins.
- **Joker** may duplicate a card that is already in play.
- **Drawn deals** count for neither team in a best of 3 or 5.
