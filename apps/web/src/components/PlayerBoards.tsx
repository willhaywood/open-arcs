/**
 * The player boards, along the bottom: a full one for whoever is acting, and a compact one
 * per rival to its right.
 *
 * Mirrors the physical board's functional parts, minus its printed prose:
 *   - six resource slots, each with its printed key cost, opened by building cities
 *   - the +2 / +3 "to won ambitions" shields the last two cities reveal
 *   - the five-resource outrage strip
 *   - trophies (from destroying others) and captives (from securing and taxing others), each a
 *     count that opens what is in it (`HeldPieces.tsx`)
 *
 * Everything is read straight off engine state — `CITY_SLOT_KEYS` and `slotCapacity` are the
 * same values the rules use, so the board cannot drift from what a raid or a score will do.
 */

import {
  AGENTS_PER_FACTION,
  ARSENAL_KEEPERS,
  BLIGHT_HUNGER,
  CardLocation,
  Location,
  RESOURCES,
  MERCHANT_LEAGUE,
  SHIPS_PER_FACTION,
  STARPORTS_PER_FACTION,
  captiveTokens,
  citiesInReserve,
  contentsOf,
  courtCard,
  hasLore,
  metric,
  GOLEM_HEARTH,
  PIRATE_HOARD,
  PLANET_HAMMER,
  WARDENS_LEVY,
  WELL_OF_EMPATHY,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  securedCards,
  slotCapacity,
  supplyOf,
} from '@arcs/engine'
import { named, playerName } from '../names.js'
import { CITIES_PER_FACTION, groupSlots, slotRow } from '../slots.js'
import type { SlotGroupInfo, SlotInfo } from '../slots.js'
import {
  CLUES_TO_THE_PORTAL,
  FOUNDER_OF_THE_COMMONWEALTH,
  JUDGES_CHOSEN,
  arsenalOf,
  HEARTH,
  LORD_TITLES,
  MEMBER_TITLES,
  MONOPOLIES,
  POLICY_NAME,
  boundByMartialLaw,
  campaignState,
  commonwealthOn,
  fateInfo,
  favorsOf,
  fiefsOf,
  founderOfCommonwealth,
  leagueHolder,
  hoardTokens,
  isMember,
  judgeFor,
  leagueTokens,
  monopolist,
  portalSearch,
  sponsoredAmbition,
  standing,
  trustTokens,
  vassalsIn,
  wellTokens,
} from '@arcs/campaign'
import type { Standing } from '@arcs/campaign'
import type { Action, Ambition, Continue, FactionId, GameState, Resource } from '@arcs/engine'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { eatenTokens } from '../blight-hunger.js'
import { brokenTokens } from '../breaking-worlds.js'
import { fateArt } from '../campaign-art.js'
import { FINAL_OBJECTIVE_WINS, fateSheet, grandForMarker, grandMet, grandPays, pilgrimLine, stackLine } from '../fates.js'
import { leviedTokens } from '../feudal-courts.js'
import { golemArt, tokenArt } from '../golems.js'
import type { GolemFace, TokenArt } from '../golems.js'
import type { FateSheet } from '../fates.js'
import { FROM, heldBy, heldText } from '../held-pieces.js'
import type { Pile } from '../held-pieces.js'
import { store } from '../store.js'
import { colorOf, coveredTip, figureArt, numberText } from '../theme.js'
import { seatsFrom } from '../turn-order.js'
import { CardZoom } from './CardZoom.js'
import { CommonwealthMark } from './CommonwealthMark.js'
import { EmpireSheet, STANDING_MARK, standingMeans } from './EmpireSheet.js'
import { FateReader } from './FateReader.js'
import { FlagshipPanel, flagshipOn, flagshipPicks } from './FlagshipPanel.js'
import type { FlagshipBoard, FlagshipPicks } from './FlagshipPanel.js'
import { HeldPanel, useHeld } from './HeldPieces.js'
import type { OpenHeld } from './HeldPieces.js'
import { CardPill, LeaderCardReader, cardArt, cardName } from './LeaderCardReader.js'
import type { DraftKind, OnCard } from './LeaderCardReader.js'
import { asset } from '../assets.js'

const iconFor = (r: Resource, outraged: boolean): string =>
  asset(`game-assets/icon/${r.toLowerCase()}${outraged ? '-outrage' : ''}.webp`)

/**
 * Campaign: the empty Outrage slots of `faction` an ask offers, by their type. Sower of Division's
 * holder may put an agent on one of a Rival's, so it is answered on that Rival's board.
 */
export function sowPicks(cont: Continue | undefined, faction: FactionId): ReadonlyMap<Resource, Action> | undefined {
  if (cont === undefined || cont.kind !== 'ask') return undefined
  const picks = cont.actions.filter((a) => a.type === 'campaign/sow' && a['rival'] === faction)
  return picks.length === 0 ? undefined : new Map(picks.map((a) => [a['resource'] as Resource, a]))
}

interface FactionBoard {
  faction: FactionId
  /** Holds the initiative right now — leads the round. */
  hasInitiative: boolean
  /** Has seized this round, so takes the initiative when the round ends. */
  seizing: boolean
  power: number
  capacity: number
  reserve: number
  slots: SlotInfo[]
  /** Cities still on the player board, covering slots. */
  citiesLeft: number
  citiesTotal: number
  outraged: readonly Resource[]
  trophies: number
  /**
   * What Tyrant counts: the pieces in the Captives box, and the resources Green Vault put there.
   */
  captives: number
  /** Campaign only: those resources. */
  captiveResources: readonly Resource[]
  /** Court cards this faction has secured and now holds — live abilities, not just score. */
  secured: readonly string[]
  /** Campaign only: where this player stands with the Empire. Undefined in a base game. */
  standing: Standing | undefined
  /** Campaign only: what that standing means for them (`standingMeans`). */
  means: string
  /** Campaign only: whether Martial Law binds them. */
  bound: boolean
  /**
   * Campaign only, and only for the First Regent: the Imperial Policy, what the Imperial Trust
   * holds, and where the kept Steward's Sponsored token is, if it is in play. The Trust is on the
   * First Regent's tile and counts toward their ambitions.
   */
  empire: { policy: string; trust: readonly string[]; sponsored: string | undefined } | undefined
  /**
   * Campaign only, and only for the Merchant League's holder: the resources on the card. They are
   * frozen and count toward this player's ambitions.
   */
  league: readonly Resource[]
  /**
   * Campaign only, and only for Arsenal Keepers' holder: the Weapons on the card. They are frozen,
   * count toward this player's ambitions, and are raided at 2 keys each.
   */
  arsenal: readonly Resource[]
  /** Campaign only, and only for the Golem Hearth's holder: the Golems on it, by the face each shows. */
  hearth: readonly TokenArt[]
  /**
   * Campaign only, and only for the Pirate Hoard's holder: the resources on it. They are the
   * holder's to spend and count toward their ambitions.
   */
  hoard: readonly TokenArt[]
  /**
   * Campaign only, and only for the Well of Empathy's holder: the Psionic on it. It is the holder's
   * to spend and counts toward their ambitions.
   */
  well: readonly TokenArt[]
  /** Campaign only, and only for Blight Hunger's holder: the pieces Blight Crises put on the card. */
  eaten: readonly TokenArt[]
  /** Campaign only, and only for Warden's Levy's holder: their Vassals' ships on the card. */
  levied: readonly TokenArt[]
  /** Campaign only, and only for the Planet Hammer's holder: the pieces on Breaking Worlds. */
  broken: readonly TokenArt[]
  /**
   * Campaign only, and only for the player to the Pathfinder's right while the Portal is unfound:
   * the Pathfinder whose Clues to the Portal they hold. The planet is secret, and not on any board
   * (`PortalSecret`).
   */
  clues: FactionId | undefined
  /** Campaign only: the clusters this player is Lord of, by their Seats, each with its Vassals. */
  fiefs: readonly Fief[]
  /** Campaign only: the Monopolies this player has, each with what is left in that supply. */
  monopolies: readonly HeldMonopoly[]
  /** Campaign only: whether this player is a Member of the Commonwealth, and its Founder. */
  commonwealth: Commonwealth
  /** Campaign: the Judge whose ships they may act with, holding Judge's Chosen (`chosen.ts`). */
  chosenBy: FactionId | undefined
  /** Campaign only: rivals' agents this player holds as Favors. */
  favors: number
  /** Campaign only: the fate this player plays and where its objective marker stands. */
  fate: FateSheet | undefined
  /** Campaign only: this player's Flagship, where it stands and what is built on its board. */
  flagship: FlagshipBoard | undefined
  /** Leaders and Lore: the drafted leader and lore, if the variant is on. */
  leader: string | undefined
  lore: readonly string[]
  /** Pieces still in the supply — what you have left to build or place. */
  shipsLeft: number
  starportsLeft: number
  agentsLeft: number
  /**
   * Cards held, for everyone including rivals.
   *
   * Public information: `observe.ts` lists hand *size* among the things every player can see, and
   * only the contents among the hidden. It matters more since rivals' hands stopped being rendered
   * in a joined game (docs/17 section 2a) — at a table you can see how many cards someone is
   * holding, and without this the digital version was strictly less informative than the physical
   * one.
   */
  handSize: number
}

/** How many of a piece are still in a faction's supply, rather than on the board or taken. */
function inSupply(state: GameState, faction: FactionId, piece: string): number {
  return contentsOf(state.figures, Location.reserve(faction)).filter(
    (id) => parseFigureId(id).piece === piece,
  ).length
}

/** A cluster a player is Lord of (`warden.ts`). */
interface Fief {
  cluster: number
  vassals: readonly FactionId[]
}

/** A player's titles in the Commonwealth, of a kept Founder's game (`commonwealth.ts`). */
interface Commonwealth {
  /** Whether they are a Member still. */
  member: boolean
  /**
   * Whether they are its Founder, and where its Ambition marker is: with them, or on an ambition.
   */
  founder: { marker: Ambition | undefined } | undefined
}

const commonwealthOf = (state: GameState, faction: FactionId): Commonwealth => ({
  member: isMember(state, faction),
  founder: founderOfCommonwealth(state) === faction ? { marker: commonwealthOn(state) } : undefined,
})

/** A Monopoly a player has, and the supply it counts as theirs (`monopolies.ts`). */
interface HeldMonopoly {
  id: string
  name: string
  resource: Resource
  supply: number
}

const monopoliesHeld = (state: GameState, faction: FactionId): readonly HeldMonopoly[] =>
  MONOPOLIES.filter(({ resource }) => monopolist(state, resource) === faction).map((m) => ({
    ...m,
    supply: supplyOf(state.resources, m.resource).length,
  }))

/** The Pathfinder whose Clues to the Portal `faction` holds, if they hold it and the Portal is unfound. */
function cluesHeld(state: GameState, faction: FactionId): FactionBoard['clues'] {
  const search = portalSearch(state)
  return search === undefined || search.found || search.chooser !== faction ? undefined : search.pathfinder
}

function read(state: GameState, faction: FactionId): FactionBoard {
  const reserve = citiesInReserve(state, faction)
  const capacity = slotCapacity(reserve)
  return {
    shipsLeft: inSupply(state, faction, 'Ship'),
    starportsLeft: inSupply(state, faction, 'Starport'),
    agentsLeft: inSupply(state, faction, 'Agent'),
    faction,
    // The marker sits with whoever leads now; a seize is a *claim* on the next round, so it
    // is shown separately rather than moving the marker early.
    hasInitiative: state.initiativeOrder[0] === faction,
    seizing: state.seized === faction,
    power: state.power[faction] ?? 0,
    capacity,
    reserve,
    slots: slotRow(state, faction),
    citiesLeft: reserve,
    citiesTotal: CITIES_PER_FACTION,
    outraged: outragedResources(state, faction),
    trophies: contentsOf(state.figures, Location.trophies(faction)).length,
    captives: metric(state, faction, 'Tyrant'),
    captiveResources: captiveTokens(state.resources, faction).map((id) => parseResourceToken(id).resource),
    secured: securedCards(state, faction),
    handSize: contentsOf(state.cards, CardLocation.hand(faction)).length,
    standing: standing(state, faction),
    means: standing(state, faction) === undefined ? '' : standingMeans(state, faction),
    bound: standing(state, faction) !== undefined && boundByMartialLaw(state, faction),
    empire:
      standing(state, faction) === 'First Regent'
        ? {
            policy: POLICY_NAME[campaignState(state).policy],
            trust: trustTokens(state).map((id) => parseResourceToken(id).resource),
            sponsored: campaignState(state).sponsored === undefined ? undefined : (sponsoredAmbition(state) ?? 'this tile'),
          }
        : undefined,
    league: leagueHolder(state) === faction ? leagueTokens(state).map((id) => parseResourceToken(id).resource) : [],
    arsenal: arsenalOf(state, faction).map((id) => parseResourceToken(id).resource),
    hearth:
      hasLore(state, faction, GOLEM_HEARTH) && state.resources.contents.has(HEARTH)
        ? contentsOf(state.resources, HEARTH).map((id) => tokenArt(state, id))
        : [],
    hoard: hoardTokens(state, faction).map((id) => tokenArt(state, id)),
    well: wellTokens(state, faction).map((id) => tokenArt(state, id)),
    eaten: hasLore(state, faction, BLIGHT_HUNGER) ? eatenTokens(state) : [],
    levied: hasLore(state, faction, WARDENS_LEVY) ? leviedTokens(state) : [],
    broken: hasLore(state, faction, PLANET_HAMMER) ? brokenTokens(state) : [],
    clues: cluesHeld(state, faction),
    fiefs: fiefsOf(state, faction).map((cluster) => ({ cluster, vassals: vassalsIn(state, cluster) })),
    monopolies: monopoliesHeld(state, faction),
    commonwealth: commonwealthOf(state, faction),
    chosenBy: judgeFor(state, faction),
    favors: standing(state, faction) === undefined ? 0 : favorsOf(state, faction).length,
    fate: fateSheet(state, faction),
    flagship: flagshipOn(state, faction),
    leader: state.leaders[faction],
    lore: state.lores[faction] ?? [],
  }
}

/** What a board can be asked for: a slot of its Outrage, or something on its Flagship's panel. */
const ASKED = '.pb-sow, .pb-flagship button'

export function PlayerBoards({
  state,
  current,
  cont,
}: {
  state: GameState
  current: string | undefined
  /**
   * The ask in front of this client, when it may answer it. Campaign: what is built, repaired or
   * pruned on a Flagship board is answered on that board. Left out, the boards take no clicks.
   */
  cont?: Continue | undefined
}): JSX.Element {
  // Whoever is acting gets the full board, and the rest are beside it in the order they act after.
  const active = state.factions.find((f) => f === current) ?? state.factions[0]!
  const others = seatsFrom(state, active).slice(1)
  /*
   * Campaign: the Empire sheet, opened from any board's standing mark. Held here, above the
   * boards, because it is about the table and not about the board that happened to be clicked.
   */
  const [empire, setEmpire] = useState(false)
  const onEmpire = (): void => setEmpire(true)
  // What is behind a count on a board. One at a time, and so held here as well.
  const held = useHeld()
  // What a board is asked for may be in the part of it that is scrolled out of view.
  const rowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const asked = rowRef.current?.querySelector(ASKED)
    ;(asked?.closest('.pb-flagship') ?? asked)?.scrollIntoView({ block: 'nearest' })
  }, [cont])

  return (
    <div ref={rowRef} className={`player-boards p${state.factions.length}`}>
      <FullBoard
        state={state}
        board={read(state, active)}
        onEmpire={onEmpire}
        held={held}
        picks={flagshipPicks(cont, active)}
        sow={sowPicks(cont, active)}
      />
      {others.map((f) => (
        <MiniBoard
          key={f}
          state={state}
          board={read(state, f)}
          onEmpire={onEmpire}
          held={held}
          picks={flagshipPicks(cont, f)}
          sow={sowPicks(cont, f)}
        />
      ))}
      {empire ? <EmpireSheet state={state} onClose={() => setEmpire(false)} /> : null}
      <HeldPanel state={state} held={held} />
    </div>
  )
}

/**
 * A player's Outrage: the icon of each type, faded for one they are not Outraged in. A slot an
 * agent may go on (`sow`) is a button. A Rival's board shows only the types it is Outraged in, but
 * for those.
 */
function Outrage({
  board,
  sow,
  mini = false,
}: {
  board: FactionBoard
  sow: ReadonlyMap<Resource, Action> | undefined
  mini?: boolean
}): JSX.Element {
  return (
    <>
      {RESOURCES.map((r) => {
        const out = board.outraged.includes(r)
        const pick = sow?.get(r)
        if (pick !== undefined) {
          const label = String(pick['label'])
          return (
            <button key={r} type="button" className="pb-sow" title={label} aria-label={label} onClick={() => store.apply(pick)}>
              <img className="pb-res" src={iconFor(r, false)} alt="" />
            </button>
          )
        }
        if (mini && !out) return null
        return (
          <img
            key={r}
            className={`pb-res${out ? ' outraged' : ''}${mini ? ' mini' : ''}`}
            src={iconFor(r, out)}
            alt={mini ? `${r} outraged` : r}
            title={`${r} — ${out ? 'outraged' : 'not outraged'}`}
          />
        )
      })}
    </>
  )
}

function FullBoard({
  state,
  board,
  onEmpire,
  held,
  picks,
  sow,
}: {
  state: GameState
  board: FactionBoard
  onEmpire: () => void
  held: OpenHeld
  picks: FlagshipPicks | undefined
  sow: ReadonlyMap<Resource, Action> | undefined
}): JSX.Element {
  return (
    <section className={`pboard${portraitOf(board) === undefined ? '' : ' has-portrait'}`} style={portraitBackdrop(board)}>
      <BoardFrame />
      <InitiativeMark board={board} />
      <div className="pb-body">
      <header className="pb-head">
        <NamePlate faction={board.faction} />
        <StandingTag board={board} onOpen={onEmpire} />
        <Supply board={board} />
        <HandCount board={board} />
        <span className="pb-power">
          <b>{numberText(board.power)}</b> power
        </span>
      </header>

      {/* By player, so that the next one's board is not left scrolled where this one's was. */}
      <div key={board.faction} className="pb-rest">
        <div className="pb-slots-row">
          <div className="pb-slots">
            {groupSlots(board.slots).map((g, gi) => (
              <SlotGroup
                key={gi}
                group={g}
                faction={board.faction}
                built={board.citiesTotal - board.citiesLeft}
              />
            ))}
          </div>
          <div className="pb-shields">
            <Shield
              value={2}
              active={board.reserve < 2}
              needs={4}
              faction={board.faction}
              built={board.citiesTotal - board.citiesLeft}
            />
            <Shield
              value={3}
              active={board.reserve < 1}
              needs={5}
              faction={board.faction}
              built={board.citiesTotal - board.citiesLeft}
            />
          </div>
        </div>

        <div className="pb-lower">
          <div className="pb-outrage" title={`Outraged resources cannot be spent in ${playerName(board.faction)}'s Prelude`}>
            <Outrage board={board} sow={sow} />
          </div>
          <Tallies state={state} board={board} held={held} />
        </div>

        <Drafted board={board} />
        <Secured state={state} board={board} />
        <FlagshipPanel flagship={board.flagship} faction={board.faction} picks={picks} />
      </div>
      </div>
      <Portrait board={board} />
    </section>
  )
}

function MiniBoard({
  state,
  board,
  onEmpire,
  held,
  picks,
  sow,
}: {
  state: GameState
  board: FactionBoard
  onEmpire: () => void
  held: OpenHeld
  picks: FlagshipPicks | undefined
  sow: ReadonlyMap<Resource, Action> | undefined
}): JSX.Element {
  return (
    <section className={`pboard mini${portraitOf(board) === undefined ? '' : ' has-portrait'}`} style={portraitBackdrop(board)}>
      <BoardFrame />
      <InitiativeMark board={board} mini />
      <div className="pb-body">
      <header className="pb-head">
        <NamePlate faction={board.faction} mini />
        <StandingTag board={board} onOpen={onEmpire} />
        <Supply board={board} mini />
        <HandCount board={board} mini />
        <span className="pb-power">
          <b>{numberText(board.power)}</b>
        </span>
      </header>

      <div className="pb-rest">
        <div className="pb-slots mini">
          {groupSlots(board.slots).map((g, gi) => (
            <SlotGroup
              key={gi}
              group={g}
              faction={board.faction}
              built={board.citiesTotal - board.citiesLeft}
              mini
            />
          ))}
        </div>

        <div className="pb-mini-foot">
          <Tallies state={state} board={board} held={held} mini />
          {/* Rivals show outrage only when there is some, or a slot to fill, so a clean board stays
              clean. Grouped, so the icons sit as close as the full board's and not at the tallies'
              spacing. */}
          {board.outraged.length > 0 || sow !== undefined ? (
            <span className={`pb-mini-outrage${sow === undefined ? '' : ' asked'}`}>
              <Outrage board={board} sow={sow} mini />
            </span>
          ) : null}
        </div>

        <Drafted board={board} mini />
        <Secured state={state} board={board} mini />
        <FlagshipPanel flagship={board.flagship} faction={board.faction} mini picks={picks} />
      </div>
      </div>
      <Portrait board={board} mini />
    </section>
  )
}

/**
 * One or more slots opened by the same city, with that city drawn **once** across them.
 *
 * A single-slot group is the ordinary case; the 3rd city covers two, so its token straddles
 * the pair exactly as the physical piece does.
 */
function SlotGroup({
  group,
  faction,
  built,
  mini = false,
}: {
  group: SlotGroupInfo
  faction: FactionId
  built: number
  mini?: boolean
}): JSX.Element {
  const city = figureArt(faction, 'city')
  const span = group.items.length
  const title = coveredTip(faction, group.needs - built, span > 1 ? `open these ${span} slots` : 'open this slot')

  return (
    <div
      className={`pb-slot-group${group.locked ? ' locked' : ''}`}
      title={group.locked ? title : undefined}
    >
      {group.items.map((s, i) => (
        <Slot key={i} keys={s.keys} locked={s.locked} resource={s.resource} golem={s.golem} mini={mini} />
      ))}
      {group.locked && city !== null ? (
        <>
          <img className="pb-city" src={city} alt={named(`${faction} city`)} />
        </>
      ) : null}
    </div>
  )
}

/**
 * The initiative marker — the real component art (`icon/initiative.webp`, 400x1100 with the
 * art filling the frame), standing hard against the **left edge** of the board it belongs to,
 * the way the physical piece sits beside a player's board. No plate or divider: it reads as a
 * piece resting there, not as another panel.
 *
 * A seize does **not** move the marker when it happens: it is a claim that settles at end of
 * round (`rules/turn.ts`, `nextInitiative`). So the holder and the seizer can both show at once.
 *
 * Holding it carries no caption — the piece is the game's own marker and says what it is. A
 * seize does keep a word, because a tint alone cannot distinguish "holds it" from "takes it next
 * round", and those are different things.
 */
function InitiativeMark({
  board,
  mini = false,
}: {
  board: FactionBoard
  mini?: boolean
}): JSX.Element | null {
  if (!board.hasInitiative && !board.seizing) return null
  const seized = board.seizing && !board.hasInitiative
  return (
    <div
      className={`pb-init${seized ? ' seized' : ''}`}
      title={
        seized
          ? `${playerName(board.faction)} seized — takes the initiative next round`
          : `${playerName(board.faction)} holds the initiative and leads this round`
      }
    >
      <img src={asset('game-assets/icon/initiative.webp')} alt="Initiative marker" />
      {seized && !mini ? <span className="pb-init-label">Seized</span> : null}
    </div>
  )
}

/** One resource slot: its printed key cost above, its token or empty well below. */
function Slot({
  keys,
  locked,
  resource,
  golem,
  mini = false,
}: {
  keys: number
  locked: boolean
  resource: Resource | undefined
  golem?: GolemFace | undefined
  mini?: boolean
}): JSX.Element {
  const art = golem === undefined ? undefined : golemArt(golem)
  const title = locked
    ? undefined // the group carries the explanation
    : art !== undefined
      ? `${art.label} — costs ${keys} keys to raid`
      : resource === undefined
        ? `Empty slot — costs ${keys} keys to raid`
        : `${resource} — costs ${keys} keys to raid`

  return (
    <div className={`pb-slot${locked ? ' locked' : ''}`} title={title}>
      {mini ? null : (
        <img className="pb-keys" src={asset(`game-assets/icon/keys-${keys}.webp`)} alt={`${keys} keys`} />
      )}
      <div className="pb-well">
        {art !== undefined ? (
          <img className={`pb-token ${art.ring}`} src={art.src} alt={art.label} />
        ) : resource === undefined ? null : (
          <img className="pb-token" src={iconFor(resource, false)} alt={resource} />
        )}
      </div>
    </div>
  )
}

/** The +2 / +3 ambition bonus the last two cities off your board reveal. */
function Shield({
  value,
  active,
  needs,
  faction,
  built,
}: {
  value: number
  active: boolean
  needs: number
  faction: FactionId
  built: number
}): JSX.Element {
  const city = figureArt(faction, 'city')
  return (
    <div
      className={`pb-shield${active ? ' active' : ''}`}
      title={
        active
          ? `+${value} to won ambitions — earned`
          : coveredTip(faction, needs - built, `earn +${value}`)
      }
    >
      {!active && city !== null ? (
        <img className="pb-shield-city" src={city} alt={named(`${faction} city`)} />
      ) : null}
      <b>+{value}</b>
      <span>
        to won
        <br />
        ambitions
      </span>
    </div>
  )
}

/** What a rival's board calls each: "T 0  C 0" ran together and read as "TO CO". */
const SHORT: Readonly<Record<Pile, string>> = { Trophies: 'Troph', Captives: 'Capt', Favors: 'Fav' }

/** The counts of what a player has taken. Favors are the campaign's, and shown once there are any. */
function Tallies({
  state,
  board,
  held,
  mini = false,
}: {
  state: GameState
  board: FactionBoard
  held: OpenHeld
  mini?: boolean
}): JSX.Element {
  const counts: readonly (readonly [Pile, number])[] = [
    ['Trophies', board.trophies],
    ['Captives', board.captives],
    ...(board.favors > 0 ? [['Favors', board.favors] as const] : []),
  ]
  return (
    <>
      {counts.map(([pile, n]) => (
        <Tally key={pile} state={state} faction={board.faction} pile={pile} n={n} held={held} mini={mini}>
          {pile === 'Captives' ? <TallyResources resources={board.captiveResources} /> : null}
        </Tally>
      ))}
    </>
  )
}

/** One count. With anything in it, a button that opens what: see `useHeld` for how. */
function Tally({
  state,
  faction,
  pile,
  n,
  held,
  mini,
  children,
}: {
  state: GameState
  faction: FactionId
  pile: Pile
  n: number
  held: OpenHeld
  mini: boolean
  children: ReactNode
}): JSX.Element {
  const className = mini ? 'pb-mini-tally' : 'pb-tally'
  const inside = mini ? (
    <>
      <em>{SHORT[pile]}</em>
      <b>{n}</b>
      {children}
    </>
  ) : (
    <>
      <span className="pb-tally-label">{pile}</span>
      <span className="pb-tally-n">
        {n}
        {children}
      </span>
    </>
  )
  const inPile = heldBy(state, faction, pile)
  if (inPile === undefined) {
    return (
      <div className={className} title={`${pile} — ${FROM[pile]}`}>
        {inside}
      </div>
    )
  }
  return (
    <button type="button" className={className} aria-label={heldText(inPile)} {...held.opens(faction, pile)}>
      {inside}
    </button>
  )
}

/** Campaign: the resources among a tally's count, an icon for each kind and how many. */
function TallyResources({ resources }: { resources: readonly Resource[] }): JSX.Element | null {
  if (resources.length === 0) return null
  return (
    <span className="pb-tally-res">
      {RESOURCES.filter((r) => resources.includes(r)).map((r) => (
        <span key={r}>
          <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt={r} />×{resources.filter((x) => x === r).length}
        </span>
      ))}
    </span>
  )
}

/**
 * The card that is a player's face on its board: the leader they drafted, or in a campaign the
 * fate they play.
 *
 * A Fate card is a leader card in every way that matters here. It is the same size, with its
 * illustration in the top half and its text printed below, so one crop serves both. A campaign
 * has no leaders, so a board never has both to choose between.
 */
function portraitOf(board: FactionBoard): { art: string; title: string } | undefined {
  if (board.leader !== undefined) {
    return {
      art: cardArt(board.leader, 'leader'),
      title: `${cardName(board.leader, 'leader')} — ${playerName(board.faction)}'s leader, click to read`,
    }
  }
  if (board.fate !== undefined) {
    return {
      art: fateArt(board.fate.fate).card,
      title: `${board.fate.name} — ${playerName(board.faction)}'s fate, click to read`,
    }
  }
  return undefined
}

/**
 * The leader or the fate as a portrait panel down the right edge of the acting player's board.
 *
 * The rival boards wash the same art faintly behind their contents, which suits a glance. The
 * acting player's board is the one actually being read, and there a wash is the worst of both:
 * its content spans the full width, so the art never gets to show, and every bit of it that does
 * show is competing with a number someone is trying to read. Giving the portrait its own column
 * means it can be shown nearly unscrimmed without costing legibility anywhere.
 *
 * The crop is driven by *height*, not `cover`: at `auto 196%` the card is scaled so its top 51% —
 * the illustration, above the printed rules panel — is exactly the panel's height, whatever that
 * height happens to be. Unlike the width-driven crop the rival boards use, this cannot drift if
 * the board is resized. The panel is narrower than the art, so it centre-crops horizontally,
 * which is where these illustrations put their subject.
 *
 * The panel carries no caption. The longest names ("Feastbringer", "Quartermaster") are single
 * words with no break opportunity, so at this width they either clip or hyphenate mid-word, and
 * shrinking type to fit them lands well below legible. The chip in the drafted row names the
 * leader or the fate on every board instead — which also keeps the naming identical whether or
 * not the panel is showing. Clicking either opens the reader: a leader's card, or the fate's
 * reader on the Fate card the panel is cropped from.
 */
function Portrait({
  board,
  mini = false,
}: {
  board: FactionBoard
  mini?: boolean
}): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const portrait = portraitOf(board)
  if (portrait === undefined) return null
  return (
    <>
      <button
        type="button"
        className={`pb-portrait${mini ? ' mini' : ''}`}
        style={portraitBackdrop(board)}
        title={portrait.title}
        onClick={() => setOpen(true)}
      />
      {!open ? null : board.leader !== undefined ? (
        <LeaderCardReader id={board.leader} kind="leader" onClose={() => setOpen(false)} />
      ) : board.fate !== undefined ? (
        <FateReader fate={board.fate.fate} sheet={board.fate} first="fate" onClose={() => setOpen(false)} />
      ) : null}
    </>
  )
}

/**
 * The portrait card's art, as the board's backdrop.
 *
 * Only the *illustration* is wanted, not the card: a leader or a Fate card is tall and portrait
 * with its rules printed across the lower half, and a wide board laid over the whole of it would
 * sit on a panel of white body text. `background-position` pins the crop to the top so the board
 * shows the portrait band and nothing else, and the CSS lays a heavy scrim over it — this is
 * decoration behind a dense readout, and the readout has to win.
 */
function portraitBackdrop(board: FactionBoard): React.CSSProperties | undefined {
  const portrait = portraitOf(board)
  if (portrait === undefined) return undefined
  return { ['--portrait-art']: `url('${portrait.art}')` } as React.CSSProperties
}

/** The resources on the Pirate Hoard, as its card carries them. */
function hoardOnCard(resources: readonly TokenArt[]): OnCard {
  return {
    tokens: resources,
    badge: asset('game-assets/icon/keys-2-hoard.webp'),
    badgeLabel: '2 keys each to raid',
    note: 'Resources on the Hoard',
  }
}

/** The Psionic on the Well of Empathy, as its card carries it. */
function wellOnCard(psionic: readonly TokenArt[]): OnCard {
  return {
    tokens: psionic,
    badge: asset('game-assets/icon/keys-2-empathy.webp'),
    badgeLabel: '2 keys each to raid',
    note: 'Psionic on the Well',
  }
}

/** The pieces on Blight Hunger, as its card carries them. Nobody raids them. */
function hungerOnCard(eaten: readonly TokenArt[]): OnCard {
  return { tokens: eaten, note: 'Pieces on Blight Hunger, returned after scoring' }
}

/** The ships on Warden's Levy, as its card carries them. Nobody raids them. */
function levyOnCard(levied: readonly TokenArt[]): OnCard {
  return { tokens: levied, note: 'Ships on the Levy, hit first when its holder attacks' }
}

/** The pieces on Breaking Worlds, as the Planet Hammer carries them. Nobody raids them. */
function brokenOnCard(broken: readonly TokenArt[]): OnCard {
  return { tokens: broken, note: 'Pieces on Breaking Worlds, out of play' }
}

/** What a lore card carries, for the six that carry anything. */
function onLoreCard(id: string, board: FactionBoard): OnCard | undefined {
  if (id === GOLEM_HEARTH) return hearthOnCard(board.hearth)
  if (id === PIRATE_HOARD) return hoardOnCard(board.hoard)
  if (id === WELL_OF_EMPATHY) return wellOnCard(board.well)
  if (id === BLIGHT_HUNGER) return hungerOnCard(board.eaten)
  if (id === WARDENS_LEVY) return levyOnCard(board.levied)
  if (id === PLANET_HAMMER) return brokenOnCard(board.broken)
  return undefined
}

/** The Golems on the Golem Hearth, as its card carries them. */
function hearthOnCard(golems: readonly TokenArt[]): OnCard {
  return {
    tokens: golems,
    badge: asset('game-assets/icon/keys-2-golem.webp'),
    badgeLabel: '2 keys each to raid',
    note: 'Golems on the Hearth',
  }
}

/**
 * The leader and lore this faction drafted.
 *
 * Without this the cards vanish the moment the draft screen closes: a player would choose a
 * leader and then have no way to recall which one, let alone read what it does. Named rather
 * than pictured for the same reason as the secured guilds — a thumbnail small enough to fit here
 * cannot be identified — and clicking opens the same reader the draft used.
 */
function Drafted({ board, mini = false }: { board: FactionBoard; mini?: boolean }): JSX.Element | null {
  const titles = Number(board.commonwealth.member) + Number(board.chosenBy !== undefined)
  const held = board.lore.length + board.fiefs.length + board.monopolies.length + titles
  if (board.leader === undefined && board.fate === undefined && held === 0) {
    return null
  }

  const rows: { id: string; kind: DraftKind }[] = [
    ...(board.leader === undefined ? [] : [{ id: board.leader, kind: 'leader' as const }]),
    ...board.lore.map((id) => ({ id, kind: 'lore' as const })),
  ]

  return (
    <div className={`pb-guilds${mini ? ' mini' : ''}`}>
      {/* Campaign: the fate leads, on a line of its own. It is who this player is for the act. */}
      {board.fate === undefined ? null : <FateBand sheet={board.fate} mini={mini} />}
      {rows.map(({ id, kind }) => (
        <CardPill
          key={id}
          id={id}
          kind={kind}
          owner={board.faction}
          // Campaign: the Golems on the Golem Hearth ride on its card, with the kit's Golem key art.
          // And the Pirate Hoard's resources and the Well of Empathy's Psionic, each with its own.
          onCard={onLoreCard(id, board)}
        />
      ))}
      {/* Campaign: the Pathfinder's Clues to the Portal, held by the player to their right. */}
      {board.clues === undefined ? null : <CluesPill pathfinder={board.clues} holder={board.faction} />}
      {/* Campaign: the titles of the clusters they are Lord of, by the Warden's Seats. */}
      {board.fiefs.map((fief) => (
        <TitlePill key={fief.cluster} fief={fief} lord={board.faction} />
      ))}
      {/* Campaign: the Monopolies they have, by the kept Magnate's Gain Monopolies. */}
      {board.monopolies.map((monopoly) => (
        <MonopolyPill key={monopoly.id} monopoly={monopoly} holder={board.faction} />
      ))}
      {/* Campaign: their titles in the kept Founder's Commonwealth. */}
      <CommonwealthPills titles={board.commonwealth} holder={board.faction} />
      {/* Campaign: Judge's Chosen, for the rival the Judge gave it to. */}
      {board.chosenBy === undefined ? null : <ChosenPill judge={board.chosenBy} holder={board.faction} />}
    </div>
  )
}

/**
 * Campaign: a Lord title, on the board of the player whose city has the cluster's Seat. Who their
 * Vassals are there is on hover, since Feudal Law reads it whenever either attacks the other.
 */
function TitlePill({ fief, lord }: { fief: Fief; lord: FactionId }): JSX.Element {
  const [open, setOpen] = useState(false)
  const title = LORD_TITLES[fief.cluster]!
  const vassals = fief.vassals.length === 0 ? 'no Vassal there' : `their Vassals there: ${fief.vassals.map(playerName).join(', ')}`
  return (
    <>
      <button
        type="button"
        className="pb-guild pb-drafted lore pb-title"
        title={`${title.name} — ${playerName(lord)} is Lord of Cluster ${fief.cluster}, ${vassals}. Click to read`}
        onClick={() => setOpen(true)}
      >
        <span className="pb-guild-name">{title.name}</span>
      </button>
      {open ? <FateReader fate="warden" act={2} first={title.id} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/** Campaign: Judge's Chosen, on the board of the rival who has it until the next Edicts. */
function ChosenPill({ judge, holder }: { judge: FactionId; holder: FactionId }): JSX.Element {
  const [open, setOpen] = useState(false)
  const may = `may move, repair, build at and battle with ${playerName(judge)}'s ships, but not against ${playerName(judge)}`
  return (
    <>
      <button
        type="button"
        className="pb-guild pb-drafted lore pb-title"
        title={`Judge's Chosen — ${playerName(holder)} ${may}. Click to read`}
        onClick={() => setOpen(true)}
      >
        <span className="pb-guild-name">Judge&rsquo;s Chosen</span>
      </button>
      {open ? <FateReader fate="judge" act={3} first={JUDGES_CHOSEN} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/**
 * Campaign: a Monopoly, on the board of the player who has it, with the count of its supply. The
 * tokens stay where everyone gains from, so the count is all the card has to show.
 */
function MonopolyPill({ monopoly, holder }: { monopoly: HeldMonopoly; holder: FactionId }): JSX.Element {
  const [open, setOpen] = useState(false)
  const { id, name, resource, supply } = monopoly
  return (
    <>
      <button
        type="button"
        className="pb-guild pb-drafted lore pb-monopoly"
        title={`${name} — the ${supply} ${resource} in the supply count as ${playerName(holder)}'s, and cannot be spent. Click to read`}
        onClick={() => setOpen(true)}
      >
        <img className="pb-guild-suit" src={asset(`game-assets/icon/${resource.toLowerCase()}.webp`)} alt="" />
        <span className="pb-guild-name">{name}</span>
        <b>{supply}</b>
      </button>
      {open ? <FateReader fate="magnate" act={2} first={id} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/**
 * Campaign: a player's titles in the kept Founder's Commonwealth. The Founder's has the
 * Commonwealth Ambition marker on it until they put it on an ambition. A Member who harms a Free
 * building loses that title for good, so the board says who still has one.
 */
function CommonwealthPills({ titles, holder }: { titles: Commonwealth; holder: FactionId }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  const { member, founder } = titles
  const name = playerName(holder)
  const pills = [
    ...(founder === undefined
      ? []
      : [
          {
            id: FOUNDER_OF_THE_COMMONWEALTH,
            label: 'Founder of the Commonwealth',
            title:
              founder.marker === undefined
                ? `${name} has the Commonwealth Ambition marker, and may put it on an ambition they declare`
                : `the Commonwealth Ambition marker is on ${founder.marker}, and comes back once it is scored`,
            mark: founder.marker === undefined,
          },
        ]),
    ...(member
      ? [
          {
            id: MEMBER_TITLES[0]!,
            label: 'Member of the Commonwealth',
            title: `${name} acts with Free buildings the Empire does not control as if they were Loyal, until they harm one`,
            mark: false,
          },
        ]
      : []),
  ]
  return (
    <>
      {pills.map((pill) => (
        <button
          key={pill.id}
          type="button"
          className="pb-guild pb-drafted lore pb-title"
          title={`${pill.label} — ${pill.title}. Click to read`}
          onClick={() => setOpen(pill.id)}
        >
          {pill.mark ? (
            <span className="pb-guild-suit">
              <CommonwealthMark />
            </span>
          ) : null}
          <span className="pb-guild-name">{pill.label}</span>
        </button>
      ))}
      {open === null ? null : <FateReader fate="founder" act={2} first={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/**
 * Campaign: Clues to the Portal, on the board of the player who holds it. That they hold it is
 * public; the planet they chose is not, and is drawn only for their own seat (`PortalSecret`).
 */
function CluesPill({ pathfinder, holder }: { pathfinder: FactionId; holder: FactionId }): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="pb-guild pb-drafted lore pb-clues"
        title={`Clues to the Portal — ${playerName(holder)} holds it for ${playerName(pathfinder)}, the Pathfinder. The Portal's planet is secret, click to read`}
        onClick={() => setOpen(true)}
      >
        <span className="pb-guild-name">Clues to the Portal</span>
      </button>
      {open ? <FateReader fate="pathfinder" act={2} first={CLUES_TO_THE_PORTAL} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/**
 * The fate a player plays: what it is after, how far it has to go and what moves it.
 *
 * A band across the board rather than a pill in the row, because a fate is the one thing on a
 * board every other player needs to understand: its objective marker is public, on the Power
 * track, and it moves on everyone's turns. What moves it is on hover, to keep the band to one
 * line and a bar; those lines are this project's summary (`fateInfo` in the campaign), and the cards
 * are the rule, which a click opens.
 */
function FateBand({ sheet, mini }: { sheet: FateSheet; mini: boolean }): JSX.Element {
  const [open, setOpen] = useState(false)
  const info = fateInfo(sheet.fate, sheet.act)
  const done = sheet.left === 0
  // A fate played inert has no marker: the band names it and its bar stays empty. So does a marker
  // that has gone back past where it started, as the Conspirator's can. A fate kept into Act III has
  // two grand ambitions: the bar is how many are fulfilled as the table stands, and full at two.
  const { grand } = sheet
  const marks = grandForMarker(sheet)
  const gone =
    marks !== undefined
      ? Math.min(1, grandMet(marks) / 2)
      : sheet.left === undefined || sheet.start === undefined
        ? 0
        : sheet.start <= 0 ? 1 : Math.max(0, (sheet.start - sheet.left) / sheet.start)
  return (
    <>
      <button
        type="button"
        className={`pb-fband${done ? ' done' : ''}${mini ? ' mini' : ''}`}
        title={[
          `${sheet.name} — ${playerName(sheet.faction)}'s fate: ${sheet.objective}`,
          ...(info.advances ?? []).map((a) => `• ${a}`),
          ...(info.when === undefined ? [] : [info.when]),
          ...(sheet.stack === undefined ? [] : [stackLine(sheet.stack)]),
          ...(sheet.pilgrims === undefined ? [] : [pilgrimLine(sheet.pilgrims)]),
          ...(sheet.now === undefined ? [] : [sheet.now, FINAL_OBJECTIVE_WINS]),
          ...(grand === undefined
            ? []
            : ['Grand ambitions, as things stand:', ...grand.tests.map((t) => `${t.met ? '✓' : '✗'} ${t.asks} (${named(t.why)})`), grandPays(grand)]),
          'Click to read its cards.',
        ].join('\n')}
        onClick={() => setOpen(true)}
      >
        <span className="pb-fband-top">
          <span className="pb-fband-name">{sheet.name}</span>
          <span className="pb-fband-obj">{sheet.objective}</span>
          {/* The Pilgrims on the kept Pathfinder's objective card, which one of its grand ambitions counts. */}
          {sheet.pilgrims === undefined ? null : (
            <span className="pb-fband-tokens">
              <img src={asset('game-assets/figure/pilgrim.webp')} alt="Pilgrims delivered" />
              {sheet.pilgrims.delivered}
            </span>
          )}
          {/* Progress made, as the bar fills: 0/18 at the start, 18/18 complete. */}
          <span className="pb-fband-left">
            {marks !== undefined
              ? `${grandMet(marks)}/${marks.tests.length}`
              : sheet.left === undefined || sheet.start === undefined
                ? ''
                : `${numberText(sheet.start - sheet.left)}/${sheet.start}`}
          </span>
        </span>
        <span className="pb-fband-bar" aria-hidden="true">
          <i style={{ width: `${Math.round(gone * 100)}%` }} />
        </span>
      </button>
      {open ? <FateReader fate={sheet.fate} sheet={sheet} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/**
 * The court cards this faction has secured, as thumbnails.
 *
 * These are not score — they are live abilities. A held guild card can add a Prelude option,
 * unlock an alternative action, block a raid outright (Sworn Guardians) or change what may be
 * declared (Secret Order), and they can be stolen from a rival. Until now nothing on screen said
 * who held what, so the only way to know was to remember it.
 *
 * Shown by **name**, not as a picture of the card. A thumbnail small enough to fit here was far
 * too small to identify — the art is 744x1039 and its name band is a few pixels tall — so it
 * carried no more information than a count did. The name identifies it, and the two numbers that
 * matter at a glance ride alongside:
 *
 *   - the **suit**, because a guild's resource is what its Prelude ability keys off;
 *   - the **key cost**, because that is what a raider pays to take the card off you in battle.
 *
 * The card's actual text still needs the readable copy, which is a click away.
 */
function Secured({
  state,
  board,
  mini = false,
}: {
  /** For the readable copy alone: the game says which printing of a card it is. */
  state: GameState
  board: FactionBoard
  mini?: boolean
}): JSX.Element | null {
  const [open, setOpen] = useState<string | null>(null)
  if (board.secured.length === 0) return null

  return (
    <div className={`pb-guilds${mini ? ' mini' : ''}`}>
      {board.secured.map((cardId) => {
        const card = courtCard(cardId)
        // The Magnate's Merchant League carries resources of its own, frozen and scoring, and the
        // Peacekeeper's Arsenal Keepers Weapons, frozen, scoring and raided at 2 keys each.
        const held = cardId === MERCHANT_LEAGUE ? board.league : cardId === ARSENAL_KEEPERS ? board.arsenal : []
        const raidWords = cardId === ARSENAL_KEEPERS ? ', each raided at 2 keys' : ''
        const heldWords =
          held.length === 0
            ? ''
            : `. On it, frozen and counted toward ${playerName(board.faction)}'s ambitions${raidWords}: ${[...new Set(held)].map((r) => `${held.filter((h) => h === r).length} ${r}`).join(', ')}`
        return (
          <button
            key={cardId}
            type="button"
            className="pb-guild"
            title={
              `${card.name} — ${card.suit ?? card.kind}` +
              // A card printed with an X for its keys (the Steward's Dealmakers) is safe from raids.
              (card.keys === undefined
                ? ''
                : card.keys === 0
                  ? ', cannot be raided away'
                  : `, ${card.keys} keys to raid it away`) +
              heldWords +
              '. Click to read.'
            }
            onClick={() => setOpen(cardId)}
          >
            {card.suit !== undefined ? (
              <img
                className="pb-guild-suit"
                src={asset(`game-assets/icon/${card.suit.toLowerCase()}.webp`)}
                alt={card.suit}
              />
            ) : null}
            <span className="pb-guild-name">{card.name}</span>
            {held.map((r, i) => (
              <img
                key={`held-${i}`}
                className="pb-guild-held"
                src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)}
                alt={r}
              />
            ))}
            {card.keys !== undefined ? (
              <img
                className="pb-guild-keys"
                src={asset(`game-assets/icon/keys-${card.keys === 0 ? 'x' : card.keys}.webp`)}
                alt={card.keys === 0 ? 'cannot be raided' : `${card.keys} keys`}
              />
            ) : null}
          </button>
        )
      })}
      {open !== null ? <CardZoom state={state} cardId={open} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}

/**
 * Corner brackets, matching the frame around the map.
 *
 * The rails along the edges are the board's own `border-style: double` — two parallel lines is
 * exactly what that border style draws. The brackets need four corners and an element only has
 * two pseudo-elements, so this carries the other two.
 */
function BoardFrame(): JSX.Element {
  return <span className="pb-frame" aria-hidden="true" />
}

/**
 * What is left in the supply, as the pieces themselves plus a count.
 *
 * Not decoration: you cannot build a ship you do not have, and running the fleet down is a real
 * constraint that was invisible here — the board showed what is *placed*, never what is left to
 * place. Cities already show as the tokens covering the slots, so only ships and agents need
 * saying.
 */
/**
 * Cards in hand, as a count.
 *
 * Sits with the supply rather than with power, because it is the same kind of fact: what this
 * player still has to spend. It carries the `margin-right: auto` that pushes power to the far end,
 * so it is the last thing in the left-hand group.
 *
 * An empty hand is dimmed rather than flagged red the way an empty supply is. Running out of ships
 * is a constraint you have hit; playing your last card is the ordinary end of a chapter.
 */
function HandCount({ board, mini = false }: { board: FactionBoard; mini?: boolean }): JSX.Element {
  const n = board.handSize
  return (
    <span
      className={`pb-hand${n === 0 ? ' out' : ''}${mini ? ' mini' : ''}`}
      title={`${n} card${n === 1 ? '' : 's'} in hand`}
    >
      <img className="pb-hand-art" src={asset('game-assets/icon/card-back-small.webp')} alt="cards in hand" />
      <b>{n}</b>
    </span>
  )
}

function Supply({ board, mini = false }: { board: FactionBoard; mini?: boolean }): JSX.Element {
  const pieces = [
    { art: 'ship', n: board.shipsLeft, of: SHIPS_PER_FACTION, label: 'ships' },
    { art: 'starport', n: board.starportsLeft, of: STARPORTS_PER_FACTION, label: 'starports' },
    { art: 'agent', n: board.agentsLeft, of: AGENTS_PER_FACTION, label: 'agents' },
  ]
  return (
    <div className={`pb-supply${mini ? ' mini' : ''}`}>
      {pieces.map((p) => {
        const art = figureArt(board.faction, p.art)
        return (
          <span
            key={p.art}
            className={`pb-sup${p.n === 0 ? ' out' : ''}`}
            title={`${p.n} of ${p.of} ${p.label} left in ${playerName(board.faction)}'s supply`}
          >
            {art !== null ? <img className={`pb-sup-art ${p.art}`} src={art} alt={p.label} /> : null}
            <b>{p.n}</b>
          </span>
        )
      })}
    </div>
  )
}

/**
 * The player's name as a printed plate rather than a coloured pill.
 *
 * The pill put a saturated block of faction colour on a board whose whole visual language is
 * dark card stock and gold rule — it read as a web badge dropped onto the table. Here the colour
 * is carried by the faction's own ship token and by the lettering, and the plate itself is the
 * same gold hairline as everything else, with the corner radii deliberately uneven so the edge
 * reads as cut by hand rather than by a border-radius.
 */
/**
 * Where a player stands with the Empire, in a campaign.
 *
 * Every board wears one. An ordinary regent's used to be left off as the default, which made the
 * table's standing something to work out by elimination, and it stops being the default the
 * moment anyone is expelled. It is a mark with the words as its tooltip, not the words: the
 * header has no width to spare, and spelling it out pushed the boards 100px wider.
 *
 * The mark is also the way in to the Empire sheet, which has the laws, the Policy, the Trust and
 * everyone's standing on it. Any board's mark opens the same sheet.
 */
function StandingTag({
  board: { standing, means, bound, empire },
  onOpen,
}: {
  board: Pick<FactionBoard, 'standing' | 'means' | 'bound' | 'empire'>
  onOpen: () => void
}): JSX.Element | null {
  if (standing === undefined) return null
  /*
   * The First Regent's mark also carries the Empire's business: the Policy the next Edicts will
   * enforce, and the Imperial Trust. The Trust's count is drawn beside the star once it holds
   * anything, because those tokens score for this player; what they are is in the tooltip.
   */
  const trust = empire?.trust ?? []
  const held = [...new Set(trust)].map((r) => `${trust.filter((t) => t === r).length} ${r}`).join(', ')
  const title =
    (empire === undefined
      ? `${standing}. ${means}`
      : `${standing}. Imperial Policy: ${empire.policy}. Imperial Trust: ${held === '' ? 'empty' : held}.` +
        (empire.sponsored === undefined ? '' : ` The Sponsored token is on ${empire.sponsored}.`) +
        (bound ? ' By Martial Law they do not command the Imperial ships.' : '')) +
    ' Click for the Empire.'
  const tone = standing === 'First Regent' ? 'first' : standing === 'Regent' ? 'regent' : 'outlaw'
  return (
    <button type="button" className={`pb-standing ${tone}`} title={title} aria-label={title} onClick={onOpen}>
      {STANDING_MARK[standing]}
      {trust.length > 0 ? <b className="pb-trust-n">{trust.length}</b> : null}
    </button>
  )
}

function NamePlate({ faction, mini = false }: { faction: FactionId; mini?: boolean }): JSX.Element {
  const ship = figureArt(faction, 'ship')
  const name = playerName(faction)
  return (
    <span
      className={`pb-name${mini ? ' mini' : ''}`}
      style={{ ['--faction']: colorOf(faction) } as React.CSSProperties}
    >
      {ship !== null ? <img className="pb-name-mark" src={ship} alt="" /> : null}
      {name.length > 'yellow'.length ? (
        <span className="pb-name-text long" title={name}>
          {name}
        </span>
      ) : (
        <span className="pb-name-text">{name}</span>
      )}
    </span>
  )
}
