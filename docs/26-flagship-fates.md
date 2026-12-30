# 26. The four Flagship fates

Status: **proposed 2026-12-16.** A design for the implementation sessions. The Pirate is built
(PR H1, section 3.1), the Pathfinder (PR H2, section 2.1) and the Hegemon (PR H3, section 4.1).
The Planet Breaker is built: its Fragments in PR H4 (section 5.1), its Breaking Worlds in PR H5
(section 5.2).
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
  | Pathfinder | a starport on the Slipstream Drive, a city on the Hull |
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
  *Corrected in section 3.1:* a game of two reaches Act II from the first of these PRs, and the
  note then read "Two players: Acts I and II. Three or four: Act I. No bots." It was reworded
  once the eight Act II fates were built (docs/28 section 4.1).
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

### 2.1 As built (PR H2)

Verified in the source of PR H2. The seven rulings above stand as written. No engine change.

- **The search is a record in the campaign state**, `portal`: the Pathfinder, the chooser, the
  secret planet, the Clues on the map oldest first, and whether the Portal is found
  (`pathfinder.ts`). The tokens are not figures: nothing moves them but a search, and nothing on
  the map counts them. The map draws each Clue at its planet with the figure art, and the
  Portal once it is found.
- **The two ability cards are not held cards.** Neither carries anything, so they are read in the
  fate reader (`FATE.pathfinder.abilities`, the second marked as held by the player to the
  Pathfinder's right) and are not lore or Guild cards. The chooser's board wears a "Clues to the
  Portal" pill until the Portal is found.
- **Uncovering Clues** is a mode Prelude action (`preludeExtras`), one option for each type that
  pays, drawn as a section of the Prelude screen. It returns to the Prelude, so a Slipstream move
  and a second search may follow in the same Prelude. The payment is a spend, from the slots
  first, as the Pirate's ruling 2 has it.
- **The secret.** The ask, `campaign/pathfinder-secret`, is picked on the map and is private
  (`PRIVATE_ASKS`). On one screen a cover, `SecretCover`, asks the table to pass the screen to
  the chooser first. Online, the planet is drawn beside the seat badge of its chooser alone
  (`PortalSecret`), until the Portal is found. As with a hand, it is in every client's copy of
  the state: the seat views are not a security boundary (`multiplayer/seat.ts`).
- **The Resolution's failed side** names the planet in its custom step, the secret being out
  once the act ends.

A reading made while building, a default: *a Check at 1 is placed and logged, and the marker
stays.* The card's "cannot complete" is read as a floor of 1 for a Check, not as a Check placed
without its token.

**The draw at three players.** Three fates built for Act II cover a table of three, so from H2 a
three-player game goes on into Act II and ends after it. The new-game screen's note is unchanged
("Two players: Acts I and II. Three or four: Act I. No bots."): the project owner chose not to
advertise Act II at three players until all the Act II fates are built, and the note is reworded
then. The Pirate's whole-game test plays 32 seeds, as the third fate changes the deals.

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

### 3.1 As built (PR H1)

Verified in the source of PR H1. The seven rulings above stand as written.

- **The Hoard is a pile, not a slot.** The plan's inference above (a slot on a card, as Ancient
  Holdings') did not hold. The Hoard is built as the Caretaker's Golem Hearth is: the lore card in
  the engine's `FATE_LORE` (`PIRATE_HOARD`), and a pile of its own in the resource tracker
  (`HOARD` in `pirate.ts`), outside `slotsOf`. Outrage, gains and the settling of slots never
  touch it, so it needs no exemption. Two existing hooks reach it: `alsoHolds` (ambitions and
  Keeper's cards) and `alsoRaidable` (2 keys, one token of each type on offer, as the Hearth's).
- **Two new engine hooks.** `alsoSpendable` adds a mode's tokens to what a player may spend; a
  spend takes from the slots first. `stealInto` lets a mode place a stolen resource. The engine
  asks it at a raid's take and at Silver-Tongues, and the campaign at a raid of the Free States.
- **The Fleet's dice** are a fourth answer to `raidDice`, `'limited'`, with a new hook,
  `raidCap`. The dice open, and the terms ride on the dice pool into the battle's context. The
  cap is read once the hits are dealt. A limited raid offers resources only, no Guild card and no
  Golem, and at the cap it ends with any keys left unspent; the log says so. Against Sworn
  Guardians it takes nothing.
- **Keeper's Trust** now also guards a resource a mode keeps outside the slots from a raid, as it
  guards the slots'. Before H1 no raidable token outside the slots was a resource.
- **The asks.** The Hoard's question is a dialog with its two answers, drawn by `AskModal`
  (`campaign/pirate-stash`). The gates of a short replenish are picked on the map
  (`campaign/pirate-gate`). Both are claimed in `surfaces.ts`. The Hoard's resources are drawn on
  its card's pill on the player's board, with a badge for the 2-key raid cost, and listed beside
  the card when it is opened. The dice picker says when raid dice are the Fleet's, on its terms.

Readings made while building, each a default:

1. *The steals that reach the Hoard* are a raid's resource, the Free States' included, and
   Silver-Tongues'. An Outlaw's steal from the Trust at the Council and the Interests' steals fill
   the slots, as their own rules place what they take. From rules version 63 a Cartel's reaches it
   too, as its card steals a resource and names no place for it.
2. *A spend takes from the slots before the Hoard.* The Prelude's discard with no effect is a
   spend, so it may take a Hoard resource when the slots hold none of the type.
3. *The Edicts' collection, the Summit's cheapest resource and a Cartel's discard at Tycoon* read
   the slots only, as the card names none of them.
4. *Raider Exosuits with the Fleet.* Where both would open raid dice, the dice are the Fleet's,
   on its terms. Ruling 4's "one card or the other" is not asked: a Pirate holding both cannot
   take the Exosuits' one unlimited die there. Holding both is rare, and asking would mean a
   second set of dice pools.
5. *A limited raid takes no Golem*, as a Golem is not a resource.

**The draw at two players.** Two fates built for Act II cover a table of two, so from H1 a
two-player game goes on into Act II, the Pirate and the Blight Speaker dealt, and ends after it
(docs/24 section 7, rule 4). Section 1 placed this at the fourth PR, which holds for four players
only. The Act I whole-game tests stop at the stop between the acts (`test/act-one.ts`), and a
whole-game test plays two-player games through Act II with the Pirate: 16 in H1, and 32 from H2,
whose third fate built changes the deals. The new-game screen's note reads "Two players: Acts I
and II. Three or four: Act I. No bots.", the project owner's choice of words. It stays when the
next fate built opens Act II to three players (section 2.1).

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

### 4.1 As built (PR H3)

Verified in the source of PR H3. Rulings 1 to 5 and 7 stand as written. Ruling 6 is changed, below.

- **The Banner is a mode piece**, as the Flagship is: `Banner` joins `MODE_PIECES` in the
  engine's `ids.ts`, the pieces no base rule places. The setup makes the 8 in the Hegemon's
  supply. This settles the Banner's place in the engine (section 7).
- **In battle** a Banner joins the defender's buildings through the existing `alsoHit` hook,
  which already said whether its side attacks or defends. The plan's note that the hook covers
  only pieces off the map did not hold. A Banner takes building hits, and ship hits only by their
  overflow, as a building does; it takes none of its own side's self-hits. A lone Banner makes
  the Hegemon a battle target there. A destroyed Banner goes to the destroyer's Trophies with no
  change, so it counts toward Warlord as a Trophy, and Warlord's scoring returns it with the other
  Trophies. Raid dice need a city or a starport, so a Banner opens none. A Repair offers a damaged
  Banner with no change.
- **Two new engine hooks.** `ambitionBonus` pays a faction Power as an ambition is scored, beside
  the places, whether or not the faction placed, and logs it: Banners of Hegemony at Warlord, 2
  for each Banner in the Trophies. `alsoAdjacent` names systems a player's pieces may move to as
  if adjacent, and `moveDestinations` reads the lanes and the hook together. The fleet's opening
  move, Sprinter Drives' further move, the Flagship's move alone and the Slipstream Drive use it,
  as does the check that opens Tactical's "Move, then must Battle". Catapult legs, Imperial
  Officers' moves and Force Beams' Guide do not.
- **Presence.** A Banner is the Hegemon's piece, so the Hegemon is present where one stands
  (ruling 3), and may Build a city or a starport there as any player present may.
- **Planting Banners** is a mode Prelude action (`preludeExtras`), drawn as a section of the
  Prelude screen. It returns to the Prelude, so a Slipstream move and a second planting may
  follow. The Flagship must stand at a planet, not a gate.
- **Song of the Banner** is lore in the engine's `FATE_LORE`, with two card actions in
  `FATE_ALTS`, offered with Tax and with Build as Spore Ships' Spawn is. Each asks for a planet
  with a Banner, picked on the map, with Cancel on the hint bar, and is marked once a turn in
  `usedThisTurn`. Call Spirits is offered only for a planet whose resource the supply holds,
  gains up to 2, and settles the slots after. Call Bodies places up to 2 fresh ships from the
  supply, and is not offered with none.
- **The setup.** The replenish counts the Loyal ships on the map, damaged ones too, and not the
  Flagship. The scrap is its own ask, `campaign/hegemon-scrap`, shaped and drawn as the Blight
  Speaker's: a ring on each stack on the map, and the supply's ship on the hint bar. It may take a
  ship the replenish placed.
- **The objective** counts at each chapter's end, after the ambitions are scored: the Banners on
  the map, and the same again if the Hegemon is in `ambitionWins`, the chapter's first places
  alone.
- **The Resolution card** names Act III's cards on both sides, so it is recorded and not applied.

**Changed: ruling 6.** A Flagship saves a Banner from Blight at the Intermission, alone or not.
The Intermission already reads a Flagship as a ship where it destroys buildings in systems with
Blight and no ships (rulebook p22, docs/25), and the law destroys a Banner as it does a building,
so one test covers both. The reference reads it the other way. Damaged Banners are destroyed at
the Intermission, as damaged buildings are, as in the reference.

**The draw at four players.** Four fates built for Act II cover every table, so from H3 every
game goes on into Act II without the development option, and Act I's end ends none. The tests
that read the game's end there read the stop between the acts. `next-act.test.ts` withdraws the
Hegemon's entry for its two tests of a table with too few fates built. A table of four is dealt
the four built fates, one each, and has no choice to make. So the Choose Fate and Intermission
tests, and the `act-end` and `act-choose-fate` saves, use the development option, which deals the
whole set, until every "B" fate is built. The save script's walks for the Act I fates' positions,
and its Flagship battles under the development Flagship, stop at the stop between the acts: in
Act II the Act I fates are no longer held, and a fate may gain red a second Flagship. The
Pathfinder's whole-game test plays at four players too, and its seeker hides the Portal at the
Flagship's planet one time in two, as the new deals left no game that found it. The new-game
screen's note is unchanged, by the project owner's choice (section 2.1).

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
   also says, is left to the Planet Breaker's PR to find. (Not yet: an Act III card, section 5.2.)
5. *A rival's battle* is offered to each rival with a ship or Flagship there, or Imperial ships
   as a regent, in turn order after the Planet Breaker. It is a battle of their own, in the
   Planet Breaker's turn, with no action spent. (Narrowed by the Presence Law, section 5.2.)
6. *Sycophants once a turn* is once whatever the number of Outrages (FAQ).
7. *Refugees out of the Court already* (held, or under a card): nothing goes on the Court deck.
8. *Every building* is every color's, Bunkers and Banners included (FAQ), Free and Imperial too.

**Size.** About 280 lines in the reference, the largest of the four.

### 5.1 As built (PR H4)

Verified in the source of PR H4. Rulings 1 and 6 stand as written; the others are PR H5's.

- **Built for Act II from this PR**, as section 1 counts: the Planet Breaker is dealt, and its
  Planet Hammer is gained with the sixth Fragment, but Prepare, Break World, Breaking Worlds and
  the Refugees wait for PR H5. Its objective reads 12, and only Fragments move it until then.
- **The setup** rolls the event die's symbol alone, uniform over the three, and places a Fragment
  on each planet of it: six, one in each cluster. The Fragments are markers in the campaign's
  state (`hammer`), drawn on the map with the `hammer` art on their planet's disc, above the
  building row. They were first drawn at the edge of the system's ring of pieces, which on the
  Arrow planets lay beside a neighbor's fleet. The Planet Breaker gains Sycophants;
  Hammer Fragments, the Planet Hammer and the Refugees are not Court cards, so nothing in the
  state holds them until the Planet Hammer is gained.
- **Repair Hammer** is a fate's own card action in the engine's `FATE_ALTS`, offered with Repair
  while a Fragment stands in a system the Planet Breaker controls (ruling 1), so a Repair is on
  offer with nothing damaged. It asks for the Fragment on the map, with Cancel on the hint bar,
  and places 1 fresh ship from the supply if there is one. The objective advances 1 for each.
- **The sixth Fragment** gives the Planet Hammer as lore, and the warning and the card turned
  over to Breaking Worlds are lines in the log. The fate reader shows both sides of the card, and
  the Planet Hammer as a card gained in play (`FateInfo.gained`).
- **Sycophants** is a protected Weapon Guild card in the engine's `FATE_GUILD`, kept on Outrage by
  a flag of its own, `keptOnOutrage`, and not `loyal`: a Loyal card would also give its holder
  the Weapon Prelude grants. A new engine hook, `outrageProvoked`, tells the campaign of each
  Outrage once its tokens and cards are gone. The campaign notes an offer for the holder and asks
  it through `interrupt` once the step that provoked it is done: a planet of any type provoked
  since, picked on the map, or Decline. The ships placed mark the turn (ruling 6); a decline
  does not, so a later Outrage that turn offers again. It places what the supply holds, up to 2,
  and with none it is not offered. In a battle the Outrage comes from the dice's hits or the
  raid, so the dice are rolled when it is offered, and ships placed in the battle's system add
  none (FAQ). The map's hint names the types provoked.
- **Sycophants' Prelude** is the base game's ship placers' (Prison Wardens and the rest): the
  card is discarded, and 3 ships go to a system the holder controls, picked on the map.
- **The draw with five built.** A table of four is dealt from five: one card each, and the fifth
  as a second card to the first who failed, who chooses. `next-act.test.ts` withdraws the
  Hegemon's and the Planet Breaker's entries for its tests of a table with too few built. A
  table may leave a built fate undealt, so the Pathfinder's whole-game test counts the games that
  dealt it.
- **The Resolution card** names Act III's cards and pieces on both sides, so it is recorded and
  not applied.
- **The engine** changes in four places: the `keptOnOutrage` flag, the `outrageProvoked` hook,
  Sycophants among the Prelude's ship placers, and Repair Hammer in `FATE_ALTS`. A fate's own card
  action is named on the action tray by the fate table (`abilityName`), as it is no Court card.

### 5.2 As built (PR H5)

Verified in the source of PR H5. Rulings 2, 3, 4, 7 and 8 stand as written; ruling 5 is narrowed
by the Presence Law, below.

- **Rules version 6.** Under version 5 the Planet Hammer was gained and did nothing, so a Planet
  Breaker holding it lost a Construction pip with nothing to build, and an Aggression pip with
  nothing to battle. Prepare and Break World open an action there: a question a version 5
  journal has no answer to, so the game stopped replaying. The Planet Hammer works only in a game
  begun under version 6 (`BREAKING_WORLDS_FROM`). In an older game it stays inert: with no
  Prepare nothing breaks, no Refugees come and no slot closes. Checked by replaying 99 saves made
  before it, twelve games played by hand among them, on main and on this branch: the same final
  state and the same question in each, and seven older ones failing alike on both. The same
  holds for a version 5 game in which the Planet Breaker holds the Planet Hammer; the same
  journal recorded under version 6 asks for Prepare.
- **Prepare** is a fate card action of the Planet Hammer (lore) in the engine's `FATE_ALTS`,
  offered with Build. The planet is picked on the map, with Cancel on the hint bar: one the
  Planet Breaker controls, not the token's own planet and not a Broken World. It moves the one
  Hammer token (ruling 2), and marks the turn, so Break World waits for a later one.
- **Break World**, offered with Battle, needs the token on the map, no Prepare this turn, and
  every building on the planet one the Planet Breaker may harm (`mayHarm`, ruling 4). Beside
  Imperial ships, the Imperial Truce closes it on a rival regent's building.
- **The rivals' battles** (ruling 5). Each rival the base rules let battle the Planet Breaker
  there (`mayBattle`, exported from the engine for this) is asked in turn order after them, on
  the battle window: battle them, or Decline. A regent with a ship there chooses with or without
  the Imperial ships, as on a Battle. Narrowed from ruling 5: a regent with only Imperial ships
  there commands none of them (the Presence Law) and is not asked; and a system with fresh
  Imperial ships is the Empire's, so an outlaw Planet Breaker breaks nothing there. The battle is
  the rival's own, with no action spent, and the next rival is asked after it.
- **The break.** With control lost after the battles, nothing breaks and the token stays (ruling
  3). Otherwise the token turns to a Broken World and the card's steps follow, in the errata's
  order. Every player Provokes Outrage of the planet's type, from the Planet Breaker in turn
  order. Every building there, every color's, Free cities and Banners too (ruling 8), goes onto
  the card (`ON_BREAKING_WORLDS`), with no Trophy and no Ransack; a Flagship board's buildings
  are not on the planet. The Refugees card of the type goes on top of the Court deck if it is
  under the card, and stays where it is if held, discarded or in the Court (ruling 7). The
  Court's Guild cards of the type are scrapped with their agents returned; a card attached to
  another goes alone. Each emptied slot is refilled at once, so the Refugees card may come
  straight into the Court. The objective advances 6.
- **A Broken World** has no building slots: the engine's `freeSlots` reads a new hook,
  `slotsClosed`. A planet broken stays broken, and the token is used again (ruling 2).
- **The Refugees** are five Guild cards in the engine's `FATE_GUILD`, 2 keys each and not
  protected, so a raid may take one and an Outrage of its type takes it. Resettle is a fate card
  action of each, offered with Build at a planet of its type the holder controls, with a slot
  open. It builds a Free city there, clears the holder's Outrage of the type, gains the resource
  up to their empty slots, and tucks the card back under Breaking Worlds
  (`UNDER_BREAKING_WORLDS`); the next break of its type puts it on the Court deck again. The
  Planet Breaker holding the Planet Hammer scraps a Refugees card it gains, by any route, once
  the step that gave it is done.
- **Empathy for All** (ruling 4's open question) is an Act III card, so Break World does not
  touch it yet.
- **On screen.** Prepare and Resettle pick their planet on the map, the hint naming Resettle's
  type. The rivals' question is the battle window's target list, with the Breaking Worlds prompt
  and Decline in place of Cancel. The Hammer token and the Broken Worlds are drawn on their
  planets above the building row, as the Fragments are since #154. The fate reader shows the five
  Refugees cards with when each comes into the Court (`FateInfo.toCourt`), and the deploy keeps
  their art. The pieces on Breaking Worlds are on the Planet Hammer's pill on its holder's board, a
  count for each kind of each color, and by the ability's name in the reader (`brokenTokens`).
- **The saves.** Five from one seeded game of three, recorded under version 6: Prepare on offer,
  Break World on offer, a rival asked, a Broken World, and a Resettle on offer
  (`saves/campaigns/README.md`).
- **The engine** changes in four places: Prepare, Break World and the five Resettles in
  `FATE_ALTS`; the Refugees in `FATE_GUILD`; the `slotsClosed` hook; and `mayBattle` exported.
  Same-seed against main: the 2,850 base and Leaders & Lore games at every level, none changed.

## 6. The PRs

Serial, each on updated main. Each is end to end: the fate's `FateAct`, its cards, its asks on the
board or map (claimed in `surfaces.ts`), its tokens drawn, its reader pages and images. Checks are
in addition to the full test run, the typecheck, a mutation pass on copies, and the browser with
real clicks on saves the save script builds.

**From H5 on, games in play must keep replaying** ([11](11-persistence.md) section 7, added after
H4). Most changes only add: a new choice in a question already asked, a new card, a new screen.
Old games replay as before and gain the new feature, and need no new rules version. A change
takes the next version only when it alters what a recorded game replays into: a fate built for
an act (it grows the deal's pool), a new question where none was asked, or a random draw from
something different. If H5 only adds Prepare and Break World as choices in the Planet Breaker's
existing questions, it needs none. It did not, and took version 6 (section 5.2). Each PR checks
by replaying saves made before it on the new engine, beside the rebuilt ones.

| # | PR | Checks |
| --- | --- | --- |
| H1 | **The Pirate** (section 3). The smallest, and it proves a fate gains a Flagship at Act II's setup. | The Hoard: a steal into it, a raid of it at 2 keys, an Outrage that spares it, a spend and an ambition count. The Fleet's dice and its limit, with and without Raider Exosuits. The objective at two, three and four players. Same-seed, as the engine changes. |
| H2 | **The Pathfinder** (section 2), with the private ask. | The three answers to a search, the payment test, the gains, the seventh search. The secret on screen for its chooser only. The objective's stop one short. |
| H3 | **The Hegemon** (section 4), with the Banner as a piece. | A Banner planted, harmed, repaired, taken as a trophy, scored at Warlord, destroyed by Blight at the Intermission. The adjacency, Call Spirits, Call Bodies. The setup's replenish and scrap. Same-seed. |
| H4 | **The Planet Breaker: Fragments** (section 5 to the Planet Hammer). Setup, Repair Hammer, Sycophants, the objective's first six. | The roll's six Fragments, the controlled pickup, the sixth's gain and warning, Sycophants once a turn. |
| H5 | **The Planet Breaker: Breaking Worlds.** Prepare, Break World, the rivals' battles, the Refugees in the Court. | A break with and without control kept, the Outrage for all, the buildings on the card, the Court's Guild cards scrapped, a Resettle, no slots on a Broken World. Same-seed if the engine changes. |
| H6 | **The sweep.** The development Flagship option goes, and its tests and saves start from fates. Act II reached without the development option. The preview note's new words, from the project owner. | A seeded game at two, three and four players through Act II's end with the four fates dealt. Docs/25's invariant over those games. |

### 6.1 As built (PR H6)

Verified in the source of PR H6.

- **The development Flagship option is gone:** `CampaignSetup.dev.flagships`, the campaign
  state's `devFlagships`, the `campaign/dev-flagships` action and `DEV_START`. Act I's setup
  hands over to the first chapter directly again, without `campaign/setup-complete`, which only
  the option needed. No game a player began could set it, as the new-game screen offered it in
  development builds alone, until G5. A save made with it no longer replays: its Flagship
  question is never asked.
- **The tests start from fates.** The twelve whole games in `flagship.test.ts` play on through
  Act II's end, at two, three and four players, with the lore dealt at Act II's first chapter.
  Each player takes a fate that grants a Flagship when dealt one, so every player had a Flagship
  in all four games of two, in two of the four games of three, and in two of the four games of
  four, which hold all four fates. The watch (docs/25's invariant) checks every step, and each
  player's Flagship is checked to have come with their fate. The games do not replay their
  journals: the lore is dealt into the state, which a journal does not record. The option's own
  tests are gone, and the check that Act I's setup gives no Flagship stays.
- **The saves start from fates.** The eight `flagship-` saves are from games of four that reach
  Act II with no option, red taking the Pathfinder, whose starting pieces were the option's. The
  six of G1 to G3 are found by a search (`flagship` in the save script) and not by labels played
  in one known game: each where the replay test's own conditions for it hold, all six from one
  game. Rivals now hold Flagships of their own, so the test of `flagship-board.json` checks that
  each Flagship came with its fate, where it checked that red's was the only one.
  `rules-version.test.ts` reads `advocate-prelude.json` for a game in Act I under the unrecorded
  rules, as `flagship-move.json` is now in Act II.
- **The save script after #157.** The Back that #157 offers on an action's first question sent
  the script's walker round Build, Back, Build without end. `summiteer` now counts Back as a way
  out, as it does Skip and Cancel. That changes every walk, so every save was rebuilt. Breaking
  Worlds' five saves no longer came from one game in 1,500, and are now each from the first game
  that reaches it. A game's first break is played on by freshly seeded walkers until a rival
  resettles (`resettled`), as few games go on from a break to a Resettle.
- **No engine file changed**, so same-seed was not run.
- **Not done: the preview note** on the new-game screen keeps its words, by the project owner's
  choice (section 2.1), until every Act II fate is built.

## 7. Not known

- **The private ask on one screen.** No ask in the game is hidden from the table today. The
  Pathfinder's PR designs the cover (section 2, ruling 2).
- **The Banner's place in the engine** (section 4): a piece kind of its own, or a mode's piece
  the way the Flagship is. The Hegemon's PR decides, with same-seed as the guard. Settled in H3:
  a mode's piece (section 4.1).
- **Empathy for All and Break World** (section 5, ruling 4). Settled in H5: Empathy for All is
  an Act III card, so not yet (section 5.2).
- **What Resolutions do at Act III.** Not needed while the game stops after Act II.

## 8. Not covered

- Act III of these four fates.
- The other new fates (Pacifist, Peacekeeper, Warden), the carried cards, and the kept fates'
  Act II entries, which come after these in the scope review's order. The carried cards are
  [27](27-act-one-resolutions.md), and the three fates [28](28-pacifist-peacekeeper-warden.md).
- Campaign bots. Built since: [31](31-campaign-bots.md).
