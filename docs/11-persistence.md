# Arcs Digital — Undo, Save & Load

Status: implemented in the engine (`packages/engine/src/index.ts`) and wired into the UI
(`apps/web`). Verified in-browser and by 12 engine tests.
Date: 2026-07-23

## 1. One idea does all three

A game is its **options plus the ordered list of external (player-chosen) actions**. Because
the engine is deterministic — all randomness is the seeded RNG carried in state — replaying
that list from a fresh game reproduces the exact state, byte for byte. That single fact
gives undo, save and load with almost no new code. This is the journal design from docs 01
and 02 finally cashed in.

- **Undo** = replay the journal minus its last entry.
- **Save** = write out `{ version, options, journal }` as JSON.
- **Load** = read that back and replay it.

There is no separate serializer for game state, no snapshot stack, no reducer history. The
state is never serialized — only the tiny action list is.

## 2. Engine API

```ts
applyExternal(result, action, registry) -> RuleResult   // advance + record in journal
replayGame(options, journal, registry)  -> RuleResult   // rebuild from scratch
undo(options, result, registry)         -> RuleResult   // replay minus last entry
serializeGame(options, result)          -> string        // JSON save
loadGame(json, registry)   -> { options, result }        // parse + replay
```

`applyExternal` is the recording counterpart to `advance`: it runs the action and appends
its canonical encoding (`encodeAction`, which drops the UI-only `label`) to `state.journal`.
Everything the UI and the arena do goes through it, so the journal is always authoritative.
`startGame` leaves the journal empty — setup is internal, forced, and reconstructed on
replay rather than recorded.

Players' names (docs/10, "Names") are saved as `options.names`, a color to a name. The engine never
reads them: the journal, the log and the state hold colors, so the same game replays the same with
names, without them, or with different ones. A save from before names has none and shows colors.

Saves are versioned (`SAVE_VERSION`); `loadGame` rejects a wrong version or malformed JSON
with a clear message rather than replaying garbage.

## 3. Cost

Replay-per-undo is O(journal length) — a fresh game plus N action applications. At the
scale of a board game (a few hundred actions, ~microseconds each) this is imperceptible, and
it keeps the model dead simple: there is exactly one way to reach any state, so undo can
never diverge from normal play. A save is a few kilobytes — the test asserts under 8 KB for
a 30-move game, because it stores the journal, not the state.

If replay ever shows up as slow (it won't at this scale), the escape hatch is memoizing
snapshots every K actions and replaying only the tail — without changing the API.

## 4. UI

The store keeps the game `options`, drives the engine through `applyExternal`, and defers
undo/save/load to the engine functions above. The toolbar has **Undo** (disabled at the
start of a game), **Save** (downloads a JSON file), and **Load** (file picker; Load is also
offered on the new-game screen). A bad file surfaces the engine's error message in an alert.

## 5. Verified

Engine (`packages/engine/test/persistence.test.ts`, 12 tests):

- One journal entry per external action; `startGame` records none.
- **Golden replay**: replaying a 40-move game reproduces an identical figure digest, power
  map and log.
- Undo steps back exactly one action and lands on the prior state's digest and log; repeated
  undo walks all the way back to the start; undo at the start is a no-op.
- Save/load round-trips to an identical state; the save is under 8 KB; wrong version and
  malformed JSON are rejected; a loaded game continues identically to one never saved.

In-browser: led a card, pressed Undo, and returned to the exact lead menu with the log
reverted; Save downloaded a file with no error; the Load control is wired on both screens.

## 6. Not yet

- **Redo** — trivial to add (keep the truncated tail), not built.
- ~~**Autosave / localStorage**~~ — built (`apps/web/src/persist.ts`): every local mutation
  writes the save string to `localStorage` under `arcs:autosave`, boot restores it when the
  address bar carries no game link, and New game discards it. Local games only — a joined
  game is the server's to keep. localStorage over IndexedDB deliberately: universal support,
  a full game is under 100KB, and Safari's storage eviction hits both alike.
- **Undo across a full game with bots** — once bots drive some seats, "undo" needs to decide
  whether it steps back one decision or one full player turn. A product question for later.

## 7. Rules versions

Added 2026-12-17, when the project owner asked that saves stay compatible from now on: games are
being played in production, and a game on the server is replayed by every client that joins it.

**The problem.** Replay reproduces a game only on the engine that recorded it. A save, an
autosave, and a game on the server are all options plus a journal, replayed on whatever engine
is deployed, so a rule that changes what a replay does breaks every stored game it reaches. Each
Act II fate built (PRs #143, #144, #146 and #147) added a card to the pool the Act II deal draws
from, so every campaign already past the deal was dealt different cards on replay, and the
fate choices in its journal no longer matched: "yellow has no choice of the fate blight-speaker
to make". The deploy of #147 did this to every game dealt before it.

**The rule from now on.** A game records the rules version it begins under, and keeps it unless its
players update it (below):

- `RULES_VERSION` (`packages/engine/src/index.ts`) is the newest version. A new game records it
  in its options as `rulesVersion` (`recordRulesVersion`): the store's `start` for a local game,
  and `sharedOptions` for a game created on the server, which keeps the options as sent.
- The state carries it as `GameState.rulesVersion`. A change that alters what a replay does takes
  the next version, adds a line to the list on `RULES_VERSION`, and reads `rulesVersion` so a game
  begun under the older rules plays on under them.
- A change that only adds needs no version: a new choice in a question already asked, a new
  card, a new screen. Old games replay as before and gain it. What does not only add: a new
  question where none was asked (an old journal has no answer to it), a random draw from
  something different or a different number of draws, and a fix that changes an outcome.
- A fate built for an act from now on takes the next version in `BUILT_FROM`
  (`packages/campaign/src/fate-acts.ts`). `isBuilt` and `fateActOf` read the game's version, so
  the deal, the check that the next act can be played, and the fate's setup, objective and
  Resolution all see the fates built when the game began.

The versions so far, all named after the fact:

| Version | From | Act II fates built |
| --- | --- | --- |
| 1 | every game before PR #143 | the Blight Speaker |
| 2 | PR #143 | and the Pirate |
| 3 | PR #144 | and the Pathfinder |
| 4 | PR #146 | and the Hegemon |
| 5 | PR #147 | and the Planet Breaker |
| 6 | PR #155 | the same five, with the Planet Breaker's Planet Hammer working |
| 7 | PR #162 | the same five; Galactic Bards is offered after a Surpass or a Pivot only |
| 8 | PR #164 | the same five; the Partisan's Act I Resolution card is applied |
| 9 | PR #165 | the same five; the Magnate's Act I Resolution card is applied |
| 10 | PR #166 | the same five; the Founder's Act I Resolution card is applied |
| 11 | PR #167 | the same five; the Caretaker's Act I Resolution card is applied |
| 12 | PR #168 | the same five; the Believer's Act I Resolution card is applied |
| 13 | PR #170 | the same five; the Advocate's Act I Resolution card is applied |
| 14 | PR #171 | the same five; the Steward's Act I Resolution card is applied |
| 15 | PR #173 | the same five; the Admiral's Act I Resolution card is applied, and Use Imperial Foundries follows the rules booklet |
| 16 | PR #176 | the same five; provoking Outrage discards the matching resource on Ancient Holdings too |
| 17 | PR #177 | the same five; an Outrage provoked with no agent in supply takes the next one back |
| 18 | PR #178 | and the Peacekeeper |
| 19 | PR #179 | and the Pacifist |
| 20 | PR #180 | and the Warden |
| 21 | PR #182 | the same eight; the Golems law wakes every Golem at Act II's setup |
| 22 | PR #183 | and the Admiral, for a player who keeps it |
| 23 | PR #185 | the same nine; the resource slots are rearranged on a gain, not in the Prelude |
| 24 | PR #190 | and the Steward, for a player who keeps it |
| 25 | PR #191 | and the Partisan, for a player who keeps it |
| 26 | PR #192 | and the Advocate, for a player who keeps it |
| 27 | PR #193 | and the Caretaker, for a player who keeps it; Plot to Kidnap's Crisis takes The Young Light past another attached card |
| 28 | PR #194 | and the Believer, for a player who keeps it |
| 29 | PR #195 | and the Magnate, for a player who keeps it |
| 30 | PR #196 | and the Founder, for a player who keeps it |
| 31 | PR #199 | the same; three rules of the campaign put right |

Version 6 is the first that builds no fate. Under 5 the Planet Hammer did nothing, so a
Construction pip with nothing to build was lost; Prepare opens an action there, a question an
older journal has no answer to (docs/26 section 5.2).

Version 7 is the first that changes the base game. Under 6 Galactic Bards (bc25) was offered
after a Copy as well as a Surpass or a Pivot, and the card names only the two; an older journal
may hold the answer to that offer, a question the newer rules do not ask
(`BARDS_SURPASS_OR_PIVOT_FROM`, docs/20).

Version 8 is the first that applies an Act I Resolution card, the Partisan's (docs/27 section 3).
Under 7 the card is logged and moves nothing, so a game recorded under 7 plays Act II without the
cards it carries (`RESOLVED_FROM`, `packages/campaign/src/fate-acts.ts`). Each later Act I fate
takes a version of its own in the same way: the Magnate's is 9 (docs/27 section 4), the
Founder's 10 (section 5), the Caretaker's 11 (section 6), the Believer's 12 (section 10), the
Advocate's 13 (section 7) and the Steward's 14 (section 8). The Advocate's also gives Guild
Overseers its When Secured in Act II; a game recorded under 12 takes the card with no search.

Version 16 changes the base game again. Under 15 provoking Outrage swept the six city slots and
passed over the slot on Ancient Holdings (lore13), so a matching resource there stayed with its
holder. The rulebook (p16) discards every resource of the type the player has, and neither the
card, its FAQ nor the errata keeps that one. It asks no new question, but it changes an outcome,
so a game recorded under 15 or older keeps the old sweep (`OUTRAGE_SWEEPS_HOLDINGS_FROM`,
docs/07).

Version 17 changes the base game too. Under 16 a player who provoked Outrage with no agent in
supply was outraged all the same and the slot stayed empty for good, so once agents came back
they had one more to use than the rules give them. The rulebook (p16) covers the slot with a
placeholder until an agent becomes available, and HRF counts the shortfall against the supply;
the errata and FAQ say nothing more. From 17 the next agent back in that player's supply goes onto
the slot after the step that returned it (`OUTRAGE_AGENT_OWED_FROM`, `settleOwedAgents`, docs/09).
It asks no new question, but it moves an agent, so a game recorded under 16 or older keeps the
empty slot.

Version 18 builds the Peacekeeper for Act II (docs/28 section 3). Its three engine hooks
(`mayDeclare`, `scoresPower`, `beforeSettle`) answer nothing in a game without it. Version 19
builds the Pacifist (section 2); its two (`arrangePlaces`, `takesNoTrophies`) do the same. Version
20 builds the Warden (section 4), the last of the eight fates drawn for Act II, with one more
(`razeProvokes`).

Version 21 builds no fate. Under 20 the Golems began Act II as Act I left them, where the Golems
law (f05-05) wakes them all at the setup (docs/29 section 1.7). An Awake Golem may be spent in the
Prelude, a choice an older game's players were not offered, so a game recorded under 20 or older
keeps its Golems as they were (`GOLEMS_WAKE_AT_SETUP_FROM`).

Version 22 builds the first fate kept from Act I, the Admiral (docs/29 section 2). Its engine hook
(`agentsCaptured`) answers nothing in a game without one. A player who completed as the Admiral in
a game recorded under 21 or older is not offered the fate, and takes the one they drew as before.

Version 23 changes the base game. Under 22 the Prelude offered the slots for rearranging every
turn, and a gain with room for it did not, where the rulebook (p17) has it the other way round. It
asks a question after a gain that an older journal has no answer to, so a game recorded under 22
or older plays to its end as it began, the Prelude's button included (`ARRANGE_ON_GAIN_FROM`,
docs/07).

Version 24 builds the second fate kept from Act I, the Steward (docs/29 section 3), for a game that
begins under it. The Edicts are a list in the order of their numbers from here, whatever the
version: each older game has the same edicts in the same order, and asks what it did.

Version 25 builds the third, the Partisan (docs/29 section 4), for a game that begins under it.
Its law changes how every player seizes, and only its own setup brings it into force, so no older
game has it.

Version 26 builds the fourth, the Advocate (docs/29 section 5), for a game that begins under it. A
Summit may move Guild cards, and an edict is added, only once its own setup has run, so an older
game's Summits and Edicts ask what they did.

Version 27 builds the fifth, the Caretaker (docs/29 section 6), for a game that begins under it. An
Event card is added to the action deck, a Summit may move lore cards and Golems, and a secure may
be followed by a question, only once its own setup has run. The version also corrects Plot to
Kidnap's Crisis, which read any card attached to it as The Young Light. That changes what a replay
does in a game that has the card, so a game begun under 26 or older keeps the old reading
(`KIDNAP_READS_THE_CARD_FROM`, `young-light.ts`).

Version 28 builds the sixth, the Believer (docs/29 section 7), for a game that begins under it. A
Faithful card is kept to one side, an ambition may be closed, and an edict is added, only once its
own setup has brought its law into force, so an older game's Faithful cards play as they did.

Version 29 builds the seventh, the Magnate (docs/29 section 8), for a game that begins under it. A
supply counts as a player's by a Monopoly, Warlord counts Weapons, a Summit asks for a consent more,
and an edict is added, only once its own setup has brought them into play. What the engine reads of
a Cartel's supply is what it read before, so a base game's journal replays as it did.

Version 30 builds the eighth and last, the Founder (docs/29 section 9), for a game that begins under
it. Players score as one, build at a Free starport, lose a title and find a harm barred only once
its own setup has made them Members, so an older game's Free States are as they were. With no
Members the engine's scoring takes the path it took before.

Version 31 builds no fate, and puts three rules of the campaign right. Under 30 Plot to Kidnap's
shuffle left the action discard pile in the order it had (`KIDNAP_SHUFFLES_FROM`); a Faithful card
declared by its number once the Believer had taken another fate (`FAITH_OUTLASTS_BELIEVER_FROM`);
and under Feudal Law only an attack was read as harm, not a Martyr, a Warrior Golem or Break World
(`HARM_OUTSIDE_BATTLE_FROM`). Each changes what an older game would hold or offer after it, so an
older game keeps its own. The shuffle draws on the game's random numbers as it did before. The base
game's rules are the same.

Version 32 changes the base game. Under 31 a gain did not open the slot board while everything held
was of one kind and in the dearest slots. It now does whenever a slot is open. Like version 23 it
asks a question an older journal has no answer to, so a game recorded under 31 or older plays to its
end as it began (`ARRANGE_WITH_ROOM_FROM`, docs/07).

Version 33 opens the campaign's Act III (`ACT_THREE_FROM`, [30](30-act-three.md) section 4.1). A
campaign begun under 32 or older ends after Act II as it always did, one begun with the development
option too. Without the gate that option would send an older game on into Act III from the answer
that ended it. The two card rules that now go on in Act III need no gate, as no older game gets
there. The base game's rules are the same.

Version 34 asks a player with a Flagship and a "C" fate for Act III whether to Resettle it
(`FLAGSHIP_RESETTLE_FROM`, [30](30-act-three.md) section 4.4). A game begun under 33 has no answer
to that in its journal, so its Flagship is kept. Planting Banners also stays with a Hegemon who
takes another fate and keeps the Flagship (`PLANTING_OUTLASTS_HEGEMON_FROM`). Only a campaign under
the development option reaches either, until enough "C" fates are built. The base game's rules are
the same.

Version 35 builds the first "C" fate, the Overlord ([30](30-act-three.md) section 6.1), for a game
that begins under it, so an Overlord dealt under 34 goes on with no objective. A final objective
needs no gate: no older game has a marker in Act III. The engine also keeps the places of the last
scoring in its state (`ambitionPlaces`). No rule reads them, and nothing of them is in the log or
the journal. The base game's rules are the same.

Version 36 builds the second "C" fate, the Redeemer ([30](30-act-three.md) section 6.3), for a game
that begins under it. With two built, a game of two goes on into Act III, and one begun under 35 or
before still ends after Act II. The engine has two hooks for it, which the base game leaves empty:
`cartelWaits`, for the Relic Cartel's discard, and `mayTaxLoyal`, for a player's own cities. Relic
Fence is used once a turn for each printing held, which needs no gate: it only adds an option, for a
campaign player with two of them, and the base game has one. The base game's rules are the same.

Version 37 builds the third "C" fate, the Guardian ([30](30-act-three.md) section 6.4), for a game
that begins under it. With three built, a game of three goes on into Act III, and one begun under 36
or before still ends after Act II. The engine's ambitions can now be more than the base game's five:
a sixth, Edenguard, joins `state.ambitions` in the Guardian's setup and in no other game, with its
count from a new hook, `ambitionCount`. Captives can be resource tokens too, which only the
Guardian's lore puts there. An older journal has neither, and the base game's rules are the same.

Version 38 builds the fourth "C" fate, the Naturalist ([30](30-act-three.md) section 6.5), for a
game that begins under it. With four built, a game of four goes on into Act III, and one begun under
37 or before still ends after Act II. Blightkin is one more ambition in `state.ambitions`, by the
Naturalist's setup alone. Everything else the Naturalist changes, a move's Blight, the Repair of
Blight, the agent it costs to harm and the Crises prevented, is asked of the holder of Blight
Society, which no older game has. The base game's rules are the same.

Version 39 builds the fifth "C" fate, the Survivalist ([30](30-act-three.md) section 6.2), for a
game that begins under it: no older game can draw it, for Act III or as one of the two cards to
choose from. The engine's scoring and battle ask three more questions of a mode: whether a win is
paid as second place, which Captives stay with a player when they are returned, and how many hits
harm a building. No older game has a card that answers them. The base game's rules are the same.

Version 40 builds the sixth "C" fate, the Judge ([30](30-act-three.md) section 6.8), for a game
that begins under it, as version 39 did the Survivalist. The engine's battle now says which side a
mode's extra ships and dice are on, and asks which Trophies and Captives a raid may take. A mode
may declare with a marker it picks. No older game has the title or the lore that answer them. The
base game's rules are the same.

Version 41 builds the seventh "C" fate, the Gate Wraith ([30](30-act-three.md) section 6.6), for a
game that begins under it, as version 40 did the Judge. The board in the state may now say which
gates are out of play, a destroyed piece may have somewhere to go other than its owner's supply,
and the later legs of a Move read the same extra lanes as its first. A board with no broken gate
has no such field, and no older game has the cards that answer the rest. The base game's rules are
the same.

Version 42 puts nine rules right, most of them outside the campaign ([09](09-battle.md) section
4b): a ransack for each city destroyed, before the raid and not passed, and one for a city Galactic
Rifles destroys; a tie for first paying nothing to a leader who gets nothing for second place; ties
broken in turn order for the game's winner, for Generous and for the First Regent's heir; a Cartel's
discard reaching cards that hold resources; and Imperial ships on The Dead Live. A battle's context
has two new fields, `cities` and `raiders`, which only a game under 42 writes, so a battle saved in
its middle under an older version goes on as it was.

Version 43 ends the Planet Breaker's Act II objective with the act ([30](30-act-three.md) section
7.3). In Act III a player who was the Planet Breaker has no Hammer Fragment to take, and a planet
they break does not advance their new fate's objective. A game under 42 or before keeps both, as
its journal may hold a Fragment taken in Act III.

Version 44 builds the eighth and last "C" fate, the Conspirator ([30](30-act-three.md) section 6.7),
for a table that deals or keeps it. The engine has two new hooks, `declaresUnmarked` and
`declaredUnmarked`, for a declaration that places no marker, and one more printing of a base card. A
base game has neither, and plays as it did.

Version 45 builds the first fate kept for Act III, the Hegemon ([30](30-act-three.md) section 7.2),
with the grand ambitions such a fate has, and applies its Act II Resolution card. A game under 44 or
before goes on saying that card is not applied, and has no Act III for the Hegemon. Press Gang and
Execute may name the Captive they take (`captive` on their actions), which they do only where the
player holds Mind Managers or a captured ship. No base game has either, so its journals are as they
were.

Version 46 builds the Partisan for Act III ([30](30-act-three.md) section 8.6) and applies its Act
II Resolution card. A game under 45 or before goes on saying that card is not applied, and has no
Act III for the Partisan. An agent on an Outrage slot now goes back to its own color's supply when
the Outrage is cleared. Before Sower of Division every such agent was the slot's own player's, so
no older journal changes.

Version 47 builds the Planet Breaker for Act III ([30](30-act-three.md) section 7.3) and applies its
Act II Resolution card, both sides. A game under 46 or before goes on saying that card is not
applied, and has no Act III for the Planet Breaker. One change takes no version: the Planet Hammer
can no longer Prepare once six planets are broken, as there are six tokens. No recorded game comes
near a seventh.

Version 48 builds the Blight Speaker for Act III ([30](30-act-three.md) section 7.5) and applies its
Act II Resolution card, both sides. A game under 47 or before goes on saying that card is not
applied, and has no Act III for the Blight Speaker.

Version 49 builds the Admiral for Act III ([30](30-act-three.md) section 8.7) and applies their Act
II Resolution card, both sides. A game under 48 or before goes on saying that card is not applied,
and has no Act III for the Admiral. Martial Law is a law the setup adds, so no older game has it.

Version 50 builds the Advocate for Act III ([30](30-act-three.md) section 8.4) and applies their Act
II Resolution card, both sides. A game under 49 or before goes on saying that card is not applied,
has no Act III for the Advocate, and keeps Advocate's Demand among its edicts, where it does nothing
with nobody the Advocate. Guild Supremacy is a law the setup adds, so in no older game does a Guild
card count twice.

Version 51 builds the Believer for Act III ([30](30-act-three.md) section 8.8) and applies their Act
II Resolution card, both sides. A game under 50 or before goes on saying that card is not applied,
has no Act III for the Believer, and keeps Set Doctrine and Doctrinal Faith in force after a failed
objective. The new laws and the new edict come only with the setup or the Resolution card, so no
older game has them.

Version 52 builds the Warden for Act III ([30](30-act-three.md) section 7.8) and applies their Act
II Resolution card, both sides. A game under 51 or before goes on saying that card is not applied,
has no Act III for the Warden, and keeps Claims of Nobility in play. Court tokens come only with the
setup, and the ships on Warden's Levy only with that card, so no older game has either.

Version 53 builds the Founder for Act III ([30](30-act-three.md) section 8.2) and applies their Act
II Resolution card, both sides. A game under 52 or before goes on saying that card is not applied,
has no Act III for the Founder, and keeps their title and marker in play where the objective failed.
Mass Call for Armistice and Freedom Fighters come only with the setup, and Spirit of Freedom only
with that card, so no older game has any of them.

Version 54 builds the Caretaker for Act III ([30](30-act-three.md) section 8.5) and applies their
Act II Resolution card, both sides. A game under 53 or before goes on saying that card is not
applied, and has no Act III for the Caretaker. Golems Sate Their Appetite comes only with the setup,
and Golem Worship only with that card, so no older game has either. The scoring asks its two
questions of nobody else, so a game with no Caretaker in Act III scores in one action as before.

Version 55 builds the Magnate for Act III ([30](30-act-three.md) section 8.3) and applies their Act
II Resolution card, both sides. A game under 54 or before goes on saying that card is not applied,
and has no Act III for the Magnate. The Economy comes only with the setup, and Prospectors and
Extortion only with that card, so no older game has any of them. The Redeemer's step after a scoring
goes on as it did, but where a Magnate in Act III has one too.

Version 56 builds the Pacifist for Act III ([30](30-act-three.md) section 7.6) and applies their Act
II Resolution card, both sides. A game under 55 or before goes on saying that card is not applied,
its Witnesses stay on the map, and it has no Act III for the Pacifist. Empathy for All, Forgive and
Rebuke of the Empaths come only with the setup, and Itinerant Empaths only with that card, so no
older game has any of them. An attack ends in the same action as before.

Version 57 builds the Peacekeeper for Act III ([30](30-act-three.md) section 7.7) and applies their
Act II Resolution card, both sides. A game under 56 or before goes on saying that card is not
applied, keeps its Oath of Peace and Arsenal Keepers where they are, and has no Act III for the
Peacekeeper. Ceasefires, Broker Peace and the two edicts come only with the setup, and Arms Interest
only with that card, so no older game has any of them, and a battle asks what it did.

Version 58 builds the Steward for Act III ([30](30-act-three.md) section 8.1) and applies their Act
II Resolution card, both sides. A game under 57 or before goes on saying that card is not applied,
and has no Act III for the Steward. The Sponsored token, Imperial Sponsor and Govern with Authority
come only with the setup, and Navy Reprisal and Council Insiders only with that card, so no older
game has any of them, and its Policies ask and pay what they did.

Version 59 builds the Pathfinder for Act III ([30](30-act-three.md) section 7.1) and applies their
Act II Resolution card, both sides, with the free build on the Flagship board. A game under 58 or
before goes on saying that card is not applied, builds nothing at Resolve Fate, and has no Act III
for the Pathfinder. Pilgrims and Seek the Portal come only with the setup, and Call to Pilgrimage
and Portal Seekers only with that card, so no older game has any of them, and its Moves offer what
they did.

Version 60 builds the Pirate for Act III ([30](30-act-three.md) section 7.4) and applies their Act
II Resolution card, both sides, with the question that empties the Hoard. A game under 59 or before
goes on saying that card is not applied, asks nothing at Resolve Fate, and has no Act III for the
Pirate. The Rumors, Rumors Spread and Share Rumor come only with the setup, and Pirate Smugglers,
Call to Action and Silver-Tongues only with that card, so no older game has any of them. Every fate
now has each of its acts, so from 60 the draw leaves none out.

Version 61 puts three base rules right. An Interest that finds the supply empty asks whom it steals
from (`turn/interest-steal`), where it took from the first rival in seating order
([13](13-court.md)). Guild Struggle returns the discard's Guild cards to the deck after "Steal
nothing" too, and a Sworn Guardians it steals is buried. And Sprinter Drives is offered when a
catapult run ends ([14](14-leaders-and-lore.md)). Each would send an older journal down another
path, so a game under 60 or before keeps what it had.

Four fixes made with them took no version, as they only change what is offered. Press Gang and
Execute ask whose Captive goes, and the answer is in the action, so an action without one still
takes the first. Guild Struggle no longer offers a card Keeper's Solidarity keeps. Tycoon's Charm no
longer offers a resource for one of its own type. And Nurture is offered for a city taxed already
under Warlord's Cruelty.

Version 62 puts two campaign rules right. A player with no slot open makes room for a Golem that an
Unstable card or Stone-Speakers gives them, where they did not take it. And Transfer Asset gives a
resource from the Pirate Hoard or the Well of Empathy ([23](23-campaign-separate-mode.md) section
16), which changes what a forced one costs. A game under 61 or before keeps what it had, and the
base game has neither.

Three fixes made with them took no version. Empath's Vision's rerolls of the event dice, and "Only
Imperial ships" on a run's later legs, are further options at questions already asked. The Cancel
below also gives back a Golem or a Guild card spent in the Prelude.

Version 63 changes one rule of the base game and two of the campaign's. Sprinter Drives' further
move may be a Catapult where it leaves a starport, as the FAQ allows, so it asks where the ships go
on to from the gate, and in the campaign what launches one that breaks a gate. A Cartel and an
Interest steal frozen resources, as Silver-Tongues does, and what a Cartel steals may go on the
Pirate Hoard. And Empath's Vision may roll again the event die a move out of the Twisted Passage
rolls. A game under 62 or before keeps the further move of one system, the steals from the slots
alone, and the die as it was rolled.

A change that took no version: the Cancel that gives the pip back (PR #157). Before it, closing an
action's first question was `action/skip` or `battle/cancel`, which go on to the next pip, so the
pip was lost. Now the pip menu marks its return (`cancelable` on the `turn/pips` an action takes
from the menu) and, while the mark stands, the Cancel is `action/back`, which goes to the pip the
action was taken at (`packages/engine/src/rules/cancel.ts`). It only adds: an old journal's
actions carry no mark, their Cancel is the old one, and `action/skip` and `battle/cancel` mean what
they meant. Replay does not check a recorded action against the options offered, so the mark
added to new games' journals is no question either.

Cancelling an action bought in the Prelude is the same change once more. The resource, or with
Warlord's Terror or Tyrant's Ego the trophy or captive, used to be gone. The Prelude's menu now
marks the purchase itself (`cancelable` on `turn/prelude-spend` and `turn/prelude-spoils`), and the
Cancel is `action/back` to the Prelude. The payment is not made in reverse, as it can set other
things off first: the state keeps the position the purchase was made in (`beforePurchase`) and the
Cancel returns to that. It is kept only until the next Prelude menu, and only for a marked purchase,
so an old journal's purchases replay as they did. In the same change those two lore cards offer each
kind of piece in the pile, where they offered the first alone. A journal records the piece it
returned, so that took no version either.

A Golem spent (`campaign/golem-spend`) and a Guild card discarded for its Prelude action
(`turn/prelude-guild`) came to be marked later, in the same way. The Cancel is there while the
action has only asked: for a Guild card, at Farseers' picks, at the system or the first gate for
its ships, and at Gatekeepers' choice of gates. A Guild card whose action asks nothing has done it
at once, so it has none.

Nor did Farseers' swap with an empty hand (PR #186, docs/20 A3). It is no longer offered, and the
question it led to, which had no options, is passed over. No journal can hold anything after it, so
a game that stopped there replays to it and goes on.

Nor did a pass that skips players with no cards in hand (issue #242, [06](06-turn-structure.md)).
It had to reach games in progress, and a version could not: a game kept the one it began under, as
Update rules (below) did not exist yet. So the first lead or pass a game is offered carries a mark
(`PASS_SKIPS` in `packages/engine/src/rules/turn.ts`), and the rule holds from the move that has it.
An old journal's moves have none, so they replay as they were played, and the next one recorded
changes the game over on every copy of it, online as well as local.

Nor did saying "I'm done" at a Summit ([23](23-campaign-separate-mode.md) section 61): one more option
at the floor, and a question beside the one already asked that nobody has to answer.

The old stop had advanced a Partisan's objective in Act I. Replaying one notes where the marker
should stand (`markerOwed`), and the marked move puts it there, with a line in the log. An objective
completed only by such an advance is open again. A game past Act I is left as it is, as the end of
the act has settled the Power, the cards and the next fate. So is one whose Act I ends with no lead
or pass after the change. An online page open since before the change plays on by the old rule until
it is reloaded: it can replay marked moves, but shows the marker where it was.

**Updating a game in progress.** Added 2026-12-29, when the project owner asked that online games
begun under older rules get everything built since. **Update rules**, in the toolbar of any game on
older rules, takes the game to the newest for everyone in it. Any seat may press it, on anyone's
turn, and a watcher may not.

- It is an entry in the journal, `game/update-rules` with the version it goes to (`UpdateRules`), so
  it reaches every copy of a joined game as a move does, and the server needs no change. The options
  go on recording the version the game began under. What was played before the entry replays by the
  old rules, and nothing already played changes. Undo takes it back as it does a move, for the seat
  that pressed it.
- It is taken only while the game waits for a card to be led or followed with (`canUpdateRules`). In
  the middle of a turn the old rules are still under way: a battle has counted its razed cities by
  them, and a Cancel returns to a position that was played by them.
- It needs nothing of the older game. Each rule in the list on `RULES_VERSION` is read as it
  applies. The one thing it settles is a resource in a slot that a city covered before version 23,
  which that player is asked to see to (`updatedRules`). **A later version keeps this so:** a rule
  that needs something laid down earlier in the game has the update lay it down.
- What a game missed stays missed: a Resolution card that was not applied is not applied later.
- An online page open since before this was deployed cannot read the entry, and stops until it is
  reloaded.

Checked with games played by chance and updated at a random turn: 1,050 base games and 351
campaigns, from every version from 5 to 60. Each played to its end, the campaigns to the end of Act
III, and replayed to the same state.

**Games that record no version.** Every game created before this change. Its version is
`UNRECORDED_RULES_VERSION` (5) unless it went through a change under older rules: `loadGame` and
the multiplayer session's `resync` replay it with `replayCompatible`, which tries each version
from the newest down and keeps the first that replays the whole journal. The local store then
saves the version it found; a game on the server keeps its options, and every client finds the
same version from the same journal.

Checked against the checked-in saves of four earlier commits, each replayed on its own engine and
on this one: every save whose fate choices are in its journal replays to the same log, line for
line, under the version of its own time (the Hegemon's under 4, the Pathfinder's under 3, the
Pirate's under 2). Two of those saves are test fixtures in `packages/campaign/test/old-saves/`.

**Not covered.** Only the journal can tell the versions apart. A game that stopped after the deal
and before anyone chose replays under the newest version, so it is offered the newest rules'
deal rather than the one it was first shown. A game that went through a rules change other than
the deal pool, before versions were recorded, is not recovered. Saves made with the development
option that deals unbuilt fates may load under the newest version with a fate active that was
inert when it was made.
