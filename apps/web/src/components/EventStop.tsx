/**
 * The campaign's event, a step at a time: the dice, each Blight Crisis, each Fate Crisis, each
 * Court Crisis, and the Edicts' Imperial Demand and Imperial Action.
 *
 * An event used to resolve between two questions and be announced afterwards on one screen that
 * covered the board: ships were gone and a list said so. Now the engine stops after every step
 * (`packages/campaign/src/steps.ts`), and this panel is the stop. The board behind it is that
 * step's result and no further, the systems it happened in are marked, and the panel says what
 * happened and by which rule: what the Blight dealt as the sum it is, who took the hits and in
 * what order, what a Vox card's Crisis says and what it did.
 *
 * It is docked in the band under the map, over the hand and the player boards, because the board
 * is half of what it shows: no part of the map is under it at any width. It floated at one side
 * until docs/23 section 57, and covered up to two fifths of the map. Laid out wide, in three
 * columns: what the step is, what happened, and the way on. Every seat sees it, and the player
 * who rolled the dice sends the game on; at the Edicts' stops, the First Regent (docs/23
 * section 58), or whoever took the part under the Imperial Quorum.
 *
 * Planet-Eater Loose's roll as it is secured is no event, but it is a stop of the same kind: dice
 * the whole table waits on, which its securer sends on (`packages/campaign/src/planet-eater.ts`).
 */

import {
  ACT_NAME,
  FATE,
  IMPERIAL_ACTION_NAME,
  IMPERIAL_QUORUM,
  POLICY_NAME,
  campaignState,
  edictInForce,
  governsWithAuthority,
  oathForbidsWar,
  quorumCount,
} from '@arcs/campaign'
import type { BlightStrike, EventRoll, EventStep, Policy, QuorumCount } from '@arcs/campaign'
import { FACES, courtCard, rulesOf } from '@arcs/engine'
import type { Action, Continue, GameState } from '@arcs/engine'
import { Fragment, useEffect, useMemo, useRef } from 'react'

import { policyArt } from '../campaign-art.js'
import { courtArt } from '../court-slot.js'
import { scaleFor } from '../dice-throw.js'
import { diceOf, stopThrow } from '../event-dice.js'
import {
  CRISIS_RULE,
  blightSum,
  leftWords,
  stepShown,
  stoodWords,
  stopFollows,
  struckWords,
  withoutName,
} from '../event-step.js'
import { playerName, systemName, withPlaces } from '../names.js'
import { gameRegistry } from '../registry.js'
import { store } from '../store.js'
import { owns } from '../surfaces.js'
import { colorOf, textOn } from '../theme.js'
import { battleCube, useThrow } from './Dice3D.js'
import type { Cube } from './Dice3D.js'
import { eventCubes } from './EventDice.js'

type Ask = Extract<Continue, { kind: 'ask' }>

const REGISTRY = gameRegistry()

function Who({ faction }: { faction: string }): JSX.Element {
  return (
    <span className="am-who" style={{ background: colorOf(faction), color: textOn(faction) }}>
      {playerName(faction)}
    </span>
  )
}

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/** What the dice came to is not seen until they land. */
const waits = (rolling: boolean): string => (rolling ? ' waits' : '')

/** How large the dice are in the panel: as they lie there, and where a throw has to fit. */
const DICE_SCALE = { lying: 1, thrown: (px: number): number => scaleFor(px, 0.85) }

/** A line in the engine's words, with each player's name as their chip. */
function Line({ text, factions }: { text: string; factions: readonly string[] }): JSX.Element {
  const parts = withPlaces(text).split(new RegExp(`\\b(${factions.join('|')})\\b`))
  return (
    <>
      {parts.map((part, i) => (factions.includes(part) ? <Who key={i} faction={part} /> : <Fragment key={i}>{part}</Fragment>))}
    </>
  )
}

/** The dice in words. At the Council the event die's Crises face was not what decided it. */
function Dice({ roll, from }: { roll: EventRoll; from: 'event' | 'council' | 'stone-speakers' | undefined }): JSX.Element {
  const crises = roll.outcome === 'crises'
  return (
    <p className="es-dice">
      {from === 'council' ? null : <span className={`es-die ${roll.outcome}`}>{crises ? 'Crises' : 'Edicts'}</span>}
      <span className="es-die">Cluster {roll.cluster}</span>
      <span className="es-die">{roll.symbol}</span>
    </p>
  )
}

/**
 * The edicts a fate brought in, by name, but for the Imperial Quorum, which is the Policy's own.
 */
const addedEdicts = (state: GameState): readonly string[] =>
  Object.values(FATE)
    .flatMap((fate) => [...(fate.edicts ?? []), ...(fate.kept?.edicts ?? []), ...(fate.last?.edicts ?? [])])
    .filter(({ id }) => id !== IMPERIAL_QUORUM && edictInForce(state, id))
    .map(({ name }) => name)

function RollStep({ state, step, roll }: { state: GameState; step: Extract<EventStep, { kind: 'roll' }>; roll: EventRoll }): JSX.Element {
  const { firstRegent, policy } = campaignState(state)
  const added = addedEdicts(state)
  const why =
    step.from === 'event' ? (
      <>
        An Event card was played this round, so <Who faction={roll.roller} />, who holds the initiative, rolled the
        event dice.
      </>
    ) : step.from === 'stone-speakers' ? (
      <>
        <Who faction={roll.roller} /> declared an ambition and ended their turn with Stone-Speakers, so they rolled
        the event dice. Crises resolve; Edicts do not.
      </>
    ) : (
      <>
        <Who faction={roll.roller} /> secured the Imperial Council and chose the Crises, so the dice were rolled for
        the cluster and the symbol.
      </>
    )

  if (roll.outcome === 'edicts' && step.from === 'stone-speakers') {
    return (
      <div className="es-roll">
        <p className="es-why">{why}</p>
        <div>
          <h3 className="es-h">What follows</h3>
          <p className="es-next">The Edicts, which Stone-Speakers does not resolve. Nothing happens, and the turn ends.</p>
        </div>
      </div>
    )
  }

  if (roll.outcome === 'edicts') {
    return (
      <div className="es-roll">
        <p className="es-why">{why}</p>
        <div>
          <h3 className="es-h">What follows</h3>
          <p className="es-next">
            {firstRegent === undefined ? (
              `The Edicts. The Empire has no First Regent to govern it${added.length === 0 ? ', so they do nothing' : ''}.`
            ) : edictInForce(state, IMPERIAL_QUORUM) ? (
              <>
                The Edicts. Under the Imperial Quorum <Who faction={firstRegent} />, the First Regent, collects the
                Demand of {POLICY_NAME[policy]}. Then the Regent with the most starports built may take its Action, and
                the Regent with the most cities built may change the Policy.
              </>
            ) : (
              <>
                The Edicts. <Who faction={firstRegent} />, the First Regent, enforces {POLICY_NAME[policy]} or changes
                the Policy.
              </>
            )}
            {added.length === 0 ? null : ` ${added.join(' and ')} resolve${added.length === 1 ? 's' : ''} with them.`}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="es-roll">
      <p className="es-why">{why}</p>
      <div>
        <h3 className="es-h">What follows</h3>
        <ol className="es-ahead">
          <li>
            <strong>The Blight Crises.</strong>{' '}
            {step.struck.length === 0
              ? 'No ship stands with any Blight, so nothing is hit.'
              : `Ships stand with Blight in ${step.struck.join(', ')}, marked on the map. Each is resolved in turn.`}
            {step.quiet.length > 0 ? (
              <span className="es-quiet"> The Blight in {step.quiet.join(', ')} has no ship beside it.</span>
            ) : null}
            {step.spared !== undefined ? (
              <span className="es-quiet">
                {' '}
                Imperial Protectors spares {step.spared.join(', ')}, which the Empire controls.
              </span>
            ) : null}
          </li>
          {step.fate.length > 0 ? (
            <li>
              <strong>The Fate Crises.</strong>{' '}
              {step.fate.map(({ card, holder }, i) => (
                <Fragment key={card}>
                  {i > 0 ? '; then ' : null}
                  {`${courtCard(card).name}, held by `}
                  <Who faction={holder} />
                </Fragment>
              ))}
              .
            </li>
          ) : null}
          <li>
            <strong>The Court Crises.</strong>{' '}
            {step.vox.length === 0
              ? 'No Vox card is in the Court, so there are none.'
              : `${step.vox.map((id) => courtCard(id).name).join(', then ')}.`}
          </li>
        </ol>
      </div>
    </div>
  )
}

function Strike({ strike }: { strike: BlightStrike }): JSX.Element {
  return (
    <tr className={strike.hits === 0 ? 'es-spared' : undefined}>
      <th scope="row">{strike.whose === 'empire' ? <span className="es-empire">Imperial</span> : <Who faction={strike.whose} />}</th>
      <td>{stoodWords(strike)}</td>
      <td>
        {plural(strike.hits, 'hit')} <span className="es-effect">{struckWords(strike)}</span>
      </td>
      <td>{leftWords(strike)}</td>
    </tr>
  )
}

function BlightStep({ step }: { step: Extract<EventStep, { kind: 'blight' }> }): JSX.Element {
  const imperial = step.strikes.some((s) => s.whose === 'empire')
  const players = step.strikes.filter((s) => s.whose !== 'empire')
  const flagship = players.some((s) => s.flagship !== undefined)
  return (
    <div className="es-blight">
      <div>
        <p className="es-sum">{blightSum(step)}</p>
        <table className="es-strikes">
          <thead>
            <tr>
              <th scope="col">Ships</th>
              <th scope="col">Stood</th>
              <th scope="col">Took</th>
              <th scope="col">Left</th>
            </tr>
          </thead>
          <tbody>
            {step.strikes.map((strike) => (
              <Strike key={strike.whose} strike={strike} />
            ))}
          </tbody>
        </table>
      </div>
      <ul className="es-rules">
        {imperial ? (
          <li>
            Imperial ships take the hits first.{' '}
            {step.left === 0
              ? 'They took every one, and none was left for anyone else.'
              : `${plural(step.left, 'hit was', 'hits were')} left when they were gone.`}
          </li>
        ) : (
          <li>No Imperial ship stood here to take the hits first.</li>
        )}
        {step.left > 0 ? (
          <li>
            {players.length === 0
              ? 'No player had ships here to take them.'
              : players.length === 1
                ? `The ${plural(step.left, 'hit')} left went to the one player with ships here.`
                : `Each player with ships here was dealt the ${plural(step.left, 'hit')} left in full: they are not shared out between the players.`}
          </li>
        ) : null}
        {/* A row that took fewer hits than were left: the ships ran out before the hits did. */}
        {players.some((s) => s.hits < step.left) ? (
          <li>
            Hits left over once every ship a player had here was destroyed
            {flagship ? ', and a Flagship here had nothing left on its board,' : ''} are lost.
          </li>
        ) : null}
        <li>A fresh ship is hit before a damaged one, so every ship is damaged before any is destroyed.</li>
        {flagship ? (
          <li>
            A Flagship takes hits on its board once its player has no fresh ship here: on the rightmost Armor, or on the
            rightmost Upgrade when there is no Armor. The Flagship itself cannot be destroyed.
          </li>
        ) : null}
        {step.eaten === undefined ? null : (
          <li>
            {plural(step.eaten, 'piece')} destroyed here went onto Blight Hunger, and{' '}
            {step.eaten === 1 ? 'comes' : 'come'} back after scoring.
          </li>
        )}
        {step.buildings > 0 ? (
          <li>
            The {plural(step.buildings, 'building')} here {step.buildings === 1 ? 'was' : 'were'} not hit. Blight hits
            buildings only in the Intermission.
          </li>
        ) : null}
      </ul>
    </div>
  )
}

function CourtStep({
  state,
  step,
}: {
  state: GameState
  step: Extract<EventStep, { kind: 'court' | 'fate' }>
}): JSX.Element {
  const name = courtCard(step.card).name
  // A printing's Crisis is the card it prints, unless it is written for the printing itself.
  const rule = CRISIS_RULE[step.card] ?? CRISIS_RULE[rulesOf(step.card)]
  return (
    <div className="es-court">
      <img
        className="es-card"
        src={courtArt(step.card, state)}
        alt={name}
        onError={(e) => {
          ;(e.target as HTMLImageElement).style.display = 'none'
        }}
      />
      <div className="es-court-body">
        {step.kind === 'fate' ? (
          <p className="es-why">
            A card <Who faction={step.holder} /> holds. A player's cards with a Crisis resolve after the Blight's and
            before the Court's, in turn order.
          </p>
        ) : null}
        {rule !== undefined ? (
          <p className="es-why">
            <strong>Its Crisis.</strong> {rule}
          </p>
        ) : null}
        <h3 className="es-h">What happened</h3>
        <ul className="es-lines">
          {step.lines.map((line, i) => (
            <li key={i}>
              <Line text={withoutName(line, name)} factions={state.factions} />
            </li>
          ))}
        </ul>
        {step.kind === 'court' && step.systems.length > 0 ? (
          <p className="es-quiet">Marked on the map: {step.systems.map(systemName).join(', ')}.</p>
        ) : null}
      </div>
    </div>
  )
}

/** Planet-Eater Loose secured: the skirmish dice, and what the hits come to once they have landed. */
function SubdueStep({
  state,
  step,
  dice,
  rolling,
}: {
  state: GameState
  step: Extract<EventStep, { kind: 'subdue' }>
  dice: JSX.Element | null
  rolling: boolean
}): JSX.Element {
  const name = courtCard(step.card).name
  const faces = step.rolls.map(({ die, face }) => (FACES[die][face - 1]!.hits > 0 ? 'Hit' : 'Blank'))
  return (
    <div className="es-court">
      <img
        className="es-card"
        src={courtArt(step.card, state)}
        alt={name}
        onError={(e) => {
          ;(e.target as HTMLImageElement).style.display = 'none'
        }}
      />
      <div className="es-court-body">
        <p className="es-why">
          <strong>When Secured.</strong> A skirmish die for each agent on it, whoever's they are. It takes{' '}
          {plural(step.needs, 'hit')} to send it back into the Court deck.
        </p>
        <h3 className="es-h">The roll</h3>
        <div className="es-fell">
          {/* A picture once they lie there, in these words, and until then something to press. */}
          <div {...(rolling ? {} : { role: 'img', 'aria-label': faces.join(', ') })}>{dice}</div>
          <p className={`es-next${waits(rolling)}`}>
            {plural(step.hits, 'hit')}.{' '}
            {step.hits < step.needs ? (
              'It stays in the Court, and the agents on it stay too.'
            ) : (
              <>
                <Who faction={step.faction} /> gains 3 Power and draws the bottom card of the action discard pile, and{' '}
                {name} is buried.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  )
}

/** What each part of an enforced Policy does, in short. */
const EDICT_RULE: Readonly<Record<'demand' | 'action', Readonly<Record<Policy, string>>>> = {
  demand: {
    peace:
      'A Relic or a Psionic from each regent, the First Regent too, into the Imperial Trust. A rival regent with neither gives an agent as a Favor; one with no agents either may be made an outlaw.',
    escalation:
      'A Material, a Fuel or a Weapon from each regent, the First Regent too, into the Imperial Trust. A rival regent with none gives an agent as a Favor; one with no agents either may be made an outlaw.',
    war: "A trophy or a captive from each rival regent, to the First Regent: never a regent's piece or an Imperial one. A rival regent with none gives an agent as a Favor; one with no agents either may be made an outlaw.",
  },
  action: {
    peace: 'Celebrate Regency: each regent gains the city Power its player board shows, 2 with one city left to build and 5 with none.',
    escalation:
      'Requisition Ships: two Imperial ships in a system the Empire controls, or at a starport of whoever takes the Action if it controls none.',
    war: 'Distribute Arms: a Weapon to each regent, from the supply, then from the Imperial Trust.',
  },
}

/**
 * And of a Policy of Govern with Authority: the Demand falls on the Outlaws in the Empire's systems
 * too, and the Action does more.
 */
const AUTHORITY_RULE: typeof EDICT_RULE = {
  demand: {
    peace:
      'A Relic or a Psionic into the Imperial Trust, from each regent, the First Regent too, and each outlaw with a city or their Flagship in a system the Empire controls. A rival with neither gives an agent as a Favor; a regent with no agents either may be made an outlaw.',
    escalation:
      'A Material, a Fuel or a Weapon into the Imperial Trust, from each regent, the First Regent too, and each outlaw with a city or their Flagship in a system the Empire controls. A rival with none gives an agent as a Favor; a regent with no agents either may be made an outlaw.',
    war: "A trophy or a captive to the First Regent, never a regent's piece or an Imperial one, from each rival regent and each outlaw with a city or their Flagship in a system the Empire controls. A rival with none gives an agent as a Favor; a regent with no agents either may be made an outlaw.",
  },
  action: {
    peace: 'Celebrate Regency: each regent gains double the city Power its player board shows, 4 with one city left to build and 10 with none.',
    escalation:
      'Requisition Ships: four Imperial ships in a system the Empire controls, or at a starport of whoever takes the Action if it controls none.',
    war: 'Distribute Arms: a Weapon to each regent, and then any 1 resource, which whoever takes the Action chooses. Each from the supply, then from the Imperial Trust.',
  },
}

/** How the Regents stand for one of the Quorum's last two parts: "red 3, blue 2". */
function Tally({ count }: { count: QuorumCount }): JSX.Element {
  return (
    <span className="es-quiet">
      {' '}
      (
      {count.regents.map((r, i) => (
        <Fragment key={r.faction}>
          {i > 0 ? ', ' : ''}
          <Who faction={r.faction} /> {r.built}
        </Fragment>
      ))}
      )
    </span>
  )
}

/**
 * The Imperial Quorum's three parts, each with who takes it and why, and the one on show marked.
 * Nothing between the Demand's stop and the last changes a count, so each stop can say all three.
 */
function QuorumParts({ state, step }: { state: GameState; step: Extract<EventStep, { kind: 'edict' }> }): JSX.Element {
  const starports = quorumCount(state, 'Starport')
  const cities = quorumCount(state, 'City')
  // Only the Demand's stop comes before the Action, with the Policy it is taken under on top.
  const barred =
    step.part === 'demand' && step.policy === 'war' && starports.most !== undefined && oathForbidsWar(state, starports.most)
  const nobody = (count: QuorumCount): string =>
    (count.regents[0]?.built ?? 0) === 0 ? 'Skipped, as no Regent has any' : 'Skipped, as the most is a tie'
  return (
    <>
      <h3 className="es-h">The Imperial Quorum</h3>
      <ol className="es-ahead es-quorum">
        <li className={step.part === 'demand' ? 'on' : undefined}>
          <strong>The Demand.</strong> <Who faction={step.firstRegent} />, the First Regent, collects it.
        </li>
        <li className={step.part === 'action' ? 'on' : undefined}>
          <strong>The Imperial Action.</strong>{' '}
          {starports.most === undefined ? (
            nobody(starports)
          ) : (
            <>
              <Who faction={starports.most} /> has the most starports built
              {barred ? ', but the Oath of Peace bars them from it' : ', and may take it'}
            </>
          )}
          <Tally count={starports} />
        </li>
        <li className={step.part === 'change' ? 'on' : undefined}>
          <strong>The Policy.</strong>{' '}
          {cities.most === undefined ? (
            nobody(cities)
          ) : (
            <>
              <Who faction={cities.most} /> has the most cities built, and may change it
            </>
          )}
          <Tally count={cities} />
        </li>
      </ol>
    </>
  )
}

function EdictStep({ state, step }: { state: GameState; step: Extract<EventStep, { kind: 'edict' }> }): JSX.Element {
  const name = POLICY_NAME[step.policy]
  return (
    <div className="es-court">
      <img
        className="es-card"
        src={policyArt(state, step.policy)}
        alt={name}
        onError={(e) => {
          ;(e.target as HTMLImageElement).style.display = 'none'
        }}
      />
      <div className="es-court-body">
        {step.part === 'change' && step.by !== undefined ? (
          <p className="es-why">
            <Who faction={step.by} /> changed the Imperial Policy. {name} is on top now, and the Edicts collect its
            Demand when they next resolve.
          </p>
        ) : step.part === 'change' ? (
          <p className="es-why">
            <Who faction={step.firstRegent} />, the First Regent, changed the Imperial Policy rather than enforce it.{' '}
            {name} is on top now, and nothing comes of it until the Edicts next resolve.
          </p>
        ) : (
          <p className="es-why">
            <strong>{step.part === 'demand' ? 'The Imperial Demand.' : 'The Imperial Action.'}</strong>{' '}
            {(governsWithAuthority(state) ? AUTHORITY_RULE : EDICT_RULE)[step.part][step.policy]}
          </p>
        )}
        {step.part === 'change' ? null : (
          <>
            <h3 className="es-h">What happened</h3>
            {step.part === 'action' && step.by !== undefined ? (
              <p className="es-quiet">
                <Who faction={step.by} /> took the Action.
              </p>
            ) : null}
            <ul className="es-lines">
              {step.lines.map((line, i) => (
                <li key={i}>
                  <Line text={line} factions={state.factions} />
                </li>
              ))}
            </ul>
          </>
        )}
        {step.systems.length > 0 ? <p className="es-quiet">Marked on the map: {step.systems.map(systemName).join(', ')}.</p> : null}
        {step.by === undefined ? null : <QuorumParts state={state} step={step} />}
      </div>
    </div>
  )
}

/** What each part of a new act's Blight does, in short (campaign rulebook p7, setup C and D). */
const ACT_BLIGHT_RULE: Readonly<Record<'gates' | 'planets', string>> = {
  gates: 'One damaged Blight at each gate with no Blight and no ships.',
  planets:
    'The event die is rolled. In each cluster, one damaged Blight at the planet of the symbol rolled, or, where that planet has Blight, one at each other planet of the cluster without it.',
}

function ActBlightStep({
  state,
  step,
  dice,
  rolling,
}: {
  state: GameState
  step: Extract<EventStep, { kind: 'act-blight' }>
  dice: JSX.Element | null
  rolling: boolean
}): JSX.Element {
  return (
    <div className="es-court-body">
      <p className="es-why">
        <strong>{step.part === 'gates' ? 'Setup C.' : 'Setup D.'}</strong> {ACT_BLIGHT_RULE[step.part]} Blight
        is placed while the supply has it.
      </p>
      <div className="es-fell">
        {dice}
        <div className={`es-came${waits(rolling)}`}>
          <h3 className="es-h">What happened</h3>
          <ul className="es-lines">
            {step.lines.map((line, i) => (
              <li key={i}>
                <Line text={line} factions={state.factions} />
              </li>
            ))}
          </ul>
          {step.systems.length > 0 ? <p className="es-quiet">Marked on the map: {step.systems.map(systemName).join(', ')}.</p> : null}
        </div>
      </div>
    </div>
  )
}

/** The panel's title and the line under it, by the step. Exported for the test of the same. */
export function headOf(step: EventStep): { title: string; sub: string | undefined } {
  switch (step.kind) {
    case 'roll':
      return { title: 'The event dice', sub: undefined }
    case 'blight':
      return {
        title: `Blight Crisis in ${systemName(step.system)}`,
        sub: `${step.at} of ${step.of}${step.anger === undefined ? '' : ', by Anger'}`,
      }
    case 'fate':
      return { title: `Fate Crisis: ${courtCard(step.card).name}`, sub: step.of > 1 ? `${step.at} of ${step.of}` : undefined }
    case 'court':
      return { title: `Court Crisis: ${courtCard(step.card).name}`, sub: undefined }
    case 'subdue':
      return { title: courtCard(step.card).name, sub: undefined }
    case 'edict': {
      // The Imperial Quorum resolves all three parts, and Govern the Imperial Reach two or the change alone.
      const parts = step.by === undefined ? 2 : 3
      return step.part === 'change'
        ? { title: 'The Imperial Policy changed', sub: step.by === undefined ? undefined : '3 of 3' }
        : step.part === 'demand'
          ? { title: 'The Imperial Demand', sub: `1 of ${parts}` }
          : { title: `The Imperial Action: ${IMPERIAL_ACTION_NAME[step.policy]}`, sub: `2 of ${parts}` }
    }
    case 'act-blight':
      return step.part === 'gates'
        ? { title: `Act ${ACT_NAME[step.act]} setup: Blight at the gates`, sub: '1 of 2' }
        : { title: `Act ${ACT_NAME[step.act]} setup: Blight at the planets`, sub: '2 of 2' }
  }
}

/** Whether the event dice led to this step, so that the panel shows them. */
const hasDice = (step: EventStep): boolean =>
  !['edict', 'act-blight', 'subdue'].includes(step.kind) && !(step.kind === 'blight' && step.anger !== undefined)

/**
 * The panel's three columns: what the step is, with the dice; what happened; and the way on.
 * Exported so a test can render a stop without the frame.
 */
export function EventStopBody({
  state,
  cont,
  onLanded,
}: {
  state: GameState
  cont: Ask
  /** Called as dice thrown in the panel land. */
  onLanded?: (() => void) | undefined
}): JSX.Element {
  const step = stepShown(state, cont)
  const roll = campaignState(state).lastEvent
  const head = step === undefined ? { title: 'The event', sub: undefined } : headOf(step)
  // An event's dice were thrown over the map (`EventDice.tsx`), and lie here as they fell. The others
  // are thrown here.
  const thrown = stopThrow(state, cont)
  const cubes = useMemo<readonly Cube[]>(
    () =>
      step?.kind === 'subdue'
        ? step.rolls.map(battleCube)
        : eventCubes(step !== undefined && hasDice(step) && roll !== undefined ? diceOf(roll) : (thrown?.dice ?? [])),
    // What the two are made of changes with the step alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, roll],
  )
  const at = { entry: state.journal.length - 1, thrown: thrown?.where === 'panel' ? thrown.at.thrown : [] }
  const { rolling, landed, row } = useThrow(cubes, at, {
    scale: thrown?.where === 'panel' ? DICE_SCALE.thrown : DICE_SCALE.lying,
    sought: true,
    onLanded,
  })
  // What the dice came to shows under them as they land, which on a phone may be under the way on.
  // The dice stay in view with it: where there is no room for both, it is the end of it that is not.
  const detail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (landed) detail.current?.querySelector('.es-fell')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [landed])
  const go = cont.actions.filter((a): a is Action => a.type === 'campaign/event-continue')
  const others = cont.actions.filter((a) => a.type !== 'campaign/event-continue')

  return (
    <>
      <div className="es-lead">
        <div className="es-title">
          <span className="da-title">{head.title}</span>
          {head.sub !== undefined ? <span className="es-count">{head.sub}</span> : null}
        </div>
        <div className="da-prompt">
          {/* A bot's stop waits for whoever is reading it (`store.botTurn`). */}
          {store.botSeats().includes(cont.faction) && !store.allBots() ? (
            'Go on when you have read it'
          ) : (
            <>
              <span style={{ color: colorOf(cont.faction) }}>{playerName(cont.faction)}</span> sends the game on
            </>
          )}
        </div>
        {step?.kind === 'subdue' || step?.kind === 'act-blight' ? null : row}
        {/*
         * The engine never stops on the Crises without a roll. If it did, the way on is still
         * drawn. The Edicts' stops have no dice: the Council's Edicts are chosen, and the roll held
         * then is an earlier event's. So is the one held at Planet-Eater Loose's, which shows its
         * own, and at a Blight Crisis of Blight Fury's Anger, which rolled the number die alone.
         */}
        {step !== undefined && hasDice(step) && roll !== undefined ? (
          <Dice roll={roll} from={step.kind === 'roll' ? step.from : undefined} />
        ) : null}
        {/* A new act's setup rolls the event die for its symbol alone. */}
        {step?.kind === 'act-blight' && step.symbol !== undefined ? (
          <p className={`es-dice${waits(rolling)}`}>
            <span className="es-die">{step.symbol}</span>
          </p>
        ) : null}
      </div>
      <div className="es-detail" ref={detail}>
        {step?.kind === 'roll' && roll !== undefined ? <RollStep state={state} step={step} roll={roll} /> : null}
        {step?.kind === 'blight' ? <BlightStep step={step} /> : null}
        {step?.kind === 'court' || step?.kind === 'fate' ? <CourtStep state={state} step={step} /> : null}
        {step?.kind === 'subdue' ? <SubdueStep state={state} step={step} dice={row} rolling={rolling} /> : null}
        {step?.kind === 'edict' ? <EdictStep state={state} step={step} /> : null}
        {step?.kind === 'act-blight' ? <ActBlightStep state={state} step={step} dice={row} rolling={rolling} /> : null}
      </div>
      <div className={`es-foot${waits(rolling)}`}>
        {/* Empath's Vision's rerolls. Nothing else is offered beside going on. */}
        {others.map((a, i) => (
          <button key={`o${i}`} className="ghost" onClick={() => store.apply(a)}>
            {String(a['label'] ?? a.type)}
          </button>
        ))}
        {stopFollows(state, cont, REGISTRY) ? (
          <button
            className="ghost"
            onClick={() => void store.continueAll()}
            title="Go on through every stop left in this event. The log keeps each step."
          >
            Continue all
          </button>
        ) : null}
        {go.map((a, i) => (
          <button key={i} className="sb-done" onClick={() => store.apply(a)}>
            {String(a['label'] ?? 'Continue')}
          </button>
        ))}
      </div>
    </>
  )
}

/**
 * The band under the map that holds a stop. A grid item of the board column, like the trays.
 * `arriving` is for one that opens as the dice over the map make way for it.
 */
export function EventStop({
  state,
  cont,
  arriving = false,
  onLanded,
}: {
  state: GameState
  cont: Continue
  arriving?: boolean
  onLanded?: (() => void) | undefined
}): JSX.Element | null {
  if (cont.kind !== 'ask' || !owns('event', cont)) return null
  return (
    <section className={`event-band${arriving ? ' arriving' : ''}`} aria-label="The event">
      <div className="da-modal event-stop">
        <EventStopBody state={state} cont={cont} onLanded={onLanded} />
      </div>
    </section>
  )
}
