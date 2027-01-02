# Arcs Digital — Multiplayer options

Ordered by effort, with the honest problem stated up front.

**Decided so far:** option 1 (shared journal, dumb server) on Cloudflare Durable Objects, written
behind a small store interface so a move to a small Node + Postgres box stays a swap rather
than a rewrite. Section 4b is the contract that keeps that true; sections 1-3 and 5-7 are still a
brainstorm.

## 1. Why this is easier than it looks

Three properties the engine already has do most of the work:

- **A game *is* its journal.** `{ version, options, journal }` — an ordered list of compact
  action strings (docs/11). Replaying it reproduces state byte for byte. A server never needs to
  store or understand game state; it stores **an append-only list of strings**.
- **The journal is small.** Measured on a real 466-action game: entries average **136 characters**
  and the whole game is **73 KB** of compact JSON — the whole game, not a delta. (This entry
  previously said 49 characters and 14 KB, which was roughly a third of the truth. The conclusion
  survives comfortably; the figure did not.)
- **Turns are strictly sequential.** `state.current` names the one faction that may act. Nothing
  simultaneous exists in the base game, so there is no concurrent input to reconcile, no conflict
  resolution, no lockstep. Just "is it your turn". (The campaign has one exception since: section
  7d.)

Put together: multiplayer is *append a string to a list, tell the others*. That is the whole
mechanic.

## 2. The honest problem: hidden information

**Every client that can replay the game can see everything, including the future.**

All randomness comes from `options.seed`, carried in state and advanced deterministically. A
client needs `options` to replay the journal — so any client can compute **every hand and every
future die roll and shuffle**. Not just "peek at hands": you could check what you are about to roll
before deciding whether to battle.

This is a known boundary, not a discovery — `observe.ts` says so in its own header:

> Phase 1 models little hidden information, but the boundary exists and already redacts one real
> leak: the RNG seed. A bot holding the seed can predict every future die roll.

`observe(state, faction)` already exists and returns an `ObservedState` that omits `rng` and
`journal`. It is the right place to build a player view, and **two things this entry used to say
about it are no longer true**:

- It is not "used only in tests". It is core to the AI and reaches production through `store.ts`
  and `Board.tsx`.
- It no longer "omits `cards` entirely, so it would need *widening*". `ObservedState` now carries
  `hand` — your own card ids, never anyone else's — plus public `handSizes`. **That widening was
  the work option 2 was costed against, and it is already done**, which makes section 5 materially
  cheaper than it reads.

**Two honest positions:**

- **Trust the table.** You are playing with friends. Tabletop Simulator has the same property and
  nobody minds. Say so in the UI and move on. This is what makes v1 a weekend rather than a month.
- **Don't trust the table.** Needs section 5.

Pick deliberately. Everything in sections 3–4 assumes the first.

### 2a. What the seat boundary actually enforces

"Trust the table" was chosen, and then implemented — but the two halves of it are enforced very
differently, and conflating them would be the way to believe something false about this system.

| | Holds against | Where |
| --- | --- | --- |
| **Acting as another faction** | a tampered client | server: `actorOf` reads the `faction` off the encoded action and refuses a seat that does not match |
| **Seeing another hand** | a mis-click, a shoulder | client: `Hand` renders your own seat's cards, never the current player's |
| **Seeing a face-down Copy** | a shoulder | client: the log names no card, the played-cards row draws a card back, and the action tray names the card only on the copier's own screen |
| **Seeing future dice** | nothing | not addressed — every client holds the seed |

**Only the first row is a guarantee.** The server check needs no engine: an encoded action carries
`faction="…"`, so refusing a forgery is an identity check on a string, not a rules check. Whose turn
it is is still not checked, and still would need the engine — the distinction is drawn in `store.ts`.

The second row is hygiene, not security. It closes the leak that mattered in practice — every client
was rendering *whoever was currently being asked*, so on blue's turn red's browser showed blue's
hand — but a player who opens devtools can still replay the journal and read everything, because
`options.seed` has to be in every client for replay to work at all. That is the boundary above, and
it is unchanged. The third row is hygiene in the same way, and the same replay reads the copied card.

The last row is the one that would need section 5. Nothing about it got better.

**A note on the check being silent rather than strict.** The server stores an action whose faction it
cannot read, rather than refusing it. Refusing would couple the server to the engine's encoding —
rule 4 in the other direction — and buys nothing, because the engine routes on `faction` and an
action without one does not replay as a legal move for anybody. The duplication of the encoding rule
in `actorOf` is real, and is pinned by a test that runs it over thousands of actions from the actual
encoder rather than over hand-written strings.

## 3. The GUID link, concretely

Two ids, and they do different jobs:

```
gameId    a GUID  — which game. Unlisted; anyone with it can watch.
seatToken a GUID  — which player you are. Secret; proves you may act as that faction.
```

**Simplest shape — one link per player.** At creation the server mints one game and N seats and
hands back N links. You send each friend theirs:

```
https://arcs.example/#/g/3f2a…/s/9c81…      ← red's link
https://arcs.example/#/g/3f2a…/s/be40…      ← yellow's link
```

No accounts, no email, no login. The link *is* the credential. Paste it in the group chat and
everyone is in. Losing the link is the failure mode, so the app should stash it in `localStorage`
on first visit and offer "copy my link".

A spectator link is then just the game without a seat: `#/g/3f2a…`.

**Alternative — one join link, claim a seat.** Everyone gets the same URL and takes the first free
faction. Fewer links to distribute, but you need to handle two people claiming at once and a
cleared cache locking someone out. Per-player links avoid both. Start there.

## 4. Option 1 — shared journal, dumb server *(the recommended v1)*

The server never runs the engine. Its entire API:

```
POST /games                     -> { gameId, seats: [{ faction, seatToken }] }
GET  /games/:id                 -> { options, journal }            # or ?since=N for the tail
POST /games/:id/actions         -> appends one action
     { seatToken, expectedLength, action }
```

Two more have been added since, on the same terms: `POST /games/:id/undo` (section 7a) and
`POST /games/:id/name` (section 7b).

The one piece of logic that matters is the append:

1. Look up the game.
2. Reject unless `expectedLength === journal.length` — optimistic concurrency, and it makes a
   double-tap or a stale tab a no-op instead of a duplicated action.
3. Reject unless the seat's faction is the one allowed to act.
4. Append the string. Notify subscribers.

Step 3 is the only rule the server needs to know, and even that is optional in v1 — with sequential
turns, a client simply cannot produce a legal action out of turn.

**Sync:** a WebSocket at `/games/:id/live` that the server pushes journal entries down, with
`GET ?since=N` polling as the fallback when a socket will not open or drops. This used to say
polling was "completely adequate" and to upgrade "later if it feels sluggish", which had the
reason wrong. Polling is perfectly responsive; it is the *cost* that bites, at roughly thirty
times the requests. Section 4d has the arithmetic and the one line that decides it.

An entry that arrives this way is applied as it comes, and what another player did is marked on the
board for a moment. A player who was away is offered a replay of what they missed, made from the
journal they have already been sent (docs/10 section 2ba).

**Where to run it**

| | Fit | Why |
| --- | --- | --- |
| **Cloudflare Workers + Durable Objects** | **Best** | One Durable Object *per game* is exactly this shape: single-threaded per game, so the compare-and-set is free, and it holds the journal in memory with storage behind it. Serves the static client from the same Worker, so there is one origin and one deploy (4c). |
| **Supabase** | Very good | A `games` table with `journal jsonb[]`, plus Realtime for push. Least code of all — possibly no server code at all, just RLS policies. |
| Cloudflare Workers + D1/KV | Fine | Needs the compare-and-set done by hand. |
| Firebase | Fine | Same shape as Supabase. |
| Node + SQLite on a VPS | Most control | Also the most ops. Only if you want the box for other reasons. |

**Effort:** a weekend. The client change is small — `store.ts` already funnels everything through
`applyExternal`, so "also POST it" and "replay tail on poll" are two hooks in one file.

## 4a. What it costs

Prices checked **5 August 2026**, and both vendors change them — re-check before committing spend.
The workload below is measured from a real game, not assumed.

### The shape: you are buying requests, not bandwidth

A 466-action game is 73 KB of journal. Polling is what dominates — three players at one poll every
2.5 seconds over a three-hour game is **12,960 reads against 466 writes, a ratio of 28:1**. Because
`?since=N` returns only the tail, those reads are almost empty. **Request count is the bill;
bandwidth is a rounding error.**

That single fact decides most of what follows.

### Monthly cost, by scale

| games / month | Cloudflare (Workers + DO) | Supabase Pro |
| --- | --- | --- |
| 10 — friends | **$0** (free tier) | **$0** (free tier) |
| 500 — small community | **$5** | $25 |
| 5,000 — busy | $32 | **$25** |
| 50,000 — big | $309 | **$129** |

Rates used: Workers $5/mo with 10M requests then $0.30/M; Durable Objects 1M requests then $0.15/M
and 400k GB-s then $12.50/M (duration assumed at ~10 ms per request — **worth measuring rather than
trusting**). Supabase Pro $25/mo with 5M Realtime messages then $2.50/M.

### Free-tier headroom, and the ceiling that actually bites

- **Cloudflare free**: 100k requests/day — about **7 games/day**, ~223/month.
- **Supabase free**: 2M Realtime messages/month — about **2,145 games/month**, but only **200
  concurrent connections, so 66 simultaneous games**.
- **Supabase Pro**: 500 concurrent — **166 simultaneous games**, then $10 per 1000.

The concurrency cap is a harder limit than any per-unit rate, because it is about *peak* rather than
volume. A quiet month with one busy evening can hit it while every other number stays green.

### The biggest lever is not the vendor

**Swapping polling for push divides the request count by about thirty**, at every scale. That was
written as "about ten" and was too kind; section 4d has the measured arithmetic. It moves the
crossover between these two columns further out than choosing either vendor does — and it is now
done, so the free-tier line above ("about 7 games/day") is the *old* number.

### Which to pick, and why price is the least of it

At the scale this project is, **both are free**, so the decision should be made on fit and on what
the next project needs.

- **Cloudflare** — one Durable Object *per game* is exactly this problem's shape: single-threaded
  per game, so the compare-and-set in section 4 is free rather than something to engineer. docs/16
  already points at Cloudflare for the static site, and a Worker can serve that itself — so the
  whole thing lands in one account, one origin, one deploy. The bet is on edge compute and
  stateless APIs.
- **Supabase** — Postgres plus auth, storage, Realtime and edge functions: a general-purpose
  backend. If future projects need **accounts, user data or relational queries**, this is the
  stronger foundation, and paying $25 buys something this project alone does not need.

**Lock-in matters more than the money here.** Durable Objects are a proprietary primitive with no
direct equivalent elsewhere — though the pattern in section 4 is roughly fifty lines and portable by
hand. Supabase is Postgres underneath and self-hostable, so leaving is a migration rather than a
rewrite; only Realtime is really Supabase-shaped.

## 4b. Decision, and the portability contract

**Cloudflare Durable Objects for v1** (section 4a has the reasoning: it is free at this scale, one
object per game is exactly the shape, and docs/16 already points at Cloudflare).

**And it must stay possible to move to a small Node + Postgres box without a redesign.** That is a
constraint on how the server is written, not a promise to write it twice — so this section states
what has to hold. If a future change breaks one of these rules, the pivot stops being a swap and
becomes a rewrite.

### What actually creates lock-in — and what does not

Durable Objects give exactly **one** thing that is hard to reproduce: they are single-threaded per
object, so the compare-and-set in section 4 is free. Everything else — routing, storage, even push —
has a plain equivalent.

| Concern | Cloudflare | Node + Postgres |
| --- | --- | --- |
| Compare-and-set on append | Free: the object is single-threaded | `UPDATE … WHERE array_length(journal,1) = $expected`, then check the row count |
| Push to other players | WebSocket or SSE from the object | `LISTEN`/`NOTIFY`, payload "game X is at length N" |
| Storage | DO storage | a `games` table |
| Fan-out | The object holds its own subscribers | Postgres delivers to every listening session |

Postgres's `NOTIFY` is worth knowing precisely because it is *better* than the in-memory version:
it fires **only on commit**, so a rolled-back append can never notify anyone. Payloads cap at 8000
bytes, which is irrelevant here — the notification carries a length, and the client fetches the tail.

### The five rules

1. **The journal is the only thing persisted.** A list of strings plus `options`. The moment the
   server stores derived state — a cached board, a materialised score — portability is gone, because
   that state has to be rebuilt identically on the other side. It also is not needed: replay is the
   design (docs/11).
2. **The HTTP surface in section 4 is the contract**, with the routes sections 7a to 7c added. Both
   platforms serve exactly those routes with exactly those semantics, so **the client cannot tell which is behind it** and
   is never part of the migration.
3. **`expectedLength` is passed explicitly and checked explicitly** — never left implicit in "the
   object is single-threaded". Free on Durable Objects and a `WHERE` clause on Postgres, but only if
   the check is written down rather than assumed.
4. **No Cloudflare types outside the adapter.** The store is an interface — roughly `create`,
   `readSince`, `append`, `subscribe` — and the Durable Object is one implementation of it. Nothing
   above that layer imports a Workers type.
5. **No DO-only primitives.** Alarms, WebSocket hibernation and the transactional storage API have
   no plain equivalent. If one of them ever looks necessary, that is the moment to decide
   deliberately rather than discover it during a migration. Two have been decided since: hibernation
   in section 4d and one alarm in section 7c.

### What the pivot then costs

A second implementation of the store interface, and a DNS change. The engine is untouched — it
is pure TypeScript with no I/O and already runs in both places. The client is untouched, because of
rule 2. That is the whole point of writing the rules down before the code exists rather than after.

## 4c. One Worker, one origin

The client and the API are deployed together, as a single Worker: `wrangler.toml` declares
`apps/web/dist` as its assets, and asset routing serves a file when the path matches one and falls
through to the Worker when it does not. `run_worker_first` pins the API routes, and `/reports`
(docs/33), so that fall-through is a guarantee rather than a coincidence.

The earlier assumption was two origins — a static host for the client, a Worker for the API — and
that assumption is what produced the CORS header, the preflight on every append, and
`VITE_MULTIPLAYER_URL`. Same-origin deletes all three rather than configuring around them:

- **No preflight.** A cross-origin `POST` with a JSON content-type costs an `OPTIONS` round trip
  before the real one. Every append paid it. Same-origin requests do not.
- **Nothing to configure.** The API base is the empty string, so there is no hostname baked into the
  bundle at build time and no second name to get wrong or to renew a certificate for.
- **One deploy.** The client and the server version together, so the protocol cannot skew between
  them — which for a design where every client replays the same journal is the failure that matters.

`access-control-allow-origin: *` stays on the API. It costs one header, it keeps the two-terminal
dev loop working (vite on 5173, Worker on 8787), and it keeps rule 2 honest: a Node deployment on a
separate host still serves the same contract. Nothing in production depends on it.

**This does not weaken the portability contract.** Assets are static file serving — the one
capability every host has. The Node + Postgres pivot in 4b serves `dist` from `express.static` or a
CDN in front of it, and rule 2 is untouched either way, because the client asks for `/games/...`
without an opinion about who answers.

### UAT and production

A push to main deploys to https://uat.open-arcs.dev. Production, which is https://open-arcs.dev and
GitHub Pages, is released by hand: Actions > Deploy > Run workflow, on main. Until PR #187 every
push to main went straight to production.

UAT is a second Worker with its own storage, so a game started on one does not exist on the other,
and a rules change can be played on UAT before any stored game in production replays under it. To
try a production game there, save it to a file and load the file on UAT as a local game.

### Unset, empty, and set

`VITE_MULTIPLAYER_URL` has three states, and the distinction that matters is unset versus empty:

| Value | Meaning | Where |
| --- | --- | --- |
| unset | multiplayer off; hotseat only | GitHub Pages |
| `""` | same origin | Cloudflare |
| an absolute URL | a server elsewhere | the two-terminal dev loop |

Vite folds this to a literal, so the check is on `typeof`, not on truthiness — the two off-looking
values mean opposite things. GitHub Pages is kept as a hotseat-only fallback rather than retired: it
has no server behind it and never will, but that is the entire game minus the links.

## 4d. Push, and the one line that decides the bill

Polling every 2.5 seconds costs a 466-action, 3-player, 3-hour game **13,426 requests** — about
**7 games a day** on a 100k/day free tier. The clients are paying to ask a question whose answer is
almost always "nothing". Replacing it with a socket the server pushes to costs **469**, or about
**213 games a day**, because Cloudflare bills incoming messages and not outgoing ones — and this
workload is almost entirely outgoing. One player acts; three clients need telling.

| | requests/game | games/day |
| --- | ---: | ---: |
| Polling every 2.5s | 13,426 | 7 |
| **Push, writes still HTTP** | **469** | **213** |
| Push both ways (20:1 on incoming) | 26 | 3,802 |
| Push **without** hibernation | 469 | **9** ← duration-bound |

**The last row is the trap.** `ctx.acceptWebSocket(ws)` lets the object be evicted while clients
stay connected — "Billable Duration (GB-s) charges do not accrue during hibernation". The
ordinary `ws.accept()` also works, and pins the object in memory for the length of the game: 1,382
GB-s against a 13,000/day cap, which is *worse than the polling it replaces*. Nothing observable
tells them apart — the sockets connect either way and every test passes — so `WebSocketLike` in
`cloudflare/types.ts` deliberately omits `accept()`, making the expensive choice a compile error.

**Rule 5 named WebSocket hibernation as a decision to take deliberately rather than discover.** This
is that decision, and the reason it does not cost portability: what is Cloudflare-specific is the
*hibernation optimisation*, not the protocol. A socket at `/games/:id/live` pushing journal entries
is portable to anything; a Node box holds connections in memory for free and needs no hibernation at
all. `GameStore.subscribe?` remains the seam for exactly that server, where one process holds the
sockets and `LISTEN`/`NOTIFY` wakes it — which is what its comment predicted: "when push lands it
belongs inside the Durable Object."

**Writes stay on HTTP.** That is the 469 row rather than the 26 row, and it is deliberate: 213 games
a day is far past what this needs, and moving writes onto the socket would trade the
append contract — the thing rule 2 protects — for headroom nobody is short of.

**The socket is an optimisation, never a dependency.** A client that cannot open one polls instead,
which is slower and dearer but not broken; a socket that drops mid-game starts polling immediately
and retries in the background. The HTTP endpoints remain the contract, and a Node + Postgres
server that served only those would still work.

## 5. Option 2 — server-authoritative *(if you don't trust the table)*

**Replaced by the plan in [32](32-hidden-cards-online.md) (2026-12-31).** What follows is the option
as it was first weighed.

The server runs the engine — it can, the engine is pure TypeScript with no I/O and the same
package runs in a Worker.

- The **seed never leaves the server**. Clients receive a view, not the options.
- Randomness enters the journal as **outcomes appended by the server**, not values derived from a
  shared seed. This is the real engine change: `battle/roll` currently computes dice from
  `state.rng`, so it would have to carry its result instead.
- Each client is sent `observe(state, myFaction)`. **This part is already built** — `ObservedState`
  carries `hand` and `handSizes` (see section 2), so the widening this entry once listed as work is
  done, and what remains is the randomness change alone.

The engine's determinism survives this — an action carrying its dice replays exactly as well as one
that derives them. Still a bigger job than option 1, and it touches battle, the court shuffle and
the draft — but a smaller one than it was, now that the player view exists.

**Do this only if you actually want competitive play with strangers.** For friends it is cost with
no benefit.

## 6. Option 0 — do nothing *(available today)*

Save → send the JSON → they Load → play their turn → send it back. Play-by-email, works right now,
zero infrastructure. For a game this slow it is not as silly as it sounds, and it is a genuine
fallback if a server ever goes down.

## 6a. Bots alongside humans

Fully in **docs/03 section 9a**, written after this document. The short version:

- A bot seat needs no new machinery — the journal records actions, not who chose them, so a bot's
  game replays as a human's would.
- **Whichever client notices it is a bot's turn computes and posts.** That keeps the server dumb,
  and the `expectedLength` check in section 4 already makes two clients racing harmless.
- The price is that **the bot must be deterministic** given observed state and a journal-derived
  seed, or two clients disagree and the game forks by who posted first. Free for a v1 evaluator;
  a real constraint on v2 rollouts.

## 7. Things to decide that aren't the transport

- **Undo becomes a negotiation.** Today undo replays the journal minus its last entry. In
  multiplayer that could rewind someone else's turn, or take back a choice made after seeing
  dice or a new card. Section 7a is the rule: your own actions, back to the first that another
  seat made or that revealed something, with every take-back shown to the table. Hotseat undo is
  unchanged.
- **Disconnects just block.** With sequential turns, an absent player stalls the game rather than
  corrupting it. Show whose turn it is and how long it has been. Section 7c is the nudge.
- **The hotseat mode should stay.** It is how the game is tested and the fastest way to try a rule.
  Multiplayer is a second mode, not a replacement.
- **Spectators are free.** A game link without a seat token already gives a read-only replay.

## 7a. Undo in a joined game

Players asked for it in the community channel in December 2026: a misclicked card in an online
game could not be taken back. The worry raised there was that a free undo could be exploited,
dice rolls above all. The project owner chose this design on 2026-12-19, and it is built.

### The rule

You may take back your own last action, then the one before it, one at a time, back to the
first action that is **locked**. An action is locked when:

1. **another seat made it**, or it carries no readable actor (`actorOf` in the server);
2. **it left something to chance**: a Battle's dice, a shuffle, the campaign's event dice; or
3. **it brought a hidden card out**: a card left the Court deck, the action deck, the action
   discard, the lore pool or a rival's hand.

Re-rolling is not the risk it looks like. The random state is part of the game state (section
2), so a Battle taken back and fought again rolls the same dice. What a take-back could still
buy is acting on what was seen: the dice, then not battling; the card a Secure brings into the
row, then doing something else. Rules 2 and 3 close that.

In practice a Battle locks at its roll, and a Secure locks when the Court draws a new card. The
hits placed after a roll stay open, so the battle panel's "Undo last" and "Start over" still move
them. A Move, a Build, an Influence, a Repair, a Prelude spend, a card played and an ended turn
stay open until the next player acts, unless the action ended the chapter, which shuffles the
action cards.

### What decides a lock

`takeBackLock` in `packages/engine/src/take-back.ts`, beside `observe.ts`, since both draw the
hidden-information boundary. It takes the state before and after an action and the actor, and
returns why the action is locked, or nothing. The checks, in order:

- the random state moved while a Battle's dice are showing (`lastRoll`): "the dice were rolled".
  The dice stay in the state until the hits are confirmed, and the state before is often a replay,
  so the two `lastRoll`s are not compared: after a hit they are the same dice in another object,
  which once locked every hit placed in a joined game;
- a card left the action deck or discard while the random state moved: "the action cards were
  shuffled", which is the end of a chapter; without a shuffle, "an action card was drawn" or "a
  card came out of the discard" (Farseers, and a Secure that draws from the discard);
- a card left a rival's hand, a card left the Court deck, or a card left `unusedLore`;
- the mode's hook, `RuleHooks.takeBackLock`;
- any other move of the random state: "a die or a shuffle decided something".

Each reason is a clause that follows both "Can't undo" on the button and "taken back after" in the
log. A zone made hidden later belongs in that list as well as in `observe.ts`. The campaign's hook
covers the Pathfinder: a search is answered at once from the planet only the chooser knows, so a
Clue placed or the Portal found locks it, while choosing the planet stays open to the chooser. The
Informants exchange needs nothing of its own: the card that comes back is a card out of a rival's
hand, or the rival's own choice. It also covers the last choice of a fate, which reveals everyone's.
Until 2027-01-02 that one stayed open between acts, so the last player to choose could see the other
fates and choose again. At setup a new Court card happened to lock it.

The function is read-only and the rules never call it, so it changes no game and no save. Every
client can run it, because every client replays the journal.

### The server

Still no engine. The lock is the client's word, as the actor check is an identity check and not
a rules check (section 4).

- `POST /games/:id/undo` with `{ seatToken, expectedLength, takeBacks }` removes the last entry.
  It refuses with a 409 unless `expectedLength` and `takeBacks` match, and with a 403 unless the
  entry's actor is the seat's faction. Nothing older than the last entry can be removed, so a
  take-back of three actions is three calls.
- A **take-back count** on every read and every push. It is needed because an undo followed by a
  new action leaves the journal the same length: a client that reads `since=N` would keep the
  removed action. A client that sees the count change reads the whole journal again (`resync` in
  `session.ts`). An append carries the count it was made against, checked as `expectedLength` is.
  An append with no count counts as none seen, so a page loaded before take-backs existed is
  refused once a game has one, rather than appending to a journal it has wrong.
- A **record of each take-back**: where the entry stood and the entry itself, oldest first. It is
  returned only by a read from the start, which is the read a client makes on joining and after
  a take-back, so a poll stays the size it was. A push for a take-back carries only the new
  count and length; older pages ignore a push without `from`, and their next append is refused.
- On Durable Objects the record is a fourth table, `take_back`, created with the others when an
  object wakes. A game stored before it existed gains it empty, which is a game with no
  take-backs. On Postgres it is a second plain table. Rule 1 still holds: the record is the
  strings the clients sent, not anything worked out from them.

A modified client could take back a locked action, and the server could not tell. That is the
same trust the table already extends (section 2), and every other client checks each take-back
from the record, below.

### What the table sees

Every take-back is public, to every seat and spectator.

- **On the board, live.** The other seats get a notice low on the map, such as "red took back:
  Move". The taker does not, since they pressed the button.
- **In the log, for the rest of the game.** A line where it happened, "↶ red took back: Move",
  then the lines the action had written, struck through. It is not in `state.log`: the state stays
  a function of the journal alone, and `LogPanel` merges the lines in. A player who joins or
  reloads later sees the same lines.
- **A count per player** in the log's heading, such as "Taken back: red 2 · blue 1".
- **A check on the lock.** If the removed action was locked by rule 2 or 3, the notice and the log
  say so: "⚠ Taken back after the dice were rolled". That is the table calling out a take-back
  an honest client would not have sent.

The words come from replay. `takeBackHistory` in `apps/web/src/multiplayer/take-backs.ts` rebuilds
the journal as it stood at each take-back: position `p` held the entry of the first later take-back
at `p`, or else what the journal holds now. One forward replay of the whole history then gives each
take-back the label of the option it was chosen from (the journal drops labels), the log lines it
wrote, its place in today's log and its lock. Replay is deterministic, so every seat writes the same
words. A choice the others may not see (`PRIVATE_ASKS`), such as a fate, is "a secret choice" there
and not its label, which would give it away.

### The client

- `canUndo` is true in a joined game when the last entry is the seat's and not locked. When it
  is false the button's tooltip gives the reason (`undoBlocked`): the dice were rolled, yellow
  acted last, or this client is watching and holds no seat. The battle panel's buttons read the
  same check.
- Undo asks the server first and replays its answer, taken or refused. A take-back the server
  refused never shows, unlike an append, which is applied locally first. "Start over" waits for
  each step before sending the next.
- A take-back can remove the question another seat was looking at, when it took back an ended
  turn. Their notice says why their question changed.
- Hotseat is unchanged: undo stays free there, and writes no take-back lines.

### What does not change

- The journal's format and its replay, so every save keeps loading (docs/11). A downloaded save is
  the journal; the take-back record is not in it.
- The `expectedLength` check on appends, which an undo honors too, so an undo cannot race an
  action.

### Tests

- `packages/engine/test/take-back.test.ts`: the lock over whole games, both ways. Every action
  that left something to chance or brought a hidden card out is locked, nothing else is, a Battle
  locks at its roll and not at its hits, whether or not the state before was replayed, and a Move,
  a Build and a card played stay open.
- `packages/campaign/test/pathfinder.test.ts`: a search locks; choosing the planet does not.
- `packages/server/test/contract.ts`, on both stores: an undo of another seat's entry, of one with
  no actor and of an empty journal is refused; so is a stale length or count; the count rises and
  the record holds the entry; an append that missed a take-back, or sent no count, is refused.
- `packages/server/test/cloudflare.test.ts`: an object stored before the table existed, and the
  pushes.
- `apps/web/test/take-backs.test.ts`: the record rebuilt against the true game, overlapping
  take-backs included, and a rolled Battle taken back flagged.
- `apps/web/test/online-undo.test.ts`, `multiplayer.test.ts` and `push.test.ts`: the store's undo
  and its reasons, hits placed after a roll taken back to the roll, another seat told on the board
  and in the log, and a take-back and a new action between two polls.

## 7b. Names in a joined game

A player can have a name, shown wherever their color was named: the boards, the prompts, the
buttons and the log. The project owner chose who sets it on 2026-12-21: the creator can fill names
in when making the game, and each player can set or change their own after opening their link, at
any point in the game. How a name is drawn is docs/10, "Names"; this section is how it travels.

### The rule

- At most 16 characters, trimmed, with no control or invisible characters. Blank is no name, and
  the seat goes by its color.
- No two seats share a name, and none takes another seat's color, whatever the capitals: a red
  player called "Blue" would make every line about blue a lie.
- A seat sets its own name and no other. A spectator sets none.
- An offensive name is refused: one the word list in `packages/server/src/offensive.ts` catches.

`packages/server/src/names.ts` is the one definition of the first three. The client imports it, so
the New Game screen refuses what the server would.

**The word list runs on the server alone**, on creating a game and on a rename, so a modified client
cannot skip it. The project owner asked for it on 2026-12-22. It is the `obscenity` package, the
server's one runtime dependency, with a few hate terms added that its list leaves out and a few real
names let through that it catches ("Dickson", "Cummings"). It sees through swapped letters and
letters spelled out one at a time. It is English only and a first line, not a promise: only people
with a link to a game see its names. A local game's names are not checked, since they never leave
the room.

### The server

- `POST /games` takes an optional `names`, a color to a name. One that breaks the rule is a 400, and
  an offensive one a 422 whose message says which seat's it is.
- `POST /games/:id/name` with `{ seatToken, name }` sets that seat's name, or clears it with a
  blank, and answers with every name in the game. It is a 409 when another seat has the name, a 422
  when it is offensive, a 403 when the token is no seat's, and a 400 when it is too long.
- Every read carries `names`. A rename is pushed as `{ names }` alone: a page loaded before names
  existed ignores a push without `from`, so it plays on by color.
- On Durable Objects the names are a fifth table, `seat_name`, created with the others when an
  object wakes, so a game already in progress gains it empty and its players can name themselves.

**Names are not in the journal or the stored options.** A rename is not a move: it must not fail an
append that is on its way, be taken back by an undo, or change what a replay produces. The client
puts them into its own copy of the options, which is how a downloaded save keeps them (docs/11).

### Tests

- `packages/server/test/contract.ts`, on both stores: the creator's names, a seat's own, clearing,
  a clash with a name and with a color, an offensive one, a spectator, and a journal and options
  left alone.
- `packages/server/test/offensive.test.ts`: the word list from both sides, what it stops and the
  real names it must not.
- `packages/server/test/cloudflare.test.ts`: an object stored before the table existed, and the
  push.
- `apps/web/test/names.test.ts` and `push.test.ts`: the same through the store, a rename heard by
  another seat without a replay, and a server with no names to give.

## 7c. Turn notifications

A game played over days stalls on a player who does not know it is their turn. A notification tells
them, on any device they asked for it on, with the page closed. The project owner chose the approach
on 2026-12-28, and the three things marked "chosen" below.

The site offers it on desktop and Android, and on an iPhone or iPad from the Home Screen (see
"iPhone and iPad").

### Why Web Push

It is the browser's own way to reach a closed page. It costs nothing, needs no account and no
address, and works on desktop, Android, and an iPhone or iPad with the site on its Home Screen. An
email needs an address to keep and a paid plan to send. An app needs two stores. A Discord webhook
is a good second channel later, and would use the same signal.

Its limits are the browser's: a desktop browser has to be running, and an iPhone tab cannot do it at
all until the site is added to the Home Screen.

### How one travels

1. A player asks for notifications. The browser makes a subscription, which is an address at its own
   push service and two keys, and the page sends it to `/notify` with the seat token.
2. A player acts. Their page has already replayed the action, so it knows which seat the game asks
   now, and says so in the append as `next`. The server cannot work that out (section 4).
3. If `next` is another seat and has a device, the server waits 20 seconds.
4. If nothing has been appended, taken back or seen by then, it sends each of the seat's devices a
   message, signed by us and encrypted for that browser alone.

**It tells a seat whenever the game waits on it**, not only at the start of a turn (chosen). A table
stalls just as long on a question in somebody else's battle. Where several are asked at once
(section 7d) each is told once, when it is first asked, and not again as the others answer.

**The 20 seconds** (chosen) are for the undo and the quick answer. Saved games give the scale: a
four-player base game into its fourth chapter handed play over 92 times, 21 to 25 to each player,
and 10 of those lasted one action.

**A player who is there is not told.** The push that carries the action names the seat in `ping`
when its devices are about to be told, and the page answers with `/seen` at the next sign of its
player: the pointer moves, a key is pressed, or the tab comes to the front. Being open is not
enough, or a desktop left on the game would silence the phone in its player's pocket. A player who
only watches for 20 seconds is told, which is the smaller fault. It has to be the server that holds
back. A browser expects every message to show a notification, and Safari withdraws permission from a
site whose messages do not.

### The server

- `POST /games/:id/notify` with `{ seatToken, device, on }` adds the device to the seat, or removes
  it. `device` is the browser's `PushSubscription` as JSON. Asking twice is asking once. A seat keeps
  its five newest. It is a 501 on a server with no signing key.
- `POST /games/:id/seen` with `{ seatToken }` says the seat has the game in front of it.
- `POST /games/:id/actions` takes an optional `next`: a seat, or a list of them where several are
  asked at once. A page from before this leaves it out, and nobody is told. A false one can only
  send a needless message to somebody at the same table.
- A read from the start carries `pushKey`, the public half of the signing key, which a browser needs
  to subscribe. It is absent when notifications are off.
- On Durable Objects there are two more tables, `device` and `ping`, created with the others when an
  object wakes, so a game already in progress gains them empty.

**Only a browser's push service is ever sent to.** The address comes from a client and the server
posts to it, so without a list anybody with a seat could aim the server at any address. The list is
in `packages/server/src/push.ts`: Google's, Mozilla's, Apple's and Microsoft's. A browser with a
service of its own is refused until it is added there.

**The link in a notification has no seat token.** It is the game link, and the browser that asked
remembers its own seat (`recall` in `link.ts`), so the credential never leaves it.

**The alarm is a decision against rule 5** (chosen). The wait needs something to end it. A
`setTimeout` would hold the object in memory, awake and billed, on every handover, and be lost if
the object went. An alarm lets it sleep, and costs a row written and a request, only for a seat that
has a device. A Node server uses a plain timer, as `MemoryStore` does, and the contract tests run
the same cases on both.

**The waiting ping is close to derived state**, which rule 1 forbids, since it is whose turn it is.
It is what a client said rather than something worked out, it is gone in seconds, and nothing reads
it to learn about the game. Losing it loses one notification.

A message that fails is not sent again. The device is forgotten when its push service answers 404 or
410, which is how a service says it no longer exists.

The journal, the options and the rules version are untouched, so every game and save replays as it
did.

### The signing key

Messages are signed with a key pair (VAPID), which is how a push service knows they are ours. It is
the `VAPID_KEYS` secret, one pair for UAT and another for production, and without it notifications
are off. `scripts/vapid-keys.ts` makes a pair and writes it straight to `wrangler secret put`, so the
private half is never on a screen or in the repository. The commands are in
`packages/server/README.md`.

A browser's subscription is tied to the key it was made with. A new pair ends every subscription, and
each page has to subscribe again when it next opens.

`@block65/webcrypto-web-push` does the encryption (RFC 8291) and the signature. It uses Web Crypto,
so it runs on Workers and on Node. The test decrypts a message as the browser would, rather than
trusting it.

### The page

- **The bell** beside the seat (`NotifyButton.tsx`) turns it on for the game on screen, in this
  browser. It is gold and filled when on. It is not there where it could do nothing: a local game, a
  spectator, a server with no signing key, or a browser that cannot. In a tab on an iPhone or iPad
  it says what to do instead. When the player has blocked the site it says so, since only they can
  undo that.
- **`multiplayer/notify.ts`** asks permission, subscribes and tells the server. A browser has one
  subscription for the site and each game is told of it separately, so the page remembers which
  seats asked. It sends the subscription again whenever one of those games is opened, which is what
  mends a subscription the browser replaced, or a changed signing key.
- **`public/sw.js`** is the service worker. It shows the message, and a click brings forward the tab
  that has the game, or opens one. It has no `fetch` handler and caches nothing, so the site loads
  as it did, and it is only registered when a player asks. Safari shows the message without it.
- **The session** sends `next` with each append, from the game as it stands after the action. A
  client that is polling gets no `ping`, so it takes its own turn as a sign that there may be one.
- **The tab's title** is "Your turn · Arcs" while the game waits on this seat. The game's
  notification comes down when its player is back at the page.
- **New game leaves a joined game**, and its address, by loading the start screen. It used to do
  neither, so the next move by anybody else brought the game back. The browser's Back returns to it.
- **A game link followed in an open tab** now loads that game. It changes only the hash, which did
  nothing before. Entering a game just made does the same, instead of joining in place: a service
  worker sees the address a tab loaded with, and not what is put in its address bar later, so it
  could not have found the creator's tab.

### iPhone and iPad

Apple lets a site notify its player only from the Home Screen, so in a tab the bell gives the steps:
Share, Add to Home Screen, open it from there and tap the bell. The icon then opens an app of its
own, and everything above applies to it.

- **The icon opens the player's seat, because there is no manifest.** Without one, iOS keeps the
  address the icon was made from, hash and all. A manifest's `start_url` is the same for everybody,
  and would open the start screen. The app cannot make up for that, since it has none of Safari's
  storage.
- **The seat has to be in the address** when the icon is made. A tab that only remembered it
  (`recall`) puts it back as the steps open.
- **One icon serves every game.** iOS always opens an icon at the address it was made from, so the
  page goes on from there to the last game played (`launched` in `link.ts`). It can tell the icon
  from a notification, whose link has no seat. An icon added before this was built does the same.
- **"Your games"** (`YourGames.tsx`) is in the app's menu and on its start screen: the last eight
  games it has a seat in, who is playing and whose turn it is, and a box to paste a link into. The
  app has no address bar, and a link tapped in a message opens in Safari, so pasting is the only
  way in. Each game listed is one read of the server, made when the list is opened. The bell is
  still pressed once in each game.
- **A pasted message must have one link in it.** "Copy all links" gives every player's, and taking
  the first would be taking somebody else's seat.
- **Two tags in `index.html`** do the rest: one makes the icon open an app, which iOS 26 does for
  every site and older ones do not, and one names it "Arcs", which would be "Your turn" half the
  time. The icon is a square of its own (`home-screen-180.png`), as iOS puts a round one on white.
- **The app's edges.** iOS blurs the top of such a page unless what is there is solid and sticky or
  fixed, so the top bar is sticky. The tabs keep clear of the home bar at the bottom.

The simulators go no further than the permission question, as WebKit's push service does not start
there. On 2026-12-29 the project owner's iPhone had two messages from UAT, and tapping one opened
their seat. Its iOS version was not noted, and none older than 27 is known to have been tried.

### Tests

- `packages/server/test/contract.ts`, on both stores: who is told and when, and every way it is
  called off: play moving on, a take-back, `/seen`, the same seat acting again, a page that did not
  say. Also several devices, the cap, a dead one, and a server with no key.
- `packages/server/test/cloudflare.test.ts`: an object stored before the tables existed, one evicted
  while it waited, an alarm that goes off early, and `ping` on the push.
- `packages/server/test/push.test.ts`: the addresses it will and will not send to, and a message
  read and its signature checked from the browser's side.
- `apps/web/test/turn-notifications.test.ts`: a game played through the store against the real
  server code, with each handover telling the right seat; the player being there, by the socket and
  by polling; turning it on and off in a stand-in browser, with every refusal; `sw.js` itself; the
  link, which the page has to be able to open; and an iPhone's bell, its icon, and the manifest that
  must not be there.
- `apps/web/test/your-games.test.ts`: which game the icon opens, against a notification's and a
  first launch; the list's order and what it says of a game on the real server code; the links it
  takes out of a message, and the several it will not choose between; only the app having it; and
  New game leaving a joined game for good.

A test cannot say what a real browser and its push service do, so on 2026-12-28 the page was tried
against a local Worker, in browsers with empty profiles. With the game closed, the message came 20
to 21 seconds after the move in each:

| Browser | Its push service |
| --- | --- |
| Chrome 159 | `fcm.googleapis.com` |
| Edge | `wns2-bl2p.notify.windows.com` |
| Firefox 161 | `updates.push.services.mozilla.com` |

Safari's service has not been tried, nor has Android. Neither has clicking the notification itself,
which a browser only allows a person to do.

## 7d. Several players asked at once

The campaign has every player choose a fate in secret and then reveals them all, at setup and
between acts. Online that was one player at a time, each waiting for the last. Since 2027-01-02 all
are asked at once. The project owner asked for it after players did.

**The engine.** An `Ask` may carry the others asked with it, in `also` (`C.askAll` makes one). It is
still the first player's ask, so whatever takes one question at a time is unchanged: the bots, one
screen, the forecasts and the tests. `asksOf` gives them all. The rule takes the answers in any
order and after each asks whoever is left. The fates were dealt before the first choice, and nothing
rolls or is shown until the last, so the order changes nothing but the order of the log's "chose a
Fate card" lines. That was checked on 27 recorded campaigns, with 1,007 other orders of the same
answers: each gave the same game. So it needs no new rules version, and a game in progress has it
once its players reload.

**The page.** `viewFor` gives each seat its own ask, and `canAct` lets any of those asked act. On
one screen the choices are still made one at a time, as the players share it. The bar has a token
for each player still to choose, and the seat badge names them.

**Two answers at the same moment.** Both were made against the same journal length, so the server
takes one and refuses the other. The page with the refused one reads the game again, and if its
answer is still offered, sends it again (`again` in `session.ts`). Only an answer to a question
asked of several is sent again. Any other conflict means the game went on without the move, and it
is dropped as before. So is an answer already given on another of the player's devices.

**Undo.** A choice can be taken back until another player acts, as anywhere. Once somebody else has
chosen after it, it stands. The last choice, which reveals them all, is locked (section 7a).

**Notifications.** Everyone asked is told once (section 7c). `next` and the push's `ping` are still
one string where one seat is asked, and a list only for several, so a page or a server from before
the list goes on working with the other. A take-back calls off every message that is waiting, and
the next move starts them again. Nobody is told that a game was made, since that is not a move: the
first messages go out with the first answer.

**A Summit** asks this way too: everyone the floor has not reached is asked whether they have
anything to offer ([23](23-campaign-separate-mode.md) section 61). That question stays beside
whatever the first player is asked, so a deal being drawn up is not lost as others answer: the page
keeps the ask it is showing while only another player's part has changed.

Tests: `apps/web/test/at-once.test.ts` plays the choices through the store against the real server
code; `fate-draw.test.ts` and `choose-fate.test.ts` in the campaign have the order and the lock; the
server's `contract.ts` and `cloudflare.test.ts` have who is told. On 2027-01-02 a four-player game
was played on a local Worker, with one answer held back until another had landed: both counted.

## 8. Suggested path

1. **Option 1 on Cloudflare Durable Objects** — decided, see section 4b — with per-player GUID
   links, 2-second polling, and trusting the table, plus a line in the UI saying the client can see
   everything so nobody is misled. **Free at this scale** (section 4a): the free tier covers about 7
   games a day, and the paid plan is $5/month well beyond anything this project will see.
   Written behind the store interface of section 4b from the first commit, because that
   is cheap now and a rewrite later.
2. **Swap polling for push** — and treat it as the real second step rather than a nicety. It divides
   request count by about ten at every scale, which moves the cost crossover further than picking a
   different vendor does.
3. Revisit option 2 only if the game leaves the circle of people you know. Cheaper than it was: the
   player view is built, so only the randomness change remains.

**Reconsider the vendor, not the design, if a future project needs accounts or stored user data.**
Nothing in sections 3-4 is Cloudflare-shaped — it is an append-only list with a compare-and-set, and
Supabase does the same job in roughly the same amount of code. Section 4a has the comparison.
