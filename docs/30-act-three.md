# 30. Act III: the frame, the eight "C" fates, and the end of the campaign

Status: **proposed 2026-12-23**. PRs T1 to T3, C2 to C8 and L1 to L16 are built, on their defaults
(4.12), so all 24 fates play Act III.
The decisions of section 1 and the rulings of section 9 are open for the project owner, and each has
a default, so no work waits on them. A design for the implementation sessions. It follows
[24](24-act-two-frame.md) (the act frame and the draw), [26](26-flagship-fates.md) and
[28](28-pacifist-peacekeeper-warden.md) (the fates drawn for Act II),
[27](27-act-one-resolutions.md) (applying a Resolution card) and [29](29-kept-fates.md) (a kept
fate's next act), whose decisions stand.

How to read it: **Verified** means read in the source at main `7531833` on 2026-12-23.
**Inference** means my conclusion, to be confirmed by the session that builds it. A page number is
the campaign rulebook's ("p9"). The cards are paraphrased from the card notes in
`docs/act2-digests/digest-f01-act3.md` to `digest-f24-act3.md` (kept out of commits), which were
made from the card images with the publisher's errata and FAQ. Where the repository's image is
the older printing, the errata is the rule ([24](24-act-two-frame.md) decision 6).

**The reference.** The reference implementation's live build (0.8.161) plays the whole of Act III:
the frame, all eight "C" fates, and Act III of all sixteen "A" and "B" fates with every card their
Act II Resolution cards bring in. It was read from its compiled script on 2026-12-23, and the
notes are beside the card notes: `hrf-live-act3-frame.md`, `hrf-live-act3-c-fates.md` and
`hrf-live-act3-ab-fates.md`. Nothing was run. It is a second reading and no authority. Where it
and a card differ, the card, the errata and the FAQ decide, and section 9.1 lists every default
that differs from it on purpose. Three limits on what it can confirm:

- It needs three or more players, so no two-player line of any card is exercised in it.
- Some shared code was found and not read through: how its moves treat the map's center and a
  broken gate, the six places Judge's Chosen acts, who may force consent in a Summit, and
  whether a tie for first leaves a winner on its record.
- No way for a Rival to look at one of the Pirate's Rumors was found in it.

**What this covers.** Act III for all 24 fates, in four parts:

- the frame: how Act III opens, its chapter's end, grand ambitions, final objectives, the
  campaign's end, and a Flagship's Resettle (section 4);
- the sixteen Act II Resolution cards, which are written and not yet applied (section 5);
- the eight "C" fates: the Overlord (F17), Survivalist (F18), Redeemer (F19), Guardian (F20),
  Naturalist (F21), Gate Wraith (F22), Conspirator (F23) and Judge (F24) (section 6);
- Act III of the eight "B" fates (section 7) and the eight "A" fates (section 8).

**What a session needs.** A session builds one PR of section 10. It reads sections 1 to 5, its
fate's own section, and the rows of sections 4.9 and 9 that name the fate. Then it reads the
fate's cards in `assets/images/fNN/`, its card notes, and its part of the reference notes, which
give line numbers in the compiled script. The per-fate sections are short on purpose: they give
the readings a card leaves open, and the card itself is the text to build from.

## 1. Decisions

Standing, taken by the project owner, and binding here:

| From | Decision |
| --- | --- |
| [24](24-act-two-frame.md) decision 4 | The draw deals only fates whose act is built, and a player may keep a fate only if its next act is built. |
| [24](24-act-two-frame.md) decision 6 | Where the repo's card image is the older printing, the publisher's errata is the rule. |
| [24](24-act-two-frame.md) decision 7 | A development-only option deals unbuilt fates, which are inert. |
| 2026-12-17 | A game keeps the rules it began under. Every older journal replays unchanged. |
| The readiness review, item 7 | Power may go below 0, as in the rulebook's own example (p28). |
| Standing practice | A new question is asked on the map or the board, not in the action pane. |

Decision 3 of [24](24-act-two-frame.md), that the game stops after Act II with the "C" fates chosen
by name, is what this work ends.

New, for the project owner. Each has a default, so work is not held.

| # | Question | Default |
| --- | --- | --- |
| 1 | When does Act III open to players? | As Act II did: to each table as soon as enough last-act fates are built for it, each PR under its own rules version, with nothing advertised. The alternative keeps Act III shut until a named milestone (section 4.1). |
| 2 | In what order is it built? | The frame, then the eight "C" fates, then the sixteen "A" and "B" fates, each with its Act II Resolution card (section 10). |
| 3 | What of a game begun before Act III's rules version? | It ends after Act II, as it does today. Nothing upgrades a game at an act's boundary. |
| 4 | The last tie-break. | The rulebook's: an "A" fate over a "B" over a "C", then turn order. The reference uses turn order alone (section 4.8). |
| 5 | Two fates keep a secret from the table through a whole act: the Pirate and the Conspirator. | Built on the Pathfinder's private question and cover, and placed last in their groups, so that what an online game hides from each seat can be settled before them (section 4.9). |
| 6 | The words on the new-game screen. | No change until the last PR. The wording is the project owner's. Settled with PR L16: all three acts, for two to four players, with no bots. |
| 7 | The screen at the campaign's end. | The winner, how they won, and each player's fates and Power across the three acts (section 4.10). |

## 2. What Act III is

From the campaign rulebook, paraphrased.

- **Who plays what (p28-29).** At the Intermission after Act II a player who completed their
  objective draws one "C" Fate card and may keep their fate instead. A player who failed returns
  their fate and draws two. So an "A" or "B" fate reaches Act III only by completing every objective
  before it, and its Act III cards always follow the completed side of its Act II Resolution card. A
  fate that failed still changes that game's Act III through the failed side, with nobody playing
  it. A player who switches keeps everything of the old fate that is in play, a Flagship included,
  returns their Favors, and scraps the rest of the old Fate Set.
- **Setup (p7).** As Act II's, on the same table, Power included. Step A flips the two lowest
  ambition markers. Steps B to F are the Court, the Blight on empty gates, the event die's Blight,
  the two-player ambition boxes and each fate's setup card in turn order. In step G **only "C" fate
  players place an objective marker.** Step H starts chapter 1.
- **Four chapters (p8).** Acts I and II have three. No Power threshold ends an act, and no
  Intermission follows Act III.
- **Grand ambitions (p9).** In Act III an "A" or "B" fate has two, marked with gold crosshairs on
  its objective card, and no objective marker. They are always active and never declared. They are
  scored at each chapter's end at the same time as the declared ambitions. With one fulfilled the
  player gains the lower Power printed under that chapter, and with both the higher. Rivals gain
  nothing from them.

  | Chapter | One fulfilled | Both |
  | --- | --- | --- |
  | 1 | 2 | 4 |
  | 2 | 3 | 8 |
  | 3 | 4 | 14 |
  | 4 | 5 | 20 |

- **The final objective (p9).** A "C" fate has an objective marker, as in the earlier acts. At the
  end of a chapter, after the ambitions are scored, a "C" player whose marker is at 0 and who has
  at least 1 Power wins the game at once, whatever anyone's Power. If several do, the one with the
  most Power wins. Failing a final objective costs nothing.
- **The winner (p8).** Otherwise the game ends after chapter 4, and the player with the most Power
  wins. Power is one running total, halved at each Intermission. A tie goes to an "A" fate over a
  "B" fate over a "C" fate, then to the earlier in turn order.
- **Resettling a Flagship (p25).** Every "C" setup card opens with it, for a player who still has
  a Flagship, and it is optional. (1) The Flagship board is cleared and returned, its cities and
  starports going back to the player's supply, and the Flagship piece is replaced by a Loyal ship.
  (2) The player places 1 city and 1 starport in empty building slots on the map, or in place of
  Free buildings if no slot is empty. (3) With fewer than 8 Loyal ships on the map, they place
  ships in systems with Loyal pieces until they have 8.

## 3. What exists

All verified.

- **The sets and the chapters are data already.** `FATE_SETS`, `SET_OF_ACT` and `CHAPTERS_IN_ACT`
  (`state.ts`) hold the eight "C" fates and Act III's four chapters. `FATE` (`fates.ts`) has all 24
  fates with a name and a set number, and `actDrawnFor` gives the act a fate is drawn for, which is
  the letter the last tie-break reads.
- **One constant shuts Act III.** `LAST_ACT_PLAYED` is 2, and `nextActPlayable` (`next-act.ts`)
  answers false for an act past it. `performActOver` then ends the game: `gameOver` names the
  leader by the Power the act ended on (`actPower`) and says that the preview stops there.
- **The "C" fates are drawn today.** `dealNextFates` (`choose-fate.ts`) runs at Act II's
  Intermission as at Act I's. No "C" fate is built, so the pool is the whole set, each player picks
  one by name, and the game ends.
- **The turnover does not care which act it opens.** `performActSetup`, `performActBlight`,
  `performActAmbitions`, `performFateSetUp` and `performActArrange` (`next-act.ts`) are steps A to
  H for "the next act", and `nextAct` refuses only an act past the third. `chapterMarkers` already
  gives Act III its markers: 5/3, 4/2 and 6/3 in chapter 1, and 4/2, 6/3 and 9/4 after it.
- **The chapter's end is the campaign's.** `module.ts` answers `ambition/score` with
  `advanceBeforeScoring` and then the scoring (`scoreCommonwealth`, which falls to the base rule),
  and answers `ambition/check-win` with `performCheckAct`: `advanceForWins`,
  `advanceForChapterEnd`, then the next chapter or, after the act's last, `beginIntermission`. In
  Act III that branch would run an Intermission the rules do not have.
- **A fate's act is a record.** `FateAct` (`fate-acts.ts`) has `setUp`, `onWin`, `beforeScoring`,
  `onChapterEnd` and `resolve`, the last one required. `FATE_ACTS` holds Acts I and II for the "A"
  fates, Act II for the "B" fates and nothing for the "C" fates. `BUILT_FROM` gives the rules
  version each entry was built in, the last being the Founder's Act II at 30, and `isBuilt` reads
  it. A fate that is not built for the act is inert (`fateActOf`).
- **An objective marker stops at 0.** `advance` (`fates.ts`) moves a marker toward 0, never past
  it and never back.
- **All sixteen Act II Resolution cards are written, and none is applied.** Each Act II record's
  `resolve` returns its card's effects (`effects.ts`), and `resolveFate` (`resolution.ts`) takes
  the Power and logs the steps. `RESOLVED_FROM` has Act I entries only, so each card is logged as
  not applied yet. Some of their effects are `custom` with no `apply`, which `applyEffects`
  refuses.
- **The base scoring leaves a thin record.** The engine's `performScore` (`rules/ambitions.ts`)
  scores every declared ambition and returns the Trophies and Captives of a scored one in the same
  action. It records each outright first place with its Power (`ambitionWins`). It records no tie
  and no second place.
- **A mode can bend declaring and scoring.** The engine asks its hooks `mayDeclare`,
  `declaresAny`, `markerPlaced`, `afterDeclare`, `scoresPower`, `ambitionBonus` and `scoresAsOne`.
  The ambitions themselves are a closed list of five names (`AMBITIONS`, the engine's `state.ts`).
- **The Edicts resolve in number order** from one list (`edict-order.ts`), which holds 00, 02, 03,
  20, 25, 45, 55 and 90 today.
- **Some rules are keyed to an act.** The objective steps that [29](29-kept-fates.md) section 1.1
  stopped test for Act I, the Act II objectives test for Act II, and `overseersSearch`
  (`fate-acts.ts`) is keyed to Act II.
- **Some of Act III's cards are designs the game already plays.** Sycophants is the Planet
  Breaker's (`planet-breaker.ts`). The engine's `court.ts` has the base Court's Farseers, Relic
  Fence, Galactic Bards, Mass Uprising, Secret Order, Prison Wardens, Call to Action,
  Silver-Tongues, Skirmishers, Sworn Guardians and the four Unions, and a fate set's copy of one
  can be a printing ([27](27-act-one-resolutions.md) section 2.3). Imperial Defectors, Lesser
  Regents, Psionic Liaisons, Arsenal Keepers, the Pirate Fleet and Blight Looms are campaign cards
  built for the earlier acts.
- **"Resettle" is taken.** It is the action of the Planet Breaker's Refugees cards (`resettleAsk`,
  `takesResettle`, `planet-breaker.ts`). The Flagship's step needs a name of its own in the code.
- **The art is in the repository.** Every card of all 24 sets (`assets/images/fNN/`), the two new
  ambition tiles (`ambition-edenguard.webp`, `ambition-blightkin.webp`), the four grand ambition
  strips (`grand-ambitions-1.webp` to `-4.webp`, one a chapter), the Twisted Passage and the 18
  broken-gate overlays (`map-twisted-passage.webp`, `map-broken-gate-*.webp`), and the tokens:
  Bunkers, Pilgrims, the Portal, the four Rumor faces, the Ceasefire's two sides, the six Court
  tokens and the Conspiracy faces. No loose Passage token was found; the overlays stand in for it.
- **The screens stop at Act II.** `GameOverScreen.tsx` shows an act's end, the Intermission and
  the leader's Power. The fate choice lists Act III's fates by name, with no reader
  (`AskModal.tsx`).

## 4. The frame

Act III needs five things the earlier acts did not: a way in, a chapter's end with more steps, the
grand ambitions, the final objective, and an end to the campaign. The turnover, the draw, the
record per fate and the effects of [24](24-act-two-frame.md) carry all of it.

### 4.1 Opening Act III

1. **A rules version opens it.** `ACT_THREE_FROM` is the version of the frame's first PR.
   `nextActPlayable` answers false for Act III in a game begun before it, whatever its options, and
   `LAST_ACT_PLAYED` goes. The fates' own gates would shut out every older game by themselves,
   except one begun with the development option, so this one line keeps every older journal ending
   where it ended (decision 3).
2. **From then on the draw decides, with no new code** ([24](24-act-two-frame.md) section 7).

   | Built under the game's rules | What the table gets |
   | --- | --- |
   | Fewer "C" fates than players | The whole set dealt by name, and the game ends after Act II, as today. |
   | As many "C" fates as players, or more | Act III. A player who failed draws two while cards last. A player who completed keeps their fate if its Act III is built, and otherwise takes their one card ([24](24-act-two-frame.md) section 7.2). |
   | All eight "C" fates and all sixteen others | The printed rule. |

3. **Each PR takes the next rules version**, as in [27](27-act-one-resolutions.md) and
   [29](29-kept-fates.md): a fate's Act III in `BUILT_FROM[fate][3]`, and its Act II Resolution
   card in `RESOLVED_FROM[fate][2]`. A game plays the Act III it began under.
4. **What decision 1 costs.** A campaign begun between two PRs plays a narrower Act III to its
   end: perhaps "C" fates alone, with the Resolution cards of the fates not yet built logged as not
   applied. Act II was opened this way. **The alternative** builds every fate behind
   `ACT_THREE_FROM` and sets that constant only when a milestone lands, with the tests and the save
   script opening Act III through the development option. Then no table plays a partial Act III,
   and none plays any until the milestone. The fates would need no version of their own.
5. **The development option works as before.** Unbuilt fates are dealt and are inert: no setup, no
   grand ambitions, no final objective. An inert fate can still win on Power. With the option, a
   game on the frame alone plays Act III's four chapters to the campaign's end.

### 4.2 The record per fate

`FateAct` grows by what Act III asks and nothing else. The names are the building session's.

```ts
export interface FateAct {
  // setUp, onWin, beforeScoring and onChapterEnd, as today.

  /** Act III, an "A" or "B" fate: its two grand ambitions, in its card's order (p9). */
  readonly grandAmbitions?: readonly [GrandAmbition, GrandAmbition]
  /** The question of a fate whose grand ambitions are fulfilled by choice. `fulfilled` reads the answer. */
  readonly chooseGrandAmbitions?: (state: GameState, faction: FactionId, then: Action) => RuleResult | undefined
  /** Act III, a "C" fate: what the chapter's scoring is worth to its objective. */
  readonly atScoring?: (table: GameState, faction: FactionId, places: Places) => Advance | undefined
  /** A step of this fate's as scoring begins, which may ask. */
  readonly asScoringBegins?: (state: GameState, faction: FactionId, then: Action) => RuleResult | undefined
  /** A step of this fate's once everything is scored, before the game looks for a winner. */
  readonly afterScoring?: (state: GameState, faction: FactionId, then: Action) => RuleResult | undefined
  /** What this fate does as Act III ends, before the winner is found. */
  readonly atActEnd?: (state: GameState, faction: FactionId, then: Action) => RuleResult | undefined
  /** The Resolution card. Act III has none, so it becomes optional. */
  readonly resolve?: (state: GameState, faction: FactionId, completed: boolean) => readonly Effect[]
}

export interface GrandAmbition {
  readonly title: string
  /** Whether it is fulfilled, and why, on the table as the chapter's scoring began. */
  readonly fulfilled: (table: GameState, faction: FactionId, places: Places) => { met: boolean; why: string }
}
```

- An "A" or "B" fate's Act III entry is `setUp` and `grandAmbitions`, and for a few a step.
- A "C" fate's entry is `setUp`, which places the marker, and `atScoring`. Its win is the frame's
  (section 4.7). The three objective hooks of the earlier acts each see one side of the scoring.
  Several final objectives need both: what the table held as scoring began, and who then won.
- `Places` is each scored ambition's first place, the players tied for it, and its second place.
  The engine records outright wins only. **Inference:** `performScore` records the places beside
  `ambitionWins`, which no base rule reads, so the campaign does not rank twice.
- A fate's cards act as they do today, through the hooks `laws.ts` composes and the steps
  `module.ts` routes ([24](24-act-two-frame.md) section 3.3).

### 4.3 The act's setup

Steps A to H are built. Act III changes six things in them.

1. **Resettle comes first in step F**, for a player with a Flagship whose new fate is a "C" fate
   (section 4.4). The frame asks it before the fate's own `setUp`, so no fate repeats it. The
   reference does the same.
2. **Step G.** A "C" fate's `setUp` places the marker. An "A" or "B" fate's sets none: its entry in
   `objectives` stays undefined, so `advance` does nothing for it, and every screen that shows a
   marker shows the grand ambitions instead (section 4.10).
3. **Cards a setup puts on top of the Court deck** (Relic Fence, Passage Storms, Seek the Portal)
   go there after step B has dealt the Court, so they begin in the deck. With two such setups, the
   later in turn order ends on top (inference from p7: setup choices are made in turn order).
4. **The two-player steps** on three setup cards return resources from ambition boxes. They follow
   step E, which put them there.
5. **Outrage is not cleared between acts or by a change of fate** (the FAQ under Partisan Seizing).
   A setup step that tests for Outrage reads what the player has.
6. **Act II's cards stay in force** where no card scraps them: a kept fate's, and a switched
   fate's that are in play (p29). So each rule keyed to Act II is read again in the frame's first
   PR. An objective's step stops with its marker. A card's rule goes on, and must not test the act.
   `overseersSearch` is the one known case to settle.

The Golems law wakes every Golem at an act's setup already ([29](29-kept-fates.md) section 1.7).

### 4.4 Resettling a Flagship

The rule is in section 2. In the code it is "the Flagship's Resettle" (`flagship-resettle`), as
the Refugees have the plain name. Each ruling is a default; the reference does the same unless
said.

1. **Asked once**, in the player's place in turn order, before their fate's setup card, and never
   again.
2. **Only a switch to a "C" fate is asked.** A kept "B" fate keeps its Flagship. The four Flagship
   fates are the Pathfinder, the Hegemon, the Planet Breaker and the Pirate
   ([26](26-flagship-fates.md)).
3. **The board is cleared**: every Upgrade and Armor goes to the player's supply as the city or
   starport it is, repaired on the way as any piece sent home.
4. **The Flagship becomes a ship** where it stood: one fresh ship from the supply, or none if the
   supply is empty. The reference could not be read for whether the ship is fresh when the Flagship
   was damaged.
5. **The city and the starport are placed one at a time**, in the order the player likes, each in
   any empty building slot on the map. The rulebook asks for no Loyal piece and no control there.
   They are placed and not built, so they arrive fresh (inference). Only if no slot on the map is
   empty does one replace a Free building of the player's choice, which goes to the Free supply.
   With neither, it is not placed.
6. **Ships up to 8**: while the player has fewer than 8 ships on the map and one in supply, they
   place one in a system where they have a piece. The ship of ruling 4 counts toward the 8, and the
   buildings of ruling 5 are pieces to place beside.
7. **The player board has fewer open slots afterward**, as cities went back to it. The setup's
   last step, where each player arranges their resources, settles the overflow
   (`performActArrange`).
8. **What needed the Flagship stops.** The reference takes Planting Banners from a Hegemon who
   Resettles. **Inference:** every card of the four Flagship fates that names the Flagship is read
   for a holder with none in the PR that builds this, and each either does nothing or is scrapped.
9. **The questions are on the board and the map**: Resettle or keep on the Flagship board, then
   the slots and the systems by clicking the map.

### 4.5 The chapter's end

Acts I and II keep their two steps exactly, so their journals replay. In Act III the same two
moments become a chain, as the Intermission is, because some of it asks.

1. **As scoring begins**, each fate's own step in turn order (`asScoringBegins`): The Arbiter's
   gifts, and which Captives a holder of Vow of Survival or Happy Hosts will keep. The base
   scoring returns Captives inside its one action, so that choice is made before it, when it is
   already known whether Tyrant will be scored.
2. **The declared ambitions are scored** by the base rule, under the fates' hooks (section 4.9),
   after `advanceBeforeScoring` as today. The table as this step began is "the table as scoring
   began" for everything below.
3. **The grand ambitions that are chosen** are asked, in turn order (`chooseGrandAmbitions`): the
   Caretaker's two scraps and the Pirate's two declarations.
4. **The grand ambitions are paid** (section 4.6): those of step 3 by their answers, the rest as
   tested on the table as scoring began, with this chapter's places.
5. **The final objectives advance** (`atScoring`), on that table and those places. A count of
   things the scoring returns, the Survivalist's Captives and the Guardian's vault among them, is
   of the table as scoring began.
6. **Each fate's step after scoring** in turn order (`afterScoring`): the Redeemer's Relics, the
   Conspirator's reveal, the Magnate's Monopoly.
7. **What comes back after all scoring**: the pieces on Blight Hunger, then the ships of The Dead
   Live, whose card says after grand ambitions too.
8. **After chapter 4 only**, each fate's `atActEnd`: the Pirate's Haven.
9. **The final objectives are tested** (section 4.7). A winner ends the game here.
10. **After chapter 4, the campaign's end** (section 4.8). Otherwise the next chapter.

Four notes.

- **Everything that reads the table as scoring began reads it in step 2's action.** The places,
  the tests of step 4 and the advances of step 5 are functions of that table and of the places, so
  they are worked out in the one action that scores and kept as results (met or not and why, or a
  number of spaces). No copy of the table is kept. The later steps ask and apply.
- **The chosen grand ambitions are asked after the declared ambitions are scored**, as the
  reference asks them, so a Caretaker does not give up a lore card that the scoring was about to
  count. Nothing the scoring returns bears on what they test.
- **Simultaneous effects.** The FAQ on the Redeemer's objective has the player with the initiative
  order effects that happen at the same time. **Default:** turn order, with a question to the
  initiative holder only where the order changes an outcome. One case is known: the Relic Cartel's
  discard against the Redeemer's scrap (section 6.3).
- **The reference's order differs in two places** and comes to the same result in both. It moves
  the end-of-chapter objectives before any ambition is scored, and it tests the grand ambitions
  after the declared ambitions are paid. It returns Trophies and Captives later than either, at a
  cleanup of its own, so its tests still see them, as steps 4 and 5 do here.

### 4.6 Grand ambitions

1. **Tested on the table as scoring began.** The rulebook scores them "at the same time as
   declared ambitions". Read after the returns, the Pacifist's first, to hold no Trophies or
   Captives, would be met by any chapter in which Tyrant and Warlord were scored.
2. **"No Rival wins" and "the Commonwealth has won" read this chapter's places.** To win is to
   take first place untied (p8). An ambition that was not declared is won by nobody.
3. **Two fates fulfill theirs by choice**, the Caretaker and the Pirate, at step 3 of the
   chapter's end. Each may decline.
4. **Paid from the table in section 2**, by the chapter's number and the count fulfilled. One log
   line for each player says which were met and why.
5. **Portal Seekers** gives its holder one more fulfilled while they control the Portal (section
   7.1). The FAQ gives it to a "C" player too, who is then paid for one. The count never pays past
   two.
6. **Rivals gain nothing, and an inert fate has none.**
7. **Shown as the chapter runs** (section 4.10): two rows on the fate's callout, each with whether
   it is met as things stand. One that waits on the scoring says so.

### 4.7 The final objective

1. **The marker is the earlier acts' marker.** `advance` serves seven of the eight "C" fates
   unchanged. The Conspirator's can move away from 0, by a step of its own (section 6.7).
2. **A marker does not pass 0.** The reference lets one go below and counts it as complete. The
   Conspirator aside, nothing could bring it back, so the two agree in play.
3. **The test**, at step 9 of every chapter's end: the player's fate is a "C" fate, their marker
   is at 0, and they have at least 1 Power.
4. **One such player wins.** Of several, the one with the most Power. **Level on Power, the
   earlier in turn order** (the rulebook stops at most Power; the reference does this).
5. **At 0 with no Power** a player has not won. Their marker stays, so they win at the first later
   chapter's end at which they have 1 Power. After chapter 4 they are counted on Power like
   everyone else.
6. **It is not an "A" or "B" fate's**, even one holding Portal Seekers.
7. **Failing it costs nothing**, and no Resolution card follows: Act III's `resolve` is absent and
   `resolveFate` is not called.

### 4.8 The campaign's end

1. **After chapter 4 with no final objective won**, the player with the most Power wins. Power may
   be below 0.
2. **Level on Power**: the fate each player holds in Act III decides, "A" over "B" over "C"
   (`actDrawnFor`), then the earlier in turn order as the chapter ended. The reference has no test
   of the letter (decision 4).
3. **The Pirate's Haven is settled first** (section 7.4), at the end of chapter 4 and before step
   9, so its 10 Power counts for the final objectives and for the last count. The reference does
   the same, and skips it when a final objective ends the game in an earlier chapter, as the card's
   "at the end of Act III" then never comes.
4. **The state records how the game was won**: by a final objective or on Power, and which
   tie-break decided it, for the end screen.
5. **A game that ended after Act II keeps its ending and its words.**

### 4.9 What several fates lean on

Each is built by the first PR that needs it and designed there. This table is so that PR builds it
for the others too.

| Piece | Who needs it | Note |
| --- | --- | --- |
| **A sixth and a seventh ambition**, Edenguard and Blightkin | Guardian, Naturalist | Any player who would declare Tycoon may declare Edenguard instead, and Empath, Blightkin. Each has a tile by that box, its own count by control, and the usual marker, ties and second place. `AMBITIONS` is closed at five. **Inference:** the engine's `Ambition` gains the two names, which no base game lists, and their counts come from a hook. |
| **Declaring off the usual path** | Conspirator (no marker, a token in its place), Rebuke of the Keepers and Judge Sets Agenda (from an Edict, out of turn, the Judge with any unplaced marker) | The FAQ counts the Conspirator's as a declaration for cards that answer one. `afterDeclare` already carries those riders. |
| **Scoring bent for one player** | Vow of Survival (first place pays as second, and no city bonus), Ire of the Tycoons (no Power from Tycoon), Guild Supremacy (Guild cards count twice, for everyone), Imperial Sponsor | `scoresPower` and `ambitionBonus` exist. Paying another place's Power is new. |
| **Loyal tokens on the map** | Bunkers (two hits to damage and two to destroy), Pilgrims, agents on Rumors | Banners, Witnesses and the Portal are the built examples. Each new one is read against control, presence, hits, Breaking Worlds and the Intermission's sweep. |
| **Agents scrapped for good** | Survivalist, Naturalist | A player's agent total shrinks, which the supply counts and the board must show. |
| **Captives that are no rival's agent** | Green Vault (Material and Fuel, counting for Tyrant and Tycoon), Happy Hosts (ships) | Tyrant's count and the return of Captives both change. |
| **New Summit actions** | Share Rumor (Pirate), Forgive (Pacifist), Broker Peace (Peacekeeper) | The Summit's Negotiation actions and consent from a third player are built ([29](29-kept-fates.md) section 1.4). |
| **New Edicts**, one row each in `edict-order.ts` | 05 Imperial Sponsor, 10 Golems Sate Their Appetite, 15 Judge Sets Agenda, 25 Mass Call for Armistice, 34 Empire Balks at Peace, 35 Peace Dividends, 60 Rebuke of the Empaths, 65 Reach Rejects Overlord, 70 Rebuke of the Keepers, 75 Guilds Decry Terror, 80 Lords Gain Power, 85 Captive Release, 90 Set Lay Doctrine | 25 and 90 take the place of the edict of that number. |
| **A secret kept through the act** | Pirate (four face-down Rumors, seen by a changing set of players), Conspirator (face-down tokens in ambition boxes, guessed at) | The Pathfinder's planet is the built example: a private question, and a cover on a shared screen. Decision 5. |
| **Acting with another player's ships** | Judge's Chosen | New. Moves, battles and builds with pieces of two colors. |
| **A map that changes shape** | Gate Wraith | Gates leave play, the map's center becomes a gate, and the way out follows the event die. |
| **Pieces held on a card until scoring is over** | Blight Hunger, The Dead Live | The FAQ gives Blight Hunger the first claim. |
| **A lore card leaving its holder** | The Caretaker's first grand ambition | The FAQ rules on Gate Stations, Gate Ports and Green Vault, as [29](29-kept-fates.md) section 6 did for a Summit. |

### 4.10 Screens

- **The fate's callout and reader.** For an "A" or "B" fate in Act III: its two grand ambitions as
  rows, the Power this chapter pays for one and for both, and a mark on each that is met as things
  stand. The strip for the chapter (`grand-ambitions-N.webp`) is the score chart, shown in the
  reader. For a "C" fate: the marker as today, and the line that it wins at a chapter's end at 0
  with 1 Power.
- **The fate choice at the Intermission** shows the "C" cards in the reader, as the "B" cards are.
- **The chapter's end** lists the grand ambitions paid beside the declared ones.
- **The two new ambition tiles** sit by Tycoon and by Empath in the ambitions panel, while their
  laws are in force.
- **The campaign's end** (decision 7): the winner; how they won, a final objective or the most
  Power, and the tie-break if one decided; and for each player their fate in each act, whether
  each objective was completed, and their Power. It replaces "the preview stops here" for a game
  that played Act III.
- **The interlude** between chapters counts four in Act III, under the `act-3.webp` strip.
- **The deploy's image trim** keeps the art of each set as its PR lands, as it was taught to for
  Act II.
- Each fate's own surfaces are in its section.

### 4.11 Saves, versions and checks

In every PR, beside the full test run and the typecheck:

- **Every older journal replays unchanged.** A game begun before `ACT_THREE_FROM` still ends after
  Act II, with or without the development option.
- **A change in the engine** (the places, the two ambition names, a new hook) is proven by
  same-seed base games that come out unchanged.
- **Saves from the save script** for the fate's setup, each grand ambition or objective step, and
  each new question, and real clicks on them in the browser.
- **The Act II Intermission** of a game under the new version, with the Resolution applied on each
  side, and of a game under the version before it, logged as not applied.

### 4.12 As built

**PR T1** (rules version 33):

- **The gate** is `ACT_THREE_FROM` in `next-act.ts`, and `LAST_ACT_PLAYED` is gone. No "C" fate is
  built, so a game without the development option still ends after Act II, with the same words.
- **The end** is `campaign-end.ts`: `endCampaign` after Act III's fourth chapter, and
  `finalRanking`, which orders every player by section 4.8, for the winner and the end screen.
- **How the game was won is in the reason it ends with**, and not in a field of the state as section
  4.8 point 4 had it. The reason names who was level with the winner and what decided it, and every
  screen shows it already. T3 can say there that a final objective won.
- **The chain of section 4.5 is not built yet.** Its first two steps are the ones there were, and no
  hook waits for the others: each comes with the first PR that has a use for it.
- **The rules keyed to Act II** (section 4.3 point 6), each read again. Every test of the act in an
  objective's step stays, as the step stops with its marker. Two card rules went on testing the act
  and no longer do: Guild Overseers' search (`overseersSearch`), and Planting Banners (`plantable`),
  which the Hegemon has in Act III too. The Pathfinder's search stays Act II's: a player who keeps
  the fate has found the Portal, and both sides of its Resolution card scrap Uncovering Clues.
- **`actPower` is emptied as an act begins.** It is the result of the act that has just ended, and
  at the campaign's end it would have read as Act II's.
- **The end screen** is the base game's Victory, with each player's three acts in place of the last
  act's objective: the fate, how its objective came out, and the Power the act ended on.
- **The reader** opens for Act III, from the choice after Act II, the screen between the acts and a
  board. `objectiveCard` has the number of each fate's objective card in each act. A fate not built
  shows its Fate card and both sides of that card. The deploy keeps those 48 images, about 4.6 MB,
  so the choice reads the same in production, where a game reaches it today.
- **The act's strip** is on the chapter's screen in every act of a campaign, and not Act III alone,
  as each act counts its chapters from I.
- **Saves:** `act-three-choose.json`, `act-three-begin.json` and `act-three-end.json`, one game
  under the development option in which a player keeps the Founder through all three acts.

**PR T2** (rules version 34), the Flagship's Resettle, in `flagship-resettle.ts`:

- **It is asked where the act's setup reaches the player** (`performFateSetUp`), before the fate's
  own setup, so a "C" fate that is not built asks it too, under the development option. The setup
  step goes on with `resettled` on it, which is how it is asked once.
- **The Flagship's piece leaves the game** by a new engine helper, `remove`: a piece in no location,
  as one is before it is gained. The board's twelve locations stay, empty.
- **The slots are settled at the end of the Resettle**, and not in the setup's last step as section
  4.4 point 7 had it. That step passes over a player with nothing in an open slot, and the slots a
  city covers again may hold all they have.
- **The ship of point 4 is fresh.** A Flagship is a fresh ship, and damage falls on its board.
- **A Free building that was a Cloud City** takes no slot, and what replaces it takes none either.
- **Banners are pieces to place ships beside**, as Loyal pieces.
- **What names the Flagship, for a holder with none** (point 8). Planting Banners is scrapped. It
  went with the fate and now goes with the Flagship: a Hegemon who takes another fate and keeps the
  Flagship keeps the card, by p29 (`hasPlantingBanners`). Nothing else needed a rule. Uncovering
  Clues is Act II's, and both sides of its Resolution card scrap it. The Pirate's Hoard and Pirate
  Fleet name the Flagships of rivals. The Planet Breaker's cards name none.
- **A Hegemon who failed and keeps the Flagship keeps Planting Banners too.** This document had the
  failed side of the Resolution card scrap it, and the card does not (PR L1). It scraps the Banners
  instead, so there is none left to plant unless one comes back.
- **On the screen:** Resettle and Keep are over the player's own Flagship board, and the map's hint
  bar says what the trade is and carries Keep. The buildings use Build's rings and its City and
  Starport choice, with a Free building named where one is replaced. Each ship is a click on a
  system.
- **Saves:** `flagship-resettle.json`, `flagship-resettle-build.json` and
  `flagship-resettle-ship.json`, one game under the development option.

**PR T3** (rules version 35), the final objective and the Overlord, in `campaign-end.ts` and
`overlord.ts`:

- **The final objective is tested in the frame** (`performCheckAct`), once the chapter is scored and
  the other objectives' steps are done. In Act III only a "C" fate has a marker, so a marker at 0 is
  the whole test, with the 1 Power. The reason the game ends with names the winner's fate and, where
  another player completed theirs too, what put the winner ahead.
- **The end screen** reads how far a final objective got from its marker, as there is no Resolution
  card to read it from. The ranking has the winner first and the rest on Power, as section 4.8 has
  them.
- **`atScoring` is called in the action that scores**, with the table before it and the places the
  engine came out with, so nothing of that table is kept. No other hook of section 4.2 is built yet.
- **The places** are `ambitionPlaces` in the engine's state: each declared ambition with its first
  place, the players tied for it and its second place, emptied and written by each scoring. A group
  that scores as one and takes first place leaves an ambition with no first player. The Overlord
  does not read them, and no base rule does. Nor does the Judge (PR C6): the Conspirator will.
- **The setup's Outrage is one question**: a planet, whose type is the Outrage and where the ships
  go, or Decline. Its supply may hold fewer than 2 ships, and the Outrage is offered with none.
- **Sycophants is one card in two printings** (`f11-02` and `f17-02`), and each is used once a turn.
  With both in hand one Outrage is answered twice, one after the other.
- **Act III opened under the development option alone** until PR C2: one "C" fate is fewer than any
  table has players. A game begun under 34 with that option keeps an Overlord with no objective.
- **On the screen:** the setup is a click on a planet, with Decline on the map's hint bar. The
  fate's band and its reader say what the chapter would be worth as things stand, and how it wins.
  The Empire sheet has the Edict.
- **Saves:** `overlord-setup.json`, `overlord-edict.json`, `overlord-chapter.json` and
  `overlord-wins.json`, under the development option.

**PR C2** (rules version 36), the Redeemer, in `redeemer.ts`:

- **A game of two now plays Act III**, with no option, as section 4.1 has it: two "C" fates are
  built, so one player is the Redeemer and the other the Overlord. A game of three or four still
  ends after Act II, and so does a game of two begun under 35 or before. The words on the new-game
  screen are the same (decision 6).
- **`afterScoring` is a new hook of a fate's act**, for the step between a scoring and the check of
  the act. It runs inside the action that scores, and each answer asks again or goes to the
  scoring's own next step. So no player rearranges their slots between a scoring and the scrap.
- **The Relic Cartel waits** by a hook of the engine's (`cartelWaits`), where the Redeemer has won
  an ambition. The player with the initiative is asked for the order only where it changes how many
  Relics the Redeemer has: where they would discard some, or where they hold the Cartel themselves
  and would gain some. Otherwise the Cartel discards first, with no question.
- **Relics they "have"** are those in their slots, on a card, in the First Regent's Trust, in the
  Pirate Hoard, and the supply for the holder of the Relic Monopoly or the Relic Cartel.
- **The Edict declares on nobody's turn**: Stone-Speakers has no turn to end, and no Ideal goes with
  it or bars it. What else answers a declaration follows.
- **Ire's tax rule** is a hook (`mayTaxLoyal`), read wherever a player's own cities are taxed.
- **Relic Fence is once a turn for each printing held**, as one player can have more than one. With
  one, as in the base game, it is what it was.
- **`atScoring` reads the wins of the scoring** as well as the places.
- **On the screen:** the scrap is a window over the board, a Relic a tile by where it is, with Done.
  It can be dragged aside, and the board is clear behind it. The Edict's offer is on the ambition
  track, with Do not declare on the map's hint bar. The reader says what a win would add for the
  Relics held.
- **Saves:** `redeemer-setup.json`, `redeemer-edict.json`, `redeemer-declare.json`,
  `redeemer-scrap.json` and `redeemer-wins.json`, games of two with no option. The Cartel's order
  has none: thousands of played games did not come to it. The unit tests have it in both orders.

**PR C3** (rules version 37), the Guardian, in `guardian.ts`:

- **A game of three now plays Act III**, with no option, as three "C" fates are built. A game of
  four still ends after Act II, and so does a game of three begun under 36 or before.
- **The sixth ambition joins `state.ambitions`** in the Guardian's setup, after Tycoon, and every
  way of declaring reads that list. `AMBITIONS` stays the base game's five. Its strength is
  Tycoon's 2, its count is the hook `ambitionCount`, and it is scored by the code that scores the
  others. The Naturalist's Blightkin is one more name in `ADDED_AMBITIONS`, with its own count.
- **Each way of declaring offers it**: a lead of 2 or 7, Galactic Bards, the Material and Fuel
  Liaisons (a second line of their Prelude), Populist Demands, Tycoon's Ambition, the Lesser
  Regent's edict and the Founder's Commonwealth Ambition marker.
- **An Ideal goes with it while there is one.** There are five Ideals, one for each printed
  ambition, so a sixth ambition declared after all five are placed goes with none.
- **A vault token is a token at the player's Captives**, beside the pieces there. `captiveTokens`
  reads them, Tyrant's count adds them, and the return of Captives sends them to the supply.
- **The question comes before the slots are settled**, once for all that a gain brought: how many of
  each, or none. It is asked of Material and Fuel from any source: a tax, a gain, a steal or a gift.
  One collected for the Imperial Trust is asked for in the collecting.
- **Ruling 7 is built on its default.** A War Demand can take a vault token, and it goes to the
  First Regent's own Captives. It counts there for Tyrant, and returns to the supply with the rest.
- **What spends or gives a player's own Captives takes pieces only**: Press Gang, Execute, Tyrant's
  Ego and a Summit. A vault token is frozen, so its holder may not spend it. That reading also holds
  for a token left with a player who has lost the lore, which is not frozen: the simpler rule, and
  the one place where the FAQ's words might allow more.
- **On the screen:** the Edenguard tile is a box of the ambitions panel, under Tycoon, and the boxes
  below it move down. The panel has no room beside Tycoon, where a table puts the tile. It is drawn
  narrower with the tile, so that six boxes are no taller than five. The vault's question is a
  window over the board, which can be dragged aside. The tokens are drawn beside the number of
  Captives.
- **Saves:** `guardian-setup.json`, a game of two, and `guardian-declare.json`,
  `guardian-vault.json`, `guardian-chapter.json` and `guardian-wins.json`, games of three with no
  option.

**PR C4** (rules version 38), the Naturalist, in `naturalist.ts` and `blight-move.ts`:

- **A game of four now plays Act III**, with no option, as four "C" fates are built. So every new
  campaign goes on to its end. A game of four begun under 37 or before still ends after Act II.
- **Blight goes with ships, or alone.** As ships are about to leave a system whose Blight the
  Naturalist controls, or their Flagship is, they are asked how much goes too. Fresh and damaged are
  different things to take, so each mix is an answer. Blight alone is one more answer to a fleet's
  "how many?", or a move of its own where they command a system with no ship of theirs in it.
- **Never by Catapult is read as the FAQ has it**: a move with Blight in it is no Catapult move, so
  its ships stop at the gate they reach. The question says so where they could have gone on. To send
  ships on and Blight one system is two Moves.
- **It is asked of a Move's first leg alone.** Not of a catapult's later legs, a launch with no
  starport (the Slipstream Drive's, the Seeker Golem's) or a sprint. **Nor of Imperial ships moved
  alone** by the holder of Imperial Officers: from there the Blight can move by itself, for its own
  Move.
- **`blight-move.ts` is written for Blight Fury too** (section 7.5): `tendsBlight` is the one place
  that names the card.
- **Repair** offers damaged Blight the Naturalist controls, wherever a Repair is offered.
- **The scrap** is noted as a hit on Blight is dealt, and paid once when the damage is confirmed.
  So a battle's many hits cost one agent, and taking an assignment back costs none. A volley from
  the Railgun before a battle is the same action as the battle. Galactic Rifles, a Spawn and Blight
  Looms pay too, as ruling 4 has it. The agent goes to the scrap pile and does not come back.
- **The Crises are asked about once**, before the first is resolved, naming the systems a Psionic
  would spare. With Loyal Empaths any resource pays, as it does for anything else that costs
  Psionic.
- **Seed** asks after the roll for a system, or for an agent to return, as often as they have agents
  in the Court. Changing the roll to a full cluster is allowed, and it can be changed again. Seed is
  not offered where there is no Blight to place, in the supply or in Trophies, or no system without
  Blight. Where two Court cards share a name, the answers say which Court slot they mean.
- **On the screen:** the Blightkin tile is at the foot of the ambitions panel, under Empath. Blight
  is drawn as tokens in the rows of the map's ship picker, damaged ones with their damaged art.
  Seed rings the systems of the cluster. Its hint bar has the roll, a button for each cluster an
  agent changes it to, which asks whose agent only where several cards have one, and Place nothing.
  The Crises' question is on the hint bar too, as the map marks the systems that would be spared.
- **Saves:** `naturalist-setup.json`, `naturalist-move.json`, `naturalist-seed.json`,
  `naturalist-crises.json`, `naturalist-chapter.json` and `naturalist-wins.json`, games of four with
  no option.

**PR C5** (rules version 39), the Survivalist, in `survivalist.ts`:

- **A Bunker is one of Build's own answers**, beside the city, starport and ship of its system, and
  the first Bunker of the supply is the one built. It is offered only with an agent in supply to
  scrap. The capture is asked only where more than one Rival has an agent in supply.
- **It is no building, and takes hits as one.** So a Bunker opens no raid dice. Nor does it save a
  player with no other building from being raided for that. Its two hits are one step: the engine
  offers it as a target with 2 hits left or more, and takes 2 from the pool. A hit left over is
  lost, and the damage panel says that a Bunker takes 2.
- **The Captive is scrapped once the damage is confirmed**, one for each Bunker destroyed, by the
  player who destroyed it. The Bunker itself goes to that player's Trophies.
- **Who won is read from each player's own count**, so a Member who wins an ambition alone advances
  whatever their Commonwealth does, and one whose Commonwealth wins does not advance by that alone.
  Ruling 6 of section 6.2 said otherwise in its last sentence, against section 9 of
  [29](29-kept-fates.md) and the other four "C" fates, and is corrected.
- **Paid as second place** is a hook, `firstPaysSecond`, asked as the winner is paid. It pays the
  second-place values and no city bonus, and the players below are paid as they were.
- **The kept Captives are asked for before anything is scored**, one at a time, and only where there
  is a choice. They stay as the rest are returned, and the log line of the return says how many.
- **The resources Green Vault leaves in Captives count as Captives** for the objective, can be kept
  and can be scrapped, as they count for Tyrant.
- **On the screen:** a Bunker is drawn as a round token, like a Banner. Naming one in Captive
  Release is a click on its system. The other questions are on the map's hint bar, as buttons, with
  the board in view: whose agent to capture, which Captive to scrap or keep, and what to do about
  the Bunker named, which the map marks. The report at a chapter's end says when a win was paid as
  second, and how many Captives were kept.
- **Saves:** `survivalist-setup.json`, `survivalist-bunker.json`, `survivalist-scrap.json`,
  `survivalist-keep.json`, `survivalist-release.json`, `survivalist-chapter.json` and
  `survivalist-wins.json`.

**PR C6** (rules version 40), the Judge, in `judge.ts`, with Judge's Chosen in `chosen.ts` and
`chosen-move.ts`:

- **Acting with the Judge's ships is what acting with Imperial ships is** (p10), as ruling 6 of
  section 6.8 now says: Move, Repair, Battle and Build. A city or a starport may be built where one
  of them stands, damaged where another player controls the system. They control nothing for the
  holder, so no city is taxed by them.
- **A move asks which of them go too**, once the holder has said what of their own moves, and asks
  again at each leg of a Catapult run. Alone they are a choice of the same question, or of the Move
  itself where the holder has nothing to move. `movement.ts` is unchanged for everyone else.
- **An attack asks whose ships attack**, in every way that has a die: the holder's, the Judge's,
  and a regent's Imperial ones. The Judge's go all or none, as the Imperial ships do. The answer is
  kept in `regentAttack`, beside the regent's, and goes with the battle.
- **The Judge's Flagship brings its board**: its dice and the hits its board takes, a ship built at
  it, its Slipstream Drive and its Control Array's taxes. What a Flagship does once a turn is
  counted on the Judge's, whoever does it.
- **A Judge's ship lost while attacking the Empire goes to the Judge's supply** where the Judge is
  the player who takes the Empire's losses, as nobody holds their own piece as a Trophy.
- **Vow of Fairness is a hook**, `raidPieces`, asked as a raid's options are listed. Sworn
  Guardians shields resources and other Guild cards, so it does not stop it. The Pirate Fleet's
  limited raid does not offer it.
- **The Arbiter asks once a chapter**, before anything is scored, and only with something to give
  and a Rival who can have it. Each gift asks again until the Judge is done. A Rival's own card
  answers a resource given, Green Vault or the Arsenal Keepers, before the scoring. Frozen
  resources, those Green Vault keeps among them, are not offered. The Arbiter is a Relic card, and
  counts 1 toward Keeper for its holder as any Relic card does.
- **The ties are read from each player's own count**, as the other "C" fates' wins are, and not
  from the engine's `ambitionPlaces`: a tie inside a Commonwealth is a tie of players.
- **The Edict's declaration is the engine's own**, with the marker it is given, so what answers a
  declaration follows it. An ambition `mayDeclare` closes to the Judge is not offered.
- **On the screen:** the ships that may go with a move are rows of the map's ship picker, in both
  colors, and "Only red ships" is on the hint bar. The battle's window asks whose ships attack,
  draws those alone, and draws the Judge's Flagship board where it takes hits. A raid has a shelf
  of Trophies and Captives. The Arbiter is a window with the board clear behind it, as a gift
  depends on what everyone has, and says which ambitions are tied as things stand. The Edict's
  ambition is a click on the track. Its marker, with what each costs, and its title are on the hint
  bar. The title is on its holder's board.
- **Saves:** `judge-setup.json`, `judge-move.json`, `judge-attack.json`, `judge-raid.json`,
  `judge-agenda.json`, `judge-gifts.json`, `judge-chapter.json` and `judge-wins.json`, games of
  four with no option.

**PR C7** (rules version 41), the Gate Wraith, in `gate-wraith.ts`, with the law and the lore in
`passages.ts` and Passage Storms in `passage-storms.ts`:

- **The board says which gates are broken** (`BoardVariant.broken`, by `breakGate`). A broken gate
  leaves the systems in play and the map's center joins them, as `7-Gate`, in no cluster and next
  to nothing. What puts one piece at each gate, or one in each system of a cluster, reads
  `gatePlaces` or `clusterPlaces`, which name the center once for each broken gate.
- **Every move goes through one wrapper**, `throughPassages`: the question before a launch, the
  break after it, and the reroll after a move out. In a game with no Passage it hands the action on
  untouched.
- **Breaking is what a Catapult does, and a plain move is not one.** A starport lets a move be a
  Catapult and does not make it one (base rulebook p13), so the Gate Wraith may still move one step
  into their cluster's gate, stop there and break nothing. The question before the move offers each
  piece that could launch it, and that.
- **A gate that a run would end at may be broken**: one a Rival controls, or one with Blight. A
  move that brings Blight along is no Catapult, so it breaks nothing, and how much Blight goes is
  asked first. A Seeker Golem's Catapult used no building, and costs none.
- **The Dead Live is a hook**, `destroyedTo`, asked wherever a destroyed piece would go to a
  supply: a loss that is no Trophy, a Trophy spent, given back or returned at a chapter's end. It
  takes every ship, Imperial ones from rules version 42.
- **Control is tested before scoring and the ships come back after it**, Trophies included, whether
  or not Warlord was declared.
- **Passage Storms may be attached to any Court card**, the Imperial Council too, and is asked
  about as soon as it is drawn, of whoever has the initiative marker then: a player who seized it
  this round has it already. It slides down into the slot of a card that leaves from under it, and
  stays attached to the Council, which does not leave. Drawn while Crises are being resolved, it
  waits for the next ones.
- **In its Crisis each piece takes one hit.** That does nothing to Blight or a Bunker, and a
  Flagship takes it on its board. Its secure asks for one move at a time until the player is done.
- **The Dead Live with Blight Hunger** is tested by the Blight Speaker's PR (PR L4).
- **Not changed: three places that read the gates in an act before any Passage**,
  `gatesWithoutShips` in `pirate.ts`, `imperialClusters` in `quorum.ts` and `placeGolems` in
  `caretaker.ts`. A setup for Act III that uses one of them must read `gatePlaces`.
- **On the screen:** the center and each broken gate are the board's own overlays, and gold arrows
  lead to the exit planets in the clusters that have none. No die is drawn: the arrows and the
  center's hover say which planets it leads to, and the hover has the ships on The Dead Live. The
  setup's gate, the launch and Passage Storms' moves are asked on the map, and what Passage Storms
  is attached to on a shelf of the Court. Text for a player says "the Twisted Passage" for the
  center.
- **Saves:** `gate-wraith-setup.json`, `gate-wraith-launch.json`, `gate-wraith-passage.json`,
  `gate-wraith-attach.json`, `gate-wraith-storms.json`, `gate-wraith-crisis.json`,
  `gate-wraith-chapter.json` and `gate-wraith-wins.json`, games of four with no option.

**PR C8** (rules version 44), the Conspirator, in `conspirator.ts`:

- **All eight "C" fates are built**, so a game of four has a full draw of them: a player who failed
  draws two while the cards last.
- **A declaration with no marker is two hooks in the engine.** `declaresUnmarked` takes the marker's
  place when an ambition is declared, by whichever card or rule declares it, and
  `declaredUnmarked` is read where the engine asks whether a player has declared this round. Every
  card that answers a declaration answers this one, by the FAQ.
- **The token is asked for by the campaign's interrupt**, as soon as the ambition is declared, so
  what the declaration leads to comes after it.
- **With no token left to place there is no declaration** (inference). The card puts a Conspiracy
  in the marker's place, so with neither there is nothing to declare with. The same goes for the
  refill.
- **The refill is the last step of the secure**, after the card's own text and all it leads to.
  Until then the slot stands empty, and the card the engine drew for it goes back on the deck
  unseen. So the card just secured may be the refill, and what a card gives as it is secured is
  taken first.
- **The refill is not a declaration** (inference). It puts a Conspiracy in a box, and only the first
  half of the card says "declare". The FAQ's ruling, that a declaration of theirs is one for every
  card that answers one, is about that half.
- **A guess comes after the secure too**, and a Rival who secures by a ransack guesses as well. A
  color guessed wrong for a token is shown as ruled out to everyone.
- **A guess, and a token placed, cannot be taken back**, as each tells someone something.
- **The secret is kept by the screen, as the Pathfinder's is.** The colors are drawn on the
  Conspirator's own seat of an online game, and on no other seat, no spectator's screen and no
  shared screen. On a shared screen the choice is under a cover, solid, as a window can be seen
  through the other's. The log never says a color until it is guessed right or revealed. Every
  client still holds the whole state (section 11).
- **The marker can stand behind where it began**: the board reads "−1/6" with an empty bar.
- **On the screen:** the tokens are at the foot of their ambitions' boxes, and what each is worth is
  on hover. The refill's card and the guess are windows that leave the board in view, and the
  refill's ambition is picked on the track. The chapter's screen has each token under its ambition,
  by who it named.
- **Saves:** `conspirator-setup.json`, `conspirator-declare.json`, `conspirator-place.json`,
  `conspirator-refill.json`, `conspirator-guess.json`, `conspirator-chapter.json`,
  `conspirator-back.json` and `conspirator-wins.json`, games of four with no option.

**PR L1** (rules version 45), the Hegemon, in `happy-hosts.ts`, with grand ambitions in
`grand-ambitions.ts`:

- **Grand ambitions are two tests on the fate's entry** (`FateAct.grandAmbitions`), each a function
  of the table as the scoring began and of this chapter's places. `ambition/score` pays them in the
  same action. What each came to, and why, is kept until the next scoring (`grandScored`), for the
  chapter's screen and the end of the campaign. The two fates that fulfill theirs by choice add a
  question of their own with their PRs.
- **"No Rival wins"** (`noRivalWon` in `grand-tests.ts`) is met by an ambition nobody declared, by
  one nobody was first in, by a tie, and by the player's own win.
- **"More than the chapter's number"** is strictly more: 2 Banners in chapter 1.
- **The Resolution card is applied on both sides.** The failed side scraps every Banner that is not
  on the map: those in the supply, among Trophies and on Breaking Worlds.
- **Pacify takes every such ship at once.** Control is the turn's own, so a Regent's command of
  Imperial ships counts. It secures no card, and to capture is not to harm, so no law on harm stands
  in the way (inference).
- **Captives kept have one rule for both cards** (`kept-captives.ts`). Happy Hosts gives 1 for each
  Banner in a system its holder controls or nobody does, Vow of Survival 1 for each Bunker, and a
  player with both adds them. The most allowed are always kept. Each holder is asked in turn order,
  and only where there is a choice.
- **Mind Managers** (Manipulate) needs a Rival with a card in hand and a piece of theirs among the
  Captives. The card given may be the one taken, and nothing limits its use in a turn. The look
  cannot be taken back, and its cards are on the holder's own screen only, as Informants' are.
- **Against Hegemony is scrapped from the Court as soon as no Banner is on the map**, by the
  campaign's interrupt. It waits while a battle's hits may still be dealt again. When Secured it
  takes Banners one at a time, and a Hegemon may take their own.
- **Press Gang and Execute ask which Captive** once a ship is among them, or for a holder of Mind
  Managers. In any other game they went on taking the first, until the fixes of version 61 had them
  ask wherever the Captives are of two or more colors ([13](13-court.md)).
- **On the screen:** the board's bar reads how many of the two are fulfilled as things stand, with
  each one's reason on hover. While the act is being set up, before a chapter is dealt, they are read
  for chapter 1 (`grandChapter`). The reader has them as rows with the chart. The end of a chapter
  lists them under the declared ambitions. The callout (`FateCallout`) shows a marker's moves alone
  and did not change.
- **Saves:** `happy-hosts-setup.json`, `happy-hosts-pacify.json`, `happy-hosts-keep.json`,
  `happy-hosts-minds.json`, `happy-hosts-one.json`, `happy-hosts-both.json` and
  `happy-hosts-against.json`, games of four with no option.

**PR L2** (rules version 46), the Partisan, in `sower.ts` and `terror.ts`:

- **Guild cards are counted by kind** in play areas, and strictly more than each Rival's.
- **The marker** is held by whoever seized it this round, or else by the first in the order of
  play. A chapter is scored after the round has settled it, so the two agree there.
- **Sower of Division is asked between the round's end and what follows it**: the next round, the
  Council, an Event or the scoring. It is asked only where the marker came to its holder from
  another player with nobody having seized, so a Surpass with a 7, which seizes, does not count.
  With no agent in supply it is not asked, and the log says so.
- **An agent on a Rival's slot is its owner's piece.** Clearing any Outrage returns each slot's
  agent to its own color's supply (`clearOutrage`).
- **Guilds Decry Terror** (75) looks for Diplomatic Fiasco in the Court, attached cards and the
  Advocate's printing among them, then in the Court deck. Found, it is attached to the Council,
  which goes In Session, and the deck is shuffled. It is attached beside any card already there.
- **A Diplomatic Fiasco attached to the Council** has its Crisis there, first of the Court Crises,
  and is buried without the Council's agents. Whoever secures or ransacks the Council takes it:
  each of their Rivals resolves it, and it is buried.
- **Terror Strike** is two copies of one card. Its Crisis destroys every damaged piece at a planet
  of a type any player is Outraged in, a Flagship's Upgrades and Armor there among them. When
  Secured it spares the securer's own. Nobody takes a Trophy or provokes Outrage, and it is
  shuffled into the deck either way. An owner who loses a city sees to their slots before play goes
  on.
- **On the screen:** each empty slot is a button on its Rival's board, and the map's hint bar names
  the question and has Decline. A phone brings up the Players tab for it.
- **Saves:** `power-bloc-setup.json`, `power-bloc-sow.json`, `power-bloc-decry.json`,
  `power-bloc-council.json`, `power-bloc-strike.json`, `power-bloc-one.json` and
  `power-bloc-both.json`, games of three with no option.

**PR L3** (rules version 47), the Planet Breaker, in `planet-eater.ts` beside `planet-breaker.ts`:

- **A break is one function** (`breakPlanet`), Breaking Worlds' four steps. The Hammer's own break
  adds what is a player's harm: the loss of membership and the Outrage of harm in a Fief.
  Planet-Eater Loose's Crisis does the four steps alone.
- **Six tokens, six broken planets** (`noTokenLeft`), for the Hammer and the Crisis both. After six,
  Prepare is not offered.
- **The second roll is the card's own.** Crises after it read the event's roll. The die itself shows
  the new symbol, so the Twisted Passage's exits move with it.
- **When Secured it rolls a die for every agent on it, whoever's they are**, up to the six there
  are, as the card says "per agent here". A ransack rolls too. The dice stop the game for the table
  to see.
- **With fewer than 3 hits nothing moves**: the card and every agent stay. A card attached to it is
  taken either way, by the rule on attached cards (p27).
- **Empath's Vision** rolls the blank dice again, once, where it could make the hits.
- **Buried means refilled first**, so the card buried is not what refills the slot.
- **The failed side** takes the Planet Hammer from whoever has it by then. A planet broken in Act II
  stays broken, with its pieces on Breaking Worlds.
- **On the screen:** the roll is in the event panel, by the dice's own faces, with the hits it
  takes. The Secure window says beforehand that the card is rolled for and may stay. The grand
  ambitions are read on the board's bar as the Hegemon's are.
- **Saves:** `planet-eater-setup.json`, `planet-eater-one.json`, `planet-eater-both.json`,
  `planet-eater-loose.json`, `planet-eater-secure.json` and `planet-eater-roll.json`, games of three
  with no option.

**PR L4** (rules version 48), the Blight Speaker, in `blight-hunger.ts` and `blight-cards.ts` beside
`blight-speaker.ts`:

- **Blight Hunger takes the pieces where a Blight Crisis destroys them** (`hungerTakes`), before The
  Dead Live, which takes no ship from it afterward. While nobody holds the card they go where they
  did.
- **A city off a Flagship's board leaves its resource slot open** until it is returned, as it is in
  no supply before then.
- **Anger is the Blight Crises of one cluster** (`campaign/crises` with a cluster), with their stops
  and no others: Blight Society may prevent them, Imperial Protectors spares its systems, and one at
  a planet with a Bunker counts for the Survivalist. A broken gate and the map's center are in no
  cluster.
- **The Psionic for Anger are spent after the roll is seen**, one at a time. Anger is offered only
  while a ship or a Flagship stands with Blight somewhere, or a Bunker does.
- **Blight Hunters is for a battle**, so not for Galactic Rifles, which is none.
- **Harvest reads control as the turn does.** The Blight goes to the supply. It may be done for a
  resource the supply has none of. Like any harm to Blight it costs Blight Society's holder an
  agent.
- **Blight Purge asks nothing.** Secured, it pays the securer alone, and the Rivals' Blight Trophies
  go to the supply.
- **Blight Panic counts a Blight once**, however many buildings stand with it. Its player picks
  which agents return, and is asked only while that is a choice. Its When Secured is Blight Looms',
  but not optional, and it is buried even when nothing is destroyed.
- **For later PRs:** whether a piece destroyed by Anger is harm by its player, for Ceasefires and
  Empathy for All, is theirs to settle. PRs L12 and L13 read it as a Crisis, which is nobody's harm.
- **On the screen:** Anger's roll is on the map's hint bar, with the systems it would strike marked
  and a button for each cluster a Psionic reaches. Its Crises are the event panel's, which says who
  used it and what went onto Blight Hunger. Harvest is a click on the map, and the pieces on Blight
  Hunger are on its pill on the player's board.
- **Saves:** `blight-hunger-setup.json`, `blight-hunger-anger.json`, `blight-hunger-harvest.json`,
  `blight-hunger-one.json`, `blight-hunger-both.json`, `blight-hunger-purge.json` and
  `blight-hunger-panic.json`, games of three with no option.

**PR L5** (rules version 49), the Admiral, in `monopoly-on-force.ts`, with Martial Law in
`control.ts` and Mass Uprising's Crisis in `admiral-cards.ts`:

- **Martial Law is one test**, `boundByMartialLaw`, and command of the Imperial Fleet one more,
  `commandsFleet`. Control in a turn, control for objectives, the fleet of an attack, the question
  that brings the Empire to one, moving and repairing Imperial ships, and passing an Empire gate all
  read them. A later card that reads a Regent's command must read `commandsFleet`, not whether they
  are a Regent.
- **A bound Regent repairs no Imperial ship**, as that is an action with one.
- **They attack without being asked** about the Empire, and need a piece of their own to attack
  with.
- **Attacked, they still have the Imperial ships there** on their side (section 8.7, reading 5).
- **Catapult Overdrive wins in the Twisted Passage**: nothing there ends its holder's run, so the
  Empire's control there does not either.
- **Mass Uprising is the base game's card**, printed twice. Its Crisis is the campaign's: every
  damaged ship on the map is destroyed, the Empire's too, and nobody takes one as a Trophy. A
  Flagship is never damaged, so it stays, and so do buildings. The Crisis asks nothing.
- **For later PRs:** Mass Uprising's Crisis is nobody's harm as built. Ceasefires and Empathy for
  All must settle whether they agree. PRs L12 and L13 agree.
- **The fleets are read as the chapter ends**, with every ship on the map, damaged or not. Ships on
  The Dead Live or Blight Hunger are not on the map.
- **On the screen:** the reminder card is a button under the Empire's, which names the Regents it
  binds and opens the card. The Empire sheet has the card among its laws, a bound Regent's standing
  says they do not command the fleet, and the map's hover has a row for the Regents the law bars
  in a system.
- **Saves:** `martial-law-setup.json`, `martial-law-bound.json`, `martial-law-uprising.json` and
  `martial-law-one.json`, games of three with no option. No random game had both grand ambitions,
  so the tests cover that and no save does.

**PR L6** (rules version 50), the Advocate, in `guild-supremacy.ts`, with the Court cards their Act
II Resolution card carries in `guildmasters.ts`:

- **Guild Supremacy is one hook**, `guildsCountTwice`, read where a Guild card is counted for an
  ambition (`metric`). So it is in the scoring, in who is winning, in the Commonwealth's pooled
  count and in every card that asks who would win. No base game answers it, so none changes.
- **Guild Loyalty shares lore29's one line**, in `provokeOutrage`: the two come to the same (section
  8.4, ruling 4), so either card keeps the Guild cards.
- **Guild Fair's secures are each a player's own secure.** Who can secure what is read once, as the
  Fair begins: in turn order, and a player's cards from left to right. Then each goes through the
  same action as any other, so agents are captured, attached cards come too, and what a card adds
  to a secure is added. A card that refills the Court has no agents, so it is not one of them.
  They are not a choice.
- **When it is secured**, the Rivals' agents on Guild cards go to their own supplies, and nobody
  captures them.
- **Guilds Withdraw** has each player bury a Guild card on a Hex or an Arrow, and only itself on a
  Crescent. The reference has them bury on every symbol, which is not what the card says. A
  protected card cannot be buried, and a player with no other buries none.
- **A Guildmasters answers every way to declare** its ambition, the Conspirator's with no marker
  too, and not Edenguard or Blightkin declared in its place. It steals as Silver-Tongues does: Sworn
  Guardians goes before any other card and is buried, and a card its holder keeps cannot be taken.
  It is asked before People's Hero, which counts the card stolen. Guild Overseers does not limit
  it, as it is not an action.
- **Advocate's Demand is scrapped** by the failed side, and as Act III begins with nobody the
  Advocate (section 5.1, item 6).
- **On the screen:** the reminder card is a button by the ambition boxes, under the Empire's, which
  says what a Guild card counts for and opens the card. The Empire sheet has it among its laws. The
  War Profiteer marker says a Guild card is worth 2. The Court's count is on the grand ambitions'
  callout. A Guildmasters' steal and Guilds Withdraw's bury are asked in a window, drawn as the
  cards.
- **Saves:** `guild-supremacy-setup.json`, `guild-supremacy-steal.json`,
  `guild-supremacy-fair.json`, `guild-supremacy-one.json`, `guild-supremacy-both.json` and, of a
  game where the Advocate failed Act II, `guild-supremacy-withdraw.json`: games of three with no
  option.

**PR L7** (rules version 51), the Believer, in `guide-the-flock.ts`, with the laws on faith and Set
Lay Doctrine beside Doctrinal Faith in `doctrine.ts`, and The Prophet in `young-light.ts`:

- **The three laws on faith are read by one hook**, `mayDeclare`, from the card the player last
  played this round. So the lead's declaration, Galactic Bards', a Prelude's, a Vox card's and a
  Conspiracy are all barred alike.
- **An Edict's declaration is not barred.** Judge Sets Agenda and Rebuke of the Keepers declare
  between turns, when nobody has played a card, and the law speaks of the turn a player plays one.
  This corrects section 8.8, ruling 3, which had an Edict barred.
- **A Faithful card played face down is still a Faithful card**, so Dominant Faith does not bar its
  player. A face-down card of any other suit does. Repressed Faith and Doctrinal Faith read the
  card's side, which a face-down card has none of, so neither reaches one.
- **Repressed Faith** closes an ambition with no Ideal, and one with the other side's, on a Faithful
  card's turn. It places no Ideal, so none is added in an Act III under it.
- **Set Lay Doctrine** has every player's Faithful cards in hand written to the log. Whoever has the
  highest number chooses the Doctrine. With no Faithful card in any hand it does nothing.
- **The Ideals never leave the state** between the acts, so the Resolution records nothing and the
  setup only turns the Doctrine.
- **The Prophet does what The Young Light does**, and is protected. Set Doctrine and Plot to Kidnap
  name whichever of the two is in play. Plot to Kidnap takes The Prophet from its holder all the
  same, as the card names what it takes.
- **Breaking the Faith is asked once the hits are confirmed**, of a Rival who destroyed the
  Believer's cities with them, in a battle or by Galactic Rifles, and after Break World. Leaving the
  Ideals once answers for every city. Crises, Terror Strike, Planet-Eater Loose and a gate the Gate
  Wraith breaks ask nobody.
- **An ambition with a Conspiracy alone is undeclared**, for Breaking the Faith and for the grand
  ambitions, as a Conspiracy is no ambition marker.
- **On the screen:** Breaking the Faith is asked on the ambition track. Each row it can be taken off
  is a click, the hint says how many are left, and one button leaves the Ideals. A closed row says
  why, and says so of Ire of the Keepers too where a Faithful card is left one ambition. The Empire
  sheet shows Dominant Faith in place of Doctrinal Faith. Set Lay Doctrine opens Set Doctrine's
  window. A fate's list of cards scrolls where it is taller than the window.
- **Saves:** `guide-the-flock-setup.json`, `guide-the-flock-closed.json`,
  `guide-the-flock-break.json`, `guide-the-flock-one.json`, `guide-the-flock-both.json` and, of
  games where the Believer failed Act II, `guide-the-flock-lay.json` and
  `guide-the-flock-repressed.json`: games of three with no option.

**PR L8** (rules version 52), the Warden, in `feudal-courts.ts`, with the cards their Act II
Resolution card carries in `warden-cards.ts`:

- **The Court tokens are state**, kept by the slot each is on. The engine asks one hook,
  `mayUseCourtCard`, wherever it offers a card to influence or secure, so an action, a Prelude, a
  leader and Dealmakers are all held to a token alike. Another hook, `mayRansack`, asks where the
  city destroyed was.
- **Only an influence is an influence.** Council Intrigue, an Armistice and a Summit's Delegate
  Authority move agents to a card with a token, and place no token.
- **A Lord's Ransack returns the token** and their Vassals' agents, as a Lord's secure does. The
  reference takes those agents as Trophies. A Vassal is read after the city was destroyed, so a
  victim who lost their last city in the Fief is no longer one, and loses the agents.
- **A Ransack in the Fief is open to whoever destroyed a city there**, a stranger to it included.
- **Lords Gain Power reads each Fief's Lord as it comes to it.** A Lord who secures a card for one
  Fief may change what the next has.
- **Warden's Levy** takes the attacker's own hits, the defender's intercepts and Railgun Arrays'
  volley. A ship destroyed on it goes to its player's supply, and The Dead Live does not take it.
  Ships over the limit go back at once, damaged ones first, but not while a battle's hits may still
  be dealt again.
- **Feast Day is between players**, in any cluster with a Lord. The Empire, the Free States and
  Blight may be harmed. Its Crisis scraps its agents even where another card is attached to it. The
  city it replaces keeps its damage and is not harmed, and a player with a Flagship may not replace
  one. The reference asks only for a city in supply.
- **The Skirmishers and Sworn Guardians it adds are second copies** of the base game's. A player
  with both Skirmishers rerolls once for each.
- **On the screen:** a Court token is drawn on its card, whose tip and reader say whose Fief it is.
  The choice of a token is a window with the art of each and whom it would keep the card for. The
  shelf of Court cards names a card a token closes to the player, and tells a Lord what taking one
  returns. Lords Gain Power is one card on that shelf with its answers under it. The ships on
  Warden's Levy are on its pill, and in a battle a row under the attacker's force. Feast Day's Seat
  is a click on the map, and the hover of a system in a Fief says no harm between players.
- **Saves:** `feudal-courts-setup.json`, `feudal-courts-token.json`, `feudal-courts-closed.json`,
  `feudal-courts-edict.json`, `feudal-courts-levy.json`, `feudal-courts-hits.json`,
  `feudal-courts-feast.json`, `feudal-courts-one.json` and `feudal-courts-both.json`: games of
  three with no option.

**PR L9** (rules version 53), the Founder, in `freedom-for-all.ts`, with Spirit of Freedom. The
Commonwealth stays in `commonwealth.ts`:

- **"Won" is the scoring's own answer.** The grand ambitions ask what Act II's objective asks, in
  the chapter's places before anything is discarded. An ambition whose own marker was taken off
  since, as Populist Demands does, was not won.
- **Mass Call for Armistice is two questions of one kind.** The second says it is the Founder's.
  Neither is asked with no Armistice left under the edict, or no Court card free to take one, and
  the log says which.
- **Incite Revolt sets aside the Imperial Truce and nothing else.** The hook `mayHarm` is told so,
  and what else forbids harm still does: under an Armistice a Founder who is a Member spares the
  other Members' ships, and with a Feast Day the other players' in a Fief. The option says whose
  ships are spared. It is offered where at least one ship would be destroyed.
- **The ships it destroys go to supply**, or where The Dead Live sends them, and are nobody's
  Trophies. It is harm, so Feudal Law's Outrage may follow.
- **Spirit of Freedom** is one hook, `securesTied`, that the engine asks of a tie wherever it asks
  who has the most agents, Dealmakers included. A tie with a Member and a player who is no Member
  may be secured.
- **On the screen:** the systems to rise are clicks on the map. The hint names the ships where there
  is one system, and warns of Outrage. The hover of each says what it would destroy and whose ships
  it would spare. The shelf of Court cards is headed by the edict in force, and tells a holder of
  Spirit of Freedom whom they may be tied with. A card they may secure on a tie is ringed as theirs
  in the Court. The Empire sheet has the edict with the Armistices left under it.
- **Saves:** `secure-freedom-setup.json`, `secure-freedom-member.json`,
  `secure-freedom-founder.json`, `secure-freedom-revolt.json`, `secure-freedom-spared.json`,
  `secure-freedom-tie.json`, `secure-freedom-one.json` and `secure-freedom-both.json`: games of
  three with no option.

**PR L10** (rules version 54), the Caretaker, in `consume-lore.ts`, with Golem Worship in
`golem-worship.ts`. The Golems stay in `caretaker.ts`:

- **The scoring can now stop to ask.** `GrandAmbition` has an optional `choose`, and
  `chooseGrandAmbitions` asks each in turn order between the declared ambitions and the grand ones'
  pay (section 4.5, step 3). The answers are kept in the campaign's state until they are paid. With
  nothing to ask the scoring stays one action, so older journals replay. The Pirate (L16) uses the
  same.
- **The questions are asked only where there is something to scrap**, with what the chapter pays for
  one and for both. The Golem may go after the lore card, so one Golem is enough for both.
- **What is on a scrapped card leaves it.** Resources go to the supply. A Golem on Ancient Holdings
  is discarded as any Golem is, to a Rival with room, and with none back to the Hearth. The pieces
  on Blight Hunger come back at the end of that same scoring, and the ships on Warden's Levy go
  home.
- **After Gate Stations** the cities at gates have no type, and may still be taxed for nothing: the
  hook `taxesTypeless`, which the engine asks as it offers a Tax.
- **A scrapped Golem's Unstable card is scrapped at once**, wherever it is. The reference waits for
  the next refill of the Court.
- **The edict asks only a player with more Guild cards than Awake Golems.** Any other has no choice,
  and the log says what went. The slot a card leaves refills before the next Golem is paid for.
- **Golem Worship's city** may be an Upgrade or Armor on a Flagship board that is a city. The Golem
  it gives may be the taker's own, or one still at a gate.
- **On the screen:** the lore cards, the Golems and the edict's Guild cards are windows with the art
  of each, a Sleeping Golem by its back. The city to return is a click on the map, or on the
  Flagship board. The chapter report opens after the last answer, also in a game opened between the
  questions. It opens after the Redeemer's scrap of a Relic too, which it did not before.
- **Saves:** `consume-lore-setup.json`, `consume-lore-lore.json`, `consume-lore-golem.json`,
  `consume-lore-guild.json`, `consume-lore-court.json`, `consume-lore-crisis.json` and
  `consume-lore-secured.json`: games of three with no option.

**PR L11** (rules version 55), the Magnate, in `economy.ts`, with Extortion in `extortion.ts`. The
Monopolies stay in `monopolies.ts`:

- **The steps after a scoring are a chain.** The Magnate's and the Redeemer's (C2) can fall in one
  chapter, and each may ask. They come in turn order, and the first to ask goes on to the next
  (`campaign/after-scoring`). With one such step it goes straight on to the check for a winner, as
  before, so older journals replay.
- **What goes with a Monopoly** is `resourcesHeld` (`held.ts`), which the Redeemer's Relics now use
  too: every token of the type that counts toward the player's ambitions, by where it is. The
  tokens leave the tracker, so Gain Monopolies' total falls with them.
- **With one Monopoly the scrap asks nothing**, and the log says how many went from where.
- **A scrapped Monopoly** is one whose card is in the scrap. Gain Monopolies passes over it, and its
  supply is anyone's once more. The failed side of the Resolution card scraps them the same way.
- **Closed Economy bars, and allows nothing.** It is the first test in both of the tax hooks, so
  Imperial Authority and Feudal Law do not get past it. "The Empire controls" is a fresh Imperial
  ship there, though a Regent commands the fleet on their turn.
- **Open Economy** is a hook of its own, `taxesAgain`, which the Tax and Living Structures both
  read. "Their own" is a player's own cities. A city they tax as if it were theirs is taxed once a
  turn.
- **A city at a gate** (Gate Stations) has several types, and any one's Monopoly will do.
- **Prospectors** is a hook too, `mayBuildCityIn`: at any planet whose Monopoly its holder does not
  have, a city, and nothing else, in a free slot or as a Cloud City. It is built damaged under a
  Rival's control, as any building is.
- **Extortion's Crisis** counts what counts toward ambitions, a Monopoly's supply included, and
  takes only what its owner could spend. Frozen resources stay. Its steal is any other, frozen ones
  included.
- **On the screen:** the side of the Economy card that is up is a button by the map, under Martial
  Law's. The map's hover names whom Closed Economy keeps from a city. The Monopoly to scrap is a
  window with each card and what goes with it, and the chapter report opens after the answer.
- **Saves:** `content-riches-setup.json`, `content-riches-scrap.json`, `content-riches-closed.json`,
  `content-riches-open.json` and `content-riches-prospect.json`, games of two, and
  `content-riches-crisis.json` and `content-riches-secured.json`, games of three with the objective
  of Act II failed. All have no option.

**PR L12** (rules version 56), the Pacifist, in `nonviolence.ts`, with the harm point in `harm.ts`
and Itinerant Empaths in `itinerant-empaths.ts`:

- **The harm point** is where a harm with a player behind it is told to the laws, for Feudal Law and
  Empathy for All, and for Ceasefires to come (section 7.7). In an attack or a volley of Galactic
  Rifles it is after the hits and before the raid. Outside one it is as the pieces are hit: a
  Martyr, a Warrior Golem, a revolt by Incite Revolt, the Blight Speaker's Spawn on a damaged piece,
  a Harvest, the Blight destroyed as Blight Looms or Blight Panic is secured, and Break World.
- **Ceasefires need more than it gives.** They are paid before the harm and can forbid it, so their
  PR adds a test ahead of each of these places. The list of places is this one.
- **A Crisis is nobody's harm**: Anger's too, Mass Uprising's, Terror Strike and Planet-Eater Loose.
  So are Blight Seeds, a gate broken, and a piece captured, replaced or returned.
- **A Harvest provokes before its gain**, so what it gains is not what it is tested on. A harm in
  several systems is tested system by system, after the Outrage of the one before.
- **Railgun Arrays' volley** waits for its battle's end, and provokes once.
- **Forgive is one item of a deal**, given by the player whose Outrage it is. An agent that is the
  forgiver's own goes home (Sower of Division). The forced one is `campaign/summit-pardon`, then
  `campaign/summit-forgive`, with the Psionic Monopoly's consent asked as any forced item's is.
- **The forced Forgive's Psionic** comes from the slots, then a card that holds resources, and never
  from Green Vault. A caller with Psionic Outrage may give it, as it is not spent.
- **Return Favors can have a Rival Forgive the caller**, for 1 Favor, as it can have them do any
  other Negotiation action. The reference does not offer it.
- **The Rebuke** discards what a player could spend, on the Pirate Hoard and the Well too.
- **Itinerant Empaths** has no rule for a tie, so its Crisis goes to the first of those tied in turn
  order.
- **Both sides of the Act II card** take the Witnesses off the map. A Witness of the completed side
  joins the supply as a Psionic, and one of the failed side is scrapped with its other side.
- **On the screen:** Empathy for All is a button by the map, in the battle window as the enemy and
  then the dice are chosen, on each other harm's hint, button or row, and in the map's hover as
  "Harm here Outrages", with whom. In a deal, Forgive is headed "Outrage to Forgive", among what the
  player with the Outrage gives.
- **Saves:** `nonviolence-setup.json`, `nonviolence-battle.json`, `nonviolence-summit.json`,
  `nonviolence-forgive.json`, `nonviolence-rebuke.json`, `nonviolence-one.json`,
  `nonviolence-both.json` and, with the objective of Act II failed, `nonviolence-empaths.json`,
  games of three with no option.

**PR L13** (rules version 57), the Peacekeeper, in `peaceful-reach.ts`, with the law in
`ceasefires.ts` and Broker Peace in `summit.ts`:

- **The Weapon is asked for as the harm is chosen**, ahead of the action that does it: a battle at
  its defender, a volley of Galactic Rifles at the cluster fired into, a Martyr, a Warrior Golem, a
  revolt by Incite Revolt, and Break World as the action is taken. Cancel gives the pip back where
  nothing else has been done.
- **It is spent then**, so a battle given up afterward, or one that misses, has cost it.
- **A player with no Weapon to spend is not offered harm there.** The laws' `mayHarm` hook says so,
  as it does for an Armistice, and the map's hover says who has one.
- **From wherever a Weapon may be spent**: the slots, then the cards that hold resources, the Pirate
  Hoard among them. Arsenal Keepers' Weapons and the Imperial Trust's are frozen, so they cannot
  pay.
- **Loyal Marines pay with any resource**, as the card lets its holder spend any as a Weapon.
- **Hits on one's own side in an attack on Blight** are free, on Imperial ships too, as the attack
  was on Blight.
- **No harm to end a Ceasefire**: a Crisis, a piece ceded in a Summit or replaced by a card, and a
  piece returned as its gate goes out of play.
- **Empire Balks at Peace** is asked on the map, as a cluster is. **Peace Dividends** pays everyone
  at once.
- **Broker Peace is open to whoever has the floor.** With 2 systems of their own it is done at once.
  If not, they ask a Rival for their consent or return them a Favor, one Rival at a time. Favors go
  back only once enough have agreed, so a failure costs none. Asking anyone uses the turn on the
  floor, and nobody is asked twice.
- **It may also be an item of a deal** between two players, tested once the items before it are
  done. Return Favors cannot force it.
- **Arms Interest** is Build (Assemble), and in the Prelude fills a player's slots with Weapons. It
  is printed twice.
- **The failed side of the Act II card** takes Oath of Peace from whoever holds it, and sends
  Arsenal Keepers to the Court deck if the Peacekeeper still has it. The Weapons on it go to the
  supply.
- **On the screen:** a Peace or War token stands by each gate. The Weapon is a question with the
  resources that pay as tiles. A row or button for harm that is no battle says that it costs one. In
  the Summit, Broker Peace lists who controls how many systems there, with Ask and Return 1 Favor.
- **Saves:** `peaceful-setup.json`, `peaceful-ceasefire.json`, `peaceful-broker.json`,
  `peaceful-consent.json`, `peaceful-balk.json`, `peaceful-dividends.json`, `peaceful-arms.json`,
  `peaceful-one.json` and `peaceful-both.json`, games of three with no option.

**PR L14** (rules version 58), the Steward, in `imperial-sponsor.ts`, with Govern with Authority in
`edicts.ts` and the two new Court cards in `navy-reprisal.ts` and `council-insiders.ts`:

- **Only Imperial Sponsor is recorded as an edict.** The three Govern with Authority cards come with
  it and never without it, so their rules are in force while it is.
- **The Policy is chosen as the setup is done**, by the First Regent, or by the Steward where there
  is none. One who holds Oath of Peace is not offered War.
- **Imperial Sponsor asks twice**: the ambition for the token, with no way out, then a resource or
  none. With one place for the token it is put there without asking.
- **Declaring the Sponsored ambition** is settled before the declaring player's turn goes on: the
  resource, the Power, the token back on the tile, and an Outlaw's new title. The resource is asked
  for only where the Trust has more than one type.
- **War's Action gives every Weapon first**, and then the second resource to each Regent in turn
  order. Whoever takes the Action picks the type. Each comes from the supply of its type, or from
  the Trust when that is empty. Giving a Regent nothing is offered only where there are fewer tokens
  left than Regents.
- **An Outlaw with nothing to give and no agents** gives nothing, and the log says so.
- **Navy Reprisal's Crisis** is over the whole map. Every Imperial ship hits, a damaged one too, so
  each Outlaw with them takes that many hits, fresh ships first. A Flagship takes its hits on its
  board, after the fresh ships there, as in a Blight Crisis. What is destroyed goes back to its
  owner, as it is nobody's harm.
- **Its securer picks what to do and then a cluster.** Only a cluster where something would change
  is offered. Hitting the Imperial ships is the securer's harm: the Truce keeps a Regent from it, a
  Ceasefire and Empathy for All answer it, and a ship it destroys is their Trophy.
- **Council Insiders** is asked after a secure, or a ransack that takes a Guild card, and not for
  securing itself (FAQ). A Council flipped by it is back in the Court and does not resolve that
  round (FAQ). The influence is an ordinary one, and is not asked with no agent in supply.
- **On the screen:** the Sponsored token is in its ambition's box, with what declaring it brings on
  hover, and the First Regent's standing says where it is. The First Regent puts it on a row of the
  ambition track. The three Authority cards are drawn wherever the Policy is, and the Demand's stop
  says that it falls on Outlaws. Navy Reprisal is asked on the map, and Council Insiders on the
  Court's shelf.
- **After an event's dice**, the panel names the edicts that a fate kept for Act III has brought. It
  had left those out.
- **Saves:** `sponsor-setup.json`, `sponsor-token.json`, `sponsor-trust.json`, `sponsor-take.json`,
  `sponsor-demand.json`, `sponsor-arms.json`, `sponsor-navy.json`, `sponsor-insiders.json`,
  `sponsor-one.json` and `sponsor-both.json`, one game of three with no option.

**PR L15** (rules version 59), the Pathfinder, in `pilgrims.ts`, with the three cards that turn on
the Portal in `seek-the-portal.ts` and the free build in `pathfinder.ts`:

- **The free build is asked at Resolve Fate**, in the Pathfinder's place in turn order, and there is
  no way out of it while a slot is open and a city or a starport is in supply. It is an ordinary
  build in all but its planet, which the card does without: an Armor slot needs its Upgrade built
  and fresh, and the piece arrives damaged where a Rival controls the Flagship's system. The
  Intermission destroys a damaged piece, so the prompt says when that is what will happen.
- **The roll is the event die's symbol**, and it is left showing for the Twisted Passage. A Broken
  World with the symbol gets its Pilgrim.
- **A Pilgrim's move is one step along what a ship of the player's could take**, so a Passage or a
  lane does for it. The first Pilgrim moved is the use for the turn, and the question can be left
  before it. They go on one at a time, each with its own place to go, until all have moved or the
  player is done.
- **A new Passage at a gate takes the Pilgrims there with everything else**, to the Twisted Passage.
  Nothing else moves them, and nothing harms them.
- **Use the Portal is offered beside every Move**, a card's or Fuel's, while the player controls the
  Portal and there is something to do: a Pilgrim there, or a Seek the Portal still tucked.
- **A Pilgrim is no reason to battle.** Where they are all a player has in a system, there is nobody
  to attack.
- **Seek the Portal's Crisis asks for a stack**, by its system and whether the ship is fresh.
  Neither it nor its secure is harm: no Trophy, no Ceasefire, no Truce. Control is read once, as the
  card is secured, so the last ship that gave it may be scrapped too.
- **Call to Pilgrimage.** A protected card is not discarded (FAQ), though its suit may be the one
  chosen. With one suit nothing is asked, and with none the card is only shuffled in.
- **Portal Seekers is a third test** beside the two grand ambitions, and alone beside a "C" player's
  objective. Three fulfilled pay as two, and the log says so.
- **On the screen:** the Pilgrims stand on their planets by the Portal, and the fate band counts
  those delivered. The Prelude has a Pilgrims tile, and the Pilgrims are then moved by clicking the
  map. Use the Portal is a button on the bar with a Move's hint, where no origin is picked yet. Seek
  the Portal's ships are clicked on the map, the free build's slot on the Flagship board, and Call
  to Pilgrimage is a window. The fate sheet has a row for Portal Seekers, whoever holds it.
- **Saves:** `pilgrims-build.json`, `pilgrims-setup.json`, `pilgrims-move.json`,
  `pilgrims-portal.json`, `pilgrims-crisis.json`, `pilgrims-secure.json`, `pilgrims-suit.json`,
  `pilgrims-one.json`, `pilgrims-both.json` and `pilgrims-seekers.json`, from three games of three
  with no option. Their Act II is played by a searcher who knows where the Portal is, as one who
  does not rarely finds it.

**PR L16** (rules version 60), the Pirate, the last fate, in `haven.ts`, with the Rumors and the
cards that turn on them in `rumors.ts`, and the Hoard's emptying in `pirate.ts`:

- **The Hoard is emptied at Resolve Fate**, in the Pirate's place in turn order, by one question
  asked until nothing is left on it. Each Fuel, Material or Relic may buy its Prelude action. What
  is left goes to the board, in the open slots first and then arranged or discarded as any gain is,
  or to the supply. It counts as the Pirate's own turn, so a Regent has the Imperial ships with
  them. The Cancel of an action gives its resource back. The Hoard's card stays, empty.
- **An Outraged type buys nothing**, as in a Prelude, unless a Loyal guild of that type lets it. No
  guild makes one type into another there.
- **Pirate Smugglers** lifts control from a tax and nothing else: a Truce and a Closed Economy still
  stop it. A Flagship is a Loyal ship for it. The ships the Judge lends are not.
- **Call to Action's Crisis with a tie** for the most resources gives nobody the card, and it stays
  in the Court. With no card in the action discard it is discarded all the same.
- **The placement is one private question for each Rumor**, the two True ones first, and says where
  the Haven is once both are down. The log names the four planets and no face. A Broken World is
  still a planet, for a Rumor and for the Haven.
- **An agent goes only on a Rumor still face down**, by a raid and by Share Rumor too, as one face
  up has nothing left to look at. A player has one on each at most.
- **The raid's agent is asked once for each battle**, as it ends, whatever was taken from the
  Pirate and however much.
- **Agents are no reason to battle.** Where they are all a player has in a system, beside Pilgrims
  or Witnesses, there is nobody to attack.
- **Share Rumor may be forced** for a Favor of the Rival who has the agent there, as any item of a
  deal may.
- **Both declarations are one question**, asked whenever the Hoard had 2 resources as the scoring
  began, with nothing true to declare too. So being asked tells the table nothing. The count is
  taken before a Rival's Cartel can take from the Hoard.
- **A joined game will not take back a look.** A Rival who has put an agent on a Rumor has seen it
  (`takeBackLock`).
- **On the screen:** the Rumors stand on their planets, face down for whoever may not look, and in a
  broken ring for one who sees what others do not. A seat that knows the Haven has it named in the
  top bar. On one shared screen the faces are never on the map: a Rumors button in the top bar
  opens them behind the cover, for one player at a time. The hover names a Rumor and whose agents
  are on it. Agents and guesses are clicks on the map, the declaration and the Hoard are windows,
  and the last screen says where the Haven was.
- **Saves:** `haven-empty.json`, `haven-setup.json`, `haven-secured.json`, `haven-raid.json`,
  `haven-share.json`, `haven-crisis.json`, `haven-smuggle.json`, `haven-declare.json` and
  `haven-guess.json`, from games of three with no option. Their Act II is the best of several tries
  at each chapter, as a seeded Pirate rarely completes it.

## 5. The Act II Resolution cards

Sixteen cards, read at the Intermission after Act II, each with a completed and a failed side.
They are where Act II hands over to Act III, and both sides matter to every table:

- A fate that failed leaves cards in the Court deck and rules in the booklet with nobody playing
  it. Half of what the sixteen cards do is this.
- A player who completed and then takes a "C" fate keeps what the completed side gave them (p29).
- A fate's Act III cards are written for a table where its completed side was applied.

### 5.1 How one is applied

1. **The record is written.** Each Act II entry's `resolve` already returns its card as effects
   ([24](24-act-two-frame.md) section 6), and the Intermission logs every step today.
2. **Applying it is three things**: `RESOLVED_FROM[fate][2]` set to the PR's rules version, an
   `apply` on each `custom` effect, and the cards it brings in built. A game begun before that
   version goes on logging the card as not applied.
3. **It rides with the fate's Act III** (decision 2), in one PR, because the cards are a set: the
   Act III cards lean on the Resolution's, and the checks need both.
4. **Until a fate's PR lands, its Resolution is not applied** in an Act III that is already open.
   A table then plays without the cards a failed side would have added. This is the cost named in
   section 4.1.
5. **A printing of a card the game already plays** is compared with its text first
   ([27](27-act-one-resolutions.md) section 2.3). Where the text is the same, it is the same
   design under a second id. Where it differs, the fate's printing is its own card.
6. **A card that scraps itself when its fate leaves play** is settled at the turnover. The
   reference does two: Advocate's Demand, when a former Advocate sets up another fate, and Oath of
   Peace, taken from a holder who is no longer the Peacekeeper. The building session reads each
   kept card of the fate for such a line. The Refugees have the reverse: scrapped while their
   holder has the Planet Hammer.
7. **The reference does not model scrapping a card.** A scrapped card stays in its fate's pile,
   out of play, which comes to the same.

### 5.2 What each side brings

"Deck" is the Court deck. **Bold** marks a design nothing in the code plays yet. A plain name is a
card the game already plays, in the base Court or built for an earlier act, and so a printing to
compare.

| Fate | Completed | Failed |
| --- | --- | --- |
| Steward | To the deck: **Navy Reprisal**, **Council Insiders**, Galactic Bards. | To the deck: 2 Imperial Defectors, 2 Lesser Regents. |
| Founder | Gains **Spirit of Freedom**. | To the deck: 2 Construction Unions, 2 Admin Unions. Founder of the Commonwealth and the Commonwealth Ambition marker are scrapped. |
| Magnate | Gains **Prospectors**. The 5 Cartels and 2 **Extortions** are scrapped. Mining Interest and Shipping Interest come back from the Court discard. | Each Monopoly nobody holds is scrapped and its Cartel goes to the deck, with the 2 **Extortions**. The other Cartels are scrapped. |
| Advocate | To the deck: **Guild Fair** and the 5 **Guildmasters**. | To the deck: **Guilds Withdraw**. The Advocate's Demand edict is scrapped. |
| Caretaker | To the deck: 3 **Golem Worship**. | Every Unstable card in the Court discard goes back to the deck. |
| Partisan | The edict **Guilds Decry Terror** (75) joins the booklet. To the deck: 2 **Terror Strikes**. | To the deck: Spacing Union, Arms Union. |
| Admiral | To the deck: 2 Mass Uprisings. | To the deck: 2 Imperial Defectors. |
| Believer | The Ideals are recorded. The Young Light, if held, is scrapped and **The Prophet** gained. | To the deck: Secret Order. Set Doctrine gives way to the edict **Set Lay Doctrine** (90), and Doctrinal Faith to the law **Repressed Faith**. |
| Pathfinder | To the deck: **Call to Pilgrimage**. One Upgrade or Armor is built on the Flagship board. | To the deck: **Portal Seekers**. The Portal is placed where it was hidden, and the Clues are scrapped. |
| Hegemon | Gains **Mind Managers**. To the deck: 2 Prison Wardens. | To the deck: 2 Prison Wardens, 2 **Against Hegemony**. Every Banner not on the map is scrapped. |
| Planet Breaker | **Planet-Eater Loose** is scrapped. The pieces on Breaking Worlds are recorded and stay on it. | To the deck: **Planet-Eater Loose**. The Fragments' steps if the Hammer was never repaired. The Planet Hammer is scrapped, and the Breaking Worlds card and its tokens go to the supply for the Vox card to use. |
| Pirate | Gains **Pirate Smugglers**. The Hoard is emptied: spent for Prelude actions, moved to the board, the rest returned. | To the deck: the Pirate Fleet, **Pirate Smugglers**, Call to Action, Silver-Tongues. The Hoard's resources return to the supply. |
| Blight Speaker | Gains **Blight Fury**. To the deck: **Blight Hunters**, **Blight Reapers**, 3 **Blight Purges**. | To the deck: 1 **Blight Purge**, **Blight Panic**, Blight Looms. |
| Pacifist | Witnesses is scrapped. The Witness tokens on the map turn to Psionic, into the supply. | To the deck: Psionic Liaisons, 2 **Itinerant Empaths**. The Witness tokens are scrapped. |
| Peacekeeper | To the deck: 2 **Arms Interests**. | Oath of Peace is scrapped. Arsenal Keepers, if held, goes to the deck. |
| Warden | Gains **Warden's Levy**. To the deck: 2 **Feast Days**. | To the deck: Skirmishers, Sworn Guardians. Claims of Nobility is scrapped, and the Seats not on the map with their titles. |

Each side also scraps the cards the other side would have used, which the records list. About
thirty designs are new. The reference has code behind every one, and its notes give the lines.

### 5.3 Rulings

1. **The completed sides that ask**: the Pathfinder's free Upgrade or Armor (any empty Upgrade slot,
   or an Armor slot whose Upgrade is built and fresh, from a city or starport in supply, and nothing
   if the supply has neither), and the Pirate's Hoard (Material for Build or Repair, Fuel for Move,
   Relic for Secure, then what is left moved to their own slots or returned). Each is a question at
   Resolve Fate, in that player's place in turn order.
2. **The Pacifist's Witness tokens turn to Psionic one for one**, as the record has it, and the
   count of Psionic in play rises by each. The reference adds 1 whatever the number.
3. **The Blight Speaker's failed side** names Blight Purge 09. The three are one text, so any
   will do.
4. **Planet-Eater Loose on the failed side** breaks planets with nobody acting: its Crisis rolls
   the symbol die again, and on a match with the Crisis's own symbol that planet breaks, by the
   Breaking Worlds card's steps alone, with no battles and no test of control. The FAQ allows no
   reroll, as no player rolls. The reference offers one. Six Broken World tokens are the limit,
   and a broken planet does not break again. The reference has neither limit.
5. **The Hegemon's failed side** scraps Banners in the supply and those held as Trophies, since
   it is read before Trophies go back (inference). The reference scraps the supply's alone.
6. **Guilds Withdraw's Crisis** happens only on a hexagon or an arrow, as printed. The reference
   resolves it on any roll.
7. **Guilds Decry Terror** needs Diplomatic Fiasco in the Court deck. If that card is in the
   discard or scrapped, the edict does nothing. The reference takes it unguarded.
8. **Each new card's own rulings are its building session's**, from the card, the FAQ and the
   reference notes, written into the PR. This doc settles the frame they sit in, not thirty texts.

## 6. The "C" fates

Eight fates that exist only in Act III. Each has a final objective (section 4.7), and each setup
card opens with the Flagship's Resettle, which is the frame's (section 4.4) and is left out below.
"To win" an ambition is to take first place untied (p8), here as everywhere. Each ruling is a
default. The reference does the same unless a ruling says otherwise, and it builds all eight in
full.

### 6.1 The Overlord (F17)

Three cards. The smallest of the eight.

**Setup.** Gain Sycophants. Add Reach Rejects Overlord to the rules booklet. A player with no
Outrage may Provoke Outrage once, of a type they choose, to place 2 ships at a planet of that type,
and Sycophants does not also answer it.

**Objective, 20 at any count.** At a chapter's end: 1 for each resource type they have that
matches their Outrage, and 2 for each planet type they control that matches their Outrage. A First
Regent controls the Empire's systems for it.

**Sycophants** is the Planet Breaker's card ([26](26-flagship-fates.md)), a printing here.
**Reach Rejects Overlord** (Edict 65): each time the Edicts resolve, the Overlord loses 1, 3, 6, 8
or 10 Power for 1 to 5 Outrage.

1. **The setup's Outrage is an ordinary one**: resources and Guild cards of the type are
   discarded and an agent goes on the icon. The 2 ships go to any planet of the type, with no
   control needed. The reference places them through Sycophants' own step, with the same result.
2. **A resource type is "had" by its tokens anywhere in the player's play area**: their slots, a
   card that holds resources, and a Monopoly's supply by the FAQ. **Inference:** the Imperial Trust
   too, for a First Regent.
3. **Both counts are by type**, so a chapter pays 15 at most, and the earliest win is the end of
   chapter 2.
4. **Counted on the table as scoring began**, as every final objective is (section 4.5), so a
   Cartel's discard after the scoring comes too late to cost a type. The earlier acts count their
   end-of-chapter steps after the scoring, and their hooks are not changed.
5. **With no Outrage the Edict takes nothing.** It takes Power below 0, and from a Regent as from
   an Outlaw.
6. **A player who held the Planet Breaker's Sycophants and becomes the Overlord has two**, each
   once a turn.

**Screens.** Nothing new on the map. The callout shows both counts as things stand.

### 6.2 The Survivalist (F18)

Five cards, and the first new token of the eight.

**Setup.** Gain Vow of Survival, and Building Bunkers with its 9 Bunker tokens. Add Bunkers and
Captive Release to the rules booklet.

**Objective, 22, 18 or 14 at two, three or four players.** Each time they win an ambition: the
lower of the Captives they hold and the Bunkers on the map. And 1 each time a Blight Crisis happens
at a planet with a Bunker.

- **Vow of Survival** (lore). They cannot declare Tyrant. When they win an ambition they gain the
  second-place Power only, and never the city bonus (FAQ). When Captives are returned they keep 1
  for each Bunker on the map.
- **Building Bunkers** (ability), in the errata's words: Bunkers are their Loyal pieces. They build
  one on a planet, in a system with Loyal pieces, at most 1 a planet, by also scrapping 1 agent
  from their supply. Building one captures 1 agent from a Rival's supply. A Rival who destroys one
  scraps 1 of the Survivalist's Captives. A Bunker is harmed like a building, fills no slot and
  cannot be raided. It is Tough: 2 hits damage it and 2 more destroy it.
- **Bunkers** (law) says the same to the table. FAQ: a damaged Bunker can be repaired, and a
  Bunker neither protects the owner's other buildings from a raid nor allows one by itself.
- **Captive Release** (Edict 85): in turn order, each player with more Power than the Survivalist
  whose agents the Survivalist holds may name a Bunker they control. The Survivalist then returns
  all of that player's agents or Provokes Outrage of that Bunker's planet type.

1. **A Bunker is built with a Build action**, one a action, and arrives damaged in a system a
   Rival controls, by the base rule.
2. **No agent in supply, no Bunker.** The capture is not optional while any Rival has an agent in
   supply, and the Survivalist picks the Rival. With none to capture, the Bunker is still built.
3. **The Rival who destroys a Bunker picks the Captive scrapped.** A Crisis and Breaking Worlds
   scrap nothing. A destroyed Bunker goes where a destroyed Banner goes, which
   [26](26-flagship-fates.md) settled, and the building session confirms it.
4. **A single hit left over is lost.** It does not wait for a later battle.
5. **The kept Captives** are chosen by the Survivalist as scoring begins, when Tyrant is to be
   scored (section 4.5), a damaged Bunker counting. With no Bunker on the map they keep none. The
   reference lets them keep all, against the card.
6. **The objective counts Captives on the table as scoring began**, before any are returned. A
   Member of a Commonwealth has won what they win by their own count, as for every fate (section 9
   of [29](29-kept-fates.md)).
7. **A Blight Crisis counts at each planet with Blight and a Bunker**, whether or not a hit lands,
   each time the Crises resolve. One that the Naturalist prevents does not happen.
8. **Captive Release is in turn order** (the reference asks in reverse), needs strictly more
   Power, and reads "a Bunker you control" as control of its system.
9. **The players below them still take second place** when the Survivalist is paid as second.

**New for the game.** A Loyal token that takes hits in two steps and is built on the map. Agents
scrapped for good, the Survivalist's own and captured ones. Breaking Worlds moves a Bunker to its
card (FAQ), and the Intermission's sweep already names Bunkers in the reference.

**Screens.** A Bunker on its planet, fresh and damaged (the art exists). Build Bunker on the map.
The questions of Captive Release, and which Captives to keep.

### 6.3 The Redeemer (F19)

Four cards.

**Setup.** Provoke Relic Outrage. Gain Ire of the Keepers. Add Rebuke of the Keepers to the rules
booklet. Put Relic Fence on top of the Court deck. With two players, return every Relic on the
Keeper box to the supply.

**Objective, 16, 14 or 12.** After scoring: 3 if they won Keeper or it was not declared. And if
they won any ambition, they may scrap any number of Relics they have, for 2 each.

- **Ire of the Keepers** (lore, in the errata's words): they cannot declare Keeper, and cannot tax
  their own cities on Relic planets they do not control.
- **Rebuke of the Keepers** (Edict 70). If Keeper is declared and the Redeemer is not winning it,
  they lose Power equal to Keeper's first place. If it is not declared, the player with the most
  Relics may declare it, the Redeemer never, and a tie for most skips it.
- **Relic Fence** is the base Court's card, a printing here.

1. **"Not winning" is anything but first place untied**, were Keeper scored now: a tie and nobody
   qualifying both cost the Power. It uses the ranking the game already has for who is winning,
   which counts the two-player box. The reference leaves the box out.
2. **The Power lost** is the first-place value of every marker on Keeper, with no city bonus.
3. **"The most Relics" is Relic tokens**, not Relic cards. If the Redeemer has the most, nobody
   declares.
4. **The Edict's declaration** takes the marker an ordinary one would. With none left it does
   nothing. No card is led, so none loses its number, and the riders of a declaration follow.
5. **Its two sentences are alternatives**: a Keeper declared by the second is not tested by the
   first in the same resolution.
6. **Relics they "have"** include those on a Relic Monopoly (FAQ). **Inference:** a First Regent's
   Trust too. A scrapped Relic leaves the game, so the supply is smaller for good.
7. **The Relic Cartel.** Its holder's Rivals discard their Relics after scoring, at the same time
   as the Redeemer's scrap, and the FAQ has the player with the initiative choose the order. The
   Cartel's discard is inside the base scoring action today, so this one case needs it held back.
   The reference always lets the Redeemer go first.
8. **The two-player step is done.** The reference skips it.

**New for the game.** An Edict that tests who is winning in mid-chapter and can declare out of
turn. Resource tokens scrapped for good. A question after scoring.

**Screens.** The scrap question after scoring, in a window over the board. The Edict's offer to
declare.

### 6.4 The Guardian (F20)

Four cards, and a sixth ambition.

**Setup.** Provoke Fuel Outrage and Material Outrage. With two players, return every Material and
Fuel on the ambition boxes. Place the Edenguard tile by Tycoon. Gain Green Vault and Ire of the
Tycoons. Add Edenguard Ambition to the rules booklet.

**Objective, 20, 18 or 16.** At a chapter's end: if they win Tyrant or it is not declared, 1 for
each Material or Fuel in their Captives. And if they win Edenguard or it is not declared, 1 for
each Material and Fuel planet they control.

- **Edenguard Ambition** (law): a new ambition, to control the most Fuel and Material planets, a
  First Regent counting the Empire's. A player who would declare Tycoon may declare it instead.
- **Green Vault** (lore): when they take Material or Fuel they may put it in their Captives, even
  one taken for the Imperial Trust. There it is frozen, counts for both Tyrant and Tycoon, and
  returns to the supply when Tyrant is scored. FAQ: a gain from the supply qualifies, and if the
  lore leaves them the tokens stay as Captives, no longer frozen.
- **Ire of the Tycoons** (lore, in the errata's words): they cannot declare Tycoon or gain Power
  from it, and cannot tax their own cities on Material and Fuel planets they do not control. FAQ:
  they may declare Edenguard.

1. **Edenguard is scored as any ambition**: at least 1 to qualify, ties, a second place and the
   city bonus. It takes the marker the Tycoon declaration would have taken. Tycoon and Edenguard
   may both be declared in a chapter. The two-player boxes hold nothing for it.
2. **"Would declare Tycoon" is every way of declaring it**, a card's effect included.
3. **The Tyrant half counts the vault on the table as scoring began**, or winning Tyrant would
   empty it first and pay nothing.
4. **The Guardian still takes a place in Tycoon**, and so can keep a Rival from first. They are
   paid nothing for first or second.
5. **One question for each gain**, listing its Material and Fuel, with no limit on the vault and
   no slot needed.
6. **The tokens are the first holder's Captives** if the lore moves (FAQ). The reference keeps one
   pile that follows the card.
7. **Not settled:** whether a War Demand, which takes Trophies or Captives, can take a vault
   token. Default: it can, as the FAQ calls them Captives.
8. **The two-player step is done.** The reference skips it.

**New for the game.** The sixth ambition (section 4.9). Captives that are resources, in Tyrant's
count and its return. A question on every gain of two resource types.

**Screens.** The Edenguard tile by Tycoon, and its choice when declaring. The vault's tokens in the
Captives box.

### 6.5 The Naturalist (F21)

Four cards, and a seventh ambition.

**Setup.** Gain Blight Society and Spore Guides. Place the Blightkin tile by Empath. Add Blightkin
Ambition to the rules booklet.

**Objective, 18, 16 or 14.** At a chapter's end, if they win Blightkin or it is not declared: 1
for each system they control that has fresh Blight.

- **Blightkin Ambition** (law): a new ambition, to control the most systems with fresh Blight, a
  First Regent counting the Empire's. A player who would declare Empath may declare it instead.
- **Blight Society** (lore). They can repair and move Blight they control, never by Catapult,
  which the errata makes a rule, and the Blight is not Loyal. Once an action, if they damage or
  destroy Blight, they scrap 1 agent from their supply. In Blight Crises they may spend 1 Psionic
  to prevent them in every system with their ships.
- **Spore Guides** (protected Guild, Psionic). Seed, on a Build: roll the number die, change the
  roll by 1 for each agent they return from the Court, 6 wrapping to 1, and place 1 damaged Blight
  in a system of that cluster that has none.

1. **Blight moves as ships do**: a Move takes any number from a system the Naturalist controls to
   an adjacent one. The reference uses one rule for this and for Blight Fury (section 7.5), and
   so should this.
2. **"Blight you control" is Blight in a system they control.**
3. **A prevented Crisis spares every ship in those systems**, a Rival's and the Empire's too, and
   1 Psionic covers them all. A Flagship is a ship for it.
4. **The scrap is not a choice**, and with no agent in supply nothing is scrapped. It answers any
   action that harms Blight. The reference ties it to battle alone.
5. **Seed.** The player chooses the direction of each change. A gate is a system of its cluster.
   With Blight in every system of the cluster, nothing is placed. An empty Blight supply follows
   p19.
6. **Blightkin is scored as any ambition**, as Edenguard is (section 6.4, ruling 1).
7. **Psionic Liaisons may declare Blightkin**, as the law covers any player who would declare
   Empath. [27](27-act-one-resolutions.md) has the Liaisons declare only the ambition they name,
   which this narrows.
8. **Fresh Blight is scarce as the act begins**: its setup places damaged Blight, and repairing it
   is the Naturalist's work.

**New for the game.** The seventh ambition. Blight that a player moves and repairs. A Crisis
prevented system by system. Agents scrapped (as section 6.2).

**Screens.** The Blightkin tile by Empath. Seed on the map, with the roll and its changes. The
offer to prevent the Crises.

### 6.6 The Gate Wraith (F22)

Six cards. The largest of the eight: the map changes shape.

**Setup.** Gain Catapult Overdrive and Breaking Gates & Placing Passages. Take the 6 Passage
tokens and put one on any gate, whose ships and tokens go to the map's center. Roll the event die
and leave it in the center. Put The Dead Live by the chapter track. Add Passages & The Twisted
Passage to the rules booklet. Put Passage Storms on top of the Court deck.

**Objective, 24, 21 or 18.** Each time they win an ambition: 1 for each Passage on the map. And at
a chapter's end, before scoring: 1 for each Passage if they control the Twisted Passage, tested
before The Dead Live returns any ship.

- **Breaking Gates & Placing Passages** (ability), in the errata's words, which change the card:
  when they Catapult from a planet into the gate of its own cluster, a Passage goes on that gate.
  Every ship and token there goes to the Twisted Passage, where the moving ships stop. The starport
  used, or the Slipstream Drive with its Armor, and every building on the gate are returned. None
  is a Trophy and none of it is harm.
- **Passages & The Twisted Passage** (law). The map's center is a gate. A gate with a Passage is
  out of play, and a piece that would be placed on it goes to the center. A move may enter the
  center from a system adjacent to a gate with a Passage, and may leave it for any planet with the
  symbol on the event die, after which the die is rerolled. Players cannot harm Rivals there,
  though a Crisis can. A city there is Psionic.
- **Catapult Overdrive** (lore): they may Catapult from a Rival's starport they control, and a
  Catapult into the Twisted Passage may go on, ignoring control and Blight.
- **The Dead Live**: a destroyed ship that would go to a supply waits on this card. After all
  scoring, every ship destroyed this chapter, Trophies included, is placed fresh on the Twisted
  Passage. FAQ: Blight Hunger takes its pieces first.
- **Passage Storms** (Vox). When drawn, the player with the initiative attaches it to a Court
  card. Crisis: hit each piece in the Twisted Passage, and the card goes under the top card of the
  Court deck. When secured: any number of moves from the Twisted Passage to any planets, and the
  card stays in the Court. FAQ: its agents are captured as usual, and these moves do not reroll
  the die.

1. **The setup's gate** loses its ships and tokens to the center and its buildings to their
   owners. The setup card points at a step number the errata moved.
2. **Breaking is not a choice.** The card says "do the following" of every such Catapult, so the
   Gate Wraith cannot Catapult out through their own cluster's gate and keep it. They may still
   make a plain move into it, which is no Catapult. The game shows what the move will cost before
   it is made. The reference makes Break Gate an action of its own. Sprinter Drives' further move
   from a starport is a Catapult too (rules version 63), and asks the same, with no Cancel, as the
   move before it is made.
3. **Blight on the gate is a token** and moves with its side.
4. **For the project owner: the ring is cut at a broken gate.** The systems adjacent to it are its
   three planets and the two gates beside it, and those two gates are not adjacent to each other.
   The way round is through the center. The overlays draw exactly these five arrows. The card does
   not say, and the reference's move code could not be read.
5. **One planet a move** out of the center, in any cluster, and then the reroll. The die is the
   Events' die, so an event's roll moves the exit too. The player who made the move rolls it. So
   with Empath's Vision, and Empath declared, they may roll it once more, before Sprinter Drives or
   anything else goes by it (rules version 63). It is asked on the bar over the map, which shows
   where the Passage leads.
6. **The center is adjacent to nothing** for any other effect (the FAQ on Galactic Rifles).
7. **"Cannot harm Rivals"** leaves Blight, Free pieces and Imperial ships open to battle there.
8. **Imperial ships are on The Dead Live.** The card says "all ships", which does not leave them
   out, so they wait on it and come back with the players', and in the center they hold it for the
   Empire. The Gate Wraith was built with players' ships alone (rules version 41). The project owner
   chose the card's words after a comparison with another implementation, and version 42 has them.
9. **Passage Storms' moves go to any planets**, as the card says. The reference appears to offer
   the exit planets only.
10. **The exits are drawn on the map**: the overlays show one for a broken gate's cluster, and the
    law allows the symbol's planet in every cluster.

**New for the game.** Adjacency that changes in play. A seventh gate with rules of its own. The
event die as part of the board. A count of ships destroyed in a chapter. A Vox card that attaches,
goes back under the deck and stays when secured.

**Screens.** The Twisted Passage and each broken gate (the overlays exist), the exit planets, the
die in the center, and The Dead Live with the ships on it.

### 6.7 The Conspirator (F23)

Five cards. A secret on the shared board (decision 5).

**Setup.** Gain Farseers. Take the 8 Conspiracy tokens, 2 of each player color whatever the count
of players. Gain Conspiracies. Add Scoring Conspiracies and Foiling Conspiracies to the rules
booklet.

**Objective, 12, 9 or 6.** At scoring: 1 for each Conspiracy still face down and for each
revealed one that is right, less 1 for each that is wrong. And 1 at once for each wrong guess by a
Rival.

- **Conspiracies** (ability). When they declare an ambition they place no marker, though one must
  be available, and put a Conspiracy face down in that box. When they secure a card they may refill
  the Court with a Guild card of theirs, to put a Conspiracy face down in a box that has no
  ambition marker. FAQ: the card just secured may be the refill, and this is a declaration for
  every card that answers one.
- **Scoring Conspiracies** (law). After the ambitions are scored, the Conspiracies on scored
  ambitions are revealed. One showing a player who is first or tied for first is right. All of it
  is one move of the marker, and the revealed tokens go back to the Conspirator.
- **Foiling Conspiracies** (law). A Rival who secures a Vox card, or a card with the
  Conspirator's agents on it, may guess a face-down Conspiracy. Right, it goes back to the
  Conspirator. Wrong, the Conspirator advances 1, and by the FAQ the token stays hidden.
- **Farseers** is the base Court's card, a printing here.

1. **The Conspirator's declaration scores nothing.** Only a marker makes an ambition one that is
   scored. A token in a box with no marker stays face down, and pays 1 each chapter while it does.
2. **The card they lead still loses its number**, as it is a declaration.
3. **Any number of tokens in a box, their own color among them.** The declaration may choose a
   box that has a marker. The refill may not.
4. **A revealed token on an ambition where nobody qualifies is wrong.**
5. **With two players** the box's resources are no color, so a token is right only for a real
   player who is first or level with the box.
6. **A Commonwealth ambition is read by each player's own count** (inference, from the note on the
   Judge's card).
7. **A guess names a color**, for one token. Right or wrong, the guess and its result are public,
   and a wrong one does not show the token.
8. **A protected Guild card cannot be the refill**, and there is a refill only if the secure left
   a slot empty.
9. **Each qualifying card secured gives one guess**, an attached Vox card among them.
10. **The marker can move away from 0**, at scoring, even after a wrong guess brought it there,
    and nothing limits how far. The win is tested after the move.

**New for the game.** Tokens whose faces one player knows. A declaration with no marker. A Court
slot refilled from a player's card. A guess offered on a secure.

**Screens.** Face-down tokens in the ambition boxes, with their colors shown to the Conspirator
alone. The choice of color when declaring. The guess, and the reveal at scoring.

### 6.8 The Judge (F24)

Five cards. One player acts with another's ships.

**Setup.** Gain Vow of Fairness, The Arbiter and Judge's Chosen. Add Judge Sets Agenda to the
rules booklet.

**Objective, 6 at any count.** At a chapter's end: 1 for each ambition where players are tied for
first. With two players the resources on a box can make the tie. A Commonwealth ambition counts
only where individual players tie.

- **Vow of Fairness** (lore): their Trophies and Captives can be stolen, for 1 raid key each. A
  piece stolen by its own owner goes back to that owner's supply.
- **The Arbiter** (protected Guild, Relic), in the errata's words: at the start of scoring they
  may give resources to Rivals, up to each one's empty slots, and any of their Trophies and
  Captives. A piece given to its own owner goes back to their supply. FAQ: slots limit resources
  alone, and a card that holds resources has room without limit.
- **Judge's Chosen** (title, held by a Rival). Its holder may take actions with the Judge's ships,
  which add nothing to the holder's control. Attacking anyone but the Judge, they may add the
  Judge's ships there to their attackers. Attacking the Judge, those ships defend. FAQ: the Judge's
  Flagship is one of those ships, with its Upgrades, and a battle may be fought with the Judge's
  ships alone.
- **Judge Sets Agenda** (Edict 15). The Judge may declare any ambition with any unplaced marker,
  and then loses Power equal to that marker's second place. Then Judge's Chosen comes back to the
  Judge, who must give it to a Rival.

1. **Only a scored ambition counts**, with at least one player qualifying. Level at nothing is no
   tie. The Judge may be one of the tied.
2. **With two players, one player level with the box in first place is a tie**, as the card's
   note says. The reference counts a tie between the two players only.
3. **The ties are those of the scoring**, after The Arbiter's gifts.
4. **The Edict in the card's order**: the declaration, then the title. The reference takes the
   title back first. With no marker unplaced the title still changes hands. The same Rival may be
   named again.
5. **The Edict's declaration** may be of Edenguard or Blightkin where they are in play, and the
   riders of a declaration follow.
6. **What the Chosen may do** is every action a ship takes part in: Move, Repair, Battle, Build a
   city or a starport where one stands, and with the Judge's Flagship what the FAQ lists. That is
   what the rulebook says acting with Imperial ships is (p10), less the taxing, as the Judge's
   ships control nothing for the holder. The card names ships, so the Judge's starports and cities
   are not the Chosen's to use. The reference does the same. Repair and Build were missing here
   until PR C6 read both.
7. **In a mixed attack the Chosen assigns the hits**, the defender takes the Judge's destroyed
   ships as Trophies, and what a raid takes goes to the Chosen.
8. **Vow of Fairness is a raid's option** in a battle against the Judge.
9. **Any Trophy may be given by The Arbiter**, Blight and Free and Imperial pieces too.

**New for the game.** Actions and battles with ships of two colors. Trophies and Captives as
things a raid takes. Gifts as scoring begins. A declaration from an Edict with a chosen marker.

**Screens.** The title on its holder's board. The Judge's ships as pieces the Chosen may pick, in
moves and in the battle panel. The gifts of The Arbiter.

## 7. Act III of the "B" fates

Eight fates that completed Act II and were kept. Each has two grand ambitions (section 4.6) and no
marker. Four readings hold for every fate in this section and the next, and the reference makes
all four:

- **Control at scoring is control for objectives** (p10): a system with a fresh Imperial ship is
  the Empire's, and counts for the First Regent alone, unless Martial Law takes it from them
  (section 8.7). One helper answers it for every test below. Control in a player's own turn is the
  turn's rule, as today.
- **"More than the current Chapter" is strictly more** than the chapter's number, 1 to 4.
- **"Each Rival" is every other player**, and "more than each" is strictly more than the best.
- **"No Rival wins" an ambition** holds when it was not declared, when nobody took first place,
  when first place was tied, and when the fate's own player took it (section 4.6).

Each section gives the setup, the two grand ambitions, the Act III cards, and rulings as
defaults. The Act II cards stay in force and are in [26](26-flagship-fates.md) and
[28](28-pacifist-peacekeeper-warden.md), and the Blight Speaker's in `blight-speaker.ts`.

### 7.1 The Pathfinder (F9)

**Setup.** Gain Pilgrims. Put one Seek the Portal on top of the Court deck and tuck the other two
under Pilgrims (the errata's wording). Take the 6 Pilgrim tokens, roll the event die, and place 1
Pilgrim at each planet of the rolled symbol.

| Grand ambition | Test |
| --- | --- |
| Control the Portal | They control the Portal's system, for objectives. |
| Deliver the Pilgrims | Pilgrims on the objective card are more than the chapter's number. |

- **Pilgrims** (ability). Pilgrim tokens are their Loyal pieces. Prelude, once a turn: move each
  Pilgrim once, into a system they control or that has their Flagship, with no other Prelude
  action in between. Use the Portal (Move): if they control the Portal, every Pilgrim in its
  system goes to the objective card, and a tucked Seek the Portal goes on top of the Court deck.
  FAQ: a Pilgrim never Catapults.
- **Seek the Portal** (Vox, three copies). Crisis: in turn order, each player scraps 1 of their
  ships on the map. When secured: a player who controls the Portal scraps any number of ships in
  its system, anyone's, for 2 Power each, and the card is shuffled into the Court deck.

1. **The setup's roll is the die's symbol**, so six Pilgrims go out, one a cluster. The Portal's
   own planet is not left out.
2. **A Pilgrim moves one step**, to an adjacent system that qualifies. The card gives no
   distance. The reference appears to do this, on a helper that was not read through.
3. **Use the Portal costs a Move action** and tests control in the turn. It may be used with no
   Pilgrim in the system, and still brings out a Seek the Portal while one is tucked.
4. **The Crisis**: each player picks one of their own ships, a damaged one if they like. A
   Flagship is not offered. A player with none scraps nothing. A scrapped ship leaves the game.
5. **When secured**: only ships, so no Flagship and no Blight, and Imperial ships are included.
   Any player may be the one. The card is shuffled in whether or not a ship was scrapped.
6. **Pilgrims are pieces for presence**, as the FAQ has agents on Rumors (section 7.4). Nothing on
   their cards harms or moves them, and they add nothing to control. A new Passage takes them from
   its gate, with everything else there (section 4.12, PR L15).
7. **Portal Seekers**, from the failed side of Act II, is section 4.6, point 5.

**Screens.** Pilgrims on their planets (the art exists) and their count on the objective. The
Prelude move by clicking the map. Use the Portal beside Move.

### 7.2 The Hegemon (F10)

**Setup.** Gain Happy Hosts.

| Grand ambition | Test |
| --- | --- |
| Deny Tyrant | No Rival won Tyrant. |
| Spread the Banners | Banners on the map are more than the chapter's number. |

- **Happy Hosts** (protected Guild). Pacify (Secure): capture every damaged ship they control,
  except Loyal ones. When Captives are returned in scoring, they may keep 1 Captive for each
  Banner they control or that nobody controls.

1. **"Ships you control"** are damaged ships in systems the holder controls: Rivals' and Imperial
   ones, never a Flagship. The action secures no card.
2. **A captured ship is a Captive**: it counts for Tyrant, and goes back to its owner's supply, or
   the Imperial supply, when Captives are returned (section 4.9).
3. **Keeping** counts Banners on the map, damaged ones too, in systems the holder controls or
   that no player and not the Empire controls. Any Captives may be kept, agents or ships, chosen
   as scoring begins (section 4.5). With no such Banner they keep none. The reference keeps all in
   that case, a slip, and counts systems where this counts Banners.
4. **Act III has no Intermission**, so Blight destroys no Banner at an act's end again.

**Screens.** Pacify beside Secure. Ships in the Captives box. The choice of Captives to keep.

### 7.3 The Planet Breaker (F11)

**Setup.** The pieces that were on Breaking Worlds go back on it. Everyone is reminded that a
Broken World token makes each player Provoke Outrage of that planet's type. No card is added.

| Grand ambition | Test |
| --- | --- |
| Both | No Rival wins Warlord. |
| Spread Outrage | Every player has at least one Outrage, the Planet Breaker too. |
| Break the worlds | Buildings on Breaking Worlds are more than the chapter's number, or no building is on the map. |

1. **The pieces never left the card** in this game's state: the completed Resolution records
   them, and nothing moves them. The setup step is then a check that they are there.
2. **"Buildings" are cities and starports**, of every color and Free ones, on the card and on the
   map. Banners and Bunkers go to the card by the FAQ and are not counted. The reference reads it
   so. The other reading counts them, since the card that sends them there says buildings.
3. **A city on a Flagship board is not on the map** (the note to the Steward's errata, section
   8.1).
4. **Six tokens, six broken planets** across Acts II and III, as the tokens are two-sided. The
   Act II build did not hold to six, and does from PR L3. The reference does not.
5. **Break World is harm at its planet**, for Empathy for All (the FAQ), as built in PR L12, and for
   Ceasefires, as built in PR L13. Planet-Eater Loose's is nobody's.
6. **The Act II objective ends with its act**, from rules version 43
   (`BREAKER_ENDS_WITH_ACT_TWO_FROM`). Before it, a player who had been the Planet Breaker went on
   taking Hammer Fragments in Act III, 1 each to their new fate's objective, and a planet they broke
   gave it 6. Seen in a random game for PR C7. Now the Fragments are off the map in Act III, as the
   failed side takes them (section 5.2) and the completed side has none left, and a break advances
   nothing. The rest of the failed side is applied from rules version 47. In a game begun before it,
   a player who failed with all six Fragments keeps the Planet Hammer and can break planets with it.

**Screens.** The grand ambition rows, and Planet-Eater Loose's dice in the event panel.

### 7.4 The Pirate (F12)

The secret of decision 5: one planet is hidden for the whole act, and the players who may see each
clue change as it goes.

**Setup.** Shuffle the 2 Rumors Spread cards into the Court deck. Place the 2 True and 2 False
Rumor tokens face down, each on a different planet. Add Rumors of the Haven and Sharing Rumors to
the rules booklet.

| Grand ambition | Test |
| --- | --- |
| Both | The Pirate Hoard holds at least 2 resources. |
| An empty Haven | They choose to declare, truthfully, that no Rival piece is in the Haven's system. |
| A Haven held | They choose to declare, truthfully, that a Loyal piece is in the Haven's system. |

**At the end of Act III**, each Rival in turn order may name one planet they control. The True
Rumors are then shown. A Rival who named the Haven gains 10 Power and the Pirate loses 10. If
nobody did, the Pirate gains 10.

- **Rumors of the Haven** (law). The Pirate may look at the Rumors. A Rival may look at a Rumor
  that has their agent on it. A player who steals anything from the Pirate in battle may also put
  1 agent on a Rumor that has none of theirs. FAQ: an agent on a Rumor is its owner's Loyal piece
  in that system.
- **Rumors Spread** (Vox, two copies). Crisis: in the rolled cluster every Rumor turns face up
  and every agent on one goes back, and the card is discarded if any Rumor turned. When secured:
  the player may put an agent on a Rumor in a system where they have pieces, and the card is
  discarded.
- **Sharing Rumors** (Summit). Share Rumor, a Negotiation action between Rivals of the Pirate:
  one who has an agent on a Rumor lets the other put an agent there.

1. **The Haven is the two True Rumors and nothing else**: the cluster of the planet under
   "Cluster Correct" and the symbol of the planet under "Symbol Correct". No planet is recorded.
   It may itself hold a Rumor. The four planets are different, as the card says. The reference
   allows two on one planet.
2. **The placement is the Pirate's private question**, on the map, with the cover the
   Pathfinder's secret has on a shared screen.
3. **Who sees a face-down Rumor's face**: the Pirate always, and each Rival while they have an
   agent on it. The reference has no way for a Rival to look. This is what an online game must
   hide seat by seat (section 11).
4. **The declarations are asked** after the declared ambitions are scored (section 4.5), only
   with 2 resources on the Hoard, and each is offered only when it is true. The Pirate may make
   one, both or neither. What they declare is public, and tells the table something. With nothing
   true they are asked all the same (PR L16), so the asking tells it nothing.
5. **"Rival pieces"** are another player's ships, Flagship, buildings, tokens and agents on
   Rumors. Free buildings, Imperial ships and Blight are no player's.
6. **The FAQ's case**: a Rival's agent on a Rumor in the Haven's system is that Rival's piece
   there. It spoils the first grand ambition and can never be the Pirate's piece for the second.
7. **The Crisis** turns only face-down Rumors, returns agents from every Rumor in the cluster to
   their owners' supplies, and with nothing turned the card stays in the Court.
8. **When secured**, the agent comes from the supply and the Pirate may be the one, their agent
   then being a Loyal piece for the second grand ambition. The reference offers only Rumors still
   face down on which the player has no agent, and so should this.
9. **The battle line** needs no presence at the Rumor, and answers anything a raid takes from the
   Pirate.
10. **Share Rumor** needs the consent of the Rival who places, as any Negotiation action, and the
    Pirate is party to none.
11. **The last guesses** come after chapter 4's scoring and before the winner is found (section
    4.8). Control is control for objectives, as it is no one's turn. A planet has one controller,
    so at most one Rival can name the Haven. The guesses are made in order and in public.

**Screens.** The four Rumor tokens, face down or up (the art exists). The Pirate's placement. A
look at a Rumor for a seat that may. The declarations on the board, and the last guesses on the
map.

### 7.5 The Blight Speaker (F13)

**Setup.** Gain Blight Hunger.

| Grand ambition | Test |
| --- | --- |
| Deny Warlord | No Rival wins Warlord. |
| Gorge the Blight | Blight Hunger holds more pieces than the chapter's number. |

- **Blight Hunger** (lore). A piece destroyed by a Blight Crisis goes on this card, the holder's
  own included. After scoring, every piece on it is returned.

1. **Every piece a Blight Crisis destroys**, whoever's it is: Imperial ships and a Flagship's
   Upgrades and Armor among them. Each counts 1.
2. **They are not Trophies** and count for nothing but the second grand ambition.
3. **A Crisis that Blight Fury's Anger starts is a Blight Crisis** (the completed side of Act II),
   which is how the Blight Speaker feeds the card. The same rule moves Blight for Blight Fury and
   for the Naturalist's Blight Society (section 6.5).
4. **Returned at step 7 of the chapter's end** (section 4.5), each to its owner's supply.
   **Inference:** The Dead Live does not then take them, as the FAQ gives Blight Hunger the claim.
5. **The reference also meets the second** when no city or starport is left on the map. That is
   the Planet Breaker's card, not this one, and is not copied.
6. **The card works for whoever holds it.** Only the Blight Speaker's objective reads it.

**Screens.** Blight Hunger with the pieces on it, and Anger's roll on the map (PR L4).

### 7.6 The Pacifist (F14)

**Setup.** Add Empathy for All, Reconcile with the Outraged and Rebuke of the Empaths to the rules
booklet. A second copy of the law is a table reminder and needs no rule.

| Grand ambition | Test |
| --- | --- |
| Hold nobody | They have no Trophies and no Captives, as scoring began. |
| Give the gift away | Their Rivals together have more Psionic than they do. |

- **Empathy for All** (law). A player who harms anything at a planet whose type matches a
  resource they have Provokes Outrage of that type. In battle it comes after the hits and before
  the raid, always, even with no hit dealt (FAQ).
- **Reconcile with the Outraged** (Summit). Forgive, a Negotiation action: take a Rival's Outrage
  as a Favor. In the Call to Order the Summit's caller may Forgive a Rival without consent by
  giving that Rival a Psionic. The errata removes the note that the Rival must be able to hold it.
  A holder of the Psionic Monopoly must consent to the gift (FAQ).
- **Rebuke of the Empaths** (Edict 60). If Empath is declared, each player discards every
  resource that matches an Outrage of theirs, and each player with no Psionic Outrage gains 1
  Psionic. Guild cards and frozen resources are spared.

1. **Psionic a player "has"** is counted as p27 counts resources: their slots, a card that holds
   resources (Well of Empathy counts against the Pacifist), a Monopoly's or Cartel's supply for
   its holder, and the Trust for the First Regent. Level, 0 against 0 included, is not more.
2. **Harm is every harm with a player behind it**: a battle, from the moment a defender is
   chosen, a card that hits or destroys, and Break World (FAQ). Harm in a gate has no type. Harm to
   Blight, Free buildings and Imperial ships counts. Only the player harming is tested, on what
   they have at that moment. The reference raises it from battle and one other action only.
   **One harm point serves this law and Ceasefires** (section 7.7), built by whichever comes first.
3. **Forgive** is open to any player, for one Outrage of a consenting Rival. The agent on that
   Outrage becomes the forgiver's Favor and the Outrage is cleared. An Outrage with no agent on it
   has nothing to take.
4. **The forced Forgive** costs the caller 1 Psionic of their own, and the Rival rearranges to
   take it. The reference still asks for an empty slot, against the errata. The caller may return
   the Favor in the same Call to Order.
5. **The Rebuke** reads "declared" as declared this chapter in any way. It discards what the
   player has that is not frozen, on cards too. When the supply cannot give every Psionic, the
   player with the initiative chooses who gains (FAQ). The reference pays in turn order.

**Screens.** The Outrage a battle will provoke, shown before the defender is chosen. Forgive in
the Summit. The reminder card by the map.

### 7.7 The Peacekeeper (F15)

**Setup.** One Ceasefire token for each cluster: at Peace if the Peacekeeper controls any system
of the cluster, a First Regent counting the Empire's, and at War if not. With two players, return
the Weapons on the Warlord box. Add Ceasefires, Empire Balks at Peace, Peace Dividends and Peace
Accords to the rules booklet.

| Grand ambition | Test |
| --- | --- |
| A small peace | 2 or more clusters are at Peace. |
| A wide peace | 5 or more clusters are at Peace. |

- **Ceasefires** (law). To harm anything in a cluster at Peace, except Loyal pieces and Blight, a
  player must spend 1 Weapon, and the cluster turns to War. Harm is a battle, a hit, damage or
  destruction, and not a Crisis. FAQ: this Weapon is besides one spent for its Prelude action,
  and each cluster turned costs one.
- **Empire Balks at Peace** (Edict 34). If the Policy is War and the Peacekeeper is an Outlaw, the
  First Regent may turn to War one cluster where the Empire controls at least 2 systems.
- **Peace Dividends** (Edict 35). Each player gains 2 Power for each system they control in
  clusters at Peace. The First Regent is paid for the Empire's systems only under a Policy of
  Peace.
- **Peace Accords** (Summit). Broker Peace, a Negotiation action: turn a cluster to Peace with the
  consent of players who between them control at least 2 of its systems, the broker included. A
  Rival's consent may be had by returning 1 of their Favors, by any player. FAQ: a player who
  controls 2 systems there needs nobody.

1. **The setup is tested once**, on the map as the turnover left it. Nothing turns a token
   afterward but the cards.
2. **The Weapon is spent when the harm is chosen**, from slots it can be spent from, so not from
   Arsenal Keepers. One Weapon turns the cluster, and harm there is then free. A player with no
   Weapon cannot harm there, and the map says why.
3. **Spared**: the harming player's own pieces, and Blight. Imperial and Free pieces are not.
4. **Not settled: a player with Weapon Outrage.** Outrage stops a resource's Prelude use, and this
   is not that. Default: they may pay, and as built they do.
5. **Loyal Marines pay with any resource**, in the reference and as built. The card lets its holder
   spend any resource as a Weapon.
6. **"The Policy is War"** is either War card, Act II's or the Steward's Authority one. The
   reference tests the first alone, so its edict is dead beside a Steward. The Empire controls a
   system that has a fresh Imperial ship. One cluster at most each time, and the First Regent may
   decline.
7. **Peace Dividends** pays for gates as for planets, by control for objectives. A Regent who is
   not First Regent is paid nothing for the Empire's systems.
8. **Broker Peace** is open to any player. If the players willing cannot reach 2 systems, the
   cluster stays at War, and no Favor is returned.
9. **The two-player step is done.**

**Screens.** A Peace or War token in each gate (the art exists). The Weapon a battle will cost.
Broker Peace in the Summit, with whose consent it has.

### 7.8 The Warden (F16)

**Setup.** The 6 Court tokens go by the Court. Add Feudal Courts and Lords Gain Power to the rules
booklet.

| Grand ambition | Test |
| --- | --- |
| The greatest Lord | They are Lord of more Fiefs than each Rival. |
| Hold the Seats | They control more Seats than the chapter's number. |

- **Feudal Courts** (law). A player who influences an empty Court card, the Imperial Council
  aside, may put on it the Court token of a Fief where they are Lord or Vassal. Only that Fief's
  Lord and Vassals may influence or secure a card with a token. A Lord who secures it returns the
  token and every Vassal's agents. When a Vassal secures it, the token stays for the card that
  refills the slot. A Ransack takes such a card only after destroying a city in that Fief.
  Errata: a Seat that is returned takes its Court token with it.
- **Lords Gain Power** (Edict 80). For each Fief, from cluster 1 clockwise: its Lord gains 3
  Power, and then may influence or secure the card that Fief's token is on.

1. **An empty card has no agents on it.** One token a card, though the letter of the card would
   allow a second after a Vassal secures.
2. **Lord or Vassal is tested at the influence or the secure.** Agents already on the card stay.
   One whose owner is no longer a Vassal is captured as usual.
3. **A Lord securing** sends the token to the supply and Vassals' agents home uncaptured. So does a
   Lord's Ransack (PR L8). Any other player's Ransack leaves the token.
4. **The token belongs to the slot**: it stays when its card is buried or discarded, as when a
   Vassal secures (inference, and the reference's behavior). It goes when its Fief's Seat does.
5. **The edict runs clusters 1 to 6**, skipping a cluster with no Lord. The reference runs 6 to
   1. A Lord of two Fiefs gains twice. Its influence is one free agent from the supply. Its secure
   needs the usual majority and resolves in full. The Lord does one, or neither.
6. **The second grand ambition** counts Seats in systems the Warden controls, for objectives,
   whoever is their Lord. The first needs at least one Fief.

**Screens.** The Court tokens on Court cards (the art exists), the offer on an influence, and the
edict's question on the shelf of Court cards (PR L8).

## 8. Act III of the "A" fates

Eight fates that completed Acts I and II and were kept twice. The four readings at the head of
section 7 hold here. The Act II cards stay in force and are in [29](29-kept-fates.md).

### 8.1 The Steward (F1)

**Setup.** Add Imperial Sponsor to the rules booklet and put the Sponsored token on the First
Regent tile. The three Govern the Imperial Reach cards are scrapped and the three Govern with
Authority cards take their place. The First Regent chooses which is on top. Outlaws now owe the
Imperial Demand when the Empire controls a city or a Flagship of theirs.

| Grand ambition | Test |
| --- | --- |
| The Empire's cities | They are a Regent, and the Empire controls every Outlaw city on the map, or there is no Outlaw. |
| A full Trust | They are the First Regent, and the Imperial Trust holds more resources than the chapter's number. |

- **Imperial Sponsor** (Edict 05). The First Regent must put the Sponsored token on an undeclared
  ambition, or leave it where it is, and may then add 1 of their resources to the Trust. A player
  who declares the Sponsored ambition must take 1 resource from the Trust, gains the second-place
  Power of the marker just placed, and returns the token to the tile. An Outlaw who does becomes
  a Regent. FAQ: scoring does not move the token.
- **Govern with Authority** (Edict 03, three Policies). Each is the Act II card with two changes:
  the Demand also falls on an Outlaw with a city or a Flagship the Empire controls, and the
  Imperial Action is larger. War gives each Regent a Weapon and any 1 resource. Escalation places
  4 Imperial ships. Peace doubles each Regent's city bonus.

1. **"Outlaw cities on the map"** are the Loyal cities of players who are Outlaws, fresh or
   damaged, in systems. The errata added "on the map" because a Flagship's Upgrades now count as
   in its system for other purposes, so a city on a Flagship board is not one. Outlaws with no
   city on the map leave the ambition met.
2. **The Trust's count** is every resource token on it, of any type.
3. **With no First Regent at setup** the Steward chooses the Policy, and Imperial Sponsor does
   nothing while there is none. The reference does both.
4. **Oath of Peace bars War for its holder**, so it is tested on the player choosing. The
   reference tests the Steward, a slip.
5. **The Sponsored ambition.** A box with no marker is undeclared, resources on a two-player box
   notwithstanding. With every box declared the token stays. The declaring player picks the
   resource, and with the Trust empty still gains the Power. The Power is the second place of the
   marker that declaration placed, so a Conspiracy, which places none, gains 0. Any way of
   declaring counts. An Outlaw who becomes a Regent with no Regents left takes the First Regent
   tile, as Revive the Empire has it.
6. **The Demand on an Outlaw** needs their city or Flagship in a system with a fresh Imperial
   ship. With nothing to give they give a Favor. Only a Regent can be made an Outlaw for having
   no agents, so an Outlaw with none gives nothing.
7. **War's Action gives what it can** (FAQ): a Weapon alone, or the other resource alone. "If the
   supply is empty" is read for each resource type. Whoever Imperial Quorum gives the Action to
   chooses the second resource.
8. **Escalation with fewer than 4 ships** in the supply places what there is.
9. **Imperial Quorum still says who does each part.** The cards print no fallback, and none is
   needed, as nothing removes the Quorum.

**Screens.** The Sponsored token on a tile or a box. The three new Policy cards in the booklet.

### 8.2 The Founder (F2)

**Setup.** Call for Armistice is scrapped and Mass Call for Armistice takes its number, with the
Armistice cards under it. Gain Freedom Fighters.

| Grand ambition | Test |
| --- | --- |
| Both | The Commonwealth won the Commonwealth ambition this chapter. |
| Free cities | 3 or more Free cities are controlled neither by the Empire nor by a player who is not a Member. |
| Many Free cities | 7 or more are. |

- **Mass Call for Armistice** (Edict 25). Scrapped if there is no Member. The Member with the
  least Power may attach an Armistice to a Court card, and a tie skips this. Then the Founder may
  do the same.
- **Freedom Fighters** (protected Guild). Incite Revolt (Battle): in a system with a fresh Free
  city, destroy every damaged Rival ship and every damaged Imperial ship, the Truce
  notwithstanding, and take no Trophies.

1. **"Won"** is first place untied for the Commonwealth on the marked ambition, in this
   chapter's places. The Founder need not be a Member.
2. **A Free city counts** fresh or damaged, in a system with no fresh Imperial ship that no
   non-Member controls. An uncontrolled system counts. Seven meet both.
3. **The Founder's Armistice** does not depend on the Member's: it is offered after a tie, to a
   Founder who is no Member, and a second time to one who was also the Member with the least
   Power. Each needs a Court card with nothing attached.
4. **The edict is scrapped as the last Member leaves**, as Call for Armistice is in Act II, and a
   setup with no Members adds none (PR L9). Nobody becomes a Member again, so to test for Members
   when it comes up to resolve would come to the same.
5. **Incite Revolt is an action a Battle pip pays for, not a battle**: no defender, no raid, no
   presence needed. It is harm, for Feudal Law, Ceasefires and Empathy for All. A Flagship is not
   destroyed.
6. **Under an Armistice** a Member's ships are spared and the rest are destroyed (the FAQ's
   "against"). The reference withholds the whole system, which is stricter.

**Screens.** Incite Revolt on the map, with what it will destroy in the hint, on each system's label
and in its hover (PR L9).

### 8.3 The Magnate (F3)

**Setup.** The Economy card goes by the map, Closed side up if the Magnate is a Regent and Open
if an Outlaw. Add Closed & Open Economy to the rules booklet.

| Grand ambition | Test |
| --- | --- |
| A Monopoly | They have at least 1 Monopoly. |
| Two | They have at least 2. |

**After scoring**, they must scrap 1 Monopoly they have and every resource of its type that they
have.

- **Closed Economy**, while the Magnate is a Regent: a Regent cannot tax a city in a system the
  Empire controls, a Loyal one included, without the Monopoly of its type.
- **Open Economy**, while the Magnate is an Outlaw: every player may tax their own cities more
  than once a turn, and the Magnate may so tax Rival and Free cities too.

1. **The scrap is the Magnate's step after scoring** (section 4.5, step 6), every chapter, the
   fourth included. They choose the Monopoly. With none, nothing is scrapped. The reference asks
   before it pays the grand ambitions, with the same result for the Magnate.
2. **What goes**: the Monopoly card, its stock, and every token of the type in the Magnate's
   play area, on cards and on the Trust too. All leave the game. Tokens of the type that Rivals
   hold stay, and return to an ordinary supply when spent. Nobody can gain that Monopoly again.
3. **The total that Gain Monopolies measures against falls with them.** The reference leaves it,
   a slip.
4. **The Magnate is exempt from Closed Economy.** The Economy card says so and the law does not.
   The reference follows the card. After a Monopoly is scrapped, no Regent can match its type.
5. **Each repeated tax is a full tax action**: it costs an action, and a Rival's city gives up an
   agent each time.
6. **The side turns at once** when the Magnate becomes an Outlaw or a Regent. Taxes already made
   stand.

**Screens.** The Economy card by the map. A city that cannot be taxed says why.

### 8.4 The Advocate (F4)

**Setup.** Gain Guild Loyalty. Add Guild Supremacy to the rules booklet. A second copy is a table
reminder.

| Grand ambition | Test |
| --- | --- |
| Many Guilds | The different suits among their Guild cards are more than the chapter's number. |
| A Court of Guilds | Guild cards are more than half of the cards in the Court. |

- **Guild Loyalty** (lore): when they Provoke Outrage they discard no Guild cards.
- **Guild Supremacy** (law): when scoring, Guild cards count twice.

1. **The first** counts Guild cards in their play area. One attached to a Court card is not
   theirs to count.
2. **The second** counts every card in the Court: each slot's card, the Imperial Council, and
   every attached card. The Guild cards among them must be more than half. The card's example: 6
   cards need 4.
3. **Guild Supremacy doubles** each Guild card in a count for a declared ambition, for every
   player: Tycoon, Keeper and Empath, Warlord under War Profiteering, and the Commonwealth's
   pooled count. It doubles nothing in a grand ambition and nothing counted at another time.
4. **Guild Loyalty is its own card.** The engine has a fan-made lore of that name (`lore29`),
   which protects only the Outraged suit. The base rule discards only that suit, so the two come
   to the same, and the fate's PR compares them before sharing a design.
5. **A former Advocate** has Advocate's Demand scrapped (section 5.1).

**Screens.** The count of the Court on the callout, as it stands. Guild Supremacy's reminder card
is a button by the ambition boxes (PR L6).

### 8.5 The Caretaker (F5)

**Setup.** Add Golems Sate Their Appetite to the rules booklet. Every Sleeping Golem wakes, which
the Golems law already does at an act's setup.

| Grand ambition | Test |
| --- | --- |
| Consume lore | They have a Golem, and choose to scrap 1 lore card they have, not the Golem Hearth. |
| Silence a Golem | They choose to scrap 1 Golem they have. |

- **Golems Sate Their Appetite** (Edict 10). In turn order, each player must scrap 1 Guild card
  for each Awake Golem they have, protected ones too. A player with none scraps the leftmost
  Guild card in the Court that has agents on it, and those agents. Then every Sleeping Golem
  wakes.

1. **Asked after the declared ambitions are scored** (section 4.5, step 3): the lore card first,
   then the Golem, each once a chapter and each to be declined.
2. **"Have a Golem"**: a token of either side in their slots, the Hearth's and Ancient Holdings'
   included.
3. **The lore card** is one in their play area. Resources on it go to the supply (FAQ). The
   reference gives Ancient Holdings' to the Caretaker and handles no other card. The FAQ's three
   after-effects, for Gate Stations, Gate Ports and Green Vault, are built with it. A Golem on a
   scrapped Ancient Holdings is discarded, so it falls Sleeping and goes to a Rival (PR L10).
4. **A scrapped Golem leaves the game**, and takes its Unstable card with it wherever that is
   (the errata on each Unstable card). The reference tests for it at each Court refill.
5. **The edict.** Who has Awake Golems is fixed as it begins, as the FAQ fixes Golem Worship. The
   owner chooses the cards. Each Golem a player cannot pay for takes one Court card, so a player
   with two Golems and one Guild card scraps their own and one from the Court. Every agent on
   that Court card is scrapped, whoever's, and the slot refills at once. With no such card,
   nothing. Resources on a scrapped Guild card go to the supply.

**Screens.** The two questions at the chapter's end and the edict's choice of card, each in a window
with the art of what may go (PR L10).

### 8.6 The Partisan (F6)

**Setup.** Gain Sower of Division.

| Grand ambition | Test |
| --- | --- |
| The most Guilds | They have more Guild cards than each Rival. |
| The initiative | They hold the initiative marker. |

- **Sower of Division** (lore): at a round's end, when they get the initiative by Surpassing,
  they may put 1 of their agents on a Rival's empty Outrage slot. It does not Provoke Outrage.

1. **Guild cards in play areas**, by kind. The reference counts every card there.
2. **The initiative** is read after the chapter's last round has settled it.
3. **"By Surpassing"** is taking the marker at the round's end with the highest card of the lead
   suit, nobody having seized. A seize does not count, and neither does keeping the marker.
4. **The agent** comes from their supply, and with none there the power cannot be used. They
   choose the Rival and the type. The Rival is then Outraged in that type in every way, and
   discards nothing.
5. **When that Outrage is cleared** the agent goes back to its owner's supply.
6. **It works for whoever holds it.**

**Screens.** The offer at the round's end, on the Rival's board.

### 8.7 The Admiral (F7)

**Setup.** Add Martial Law to the rules booklet. A second copy is a table reminder.

| Grand ambition | Test |
| --- | --- |
| Both | They are a Regent. |
| Nine planets | They control at least 9 planets. |
| The largest fleet | They have more Loyal ships on the map than each Rival. |

- **Martial Law** (law). A Regent other than the Admiral, with neither Imperial Officers nor
  Rogue Admirals, cannot Command the Imperial Fleet: on their turn they control no system the
  Empire controls and take no action with Imperial ships. If they are the First Regent, they do
  not control the Empire's systems for ambitions, objectives and events. Their Catapult move ends
  at a gate the Empire controls. FAQ: Imperial Authority is not overridden, and the Truce holds.

1. **Planets, not gates**, controlled for objectives. A planet with a fresh Imperial ship counts
   for the Admiral only as First Regent, whatever ships they have there. Imperial Officers adds
   nothing, as a chapter's end is no turn.
2. **Ships**: their own on the map, damaged ones too, a Flagship counting as 1, for both sides.
   Imperial ships are nobody's.
3. **Martial Law is one test**, read wherever a Regent's command of the Empire is: control in a
   turn, control for objectives, bringing the Empire to an attack, moving Imperial ships, and
   passing an Empire gate. The reference builds it so.
4. **It reaches every "control for objectives" in this doc**: the helper at the head of section
   7 reads it, so a bound First Regent loses the Empire's systems for the Peacekeeper's setup,
   Peace Dividends, the Warden's Seats and the Portal alike.
5. **A bound Regent who is attacked** still has Imperial ships added to their side (inference:
   it is not their action). The reference was not read for it.
6. **An Admiral who is an Outlaw** meets neither ambition, and the law still binds the Regents.

**Screens.** The reminder card by the map, a button under the Empire's. The hover of a system names
the Regents Martial Law bars there (PR L5).

### 8.8 The Believer (F8)

**Setup.** Dominant Faith goes in front of Doctrinal Faith. Add Breaking the Faith to the rules
booklet. The Doctrine turns to the Ideal with more markers on ambitions, Wisdom on a tie. The
Ideals go back on the ambitions they were on.

| Grand ambition | Test |
| --- | --- |
| Two of the Faith | 2 or more ambition markers are on ambitions that have an Ideal. |
| All of the Faith | All 3 are. |

- **Dominant Faith** (law). Doctrinal Faith's rules, and one more: a player who plays a card that
  is not Faithful cannot declare an ambition that has an Ideal that turn. FAQ: it binds every way
  of declaring, and with no Ideal marker left a declaration places none.
- **Breaking the Faith** (law). A Rival of the Believer who destroys one of the Believer's cities
  may remove 1 Ideal from an undeclared ambition.

1. **Markers are counted, not ambitions**, as the card's note says: two markers on one ambition
   with an Ideal meet the first. They are counted as scoring began, before they leave the boxes.
2. **The Ideals are in the game's state across the turnover.** The completed Resolution records
   them, and the setup's last step is a check. The Doctrine is set from them.
3. **Dominant Faith binds every player**, whatever card they play and however they declare on their
   turn: Galactic Bards, a Prelude's, a Vox card's, a Conspiracy. An Edict's declaration is on
   nobody's turn and is not barred (PR L7). A Faithful card played face down is still Faithful.
4. **Breaking the Faith** answers any destruction with a player behind it, in battle or not, and
   never a Crisis. One question for each city. An undeclared ambition has no marker this chapter.
   The Ideal goes back to its supply and may be placed again.
5. **Set Doctrine stays in the booklet.**

**Screens.** The Ideals on the ambitions, as today. An ambition a card cannot declare says why.
Breaking the Faith is asked on the ambition track (PR L7).

## 9. Rulings for the project owner

Every numbered ruling in sections 4 to 8 is a default, and a building session follows it unless
told otherwise. These are the ones that change how a game plays out and that a card does not
settle. Each has the default the doc takes.

| # | Question | Default |
| --- | --- | --- |
| 1 | Is a grand ambition tested before or after Trophies and Captives go back? | Before, on the table as scoring began (section 4.6). The reference agrees. |
| 2 | Who wins when two "C" players complete with the same Power? | The earlier in turn order (section 4.7). The rulebook stops at most Power. |
| 3 | Does Portal Seekers pay a "C" player? | Yes, for one grand ambition, by the FAQ (section 4.6). |
| 4 | The Gate Wraith: must a Catapult through their own cluster's gate break it? | Yes, as the card reads (section 6.6). The reference makes it a choice. |
| 5 | The Gate Wraith: is the ring of gates cut at a broken gate? | Yes (section 6.6). The card is silent and the reference was not read for it. |
| 6 | The Dead Live: are Imperial ships returned to the Twisted Passage? | Yes, from rules version 42 (section 6.6). |
| 7 | Can a War Demand take Material or Fuel from the Green Vault? | Yes, as the FAQ calls them Captives (section 6.4). |
| 8 | The Judge at two players: does one player level with the box make a tie? | Yes, by the card's note (section 6.8). The reference says no. |
| 9 | Judge's Chosen: which actions may the holder take with the Judge's ships? | Every action a ship takes part in: Move, Repair, Battle and Build, as with Imperial ships (p10), and not the Judge's buildings (section 6.8). |
| 10 | How far does a Pilgrim move? | One step, to an adjacent system (section 7.1). |
| 11 | The Planet Breaker: do Banners and Bunkers on Breaking Worlds count as buildings? | No, cities and starports only (section 7.3). |
| 12 | Is the Magnate bound by Closed Economy? | No. The Economy card exempts them and the law card does not say (section 8.3). |
| 13 | Can a player with Weapon Outrage pay for a Ceasefire? | Yes (section 7.7). |
| 14 | When a "C" objective counts something "at the end of a chapter", is it before or after a Cartel's discard? | Before, with everything else (section 4.5). |

### 9.1 Where a default differs from the reference on purpose

The reference's live build plays the whole of Act III and was read for every fate (see "The
reference", above). It is a second reading, and where it and a card differ, the card, the errata
and the FAQ decide. These are kept different:

| Where | The reference | This design |
| --- | --- | --- |
| The last tie-break | Turn order alone. | "A" over "B" over "C", then turn order (p8). |
| Markers | May pass 0. | Stop at 0, the Conspirator's aside. Same in play. |
| Two-player setup steps (Redeemer, Guardian, Peacekeeper) | Not done. It needs three players. | Done. |
| Vow of Survival with no Bunker | Every Captive kept. | None kept. |
| Captive Release | Asked in reverse turn order. | In turn order, as printed. |
| The Redeemer against the Relic Cartel | The Redeemer always first. | The initiative holder orders them (FAQ). |
| Rebuke of the Keepers | The two-player box left out of who is winning. | Counted, as the scoring counts it. |
| Green Vault when the lore moves | One pile that follows the card. | The tokens stay the first holder's Captives (FAQ). |
| Blight Society's scrap | In battle only. | Any action of the holder's that harms Blight. |
| Breaking a gate | A chosen action. | What every such Catapult does. |
| Passage Storms' moves | To the exit planets. | To any planets, as printed. |
| Judge Sets Agenda | The title returns first. | The declaration, then the title. |
| The Judge's ties at two players | Players only. | The box can make the tie. |
| Happy Hosts with no Banner that counts | Every Captive kept. | None kept. |
| The Pirate's Rumors | Two may share a planet, and no Rival can look at one. | Four planets, and a Rival looks with an agent. |
| The Pirate's declaration of a Loyal piece | Logged as the other declaration. | Logged as what was declared. |
| A raid of the Pirate | An agent for a Rumor offered after each thing taken. | Offered once, as the battle ends. |
| The second grand ambition of the Blight Speaker | Also met with no city or starport on the map. | The card's test only. |
| Broken planets | No limit, and one may break twice. | Six tokens, once each. |
| Planet-Eater Loose's Crisis | A reroll is offered. | None (FAQ). |
| Empathy for All | Battle and one other action. | Every harm by a player, Break World included (FAQ). |
| The forced Forgive | Needs an empty slot for the Psionic. | Needs none (errata). |
| Rebuke of the Empaths, short of Psionic | Paid in turn order. | The initiative holder chooses (FAQ). |
| Return Favors for a Rival's Forgive of the caller | Not offered. | For 1 Favor, as any other item. |
| Empire Balks at Peace | Reads the Act II War card alone. | Either War card. |
| Ceasefires | Asked for a battle, and for the rivals' battles at Break World. | Every harm by a player, before it is done. |
| Lords Gain Power | Clusters 6 to 1. | Clusters 1 to 6. |
| The Steward's setup and Oath of Peace | Tested on the Steward. | Tested on the player choosing. |
| Ships destroyed by Navy Reprisal's Crisis | Trophies of the First Regent. | Back to their owners' supplies. |
| Incite Revolt under an Armistice | The system is withheld. | Members' ships are spared (FAQ). |
| A scrapped Monopoly | The total in play is unchanged. | The total falls. |
| The Caretaker's scrapped lore | Ancient Holdings' resources to the Caretaker. | To the supply (FAQ). |
| The Partisan's count | Every card in the play area. | Guild cards. |
| Guilds Withdraw's Crisis | On any roll. | On a hexagon or an arrow. |
| The Pacifist's Witness tokens | The Psionic in play rises by 1. | By one for each token. |
| The Pathfinder's free Armor | On any built Upgrade. | On a built, fresh one. |

Where the reference settles a point the cards leave open and the doc has no reason to differ, the
doc follows it, and the fate's section says so.

## 10. The PRs

Serial, each on updated main, each with its own rules version from 33 under decision 1. Checks
are in addition to those of section 4.11. A shared piece (section 4.9) is built by the first PR
that needs it. The order inside each group is smallest first and is the project owner's to
change.

**The frame.**

| PR | Scope | Check |
| --- | --- | --- |
| T1 | **Act III opens and the campaign ends** (sections 4.1, 4.3, 4.5, 4.8, 4.10). `ACT_THREE_FROM`, four chapters with no Intermission after them, the winner and the tie-break, the end screen, and each rule keyed to Act II read again. No fate. | Every older journal replays unchanged, one begun with the development option too. With that option, a game plays Act III's four chapters to a winner on Power. A tie decided by the letter and one by turn order. A game that ended after Act II keeps its ending. |
| T2 | **The Flagship's Resettle** (section 4.4). | A switch from each of the four Flagship fates, by the development option until a "C" fate is built: the board cleared, the ship placed, the city and starport in open slots and over Free buildings, ships to 8. A refusal. Each card that names the Flagship, for a holder with none. |
| T3 | **The final objective and the Overlord** (sections 4.7, 6.1), with `atScoring` and the places the engine records. | Same-seed base games unchanged. A marker at 0 with 1 Power winning at each chapter's end, and with none not. Two completers, apart and level on Power. Both counts of the Overlord's objective, the Trust and a Monopoly's stock included. The edict at each number of Outrages. |

**The "C" fates.** The Overlord, in T3, is the first. Act III opens to a table once as many are
built as it has players (section 4.1): to two with C2, three with C3 and four with C4.

| PR | Scope | Check |
| --- | --- | --- |
| C2 | **The Redeemer** (section 6.3), with a declaration made by an Edict. | The edict with Keeper won, tied, lost and not declared. The declaration by the player with the most Relics, a tie for most, and no marker left. The scrap against the Relic Cartel in both orders. |
| C3 | **The Guardian** (section 6.4), with a sixth ambition and resources as Captives. | Same-seed base games unchanged. Edenguard declared for Tycoon by each way of declaring, scored with a tie and a second place. The vault in Tyrant's count and its return. Tycoon paying the Guardian nothing. The lore in another player's hands. |
| C4 | **The Naturalist** (section 6.5), the seventh ambition on C3's ground. | Blight moved and repaired, and never by Catapult. A Crisis prevented in some systems and not in others. Seed with each change of the roll and a full cluster. An agent scrapped, and the supply empty. |
| C5 | **The Survivalist** (section 6.2), with a token that takes hits in two steps. | A Bunker built fresh and damaged, hit once, twice and four times, repaired, and broken with its planet. The Captive scrapped by a Rival. First place paid as second. Captives kept by Bunkers, and none with no Bunker. Captive Release with each answer. |
| C6 | **The Judge** (section 6.8), with one player acting with another's ships. | Each action the Chosen takes with the Judge's ships, alone and mixed. A battle against the Judge. A Trophy and a Captive raided, the Judge's own going home. The Arbiter's gifts changing a tie. The edict with no marker left. Ties at two players. |
| C7 | **The Gate Wraith** (section 6.6), with a map that changes. | Same-seed base games unchanged. A gate broken with ships, tokens, Blight and buildings on it. Each way in and out of the center, and the die rerolled. A placement on a broken gate. No harm to a Rival in the center. The Dead Live with Blight Hunger. Passage Storms drawn, in a Crisis and secured. |
| C8 | **The Conspirator** (section 6.7), the first act-long secret. | A token placed by each route, with a marker in the box and without. Each outcome at scoring, and the marker moving away from 0. A right and a wrong guess from each kind of card. The faces hidden on a shared screen. |

**The "A" and "B" fates.** Each PR applies the fate's Act II Resolution card on both sides
(section 5) and builds its Act III (sections 7 and 8).

| PR | Scope | Check |
| --- | --- | --- |
| L1 | **The Hegemon** (section 7.2), with the grand ambitions' frame (section 4.6) and ships as Captives. | Each grand ambition met and missed, and each chapter's two payments. A fate with none paid nothing. Pacify in a system held and not. Captives kept by Banners. Each side of the Resolution. |
| L2 | **The Partisan** (section 8.6). | Sower of Division on a Surpass, and not on a seize or a kept marker. The agent back when the Outrage clears. Guilds Decry Terror with Diplomatic Fiasco in the deck and out of it. |
| L3 | **The Planet Breaker** (section 7.3). | Both ambitions with Warlord won by a Rival, tied and not declared. Planet-Eater Loose breaking a planet with nobody acting. A seventh planet refused. |
| L4 | **The Blight Speaker** (section 7.5), with pieces held on a card. | Pieces of each kind on Blight Hunger and back. Anger feeding it. With The Dead Live in play. Each of the Resolution's cards. |
| L5 | **The Admiral** (section 8.7), with control for objectives as one helper. | Each of Martial Law's three rules, for a bound Regent, an exempt one and the Admiral. Nine planets with and without the First Regent's. The fleets counted with damaged ships and a Flagship. |
| L6 | **The Advocate** (section 8.4). | Same-seed base games unchanged, as the scoring counts change. Guild cards doubled in each ambition and for the Commonwealth. The Court counted with the Council and attached cards. Outrage with Guild Loyalty. |
| L7 | **The Believer** (section 8.8). | A declaration barred by a card that is not Faithful, by each way of declaring. An Ideal removed for a city destroyed in battle and out of it, and not by a Crisis. Both sides of the Resolution, the Ideals kept across the turnover. |
| L8 | **The Warden** (section 7.8). | A token placed, refused to a stranger, returned by a Lord and kept by a Vassal. A Ransack in the Fief and out of it. The edict in cluster order, with each of its three answers. |
| L9 | **The Founder** (section 8.2). | Both ambitions with the Commonwealth winning, tied and beaten. Free cities counted under each kind of control. The Founder's Armistice after a tie. Incite Revolt with and without an Armistice. |
| L10 | **The Caretaker** (section 8.5), with lore leaving its holder. | Each lore card scrapped, with what the FAQ says follows. A Golem scrapped and its Unstable card with it. The edict for a player with more Golems than Guild cards, and with an empty Court. |
| L11 | **The Magnate** (section 8.3). | A Monopoly scrapped with tokens on the board, the Trust and Merchant League, and Rivals' left alone. The total for Gain Monopolies after it. Each side of the Economy, and the flip in mid-turn. |
| L12 | **The Pacifist** (section 7.6), with the harm point. | Outrage from a battle with no hits, from a card and from Break World, and none in a gate. Forgive agreed and forced, with the Psionic Monopoly held by a third player. The Rebuke short of Psionic. |
| L13 | **The Peacekeeper** (section 7.7), on L12's harm point. | A Weapon spent for the first harm in a cluster and none for the next. Harm refused with no Weapon. Broker Peace with each pattern of consent in the FAQ. Each edict under each Policy, the Steward's included. |
| L14 | **The Steward** (section 8.1). | The Sponsored token placed, kept and claimed, by an Outlaw and with the Trust empty. Each Policy's Demand on an Outlaw. War's Action with each supply short. Both ambitions at each status. |
| L15 | **The Pathfinder** (section 7.1), with Portal Seekers. | Pilgrims placed by the roll, moved, delivered and counted. Seek the Portal's Crisis and its secure. Portal Seekers paying an "A", a "B" and a "C" player, and never past two. |
| L16 | **The Pirate** (section 7.4), the second act-long secret. | The Haven read from the two True Rumors. Each declaration offered only when true. A Rumor shown to a seat with an agent on it and hidden from one without. The last guesses, right, wrong and none. |

With L16 built, the draw is the printed rule at every table. The new-game screen says "All three
acts", as the project owner chose (decision 6).

## 11. Not covered

- **Campaign bots.** Built since: [31](31-campaign-bots.md).
- **What an online game hides from each seat.** The Pirate's Rumors and the Conspirator's tokens
  are private to some seats. Each screen shows a seat only what it may see, and no line of the log
  names a secret, but every client still holds the whole state. Keeping it from the client is its
  own piece of work, on the ground of [17](17-multiplayer.md) section 2.
- **The thirty new cards of section 5.2**, one by one. Each is its fate's PR to design from its
  card, the FAQ and the reference notes.
- **Known and separate**: the cities a scoring returns, whose owners are not asked to settle at
  once ([28](28-pacifist-peacekeeper-warden.md) section 7). Summit deals among three or more
  players were here too, and are built ([23](23-campaign-separate-mode.md) section 60).
