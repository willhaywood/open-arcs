/**
 * Which surface draws an Ask — one table, read by every component that needs the answer.
 *
 * ## Why this exists
 *
 * Three bugs have now had the same shape: **the engine produced a valid Ask and nothing on screen
 * would draw it.**
 *
 *   - Railgun Arrays assigned a hit before any dice existed. `ActionPanel` hid `battle/hit`
 *     believing the battle window owned it; the battle window required a roll before it would draw
 *     an assignment and there was none. The game could not be progressed.
 *   - The reroll offered its dice as text while the dice themselves were nowhere on screen.
 *   - Ancient Holdings' resource slot was returned by the engine and drawn by no surface.
 *
 * None of these can fail an engine test — the engine passes. They were split across two components
 * that did not know about each other: one hid action types it *believed* another owned, the other
 * decided independently whether to render. Ownership was expressed twice, in different terms, and
 * where the two disagreed the Ask fell through the gap.
 *
 * So ownership is stated **once**, here, as a total function. `surfaceFor` returns the surface that
 * draws a given Ask, or `undefined` — and `undefined` is the bug. `test/surfaces.test.ts` plays
 * games and asserts it never happens, which is the check none of the three bugs above could have
 * survived.
 *
 * ## The rule for adding to this
 *
 * A new action type must be claimed here, by the surface that draws it. Claiming it is not
 * optional: leaving it unclaimed fails the test, which is the point — an action nobody draws is an
 * unplayable game, and that should be loud at the moment it is introduced rather than the first
 * time someone reaches it in a real game.
 */

import type { Continue } from '@arcs/engine'

/** The surfaces that can draw an Ask. `strip` is the bottom band's fallback list of buttons. */
export type Surface =
  | 'strip'
  | 'modal'
  | 'summit'
  | 'event'
  | 'hand'
  | 'draft'
  | 'learned'
  | 'prelude'
  | 'slots'
  | 'raid'
  | 'shelf'
  | 'battle'
  | 'tray'
  | 'map'
  | 'ambitions'

/**
 * Surfaces a player who is **not** acting may still watch.
 *
 * Whose turn it is has never been secret, and neither is most of what a turn looks like — the dice,
 * the board, the court. Watching someone play is the game. Two surfaces are different, and they are
 * listed here rather than anywhere else for the same reason ownership is: a rule about surfaces that
 * lives in two places is a rule that will disagree with itself.
 *
 *   - **`hand`** — rivals' hands are hidden (`observe.ts` lists every hidden zone). The other
 *     hidden card a rival lays, the one behind a face-down Copy, never reaches a surface as an ask:
 *     the played-cards row draws it as a card back, the log names no card, and the action tray
 *     names it only on the copier's own screen.
 *   - **`learned`** — the Archivist's five come off the top of `state.unusedLore`, which `observe.ts`
 *     also lists as hidden. Drawing that screen for anyone else would reveal the three they discard,
 *     which is the trap in "a watcher should just see everything".
 *
 * `draft` looks like it belongs with them and does not: the deal goes into a shared pool that
 * everyone picks from in turn, so it is open information.
 */
const PRIVATE: readonly Surface[] = ['hand', 'learned']

/** Whether a surface may be drawn for someone who is not the one being asked. */
export function isPublicSurface(surface: Surface): boolean {
  return !PRIVATE.includes(surface)
}

/**
 * Asks drawn on a public surface whose options are secret all the same: the Partisan's Informants,
 * which trades hand cards between two players (a modal, since the choice is of a rival as much as a
 * card), the two Fate cards a player chooses between at setup and again at the Intermission, which
 * are chosen secretly (campaign rulebook p6 and p29), and the planet where the Pathfinder's Portal
 * is, which the player to their right chooses secretly. On one screen, that last is covered until
 * the table passes the screen (`SecretCover`), and so are the color of the Conspiracy the
 * Conspirator puts face down, and the Pirate's Rumors and what they may declare. And Farseers' and
 * Mind Managers' look at a rival's hand, whose labels name that rival's cards and then the looker's
 * own.
 */
const PRIVATE_ASKS: readonly string[] = [
  'ambition/farseers-take',
  'ambition/farseers-give',
  // With no card to swap, the look is a prompt that names the rival's cards and this one option.
  'ambition/farseers-skip',
  'campaign/spy-give',
  'campaign/spy-return',
  // Mind Managers' look at a rival's hand, and then the holder's own (`happy-hosts.ts`).
  'campaign/manipulate-take',
  'campaign/manipulate-give',
  'campaign/keep-fate',
  'campaign/choose-fate',
  // The planet where the Pathfinder's Portal is, which its chooser alone may see (`pathfinder.ts`).
  'campaign/pathfinder-secret',
  // The color of the Conspiracy put face down, which the Conspirator alone may see (`conspirator.ts`).
  'campaign/conspiracy-place',
  // The planet of each Rumor, and what is true of the Haven they make: the Pirate's (`haven.ts`).
  'campaign/rumor-place',
  'campaign/haven-declare',
]

/** Whether an ask's options are secret, whatever surface draws it (`PRIVATE_ASKS`). */
export function isPrivateAsk(actions: readonly { readonly type: string }[]): boolean {
  return actions.some((a) => PRIVATE_ASKS.includes(a.type))
}

/**
 * Whether an ask of a bot is not worth a person's look, on one screen: whether to call a Summit,
 * which most turns end on and which would cover the board each time to say no.
 */
export function isOwnAffair(actions: readonly { readonly type: string }[]): boolean {
  return actions.some((a) => a.type === 'campaign/summit-call')
}

/** Whether an ask may be drawn for someone who is not the one being asked. */
export function isPublicAsk(actions: readonly { readonly type: string }[], surface: Surface): boolean {
  return isPublicSurface(surface) && !isPrivateAsk(actions)
}

/** Card plays live in the fanned hand at the bottom of the screen. */
/*
 * The card plays, and every other decision whose subject is *your own cards*: seizing by
 * discarding one, the two-player mulligan, and Farseers' multi-discard. Phase 3 moved the last
 * three here from the strip — the fan is the decision, so the fan takes the click. The hand is a
 * private surface, which for seize and Farseers also **fixes a leak**: their option labels name
 * hand cards, and on the public strip a joined watcher could read them.
 */
const HAND = [
  'turn/lead',
  'turn/surpass',
  'turn/copy',
  'turn/pivot',
  // Campaign: an Event card, played to act as the lead card does.
  'campaign/mirror',
  'turn/seize',
  'turn/skip-seize',
  'turn/lattice-seize',
  // Campaign: Partisan Seizing, a seize by Provoking Outrage in place of a discard: the Partisan's
  // own in Act I, and every player's once a Partisan kept for Act II makes it a law (`partisan.ts`).
  'campaign/partisan-seize',
  'turn/mulligan',
  'turn/keep-hand',
  'turn/farseers-pick',
  'turn/farseers-done',
  // Campaign: the card The Young Light's or The Prodigal One's Prelude discards (`young-light.ts`).
  'campaign/place-discard',
]

/** The Leaders and Lore draft, and the Archivist's post-setup draw, each have their own screen. */
const DRAFT = ['leaders/take']
const LEARNED = ['leaders/learned']

/** The Prelude is a choice between resource tokens, so it gets the tokens. */
const PRELUDE = [
  'turn/prelude-spend',
  'turn/prelude-battle',
  'turn/prelude-discard',
  'turn/prelude-guild',
  'turn/prelude-arrange',
  'turn/prelude-done',
  'turn/prelude-lore',
  'turn/prelude-spoils',
  'turn/prelude-charm',
  'turn/prelude-tycoon',
  // Campaign: spending an Awake Golem (`packages/campaign/src/caretaker.ts`).
  'campaign/golem-spend',
  // Campaign: a Flagship's Slipstream Drive, once a turn (`packages/campaign/src/flagship-move.ts`).
  'campaign/slipstream',
  // Campaign: the Pathfinder's Uncovering Clues, a search paid for in the Prelude (`pathfinder.ts`).
  'campaign/pathfinder-search',
  // Campaign: the Hegemon's Planting Banners, a Banner at the Flagship's planet (`hegemon.ts`).
  'campaign/hegemon-plant',
  // Campaign: the Pacifist's Witnesses, one turned to Psionic at a planet they control (`pacifist.ts`).
  'campaign/witness-flip',
  // Campaign: the Pathfinder's Pilgrims, each moved once, on the map (`pilgrims.ts`).
  'campaign/pilgrims',
  // Campaign: The Young Light or The Prodigal One, placed by a Faithful card (`young-light.ts`).
  'campaign/place-by',
  // Campaign: a Liaison, attached to a Court card to declare its ambition (`liaisons.ts`).
  'campaign/liaison',
  // Campaign: a Lesser Regent, discarded to declare any ambition (`steward-cards.ts`).
  'campaign/lesser-regent',
  // Campaign: Rogue Admirals, discarded to place Imperial ships (`admiral-cards.ts`).
  'campaign/rogue-admirals',
]

/** The resource slots are a board you push tokens around on, not a list of moves. */
const SLOTS = ['resources/arrange-move', 'resources/arrange-discard', 'resources/arrange-done']

/** Raiding is a shelf of cards and resources with prices on them. */
const RAID = ['battle/raid-take', 'battle/settle']

/**
 * The court decisions that pick a **card**, drawn as a shelf of the cards themselves (docs/15 S1).
 *
 * All three carry the same `{ faction, slot, then }` payload, which is what makes one surface right
 * for them. Three decisions docs/15 grouped under S1 are deliberately *not* here, because they do
 * not share that shape: `leaders/beloved` carries no card (a yes/no, so S6),
 * `turn/bards-declare` picks an ambition rather than a card, and `leaders/generous-give` picks a
 * card *and* a recipient. See the header of `CardShelf.tsx`.
 *
 * `leaders/bold` stays in the strip because it is only the door — the picks it leads to are
 * ordinary `action/influence` actions, which this surface already claims.
 */
/*
 * `action/abduct` (Court Enforcers) joined later: it picks a court card too, carries the same
 * `slot` field, and the agents standing on the card — which the shelf already draws — are the
 * whole decision.
 */
/*
 * `campaign/bargain` (the Steward's Dealmakers) picks a court card for a rival to secure. Same
 * `slot` field, and who leads on each card is the whole of it: the leader is who secures.
 *
 * `campaign/recover` (the Advocate's Guild Investigators) picks a court card to attach a discarded
 * Guild card to. Same `slot` field again; the cards offered are the ones with no agents.
 *
 * `campaign/teach` (the Believer's Spreading the Faith) picks a Guild card to attach the top
 * Faithful card to. Same `slot` field; the cards offered match a planet with the Believer's city.
 *
 * `campaign/liaison-attach` (the Advocate's Liaisons) picks a court card to attach the Liaison to,
 * as Recover does. Same `slot` field; the cards offered are the ones with no agents.
 *
 * `campaign/claim-fief` (the Warden's Claims of Nobility) picks a court card to attach the card to.
 * Same `slot` field; the cards offered are the ones with none attached, whatever agents they have.
 *
 * `campaign/librarians-draw` (the kept Caretaker's Librarians) shows the one card that refilled the
 * Court, to attach a lore card to or not, and `campaign/librarians-attach`, its Crisis, picks a court
 * card to attach Librarians to. Same `slot` field for both.
 *
 * `campaign/armistice-attach` (the kept Founder's Call for Armistice) picks a court card to attach
 * an Armistice to, and `campaign/armistice-move` the card each agent of a secured Armistice goes
 * to. Same `slot` field for both, and the agents on each card are what the second turns on.
 *
 * `campaign/storms-attach` (the Gate Wraith's Passage Storms, as it is drawn) picks a court card to
 * attach it to, by the player with the initiative. Same `slot` field.
 *
 * `campaign/insiders-flip` (the Steward's Council Insiders) flips the Imperial Council, which is
 * the card in slot 0 while it is Decided too.
 *
 * The edict Lords Gain Power asks here too: an `action/influence` and an `action/secure` of the one
 * card, with `campaign/lord-pass` its way out (`court-slot.ts`).
 */
export const SHELF = [
  'action/influence',
  'action/secure',
  'action/ransack',
  'action/abduct',
  'campaign/bargain',
  'campaign/recover',
  'campaign/liaison-attach',
  'campaign/teach',
  'campaign/claim-fief',
  'campaign/librarians-draw',
  'campaign/librarians-attach',
  'campaign/armistice-attach',
  'campaign/armistice-move',
  'campaign/storms-attach',
  'campaign/panic-return',
  'campaign/insiders-flip',
]

/**
 * The battle window owns the engagement from target through to the last hit.
 *
 * `battle/system` is **not** here: choosing which system to fight in is a map click, so the map
 * claims it. `battle/cancel` is not here either — it goes with whichever surface is up, so it is
 * resolved by `ownerOf` rather than listed.
 */
const BATTLE = [
  'battle/target',
  'battle/roll',
  'battle/hit',
  'battle/finish',
  'battle/reroll',
  'battle/sensors',
  'battle/sensors-pull',
  'battle/sensors-done',
  /*
   * Campaign: a rival's Decline, when the Planet Breaker's Break World asks whether they battle it
   * first (`planet-breaker.ts`). It comes with that battle's own `battle/target`, and is drawn as its
   * way out.
   */
  'campaign/planet-breaker-hold',
]

/**
 * Spatial choices answered by clicking the map.
 *
 * Move and Battle already worked this way. Galactic Rifles joins them — both of its steps name
 * systems — and so does Mass Uprising, whose first step names a **cluster**: a set of systems with
 * no drawn representation at all, which made "Rise up in cluster 3" the least answerable prompt in
 * the game. Every system in the cluster lights up instead. `turn/gates-place` is Gatekeepers'
 * shortage picker (docs/20 B3) — the same place-a-ship gesture, so the gates light up too.
 * `turn/ships-place` is the 3-ships Prelude cards' system pick (bc12–bc15), the controlled
 * systems lit up instead of a pane button per card × system.
 */
const MAP = [
  'rifles/target',
  'rifles/roll',
  'vox/uprising',
  'vox/uprising-place',
  // Campaign: the cluster the First Regent turns to War by Empire Balks at Peace, or none.
  'campaign/balk',
  'campaign/balk-none',
  // Campaign: what the securer of Navy Reprisal does with it, on the hint bar, before the cluster.
  'campaign/navy',
  'turn/gates-place',
  'turn/ships-place',
  /*
   * The board drew all of these long before it owned them — reticles for battle targets, the
   * origin/destination graph and fleet rows for moves, rings on the damaged pieces for repair —
   * while ownership still said "panel", so the same options rendered twice. The claim moved here
   * when the side panel was retired; the board's hint bar carries each ask's way out.
   */
  'battle/system',
  'action/move-pick',
  'action/move-ships',
  'action/move-more',
  'action/move-more-go',
  'action/repair',
  // Rulebook p22 no-elimination placement. Mandatory (no escape); the gates light up.
  'turn/reinforce',
  // Campaign: the same placement at the Intermission (campaign rulebook p28), after Repair & Destroy.
  'campaign/intermission-fleet-place',
  /*
   * Phase 2: the picks whose subject is a system or a piece. Build rings the buildable systems
   * (a popover offers the pieces where more than one could go up); Tax, Song of Freedom and
   * Prune ring the city or building itself, the way Repair rings the damaged piece.
   */
  'action/build',
  // Campaign: Book of Liberation's Free building, offered in the same Build.
  'campaign/free-build',
  'action/tax-city',
  'action/lore-prune',
  'vox/free-city',
  // Campaign: the city a Seat goes above, in the Warden's Claim Fief (`warden.ts`).
  'campaign/claim-seat',
  // And the Seat city the securer of a Feast Day puts one of theirs in the place of.
  'campaign/feast-seat',
  // And the city of theirs a player with a Golem returns in Golem Worship's Crisis.
  'campaign/worship-city',
  /*
   * Campaign setup: a building and three ships in a system the Empire holds. The same gesture as
   * Build — the systems ring, and the popover offers City or Starport.
   */
  'campaign/place',
  // Campaign: how many Imperial ships a regent's fleet brings along. The move's own ship picker.
  'campaign/escort',
  // Campaign: where the Policy of Escalation's two Imperial ships go. A system pick, like the rest.
  'campaign/requisition',
  // Campaign: where Rogue Admirals' three Imperial ships go. The same gesture.
  'campaign/rogue-admirals-place',
  // Campaign: the Free city the Founder's Parade Fleets places its ships at. The same gesture.
  'campaign/parade-place',
  /*
   * Campaign: three of the Golem actions. The Warrior's system is a system pick, the Protector's
   * ships are rung where they stand as Repair's are, and the Seeker's move is chosen as a move is.
   */
  'campaign/golem-warrior',
  // Campaign: the system the Founder's Incite Revolt rises in, a system pick as the Warrior's is.
  'campaign/revolt',
  'campaign/golem-repair',
  'campaign/golem-seek',
  // Campaign: the Unstable Protector's Crisis, a piece of the player's own Flagship, rung as above.
  'campaign/unstable-repair',
  /*
   * Campaign: Imperial Officers' holder moving Imperial ships alone. Chosen from and to as a move
   * is, or from a fleet's own question where the holder has ships; then how many, as an escort is.
   */
  'campaign/imperial-pick',
  'campaign/imperial-move',
  /*
   * Campaign: the Blight Speaker's Act II setup, and Spore Ships' Spawn. The ship to scrap is
   * rung where it stands, as Repair's is, with the supply's on the hint bar; the system a
   * replenishing ship goes to, and the one whose Blight spawns, are system picks.
   */
  'campaign/blight-speaker-scrap',
  'campaign/blight-speaker-replenish',
  'campaign/blight-speaker-spawn',
  // Campaign: the replenish the Peacekeeper's setup shares with the fates drawn for Act II after it
  // (`replenish.ts`). A system pick, as the Blight Speaker's is.
  'campaign/replenish',
  // Campaign: the system a player's new Flagship is placed in. A system pick.
  'campaign/flagship-place',
  /*
   * Campaign: the Flagship's Resettle, as Act III is set up (`flagship-resettle.ts`). Whether to is
   * two buttons on the player's Flagship board, with Keep on the map's hint bar too. The city and
   * the starport are Build's rings and popover, and each ship is a system pick.
   */
  'campaign/flagship-resettle',
  'campaign/flagship-keep',
  'campaign/flagship-resettle-build',
  'campaign/flagship-resettle-ship',
  /*
   * Campaign: Sower of Division (`sower.ts`). Each empty Outrage slot is a button on its Rival's
   * board (`PlayerBoards`), and the map's hint bar names the ask and carries Decline.
   */
  'campaign/sow',
  // Campaign: the Pirate's Act II setup, a ship to a gate when the supply is short. A system pick.
  'campaign/pirate-gate',
  // Campaign: the planet where the Pathfinder's Portal is, chosen in secret (`pathfinder.ts`).
  'campaign/pathfinder-secret',
  /*
   * Campaign: the kept Pirate's Rumors (`haven.ts`, `rumors.ts`). A planet for each, in secret; the
   * Rumor a player puts an agent on; and the planet a Rival guesses is the Haven as Act III ends.
   * System picks, the last two with a way out on the hint bar.
   */
  'campaign/rumor-place',
  'campaign/rumor-agent',
  'campaign/haven-guess',
  /*
   * Campaign: the Hegemon (`hegemon.ts`). Its setup's scrap is the Blight Speaker's, a ring on each
   * stack with the supply's ship on the hint bar. Song of the Banner's two calls are system picks,
   * with Cancel on the hint bar.
   */
  'campaign/hegemon-scrap',
  'campaign/hegemon-spirits',
  'campaign/hegemon-bodies',
  // Against Hegemony, secured: a Banner its securer controls, taken as a Trophy (`happy-hosts.ts`).
  'campaign/hegemony-take',
  /*
   * Campaign: the Planet Breaker (`planet-breaker.ts`). Repair Hammer's Fragment, Sycophants'
   * planet, Prepare's planet and a Refugees card's Resettle are system picks, with Cancel or Decline
   * on the hint bar.
   */
  'campaign/planet-breaker-repair',
  'campaign/planet-breaker-sycophants',
  'campaign/planet-breaker-decline',
  'campaign/planet-breaker-prepare',
  'campaign/planet-breaker-resettle',
  // Campaign: the Overlord's setup (`overlord.ts`), a planet whose type's Outrage they provoke to
  // place ships there. A system pick, with Decline on the hint bar.
  'campaign/overlord-outrage',
  'campaign/overlord-decline',
  /*
   * Campaign: a Flagship player's own builds. The ship at the Flagship is a ring on its system,
   * with Build's other rings. A city or starport on the Flagship board is a click on the slot,
   * which the player's board lights (`PlayerBoards`); the map's hint bar says so and carries the
   * way out, as it does for a Repair whose damaged piece is on that board.
   */
  'campaign/flagship-ship',
  'campaign/flagship-build',
  /*
   * Campaign: a Flagship's moves. Alone, it is chosen from and to as a move is, and then clicked
   * in the move's own ship picker, where a fleet's question offers it too. Whether it goes with a
   * fleet is two rows of that picker, the ships with it and without. The Slipstream Drive's
   * catapult is chosen the same way: where to, then which row goes.
   */
  'campaign/flagship-pick',
  'campaign/flagship-move',
  'campaign/flagship-along',
  'campaign/slipstream-pick',
  'campaign/slipstream-go',
  /*
   * Campaign: the Pacifist's Witnesses. Alone, they are chosen from and to as a move is, and then
   * how many in the move's own ship picker, where a fleet's question offers them too. How many go
   * with a fleet is a row of that picker for each number, and one for none.
   */
  'campaign/witness-pick',
  'campaign/witness-move',
  'campaign/witness-along',
  /*
   * Campaign: the Pathfinder for Act III (`pilgrims.ts`). Each Pilgrim is chosen from and to as a
   * move is, with the end of them on the hint bar. Use the Portal is a button there beside a Move.
   */
  'campaign/pilgrim-move',
  'campaign/use-portal',
  // And Seek the Portal's ships (`seek-the-portal.ts`), rings on each stack: a player's own for its
  // Crisis, and any at the Portal for whoever secured it, until they are done.
  'campaign/seek-scrap',
  'campaign/seek-ship',
  'campaign/seek-done',
  /*
   * Campaign: the Blight a holder of Blight Society moves (`blight-move.ts`), chosen as Witnesses
   * are: by itself, or a row of the ship picker for each mix of fresh and damaged that may go.
   */
  'campaign/blight-pick',
  'campaign/blight-move',
  'campaign/blight-along',
  /*
   * Campaign: the Naturalist's Seed (`naturalist.ts`). The system is a pick in the cluster rolled,
   * and the hint bar has the agents that change the roll, or a cluster with no system to pick.
   */
  'campaign/seed-place',
  'campaign/seed-change',
  'campaign/seed-nothing',
  'campaign/seed-reroll',
  /*
   * Campaign: the Blight Speaker's cards for Act III. Harvest's damaged Blight is a system pick
   * (`blight-cards.ts`). Anger's roll is the hint bar's, with a Psionic for the clusters beside it,
   * and the map marks where the Blight Crises would be (`blight-hunger.ts`).
   */
  'campaign/reap',
  'campaign/anger-go',
  'campaign/anger-change',
  'campaign/anger-reroll',
  // Campaign: whether Blight Society's holder spends a Psionic to prevent the Blight Crises where
  // their ships are. The map marks those systems (`event-step.ts`), and the hint bar asks.
  'campaign/blight-prevent',
  /*
   * Campaign: the Survivalist (`survivalist.ts`). A Bunker is one of Build's own picks, and the
   * Bunker named in Captive Release is a system pick, with Name none on the hint bar. The rest have
   * nothing on the map to click, so the hint bar has their answers, with the board in view: whose
   * agent a Bunker captures, the Captive its destroyer scraps, the Captives Vow of Survival keeps,
   * and what the Survivalist does about the Bunker named, which the map marks.
   */
  'campaign/bunker-build',
  'campaign/release-name',
  'campaign/release-pass',
  'campaign/bunker-capture',
  'campaign/bunker-scrap',
  'campaign/keep-captive',
  'campaign/release-return',
  'campaign/release-outrage',
  /*
   * Campaign: the Judge's ships, moved by the holder of Judge's Chosen (`chosen-move.ts`). Alone,
   * they are chosen from and to as a move is, or by a button on the hint bar in a fleet's own
   * question. Which of them go, with a fleet or without, is a row of the ship picker for each mix.
   */
  'campaign/judge-pick',
  'campaign/judge-move',
  'campaign/judge-along',
  /*
   * Campaign: Judge Sets Agenda (`judge.ts`), past the ambition, which the track has. Which marker,
   * with a way back to the ambitions, and who has Judge's Chosen, are the hint bar's.
   */
  'campaign/agenda-marker',
  'campaign/judge-sets-agenda',
  'campaign/agenda-chosen',
  /*
   * Campaign: the Gate Wraith (`gate-wraith.ts`). The gate for the first Passage is a system pick.
   * What launches a Catapult that breaks a gate is lost with it, so it is asked, on the hint bar
   * with the board in view. Passage Storms' moves are a move's own, with Done moving on that bar.
   * And after a move out of the Twisted Passage, whether Empath's Vision rolls the event die again,
   * on that bar with the exits marked on the map.
   */
  'campaign/passage-place',
  'campaign/launch',
  'campaign/storms-done',
  'campaign/exit-reroll',
  'campaign/exit-keep',
]

/** The action phase, grouped by the card or pip each option comes from. */
/**
 * Declaring an ambition is done to the ambition track, which draws the five rows. Phase 4 sent
 * every declare there: the standard lead-card declare, Populist Demands' free one, and Galactic
 * Bards' — the row being claimed is on screen in all three, and the board's hint bar carries
 * "Do not declare".
 *
 * And the kept Founder's Commonwealth Ambition marker, asked as they declare: it goes on that row.
 * And Breaking the Faith's Ideal, which comes off its row, and the Steward's Sponsored token, which
 * the First Regent puts on one.
 */
const AMBITIONS_SURFACE = [
  'vox/populist',
  'ambition/declare',
  'ambition/skip-declare',
  'turn/bards-declare',
  'turn/bards-skip',
  'campaign/lesser-regent-declare',
  'campaign/witness-declare',
  'campaign/rebuke-declare',
  'campaign/agenda-ambition',
  'campaign/commonwealth-mark',
  // The Steward's Imperial Sponsor: the ambition the First Regent puts the Sponsored token on.
  'campaign/sponsor',
  // The Conspirator, refilling the Court: the ambition a Conspiracy goes on, or no refill of theirs.
  'campaign/conspirator-box',
  'campaign/conspirator-draw',
  // Breaking the Faith, by a Rival who destroyed the Believer's city: an Ideal removed, or none.
  'campaign/remove-ideal',
  'campaign/leave-ideals',
]

const TRAY = ['action/take', 'action/guild-alt']

/**
 * Decisions that want a focused dialog: resource-tile picks (Outrage Spreads, Press Gang, an
 * Interest's steals, Mythic's reshaping) and card-with-recipient picks (Guild Struggle's steal,
 * Generous' gift, Elder Broker's trade). Each is a short, self-contained matrix that neither the
 * map nor the band can carry — `AskModal` draws them, one layout per family, draggable like every
 * dialog.
 */
const MODAL = [
  'vox/outrage',
  'action/pressgang',
  'leaders/mythic-place',
  'vox/steal-guild',
  'leaders/generous-give',
  'action/trade',
  // Mining, Shipping or Arms Interest with the supply out: whom the next resource is stolen from.
  'turn/interest-steal',
  /*
   * Campaign: the Edicts. The First Regent enforces or changes the Policy, chooses what the
   * Imperial Demand takes where there is a choice, and decides who goes short of Weapons. Short
   * lists read off their labels, in a dialog that leaves the board in view.
   */
  'campaign/policy-enforce',
  'campaign/policy-switch',
  // The Steward's Imperial Quorum: the Imperial Action to take or pass, and the Policy to leave.
  'campaign/imperial-action',
  'campaign/quorum-pass',
  'campaign/policy-leave',
  'campaign/collect',
  'campaign/expel',
  'campaign/forgive',
  'campaign/arm',
  // The Steward's for Act III: the Policy put on top as Govern with Authority replaces the cards,
  // the resource War gives a Regent, the one the First Regent may add to the Trust, and the one
  // whoever declares the Sponsored ambition takes from it.
  'campaign/authority',
  'campaign/provided',
  'campaign/sponsor-pass',
  'campaign/sponsored-take',
  // And the Admiral's Use Imperial Foundries: a ship to replace, or not, at each starport.
  'campaign/foundry',
  /*
   * Campaign: the Redeemer after a scoring (`redeemer.ts`). Which is first of the Relic Cartel's
   * discard and their scrap, for the player with the initiative, and then the Relics they scrap,
   * one at a time.
   */
  'campaign/redeemer-cartel-first',
  'campaign/redeemer-first',
  'campaign/redeemer-scrap',
  // Campaign: the Monopoly the Magnate scraps after a scoring, drawn as the cards with what goes
  // with each (`economy.ts`); and what a player who secured Extortion steals, drawn as the tokens.
  'campaign/scrap-monopoly',
  'campaign/extort',
  // Campaign: who gains a Psionic of the few left, by Rebuke of the Empaths (`nonviolence.ts`). A
  // short list of players.
  'campaign/rebuke-gain',
  // Campaign: the Weapon that harm in a cluster at Peace costs, asked before the harm is done,
  // drawn as the tokens (`ceasefires.ts`).
  'campaign/end-ceasefire',
  /*
   * Campaign: the Caretaker's two grand ambitions (`consume-lore.ts`), asked once the declared ones
   * are scored: the lore card to scrap, drawn as the cards, and the Golem, drawn as the tokens. And
   * the Guild card Golems Sate Their Appetite has a player scrap, drawn as the cards.
   */
  'campaign/consume-lore',
  'campaign/silence-golem',
  'campaign/grand-decline',
  'campaign/sate-guild',
  // Campaign: The Arbiter's gifts as a scoring begins, a row for each thing its holder may give
  // with a button for each rival, one gift at a time (`judge.ts`).
  'campaign/arbiter-give',
  'campaign/arbiter-done',
  /*
   * Campaign: the Conspirator (`conspirator.ts`). The color of the token they put face down, private
   * (`PRIVATE_ASKS`) and drawn as the tokens; the Guild card they refill the Court with, drawn as the
   * cards; and a Rival's guess, a row for each token with a button for each color.
   */
  'campaign/conspiracy-place',
  'campaign/conspirator-card',
  'campaign/foil-guess',
  'campaign/foil-pass',
  /*
   * Campaign: leaving the Empire. A regent's own choice to become an Outlaw (the Founder's Parade
   * Fleets asks it), and the departing First Regent's choice between regents tied for the tile.
   */
  'campaign/leave-empire',
  'campaign/first-regent',
  /*
   * Campaign: the Imperial Council's decision (steal from the Trust, then the Crises or the
   * Edicts), and two of the Court's Vox cards: which Guild card Diplomatic Fiasco costs, and
   * where Council Intrigue's agents go. The cards' spatial choices — a city for Song of Freedom,
   * a cluster for Blight Looms — are asked as the base cards ask, and the map already draws them.
   */
  'campaign/council-crises',
  'campaign/council-edicts',
  'campaign/council-steal',
  'campaign/council-steal-done',
  'campaign/fiasco-discard',
  'campaign/intrigue-place',
  /*
   * Campaign: the resources the Magnate's Merchant League gains when they declare. A resource pick,
   * drawn as the tokens, the way Outrage Spreads and Press Gang are.
   */
  'campaign/league-gain',
  // Campaign: the Outrage People's Hero clears, drawn as the holder's Outrage (`peoples-hero.ts`).
  'campaign/hero-clear',
  /*
   * Campaign: the Advocate's Demand, drawn as every Guild card the rivals have, each closed one with
   * the reason; and the rival's answer, under the card demanded (`advocates-demand.ts`).
   */
  'campaign/advocate-name',
  'campaign/advocate-give',
  'campaign/advocate-keep',
  // Campaign: Set Doctrine and Set Lay Doctrine, drawn as the Doctrine card's two sides
  // (`doctrine.ts`).
  'campaign/doctrine',
  /*
   * Campaign: the Harvester Golem's resource, drawn as the tokens like the League's, and which
   * rival a spent or discarded Golem goes to, a short list of players.
   */
  'campaign/golem-harvest',
  'campaign/golem-place',
  // And the Golem a player takes as they secure Golem Worship, drawn as the tokens.
  'campaign/worship-take',
  // Campaign: the resource Blight Reapers' Harvest gains at a gate, drawn as the tokens too.
  'campaign/reap-gain',
  /*
   * Campaign: the Advocate's cards carried into Act II (`liaisons.ts`). A Liaison's gain, drawn as
   * the token; Guild Overseers' search, drawn as the cards of both piles; and Guild Struggle's
   * gift, drawn as the cards with the player on the giver's left.
   */
  'campaign/liaison-take',
  'campaign/overseers-take',
  'campaign/struggle-give',
  // Campaign: the Guild card a Guildmasters steals, and the one Guilds Withdraw has a player bury
  // (`guildmasters.ts`), both drawn as the cards.
  'campaign/guildmasters-steal',
  'campaign/withdraw-bury',
  // Campaign: Call to Pilgrimage (`seek-the-portal.ts`). The Guild card its Crisis has a player
  // discard, drawn as the cards, and the suit its securer chooses, drawn as the tokens.
  'campaign/call-discard',
  'campaign/call-suit',
  // Campaign: the Court token a Lord or Vassal places on an empty card they influenced, drawn as
  // the tokens, or none (`feudal-courts.ts`); and the Vassal whose ship Warden's Levy takes.
  'campaign/court-token',
  'campaign/court-token-none',
  'campaign/levy',
  // Campaign: whether a resource the Pirate Hoard's holder stole goes onto the Hoard. Two labels.
  'campaign/pirate-stash',
  // Campaign: the Hoard emptied as Act II ends (`pirate.ts`). What its resources buy, drawn as the
  // tokens, and what becomes of the rest, two labels.
  'campaign/hoard-spend',
  'campaign/hoard-place',
  'campaign/hoard-return',
  // Campaign: what the Pirate declares of their Haven as a chapter is scored (`haven.ts`). Private
  // (`PRIVATE_ASKS`): only what is true is offered.
  'campaign/haven-declare',
  // Campaign: whether a Weapon Arsenal Keepers' holder took goes onto the card. Two labels.
  'campaign/arsenal',
  // Campaign: how many of the Material and Fuel Green Vault's holder took go into their Captives.
  'campaign/vault',
  // Campaign: whether Tax Collectors takes the tax from an Outlaw's board. Two labels.
  'campaign/tax-collectors',
  /*
   * Campaign: Imperial Defectors, which Imperial ships an Outlaw short of ships replaces, a label
   * for each system and whether fresh or damaged; and its securer's bury or discard. Labels.
   */
  'campaign/defectors-replace',
  'campaign/defectors-dispose',
  // Campaign: whether an Outlaw who secured Command Chaos becomes a Regent. The two title cards.
  'campaign/chaos-join',
  // Campaign: Stone-Speakers, whether to end the turn on a declaration and which Golems to take.
  'campaign/stone-end',
  'campaign/stone-take',
  // Campaign: Informants' Spy, which rival and which card, and the rival's card back. Private
  // (`PRIVATE_ASKS`): the labels name hand cards.
  'campaign/spy-give',
  'campaign/spy-return',
  // Campaign: Mind Managers' Manipulate, which rival's hand, the card taken and the card given. The
  // last two are private as Spy's are.
  'campaign/manipulate',
  'campaign/manipulate-take',
  'campaign/manipulate-give',
  // Campaign setup: which of two drawn Fate cards to keep, drawn as the cards. Private
  // (`PRIVATE_ASKS`): the choice is secret until everyone has made it.
  'campaign/keep-fate',
  // Campaign, the Intermission: the fate for Act II, from two cards, as at setup.
  'campaign/choose-fate',
]

/**
 * Campaign: the Summit, from the call to the last pass (`SummitModal`).
 *
 * One surface for all of it, because every question in a Summit is asked about the same table:
 * who stands where with the Empire, who holds whose Favors, and the deal being drawn up. A deal
 * is built an action at a time, so the dialog has to show what is in it so far, which a list of
 * labelled options cannot. What a Summit leads to keeps its own surface: the heir to the First
 * Regent tile is the dialog's, and making room for a resource is the slot board's.
 *
 * `campaign/summit-pass` is claimed here and is not an escape: passing is a turn at the floor,
 * counted toward the Summit's end.
 */
const SUMMIT = [
  'campaign/summit-call',
  'campaign/summit-return',
  'campaign/summit-petition',
  'campaign/summit-leave',
  'campaign/summit-revive',
  // Forgive a rival without their consent, for a Psionic: whom, and which Outrage.
  'campaign/summit-pardon',
  'campaign/summit-forgive',
  'campaign/summit-negotiate',
  'campaign/summit-force',
  'campaign/summit-deal',
  'campaign/summit-pass',
  // Nothing more to offer, at the floor or before it, or waiting for it.
  'campaign/summit-done',
  'campaign/summit-stay',
  'campaign/summit-add',
  'campaign/summit-unadd',
  // Another player brought into the deal being drawn up, or left out of it again.
  'campaign/summit-bring',
  'campaign/summit-leave-out',
  'campaign/summit-propose',
  'campaign/summit-drop',
  'campaign/summit-accept',
  'campaign/summit-refuse',
  // The consent of a player who is no party: to a deal, and to an action forced in the Call to Order.
  'campaign/summit-consent',
  'campaign/summit-withhold',
  'campaign/summit-allow',
  'campaign/summit-forbid',
  // The Magnate's export at the floor, and the three resources it discards.
  'campaign/summit-export',
  // Broker Peace at the floor, whose consent it asks for, their answer, and giving it up.
  'campaign/summit-broker',
  'campaign/summit-broker-ask',
  'campaign/summit-broker-answer',
  'campaign/summit-broker-drop',
]

/**
 * Campaign: an event's stops, one after the dice, after each Blight Crisis, after each Fate Crisis
 * and after each Court Crisis (`EventStop`). And Planet-Eater Loose's dice as it is secured.
 *
 * But for rolling the dice again with Empath's Vision, the one option is to go on, and a button
 * would carry it anywhere. What the surface is for is the step itself: what was rolled, what the
 * Blight dealt and to whom, what the card did. So it is a panel beside the board, which stays in
 * view and marks where the step happened.
 */
const EVENT = ['campaign/event-continue', 'campaign/event-reroll', 'campaign/planet-eater-reroll']

/**
 * What the bottom band's AskStrip draws as a row of labelled buttons.
 *
 * A real surface with a real claim, not a catch-all. Most of these are genuinely a yes/no or a
 * short list where a label carries the whole decision (docs/15 S6). Being a list is *not* a licence
 * to leave a decision that needs a picture as text — the reroll lived here for months, and the
 * whole move family lived here until the map claimed it.
 */
const STRIP = [
  'action/guide-pick',
  'action/guide-move',
  'action/martyr',
  'action/execute',
  'action/lore-sprint',
  'action/lore-sprint-stop',
  /*
   * The Farseers flows (docs/20 A3): the discard picker and the declare-time peek. Lists of
   * labelled options, which is exactly what the strip renders; the peek's swap options
   * carry the rival's card names in their labels, so the strip is the "look".
   */
  'ambition/farseers-look',
  'ambition/farseers-take',
  'ambition/farseers-give',
  'ambition/farseers-skip',
  'turn/prelude',
  'turn/pips',
  // Two leader prompts that are genuinely a yes/no — docs/15 S6 wants a confirm strip for these.
  'leaders/ruthless-hit',
  'leaders/bold',
  /*
   * The Vox cards. Every one of these was unclaimed until the sweep named it, and several want a
   * real surface rather than a list — docs/15 S2, S3 name their eventual homes.
   */
  'vox/done',
  'vox/free-seize',
  /*
   * Campaign: the stop between two acts. The act's screen draws it as its footer's button
   * (`GameOverScreen`); once that screen is closed, the strip still begins the next act.
   */
  'campaign/act-setup',
]

const TABLE: readonly (readonly [Surface, readonly string[]])[] = [
  ['hand', HAND],
  ['draft', DRAFT],
  ['learned', LEARNED],
  ['prelude', PRELUDE],
  ['slots', SLOTS],
  ['raid', RAID],
  ['shelf', SHELF],
  ['battle', BATTLE],
  // Before the tray and the track: a Generous ask's forfeit rider can be ambitions-listed, and
  // the gift matrix, not the forfeit, is the decision.
  ['modal', MODAL],
  ['summit', SUMMIT],
  ['event', EVENT],
  /*
   * The tray outranks the map deliberately. A Build or Move ask that carries a guild alt
   * (`withAlts`) must resolve to the tray, which draws every plain option *and* the card chips —
   * the map's pickers still light up for it, since they scan action types rather than ownership,
   * so the spatial click works either way. A pure map ask has no tray types and falls through.
   */
  ['tray', TRAY],
  ['map', MAP],
  ['ambitions', AMBITIONS_SURFACE],
  ['strip', STRIP],
]

/** Ways out of a menu. They belong to whoever drew the menu, so they never decide ownership. */
export const ESCAPES = ['action/skip', 'action/back', 'battle/cancel', 'turn/end', 'turn/pass']

/**
 * The surface that draws this Ask, or `undefined` if none would.
 *
 * Ownership is decided by the Ask's **non-escape** actions, because an escape tells you nothing:
 * `battle/cancel` appears beside the dice gather and beside the system choice, which different
 * surfaces draw. An Ask offering nothing but escapes is owned by the strip, which is the only
 * surface that can render a bare "cancel" meaningfully.
 *
 * `turn/end` counts as an escape, so a menu of nothing but "End turn" belongs to the strip rather
 * than leaving the tray to draw an empty grid.
 */
export function surfaceFor(cont: Continue): Surface | undefined {
  if (cont.kind !== 'ask') return undefined

  const substantive = cont.actions.filter((a) => !ESCAPES.includes(a.type))
  if (substantive.length === 0) return 'strip'

  /*
   * First claim wins, in table order, and the order is not arbitrary: an Ask can mix types, and the
   * more specific surface has to win. The action phase offers `action/take` alongside `turn/end`;
   * the Prelude offers resource spends alongside `turn/prelude-done`. Ties are broken by putting
   * the screen-owning surfaces before the tray.
   */
  for (const [surface, types] of TABLE) {
    if (substantive.some((a) => types.includes(a.type))) return surface
  }

  /*
   * Unclaimed — and that is reported, not absorbed.
   *
   * An earlier cut ended the fallback surface's claim here unconditionally, on the reasoning that
   * a list of labelled buttons can render any action. True, and it made the invariant worthless:
   * `surfaceFor` could never return undefined, so the test asserting "every Ask has an owner"
   * passed no matter what. A check that cannot fail is worse than no check, because it reads as
   * coverage.
   *
   * So the strip claims a list like every other surface, and anything outside every list comes back
   * undefined. The app still draws those — `AskStrip` renders unclaimed Asks so a missing entry
   * is never an unplayable game — but the test fails, which is where the cost belongs.
   */
  return undefined
}

/**
 * Does `surface` draw this Ask?
 *
 * The form components should use, so a component never re-derives ownership in its own terms —
 * that divergence is what this module exists to prevent.
 */
export function owns(surface: Surface, cont: Continue): boolean {
  return surfaceFor(cont) === surface
}

/** The surfaces drawn as a dialog over the board, and what a phone's way back to each calls it. */
const DIALOGS: Partial<Readonly<Record<Surface, string>>> = {
  summit: 'the Summit',
  battle: 'the battle',
  raid: 'the raid',
  slots: 'the resource slots',
  shelf: 'the cards',
  modal: 'the question',
}

/** The name of the dialog this Ask is in, or `undefined` for one answered elsewhere. */
export function dialogFor(cont: Continue): string | undefined {
  const surface = surfaceFor(cont)
  return surface === undefined ? undefined : DIALOGS[surface]
}
