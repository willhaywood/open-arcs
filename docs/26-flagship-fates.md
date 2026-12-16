# 26. The four Flagship fates

Status: **proposed 2026-12-16.** A design for the implementation sessions. No code is written.
It follows [24](24-act-two-frame.md) (the act frame, and the Blight Speaker as the first Act II
fate) and [25](25-flagships.md) (the Flagship, built in G1 to G5), whose decisions stand.

How to read it: **Verified** means read in the source at main `2460968` on 2026-12-16.
**Inference** means my conclusion, to be confirmed by the session that builds it. The cards are
paraphrased from the card notes in `docs/act2-digests/` (kept out of commits), and checked
against the reference implementation's notes for the same four fates.

The four are the Pathfinder (F9), the Hegemon (F10), the Planet Breaker (F11) and the Pirate
(F12). Each one's Act II begins by gaining a Flagship.

## 1. What the four share

All verified unless marked.

- **The Flagship is gained by `gainFlagship`** (`flagship.ts`), with the fate's starting pieces:

  | Fate | Starting pieces |
  | --- | --- |
  | Pathfinder | a starport on the Slipstream Drive, a city on the Hull (as `DEV_START`) |
  | Hegemon | a fresh starport on the Defense Array and one on the Slipstream Drive |
  | Planet Breaker | a fresh starport on the Slipstream Drive |
  | Pirate | a fresh starport on the Tractor Beam and one on the Defense Array |

  `gainFlagship` asks for the system, swaps the player's buildings on the map for Free ones and
  settles their slots (G1). Nothing in it changes.
- **A fate's setup is its `FateAct.setUp`**, asked at the act's setup step 12 in turn order, as
  the Blight Speaker's is. A setup that asks (the Flagship's system, the Hegemon's scrap, the
  Pathfinder's secret) goes on to `then` when it is done.
- **Each fate is a file** (`pirate.ts`, `pathfinder.ts`, `hegemon.ts`, `planet-breaker.ts`) with
  its `FateAct` and its `perform`, listed in `FATES_OWN` (`module.ts`), and its hooks composed
  into `CAMPAIGN_HOOKS`, as docs/24 sections 3.2 and 3.3 and the Blight Speaker set out.
- **Objectives count down** from the printed number, as every objective marker does now.
- **The Resolution is recorded and not applied**, as the Blight Speaker's is (docs/24 section
  8.1). The game stops after Act II's Intermission (decision 3), and every card, token and build
  these four Resolution cards name is used only in Act III. The Power lost on a failure is
  applied.
- **The draw opens.** With the Blight Speaker and these four, five "B" fates are built, which
  covers a table of four (docs/24 section 7, rule 4). From the fourth of these PRs on, a game
  reaches Act II without the development option. The preview note on the new-game screen
  ("Act I, no bots.") is then out of date, and that PR asks the project owner for its new words.
- **The development Flagship option goes** in the last PR, as docs/25 section 6 planned. The
  tests and saves that use it start from a fate instead.
- **Tokens on planets.** The Pathfinder's Clues and Portal, the Hegemon's Banners, and the Planet
  Breaker's Hammer Fragments, Hammer token and Broken Worlds sit at planets. The art is in the
  repo (`assets/images/figure/`: `clue-right`, `clue-wrong`, `portal`, `banner` and its damaged
  and empty sides, `hammer`, `broken-world`). The Banner is a piece that takes hits (section 4).
  The others are markers in the campaign's state, drawn on the map and touched by no base rule.
  *Inference.*
- **Hidden information.** The online server relays the journal, and each seat replays it in full
  (`packages/server`). Nothing in a client's state can be kept from that seat. The Pathfinder's
  secret is hidden the way a rival's hand is: the screen does not show it. *Verified for the
  server; the hand is the precedent.*
- **Two players.** The reference needs three or more players; the campaign plays at two. The
  Pathfinder's "player to your right" is the one rival, and the Pirate's objective has a rule of
  its own for two (section 5).

## 2. The Pathfinder (F9)

**Setup.** The Flagship. Gain the Uncovering Clues ability. The player to the Pathfinder's right
chooses one planet in secret and holds the Clues and the Portal token.

**Uncovering Clues**, a Prelude action. The Flagship stands at a planet with no Clue. The
Pathfinder pays 1 resource of a type that no planet in that cluster has. The game places the
token (decision 5): the Portal at the secret planet; a Check where the planet shares the secret
one's cluster or its symbol; an X where it shares neither. Then the Pathfinder gains 1 resource of
the planet's type for each city there, and places 2 ships there for each starport there. The FAQ
rules out the board's pieces.

**Objective, 8.** One for each Check placed, never the last one. Eight for the Portal.

**Rulings, each a default:**

1. *The player to the right* is the player before the Pathfinder in turn order, as the reference
   has it. At two players, the rival.
2. *The secret planet* is any planet in play, the Pathfinder's own included. It is asked in a
   private ask: claimed on the map, shown only to the chooser's seat online. In a game played on
   one screen, a cover asks the table to pass the screen first. *Inference for the cover; no ask
   in the game does this yet.*
3. *Cities and starports "there"* are every player's, Free and Imperial included, on the planet.
   The reference counts every owner. The ships placed are the Pathfinder's, as many as the supply
   holds.
4. *The gains come after the Portal too.* The card lists them after the token, and the reference
   gives them in all three cases.
5. *No legal type to pay* means the action is not offered.
6. *Six tokens.* With none left, the game takes the oldest from the map. That planet may then be
   searched again. The reference has enough tokens never to ask; the card has six and says to
   take one back, without saying which.
7. *The Portal token* sits at the planet.

**Size.** The reference's file is about 150 lines; Act II is most of it.

## 3. The Pirate (F12)

**Setup.** The Flagship. Gain the Pirate Hoard (lore) and the Pirate Fleet (a protected Weapon
Guild card). In each cluster where the Pirate has no Loyal ship, a ship goes to its gate.

**Pirate Hoard.** A place on the card for stolen resources, with no limit. A resource there costs
2 keys to raid. Outrage does not discard it. It can be spent, and counts toward ambitions, as the
card's reminder says.

**Pirate Fleet.** Attacking, the Pirate may collect raid dice where the defender has no building
and no Flagship. Then only resources may be stolen, at most one for each damaged defending ship.

**Objective, 18 to 24** (24 at two players, 21 at three, 18 at four). At the end of a chapter:
1 for each resource in the Hoard, and 2 for each type of which the Hoard holds more than every
rival.

**Engine.** The Hoard is a resource slot on a card, as Ancient Holdings' is (`cardSlot`,
`slotsOf`). It needs three answers a mode can give: a raid cost per slot, an exemption from
Outrage's discard, and where a stolen resource goes. The Pirate Fleet's dice are G4's `raidDice`
answering `'open'`, and its limit is on what the raid may take. *Inference; the hooks are named
by the session that builds it.*

**Rulings, each a default:**

1. *A stolen resource may go to the Hoard or the board*, as the card says "may". The Pirate is
   asked only when the board has an open slot for it; otherwise it goes to the Hoard. The
   reference sends every stolen resource to the Hoard.
2. *Nothing else enters or leaves the Hoard* in Act II, except by being spent, raided or stolen.
   The reference lets a resource move from the Hoard to an open slot when slots are settled; the
   card names no such move.
3. *A Flagship is a Loyal ship* for the replenish, so a cluster holding only the Pirate's
   Flagship gets no ship. The ships are fresh. With too few in the supply, the Pirate chooses
   the gates.
4. *The Fleet's limit* holds when no defending building or Flagship is in the system, which is
   when the card is what lets the raid happen. Damage is counted after this battle's hits. With
   Raider Exosuits the Pirate uses one card or the other (FAQ).
5. *A rival's count of a type* is the resources in their slots, those on cards included, and not
   their Guild cards. On the Pirate's side only the Hoard counts. "More" is strictly more.
6. *At two players* the resources on the ambition boxes count as a rival (the card says so; the
   engine has them, Setup K). The reference does not play two.
7. *The Pirate Fleet is protected*, as Spore Ships is: the card prints the X. No raid or steal
   takes it, and Weapon Outrage does (rulebook p27; `isProtected` in `court.ts`). The reference
   agrees on both.

**Size.** About 120 lines in the reference, and about 60 more in its shared files.

## 4. The Hegemon (F10)

**Setup.** The Flagship. Replenish: with fewer than 6 Loyal ships on the map beside the Flagship,
place ships at the Flagship until there are 6. Then scrap any 4 Loyal ships, from the map or the
supply (FAQ). Gain Planting Banners (ability) and the 8 Banners, add the Banners of Hegemony law,
gain Song of the Banner (lore).

**Planting Banners**, a Prelude action. The Flagship stands at a planet with no Banner and no
ship or building that is not the Hegemon's. Place a Banner there. Any number of times.

**Banners of Hegemony** (a law, for everyone). A Banner is the Hegemon's Loyal piece. It is
harmed and repaired as a building is, cannot be raided, and Blight destroys it at the
Intermission where no ships are in its system. When Warlord is scored, each player gains 2 Power
for each Banner in their Trophies, whether or not they placed.

**Song of the Banner.** The Hegemon moves between planets with Banners as if they were adjacent.
Call Spirits, on a Tax, once a turn: gain 2 resources of a Banner's planet. Call Bodies, on a
Build, once a turn: place 2 fresh ships at a Banner.

**Objective, 14.** At the end of a chapter, 1 for each Banner on the map, and the same again if
the Hegemon won any ambition that chapter.

**Engine.** The Banner is a new piece kind, `Banner`, which the base rules never place. A mode
says how it fights and scores: it takes building hits, is repaired by a Repair, is no slot and no
control, and is not a raid target. The hooks are a battle's pieces (`alsoHit` covers pieces off
the map; a Banner is on it), Warlord's scoring, and a move's adjacency. *Inference: the largest
engine change of the four, to be designed in its PR.*

**Rulings, each a default:**

1. *The planting test is the stricter card's*: no Banner there, and no ship, Flagship or building
   of another color, Free and Imperial included. Blight does not block. This is the reference's.
2. *Replenished ships are fresh.* A short supply places what it holds. The scrap is the player's
   choice, a ship at a time, as the Blight Speaker's is.
3. *A Banner gives no control and takes no slot.* It is a Loyal piece, so the Hegemon is present
   where one stands.
4. *A win is first place alone*, as the Blight Speaker's reading 4. The bonus counts once however
   many ambitions were won.
5. *Song of the Banner needs no control and no city.* Call Spirits gives what the supply holds,
   up to 2.
6. *Blight destroys a Banner at the Intermission* in a system with Blight and no ship of anyone's.
   A lone Flagship does not save it. This is the reference's reading of a reminder that does not
   name Blight's presence.
7. *A Banner trophy counts* toward Warlord as a trophy, besides its 2 Power, as in the reference.

**Size.** About 140 lines in the reference, and about 45 more in its shared files.

## 5. The Planet Breaker (F11)

**Setup.** The Flagship. Gain Sycophants (a protected Weapon Guild card) and the Hammer Fragments
ability, with the Planet Hammer and the five Refugees cards under it. Roll the event die; a Hammer
Fragment goes on each planet of the rolled symbol. The campaign plays all six clusters
(`setup.ts`), so six planets match. *Verified for the clusters.*

**Repair Hammer**, on a Repair. Take a Fragment from a planet the Planet Breaker controls, and
place a fresh ship there. With all six taken: gain the Planet Hammer (lore), warn the table, and
the ability becomes Breaking Worlds.

**Planet Hammer.** Prepare, on a Build: place the Hammer token at a planet the Planet Breaker
controls, taking it back from the map first. Break World, on a Battle, if they did not Prepare
this turn: resolve Breaking Worlds.

**Breaking Worlds.** Each rival in turn order may battle the Planet Breaker at the Hammer's
planet. Then, if the Planet Breaker controls it: the Hammer token turns to a Broken World; every
player Provokes Outrage of the planet's type; every building there goes onto the card, with no
Trophy and no ransack; the Refugees card of that type goes on top of the Court deck; every Guild
card of that type in the Court is scrapped, its agents returned. A Broken World has no building
slots.

**Sycophants.** When its holder Provokes Outrage they keep it, and once a turn may place 2 fresh
ships at a planet of that type. In the Prelude it may be discarded for 3 ships in a system they
control.

**Refugees** (five Guild cards, one per type), in the Court once a world of that type breaks.
Resettle, on a Build: build a Free city on a planet of the type that the holder controls. If they
do, they clear that Outrage, fill their empty slots with that resource, and tuck the card back
under Breaking Worlds. A holder with the Planet Hammer scraps it on gaining it.

**Objective, 12.** One for each Fragment taken; six for a planet broken.

**Rulings, each a default:**

1. *A Fragment "you control"* is one in a system the Planet Breaker controls (the reference's).
2. *One Hammer token*, returned for reuse after a break, as the reference has it: six Hammer
   tokens on a card with one ever on the map come to the same. Every planet broken stays broken
   and keeps its type.
3. *Break World needs the Hammer token on a planet.* With control lost after the battles, the
   token stays and nothing breaks.
4. *"Harms all buildings" is a test*: Break World is not offered where a building on the planet
   belongs to a player the Planet Breaker may not harm (`mayHarm`, so the Imperial Truce and
   Armistice block it, as the FAQ says). Whether taking it triggers Empathy for All, as the FAQ
   also says, is left to the Planet Breaker's PR to find.
5. *A rival's battle* is offered to each rival with a ship or Flagship there, or Imperial ships
   as a regent, in turn order after the Planet Breaker. It is a battle of their own, in the
   Planet Breaker's turn, with no action spent.
6. *Sycophants once a turn* is once whatever the number of Outrages (FAQ).
7. *Refugees out of the Court already* (held, or under a card): nothing goes on the Court deck.
8. *Every building* is every color's, Bunkers and Banners included (FAQ), Free and Imperial too.

**Size.** About 280 lines in the reference, the largest of the four.

## 6. The PRs

Serial, each on updated main. Each is end to end: the fate's `FateAct`, its cards, its asks on the
board or map (claimed in `surfaces.ts`), its tokens drawn, its reader pages and images. Checks are
in addition to the full test run, the typecheck, a mutation pass on copies, and the browser with
real clicks on saves the save script builds.

| # | PR | Checks |
| --- | --- | --- |
| H1 | **The Pirate** (section 3). The smallest, and it proves a fate gains a Flagship at Act II's setup. | The Hoard: a steal into it, a raid of it at 2 keys, an Outrage that spares it, a spend and an ambition count. The Fleet's dice and its limit, with and without Raider Exosuits. The objective at two, three and four players. Same-seed, as the engine changes. |
| H2 | **The Pathfinder** (section 2), with the private ask. | The three answers to a search, the payment test, the gains, the seventh search. The secret on screen for its chooser only. The objective's stop one short. |
| H3 | **The Hegemon** (section 4), with the Banner as a piece. | A Banner planted, harmed, repaired, taken as a trophy, scored at Warlord, destroyed by Blight at the Intermission. The adjacency, Call Spirits, Call Bodies. The setup's replenish and scrap. Same-seed. |
| H4 | **The Planet Breaker: Fragments** (section 5 to the Planet Hammer). Setup, Repair Hammer, Sycophants, the objective's first six. | The roll's six Fragments, the controlled pickup, the sixth's gain and warning, Sycophants once a turn. |
| H5 | **The Planet Breaker: Breaking Worlds.** Prepare, Break World, the rivals' battles, the Refugees in the Court. | A break with and without control kept, the Outrage for all, the buildings on the card, the Court's Guild cards scrapped, a Resettle, no slots on a Broken World. Same-seed if the engine changes. |
| H6 | **The sweep.** The development Flagship option goes, and its tests and saves start from fates. Act II reached without the development option. The preview note's new words, from the project owner. | A seeded game at two, three and four players through Act II's end with the four fates dealt. Docs/25's invariant over those games. |

## 7. Not known

- **The private ask on one screen.** No ask in the game is hidden from the table today. The
  Pathfinder's PR designs the cover (section 2, ruling 2).
- **The Banner's place in the engine** (section 4): a piece kind of its own, or a mode's piece
  the way the Flagship is. The Hegemon's PR decides, with same-seed as the guard.
- **Empathy for All and Break World** (section 5, ruling 4).
- **What Resolutions do at Act III.** Not needed while the game stops after Act II.

## 8. Not covered

- Act III of these four fates.
- The other new fates (Pacifist, Peacekeeper, Warden), the carried cards, and the kept fates'
  Act II entries, which come after these in the scope review's order.
- Campaign bots.
