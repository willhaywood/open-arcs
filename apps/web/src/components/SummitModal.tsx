/**
 * The Summit (campaign rulebook p16-17), in one dialog from the call to the last pass.
 *
 * A Summit is a run of short questions to different players, all about the same table: who
 * stands where with the Empire, who holds whose Favors, and what is on offer. So the dialog
 * keeps that table at its head, a row to a player, and changes only what is under it:
 *
 *   - **The call** — call a Summit, or not.
 *   - **Call to Order** — the caller's own actions, and the way on to the Negotiations.
 *   - **Return Favors** — what the Favors held would force out of a rival, each at its price.
 *   - **Forgive**: a rival's Outrages, each for a Psionic given to them, by the kept Pacifist's
 *     Reconcile with the Outraged.
 *   - **The floor** — a rival to deal with, or a pass. The Magnate may also export there, and
 *     choose the three resources to discard. With the kept Peacekeeper's Peace Accords in play,
 *     any player may Broker Peace there. Or say that they are done, and pass for the rest of it.
 *   - **Before the floor** reaches a player in a joined game, whether they are done or wait for it.
 *     They have that until they answer, and then watch what the others do.
 *   - **Broker Peace**: a cluster and the players who control its systems, each to ask or to return
 *     a Favor to; and for one asked, the same table and their answer.
 *   - **The deal** — a sheet with a side for each player: what is in it so far, each action with
 *     a cross to take it back out, and what could be added. The rival answers the same sheet,
 *     with Accept and Refuse under it. Others may be brought in, each with a side of their own.
 *     A side then says who each thing goes to, and has what could be added under a heading for
 *     each of the others. Every rival in the deal answers it, and all are told who has.
 *   - **A consent.** A deal with a Guild card in it needs the Advocate's, and one with a resource
 *     in it that of the player who has its Monopoly, where they are no party to it. The sheet says
 *     so while the deal is drawn up, and each answers the same sheet once its rivals have. For one
 *     forced in the Call to Order, they are shown the card.
 *
 * The engine words every option in full ("yellow cedes a ship in 1-Arrow to blue"). On the sheet
 * the side says who gives, so an option there is only what is given (`summit.ts`).
 *
 * A player with a fleet on the map can cede in thirty ways, so what could be added or forced is
 * not one list. It is under the Negotiation actions in play, a heading opening onto its options.
 *
 * The partition is total, as `AskModal`'s is: anything the engine adds to a Summit ask that no
 * view draws is a labelled button, not a dead game. Draggable, to see the map a deal is about.
 */

import {
  MONOPOLIES,
  TO_BROKER,
  campaignState,
  consentOf,
  consentsOf,
  controlledIn,
  favorsOf,
  partiesTo,
  standing,
} from '@arcs/campaign'
import type { Deal, SummitItem } from '@arcs/campaign'
import { courtCard, parseFigureId } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'
import { Fragment } from 'react'

import { useModalDrag } from '../modal-drag.js'
import { playerName } from '../names.js'
import { store } from '../store.js'
import { asset } from '../assets.js'
import { fateCardArt } from '../campaign-art.js'
import { courtArt } from '../court-slot.js'
import { NEGOTIATION_ACTIONS, giftArt, giftPhrase } from '../summit.js'
import { ESCAPES, owns } from '../surfaces.js'
import { colorOf, textOn } from '../theme.js'
import { FaceArt, faceOf } from './LeaderCardReader.js'

/** The Call to Order's own actions. Opening the Negotiations ends it, and is drawn apart. */
const ORDER_TYPES = [
  'campaign/summit-return',
  'campaign/summit-petition',
  'campaign/summit-leave',
  'campaign/summit-revive',
  'campaign/summit-pardon',
]

function Who({ faction }: { faction: string }): JSX.Element {
  return (
    <span className="am-who" style={{ background: colorOf(faction), color: textOn(faction) }}>
      {playerName(faction)}
    </span>
  )
}

/** "Red, Blue and White". */
function Names({ factions }: { factions: readonly FactionId[] }): JSX.Element {
  return (
    <>
      {factions.map((f, i) => (
        <Fragment key={f}>
          {i === 0 ? '' : i === factions.length - 1 ? ' and ' : ', '}
          <Who faction={f} />
        </Fragment>
      ))}
    </>
  )
}

/** What one Negotiation action gives: the piece or token, and a few words. */
function Gift({ state, item }: { state: GameState; item: SummitItem }): JSX.Element {
  const art = giftArt(state, item)
  return (
    <span className="sm-gift">
      {art !== null ? (
        <img
          src={art}
          alt=""
          onError={(e) => {
            ;(e.target as HTMLImageElement).style.display = 'none'
          }}
        />
      ) : null}
      {giftPhrase(state, item)}
    </span>
  )
}

/** Whose Favors a player holds, and how many of each. */
function favorsHeld(state: GameState, holder: FactionId): [string, number][] {
  const held = new Map<string, number>()
  for (const id of favorsOf(state, holder)) {
    const of = parseFigureId(id).color
    held.set(of, (held.get(of) ?? 0) + 1)
  }
  return [...held.entries()]
}

/**
 * The table, a row to a player: the fate they play, their standing with the Empire and the
 * Favors they hold.
 */
function Table({ state }: { state: GameState }): JSX.Element {
  const done = campaignState(state).summit?.done ?? []
  return (
    <div className="sm-table">
      {state.factions.map((f) => {
        const face = faceOf(state, f)
        const held = favorsHeld(state, f)
        return (
          <div key={f} className="sm-seat">
            {face !== undefined ? (
              <FaceArt face={face} className="sm-face" style={{ boxShadow: `0 0 0 1px ${colorOf(f)}` }} />
            ) : null}
            <div className="sm-seat-body">
              <div className="sm-seat-who">
                <Who faction={f} />
                {face !== undefined ? <span className="sm-fate">{face.name}</span> : null}
                <span className="sm-standing">{standing(state, f)}</span>
                {done.includes(f) ? <span className="sm-out">Done</span> : null}
              </div>
              <div className="sm-favors" title="Rivals' agents this player holds, to spend or hand on at a Summit">
                {held.length === 0 ? (
                  'No Favors held'
                ) : (
                  <>
                    Favors held:
                    {held.map(([of, n]) => (
                      <span key={of} className="sm-favor">
                        {n} × <Who faction={of} />
                      </span>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** A Rival's Outrage forgiven without their consent, for a Psionic given to them. */
const PARDON = 'campaign/summit-forgive'

/** What a Call to Order action costs its player, or undefined for one that is agreed in a deal. */
function priceOf(action: Action): string | undefined {
  if (action.type === PARDON) return '1 Psionic'
  if (action['cost'] === undefined) return undefined
  const cost = Number(action['cost'])
  return `${cost} Favor${cost === 1 ? '' : 's'}`
}

/**
 * One Negotiation action on offer: what it gives, and its price where no consent of the rival's is
 * asked. One that needs another player's consent too says how it would be had, by asking or for a
 * Favor.
 */
function Offer({ state, action, name }: { state: GameState; action: Action; name?: string }): JSX.Element {
  const price = priceOf(action)
  const consent = action['consent'] === undefined ? undefined : String(action['consent'])
  return (
    <button
      type="button"
      className={name === undefined ? 'sm-add' : 'sm-add sm-cat-row'}
      title={String(action['label'] ?? '')}
      onClick={() => store.apply(action)}
    >
      {name === undefined ? <Gift state={state} item={action['item'] as SummitItem} /> : name}
      {price !== undefined ? (
        <span className="sm-cost">
          {price}
          {consent === undefined ? null : action['paid'] === true ? (
            <>
              {' '}
              and 1 {action.type === PARDON ? 'Favor ' : ''}of <Who faction={consent} />
            </>
          ) : (
            <>
              {' '}
              if <Who faction={consent} /> consents
            </>
          )}
        </span>
      ) : null}
    </button>
  )
}

/**
 * Negotiation actions on offer, under the headings the rulebook gives them. A heading opens onto
 * its options, and opening one closes the last (`name` makes the browser do that), so the list
 * on screen is the one being read. Promise Favor and Invite to Empire can be taken only one way
 * and are buttons themselves.
 *
 * Every option is in the page whether its heading is open or not, which is what lets a test
 * count them.
 */
function Offers({ state, actions, group }: { state: GameState; actions: readonly Action[]; group: string }): JSX.Element {
  const kindOf = (a: Action): SummitItem['kind'] => (a['item'] as SummitItem).kind
  const headed = NEGOTIATION_ACTIONS.flatMap((heading) => heading.kinds)
  // A kind of action with no heading yet is still drawn, as itself.
  const loose = actions.filter((a) => !headed.includes(kindOf(a)))
  return (
    <div className="sm-cats">
      {NEGOTIATION_ACTIONS.map((heading) => {
        const under = actions.filter((a) => heading.kinds.includes(kindOf(a)))
        if (under.length === 0) return null
        if (heading.lone) {
          return under.map((a, i) => <Offer key={`${heading.name}-${i}`} state={state} action={a} name={heading.name} />)
        }
        return (
          <details key={heading.name} className="sm-cat" name={group}>
            <summary className="sm-cat-row">
              {heading.name}
              <span className="sm-cat-count">{under.length}</span>
            </summary>
            <div className="sm-cat-options">
              {under.map((a, i) => (
                <Offer key={i} state={state} action={a} />
              ))}
            </div>
          </details>
        )
      })}
      {loose.map((a, i) => (
        <Offer key={`loose-${i}`} state={state} action={a} />
      ))}
    </div>
  )
}

/**
 * The deal, a side for each of its players. `adds` are the actions that would add to it, `takes`
 * the ones that would take an action back out, by its place in the deal, and `leaves` the ones that
 * would leave a player out of it: all empty for a rival answering it, and for anyone watching.
 *
 * With two players a side's gifts all go to the other. With more each says who it goes to, and what
 * could be added is under a heading for each of them.
 */
function Sheet({
  state,
  deal,
  adds,
  takes,
  leaves,
}: {
  state: GameState
  deal: Deal
  adds: readonly Action[]
  takes: ReadonlyMap<number, Action>
  leaves: readonly Action[]
}): JSX.Element {
  const players = [deal.by, ...deal.with]
  const grouped = players.length > 2
  return (
    <div className={players.length === 3 ? 'sm-sheet sm-sheet-three' : 'sm-sheet'}>
      {players.map((from) => {
        const others = players.filter((f) => f !== from)
        const given = deal.items.map((item, i) => ({ item, i })).filter(({ item }) => item.from === from)
        const offers = adds.filter((a) => (a['item'] as SummitItem).from === from)
        const leave = leaves.find((a) => a['rival'] === from)
        return (
          <div key={from} className="sm-side">
            <div className="sm-side-head">
              <Who faction={from} /> gives{grouped ? null : <> <Who faction={others[0]!} /></>}
              {leave !== undefined ? (
                <button
                  type="button"
                  className="sm-take"
                  title={String(leave['label'] ?? 'Leave out')}
                  aria-label={String(leave['label'] ?? 'Leave out')}
                  onClick={() => store.apply(leave)}
                >
                  ×
                </button>
              ) : null}
            </div>
            {given.length === 0 ? (
              <div className="sm-none">Nothing</div>
            ) : (
              <ul className="sm-given">
                {given.map(({ item, i }) => {
                  const take = takes.get(i)
                  return (
                    <li key={i}>
                      <Gift state={state} item={item} />
                      {grouped ? (
                        <span className="sm-to">
                          {item.kind === 'peace' ? 'with' : 'to'} <Who faction={item.to} />
                        </span>
                      ) : null}
                      {take !== undefined ? (
                        <button
                          type="button"
                          className="sm-take"
                          title={String(take['label'] ?? 'Take back')}
                          aria-label={String(take['label'] ?? 'Take back')}
                          onClick={() => store.apply(take)}
                        >
                          ×
                        </button>
                      ) : takes.size > 0 ? (
                        // While the deal is being drawn up, an action with no way out is one a
                        // later action depends on. Its cross is there, and says why it is dead.
                        <span className="sm-take sm-take-held" title="A later action in the deal depends on this one. Take that one back first.">
                          ×
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
            {offers.length > 0 ? (
              <div className="sm-adds">
                <span className="sm-adds-label">Add</span>
                {grouped ? (
                  <div className="sm-cats">
                    {others.map((to) => {
                      const toThem = offers.filter((a) => (a['item'] as SummitItem).to === to)
                      return toThem.length === 0 ? null : (
                        <details key={to} className="sm-cat" name={`sm-add-${from}`}>
                          <summary className="sm-cat-row">
                            To <Who faction={to} />
                            <span className="sm-cat-count">{toThem.length}</span>
                          </summary>
                          <div className="sm-cat-inner">
                            <Offers state={state} actions={toThem} group={`sm-add-${from}-${to}`} />
                          </div>
                        </details>
                      )
                    })}
                  </div>
                ) : (
                  <Offers state={state} actions={offers} group={`sm-add-${from}`} />
                )}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/**
 * What gives `consenter` a say in the deal: the Advocate over a Guild card, a Monopoly over its
 * resource.
 */
function sayOver(state: GameState, deal: Deal, consenter: FactionId): string {
  const over = deal.items.filter((item) => consentOf(state, item) === consenter)
  const resources = [...new Set(over.flatMap((item) => (item.kind === 'resource' ? [item.resource] : [])))]
  return [
    ...(over.some((item) => item.kind === 'guild') ? ['the Advocate, for the Guild card'] : []),
    ...resources.map((r) => `who has the ${r} Monopoly, for the ${r}`),
  ].join(', and ')
}

/** For a deal offered to more than one rival, who has accepted it and who has still to answer. */
function Answers({ state, deal }: { state: GameState; deal: Deal }): JSX.Element | null {
  const parties = partiesTo(state, deal)
  const { waiting } = deal
  if (waiting === undefined || parties.length < 2) return null
  const accepted = parties.filter((f) => !waiting.includes(f))
  const left = parties.filter((f) => waiting.includes(f))
  if (left.length === 0) return null
  return (
    <p className="sm-note sm-answers">
      {accepted.length > 0 ? (
        <>
          <Names factions={accepted} /> {accepted.length === 1 ? 'has' : 'have'} accepted.{' '}
        </>
      ) : null}
      It is carried out only if <Names factions={left} /> {left.length === 1 ? 'accepts' : left.length === 2 ? 'both accept' : 'all accept'}
      {accepted.length > 0 ? ' too' : ''}.
    </p>
  )
}

/** Whose consent the deal needs beside its players', and where that stands. Null for nobody's. */
function Consents({ state, deal }: { state: GameState; deal: Deal }): JSX.Element | null {
  const parties = partiesTo(state, deal)
  const needed = (deal.waiting ?? consentsOf(state, deal)).filter((f) => !parties.includes(f))
  if (needed.length === 0) return null
  const answered = deal.waiting !== undefined && needed.length === deal.waiting.length
  return (
    <div className="sm-note sm-consent">
      {answered ? (
        <>
          <Names factions={parties} /> {parties.length === 1 ? 'has' : 'have'} accepted. The deal waits for the consent of:
        </>
      ) : (
        <>
          If <Names factions={parties} /> {parties.length === 1 ? 'accepts' : 'accept'}, the deal needs the consent of:
        </>
      )}
      <ul>
        {needed.map((f) => (
          <li key={f}>
            <Who faction={f} />, {sayOver(state, deal, f)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What the caller would do without a rival's consent, for the player whose consent it needs. */
function Forced({ state, action }: { state: GameState; action: Action }): JSX.Element | null {
  const item = action['item'] as SummitItem
  if (item.kind === 'forgive') {
    const psionic = MONOPOLIES.find((m) => m.resource === 'Psionic')!
    return (
      <div className="sm-forced">
        <img src={fateCardArt(psionic.id)!} alt={psionic.name} />
        <p className="sm-note">
          <Who faction={item.to} /> would give <Who faction={item.from} /> 1 Psionic, to Forgive their {item.resource} Outrage and
          take the agent on it. It needs your consent, as you have the {psionic.name}. Nothing is given if you refuse.
        </p>
      </div>
    )
  }
  if (item.kind !== 'guild' && item.kind !== 'resource') return null
  const cost = Number(action['cost'])
  const monopoly = item.kind === 'resource' ? MONOPOLIES.find((m) => m.resource === item.resource) : undefined
  return (
    <div className="sm-forced">
      {item.kind === 'guild' ? (
        <img src={courtArt(item.card, state)} alt={courtCard(item.card).name} />
      ) : (
        <img src={fateCardArt(monopoly!.id)!} alt={monopoly!.name} />
      )}
      <p className="sm-note">
        <Who faction={item.to} /> would return {cost} Favor{cost === 1 ? '' : 's'} to <Who faction={item.from} />, who would
        have to give up {item.kind === 'guild' ? 'this card' : `1 ${item.resource}`}. It needs your consent, as{' '}
        {item.kind === 'guild' ? 'the Advocate' : `you have the ${monopoly!.name}`}. Nothing is paid if you refuse.
      </p>
    </div>
  )
}

/**
 * Broker Peace: the cluster's War token, and whoever controls a system of it, with how many and
 * whether they have agreed. The broker has a button to ask each of the others and one to return
 * them a Favor. `actions` are the broker's answers, or those of a Rival asked, which are not drawn
 * here.
 */
export function Broker({ state, actions }: { state: GameState; actions: readonly Action[] }): JSX.Element {
  const first = actions[0]!
  const answering = first.type === 'campaign/summit-broker-answer'
  const broker = first[answering ? 'broker' : 'faction'] as FactionId
  const cluster = Number(first['cluster'])
  const names = (key: string): readonly string[] => (first[key] as readonly string[] | undefined) ?? []
  // An offer to return a Favor carries who it would add, so those paid for are read off its others.
  const bought = names('bought').filter((f) => first.type !== 'campaign/summit-broker' || f !== first['rival'])
  const said = (f: FactionId): string => {
    if (f === broker) return answering ? 'Asks for your consent' : 'You'
    if (names('agreed').includes(f)) return 'Consents'
    if (bought.includes(f)) return answering ? 'Consents, for a Favor' : 'Consents, for 1 Favor returned'
    if (names('refused').includes(f)) return 'Refused'
    return answering && f === first['faction'] ? 'You' : ''
  }
  const there = state.factions.filter((f) => f === broker || controlledIn(state, [f], cluster) > 0)
  return (
    <div className="sm-broker">
      <img src={asset('game-assets/figure/ceasefire-war.webp')} alt={`Cluster ${cluster}, at War`} />
      <div className="sm-options">
        {there.map((f) => {
          const n = controlledIn(state, [f], cluster)
          return (
            <div key={f} className="sm-broker-row">
              <Who faction={f} />
              <span>
                {n} system{n === 1 ? '' : 's'}
              </span>
              <span className="sm-broker-said">{said(f)}</span>
              {actions
                .filter((a) => !answering && a['rival'] === f)
                .map((a) => (
                  <button key={a.type} type="button" className="sm-add" title={String(a['label'] ?? '')} onClick={() => store.apply(a)}>
                    {a.type === 'campaign/summit-broker-ask' ? 'Ask' : 'Return 1 Favor'}
                  </button>
                ))}
            </div>
          )
        })}
        <p className="sm-note">
          Cluster {cluster} turns to Peace with the consent of players who control {TO_BROKER} of its systems between them. A
          Favor is returned only once it does.
        </p>
      </div>
    </div>
  )
}

type Ask = Extract<Continue, { kind: 'ask' }>

/**
 * Everything under the dialog's head: the table, the view for this ask, and its footer. Apart
 * from the dialog so it can be drawn without a document, which is how the tests read it.
 */
export function SummitBody({ state, cont }: { state: GameState; cont: Ask }): JSX.Element {
  const summit = campaignState(state).summit
  const one = (type: string): Action | undefined => cont.actions.find((a) => a.type === type)
  const all = (type: string): Action[] => cont.actions.filter((a) => a.type === type)

  const call = one('campaign/summit-call')
  const orders = cont.actions.filter((a) => ORDER_TYPES.includes(a.type))
  const negotiate = one('campaign/summit-negotiate')
  // Return Favors, for a gift or for the rival to Forgive the caller; and the caller's own Forgive.
  const forces = all('campaign/summit-force')
  const isPardon = (a: Action): boolean => (a['item'] as SummitItem).kind === 'forgive'
  const [spares, gifts] = [forces.filter(isPardon), forces.filter((a) => !isPardon(a))]
  const pardons = all(PARDON)
  const deals = all('campaign/summit-deal')
  const pass = one('campaign/summit-pass')
  // Nothing more to offer, and before the floor comes, waiting for it instead.
  const done = one('campaign/summit-done')
  const stay = one('campaign/summit-stay')
  // The Magnate's export: the way in at the floor, or the next resource to discard.
  const exports = all('campaign/summit-export')
  const exportIn = exports.find((a) => (a['picked'] as readonly string[]).length === 0)
  const exportPicks = exports.filter((a) => a !== exportIn)
  // Broker Peace: each cluster at the floor, then whose consent to have, and the answer of one
  // asked.
  const brokers = all('campaign/summit-broker')
  const brokerIn = brokers.filter((a) => a['rival'] === undefined)
  const brokering = [...all('campaign/summit-broker-ask'), ...brokers.filter((a) => a['rival'] !== undefined)]
  const brokerDrop = one('campaign/summit-broker-drop')
  const answers = all('campaign/summit-broker-answer')
  const agree = answers.find((a) => a['consents'] === true)
  const disagree = answers.find((a) => a['consents'] !== true)
  const adds = all('campaign/summit-add')
  const brings = all('campaign/summit-bring')
  const leaves = all('campaign/summit-leave-out')
  const drop = one('campaign/summit-drop')
  const propose = one('campaign/summit-propose')
  const accept = one('campaign/summit-accept')
  const refuse = cont.actions.find((a) => a.type === 'campaign/summit-refuse' && a['rejoin'] !== true)
  const rejoin = cont.actions.find((a) => a.type === 'campaign/summit-refuse' && a['rejoin'] === true)
  // A consent the deal needs, and one a forced action does.
  const consent = one('campaign/summit-consent')
  const withhold = one('campaign/summit-withhold')
  const allow = one('campaign/summit-allow')
  const forbid = one('campaign/summit-forbid')
  const escapes = cont.actions.filter((a) => ESCAPES.includes(a.type))
  const deal = summit?.deal
  // The crosses on the sheet, by the place in the deal of the action each takes back.
  const takes = new Map<number, Action>()
  for (const a of all('campaign/summit-unadd')) {
    const index = Number(a['index'])
    if (deal?.items[index] !== undefined && !takes.has(index)) takes.set(index, a)
  }

  const drawn = new Set<Action | undefined>([
    call,
    ...orders,
    negotiate,
    ...forces,
    ...pardons,
    ...deals,
    ...exports,
    ...brokers,
    ...brokering,
    brokerDrop,
    ...answers,
    pass,
    done,
    stay,
    ...adds,
    ...brings,
    ...leaves,
    ...takes.values(),
    drop,
    propose,
    accept,
    refuse,
    rejoin,
    consent,
    withhold,
    allow,
    forbid,
    ...escapes,
  ])
  // The total partition's remainder: whatever else the engine offered, drawn rather than lost.
  const others = cont.actions.filter((a) => !drawn.has(a))

  // The commit of whichever view this is. At most one is ever offered.
  const commit = call ?? negotiate ?? propose ?? accept ?? consent ?? allow ?? agree ?? stay
  const seats = state.factions.length
  // The players the floor came from, `quiet` of them, and everyone who is done wherever they sit.
  const since = (f: FactionId): number => (state.factions.indexOf(cont.faction) - state.factions.indexOf(f) + seats) % seats
  const passed = state.factions.filter(
    (f) => f !== cont.faction && (summit?.done?.includes(f) || since(f) <= (summit?.quiet ?? 0)),
  ).length

  return (
    <>
      <Table state={state} />

      {call !== undefined ? (
        <p className="sm-note">
          A Summit opens with your Call to Order. Then the floor goes round the table: each
          player in turn offers the others a deal or passes, until everyone has passed in a row.
        </p>
      ) : null}

      {orders.length > 0 ? (
        <div className="sm-options">
          {orders.map((a, i) => (
            <button key={i} type="button" className="sm-option" onClick={() => store.apply(a)}>
              {String(a['label'] ?? a.type)}
            </button>
          ))}
        </div>
      ) : null}

      {gifts.length > 0 ? (
        <div className="sm-options">
          <div className="sm-side-head">
            <Who faction={(gifts[0]!['item'] as SummitItem).from} /> gives <Who faction={cont.faction} />
          </div>
          <Offers state={state} actions={gifts} group="sm-force" />
        </div>
      ) : null}

      {[spares, pardons].map((actions, i) => {
        const item = actions[0]?.['item'] as SummitItem | undefined
        return item === undefined ? null : (
          <div key={i} className="sm-options">
            <div className="sm-side-head">
              <Who faction={item.to} /> forgives <Who faction={item.from} />
            </div>
            <div className="sm-cat-options">
              {actions.map((a, n) => (
                <Offer key={n} state={state} action={a} />
              ))}
            </div>
          </div>
        )
      })}

      {pass !== undefined && summit !== undefined ? (
        <p className="sm-note">
          The Summit ends when all {seats} players pass in a row.
          {passed > 0 ? ` ${passed} of ${seats} have passed.` : ''}
        </p>
      ) : null}
      {stay !== undefined ? (
        <p className="sm-note">Done passes for the rest of this Summit. You can still be offered deals.</p>
      ) : null}
      {deals.length > 0 ? (
        <div className="sm-options">
          {deals.map((a, i) => (
            <button key={i} type="button" className="sm-option" onClick={() => store.apply(a)}>
              Offer <Who faction={String(a['with'])} /> a deal
            </button>
          ))}
        </div>
      ) : null}

      {brokerIn.length > 0 ? (
        <div className="sm-options">
          {brokerIn.map((a) => (
            <button key={String(a['cluster'])} type="button" className="sm-option" onClick={() => store.apply(a)}>
              <img className="sm-option-token" src={asset('game-assets/figure/ceasefire-peace.webp')} alt="" />
              {String(a['label'] ?? 'Broker Peace')}
            </button>
          ))}
        </div>
      ) : null}

      {brokering.length > 0 || answers.length > 0 ? <Broker state={state} actions={brokering.length > 0 ? brokering : answers} /> : null}

      {exportIn !== undefined ? (
        <div className="sm-options">
          <button type="button" className="sm-option" onClick={() => store.apply(exportIn)}>
            {String(exportIn['label'] ?? 'Export')}
          </button>
        </div>
      ) : null}

      {exportPicks.length > 0 ? (
        <div className="sm-options">
          <p className="sm-note">
            Export to the Galactic Core: the three resources you choose are discarded together, and your objective
            advances 2. Nothing is discarded until the third is chosen.
          </p>
          {(exportPicks[0]!['picked'] as readonly string[]).length > 1 ? (
            <div className="sm-side-head">
              Chosen:{' '}
              {(exportPicks[0]!['picked'] as readonly string[]).slice(0, -1).map((r, i) => (
                <img key={i} className="sm-export-chosen" src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt={r} />
              ))}
            </div>
          ) : null}
          <div className="sm-cat-options">
            {exportPicks.map((a, i) => {
              const picked = a['picked'] as readonly string[]
              const r = picked[picked.length - 1]!
              return (
                <button key={i} type="button" className="sm-add" title={String(a['label'] ?? '')} onClick={() => store.apply(a)}>
                  <span className="sm-gift">
                    <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt="" />
                    {r}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {deal !== undefined && [drop, accept, refuse, consent, withhold].some((a) => a !== undefined) ? (
        <>
          <Sheet state={state} deal={deal} adds={adds} takes={takes} leaves={leaves} />
          {brings.length > 0 ? (
            <div className="sm-bring">
              Bring into the deal:
              {brings.map((a) => (
                <button
                  key={String(a['rival'])}
                  type="button"
                  className="sm-add"
                  title={String(a['label'] ?? '')}
                  onClick={() => store.apply(a)}
                >
                  + <Who faction={String(a['rival'])} />
                </button>
              ))}
            </div>
          ) : null}
          <Answers state={state} deal={deal} />
          <Consents state={state} deal={deal} />
        </>
      ) : null}

      {allow !== undefined ? <Forced state={state} action={allow} /> : null}

      {others.length > 0 ? (
        <div className="am-others">
          {others.map((a, i) => (
            <button key={i} type="button" className="strip-btn" onClick={() => store.apply(a)}>
              {String(a['label'] ?? a.type)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="da-actions">
        {escapes.map((a, i) => (
          <button key={i} className="da-ghost" onClick={() => store.apply(a)}>
            {String(a['label'] ?? 'Cancel')}
          </button>
        ))}
        {[drop, refuse, rejoin, withhold, forbid, brokerDrop, disagree, pass, done].map((a) =>
          a === undefined ? null : (
            <button
              key={`${a.type}${a === rejoin ? '-rejoin' : ''}`}
              className="da-ghost"
              title={a === done ? 'Pass for the rest of this Summit. You can still be offered deals' : undefined}
              onClick={() => store.apply(a)}
            >
              {String(a['label'] ?? a.type)}
            </button>
          ),
        )}
        <span className="da-spacer" />
        {commit !== undefined ? (
          <button className="sb-done" onClick={() => store.apply(commit)}>
            {String(commit['label'] ?? commit.type)}
          </button>
        ) : null}
      </div>
    </>
  )
}

export function SummitModal({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  const drag = useModalDrag()
  if (cont.kind !== 'ask' || !owns('summit', cont)) return null
  const summit = campaignState(state).summit
  const grouped = (summit?.deal?.with.length ?? 0) > 1

  return (
    <div className={`da-backdrop${drag.dragged ? ' aside' : ''}`}>
      <div ref={drag.ref} className={`da-modal summit-modal${grouped ? ' sm-group' : ''}`} style={drag.style}>
        <div className="da-head" {...drag.handle}>
          <span className="da-title">The Summit</span>
          {summit !== undefined ? (
            <span className="sm-stage">
              Called by <Who faction={summit.caller} />
              {summit.stage === 'call to order' ? ' · Call to Order' : ' · Negotiations'}
            </span>
          ) : null}
        </div>
        <div className="da-prompt">
          <span style={{ color: colorOf(cont.faction) }}>{playerName(cont.faction)}</span>
          {cont.prompt !== undefined ? ` — ${cont.prompt}` : null}
        </div>
        <SummitBody state={state} cont={cont} />
      </div>
    </div>
  )
}
