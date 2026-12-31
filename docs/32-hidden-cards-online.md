# Hiding cards in online games

A plan, written 2026-12-31. Nothing here is built. It replaces docs/17 section 5.

## 1. What a joined player can read today

The page shows a player only their own hand. The data behind it holds everything, and so does what
the server sends to anybody with a link to the game, a watcher included.

| What gives it away | What it gives |
| --- | --- |
| `options.seed`, sent on every read | Every hand, the order of every deck, and every die still to be rolled |
| The journal, sent to everyone | The card behind each face-down Copy |
| The seed is 32 bits | Withholding it is not enough: it can be found by trying every seed against one's own first hand |
| "Copy all links" on the share screen | Everybody's seat, when it is pasted into a group chat |

The first three need somebody who goes looking. The last needs only a click on the wrong link.

## 2. What it should be

- A seat is sent what that player could see at the table, and nothing else. A watcher is sent what
  everyone can see.
- What is hidden is already listed: `observe.ts` for the base game, `seenBy` for the campaign (the
  Fates on offer, the Portal's planet, the Conspiracies and the Rumors).
- Local games do not change.
- Games in progress get it too, with no new game to start.

It does not stop two players from telling each other what they hold.

## 3. The design: a copy of the game for each seat

**The server plays the real game, and gives each seat a copy in which every card that seat cannot
see is a stand-in for another one it cannot see.** The page goes on replaying a journal, as it does
now. It is only that the journal is the seat's own.

Each entry a seat is sent has up to three parts:

1. **the action**, with a stand-in for a card played face down;
2. **the numbers it drew**: the dice as they fell, and a shuffle that deals the seat its real hand
   and deals the rest stand-ins;
3. **the swaps to make first**: when Red plays Construction 4, and the copy has it in Blue's hand,
   the two stand-ins change places before it is played.

So the copy is always a real, whole game that agrees with everything the seat has seen. The rules
never meet an unknown card, and nothing that reads a hand has to learn what one is.

What that keeps as it is: the replay of missed moves, Undo and its record, the log, the chapter
screens, Update rules, and saving. All of them work from the journal.

**When a hidden hand decides what happens next.** A player with only Event cards passes without
being asked, and a two-player mulligan says how many Events were kept. A stand-in hand may not
agree. The server checks every copy against the real game after each action. Where one differs it
deals that seat other stand-ins and tries again. If none agreed, it would put the deciding hand in
as it is.

**Dice and shuffles stop coming from the seed.** The server draws each number itself and stores it
with the entry. That ends both ways of knowing them in advance.

**What the player waits for.** A move is still shown at once, unless it draws a number or turns up a
hidden card. Those are shown when the server answers. `takeBackLock` already tells the two apart.

### The other way

The server could send each seat a picture of the table after each move, and the page would stop
replaying. That is the usual design. It would mean rebuilding everything in the list above to work
from pictures, and the rules still could not run on a table with holes in it.

## 4. What was tried

A throwaway script played recorded games through this design. It compared each copy with what its
seat should see (`observe`, and the seat's own choices) after every action.

| | Games | Checks | Copies that differed at the end of any action |
| --- | --- | --- | --- |
| Base game, 2 and 3 players, several rules versions | 280 | 341,696 | 0 |
| Mostly campaigns, 2 to 4 players | 43 | 218,621 | 0 |

In the second row other stand-ins were needed 70 times, with 42 tries at most. No hand had to be put
in as it is.

What it did not try: the campaign's own four secrets were left as they are. Bots already deal
stand-ins for them (`dealSecrets`), so the way is known.

## 5. What it costs

- **The server runs the rules**, which docs/17 section 4b kept out of it. They are 227 KB zipped.
- **Time.** A base game replays in about 15 ms and a long campaign in about 600 ms, for one copy, on
  the project's own computer. A server that has gone to sleep would replay every copy at the next
  move. So it keeps the last position of each, about 100 KB in a long campaign, and replays only
  when that is missing or from an older release. The journal, now with the numbers drawn, stays the
  only thing that has to be kept.
- **The Cloudflare plan.** The free plan allows a request 10 ms of processor time, and the page on
  Durable Objects gives them 30 seconds. Which one holds on this account is the first thing to
  measure on UAT. The paid plan, $5 a month, allows 30 seconds either way.
- **Traffic.** About 3% more for each entry.

## 6. Games in progress

- The first request after the release builds each seat's copy from the stored journal. No player
  does anything but reload.
- A page that is still open from before has to be told to reload, and today's page has no way to
  hear it. So the release before this one teaches it to.
- Someone who kept the old data could still work out the hands of the chapter being played, and the
  Court deck's order until it is next shuffled. From the next deal the hands are new to everybody.

## 7. What the project owner decided (2026-12-31)

1. **Seat links.** The first browser to open a seat's link keeps the seat, and a second
   one is refused. The seat's own menu gives a link for another device. One message to a group chat
   still works, and a wrong click no longer shows a hand. The price is that a player who loses their
   browser needs the seat freed. The creator could do that, and the table would be told.
2. **Saving an online game.** Until the game ends, a save is the player's own copy,
   with stand-ins, and it opens as a local game. After the end it is the real game. A save sent in
   with a bug report would then show that player's side only.
3. **Moves the rules do not allow.** The server refuses them, since it now knows. Today it stores
   whatever a seat sends.

## 8. The order of work

Each step is a pull request that can be released alone.

1. **Numbers from outside the seed, and a page that reloads when told.** `rng.ts` takes numbers it
   is given, and a save may hold them. Nothing changes for a player.
2. **The copies.** A module that makes a seat's copy, the campaign's secrets included, with the
   check in section 4 as its test, over recorded games. Nothing uses it yet.
3. **The server runs the rules.** It draws the numbers, keeps the last position and refuses moves
   the rules do not allow. It still sends everything. This is where the time is measured on UAT.
4. **The switch.** Each seat is sent its own copy, watchers theirs, and saves follow section 7.
5. **Seat links.** A seat is kept by the first browser to open it.

Bots in online games are not part of this. They are off there because every page would have to think
for them. A server that runs the rules could.
