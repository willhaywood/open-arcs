/**
 * A fate, read: every act it is played in, one at a time.
 *
 * A fate is several cards and one number. The cards are printed rules, so they are shown as the
 * cards, one at a time at a size that can be read, chosen from the lists beside them. The number is
 * the objective marker: the space of the Power track it stands on, which is all that says how
 * far a player is from completing their objective.
 *
 * The acts are a path over the card: an "A" fate has three, a "B" fate two, and a "C" fate, drawn for
 * Act III, has no path. Each step has the act's objective and its marker, and reads that act's cards:
 * the ones from its setup, the ones that come in play, what its Resolution card brings with the
 * objective completed and with it failed, and what is still in play from the acts before. Every act
 * of any fate is open to every player: they are printed rules, and hide nothing a player has.
 *
 * Opened from a player's board, from the Empire sheet and from the start screen. On the start
 * screen there is no game yet, so there is no `sheet`: the reader shows the cards and no progress.
 * Also opened from the choice of a fate for the next act and from the end of an act, on that act. A
 * fate kept into Act III has two grand ambitions there in place of a marker: each with whether it is
 * fulfilled as the table stands, and what the chapter pays. A fate not built for the act is read by
 * its Fate card and its objective card for that act alone.
 */

import {
  ACT_NAME,
  BREAKING_WORLDS,
  CALL_FOR_ARMISTICE,
  CLOSED_AND_OPEN_ECONOMY,
  CLUES_TO_THE_PORTAL,
  DOCTRINAL_FAITH,
  ECONOMY,
  FATE,
  FATE_ACTS,
  GRAND_POWER,
  MARTIAL_LAW,
  MEMBER_TITLES,
  UNCOVERING_CLUES,
  actDrawnFor,
  fateInfo,
  isBuilt,
} from '@arcs/campaign'
import type { Act, FateActInfo, FateId } from '@arcs/campaign'
import { SPREADING_THE_FAITH, courtCard, parseCardId } from '@arcs/engine'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { asset } from '../assets.js'
import { doctrineArt, faithfulArt, fateArt, fateCardArt } from '../campaign-art.js'
import {
  FINAL_OBJECTIVE_WINS,
  GRAND_AMBITIONS_PAY,
  comes,
  earlierActs,
  grandForMarker,
  grandMet,
  grandPays,
  progressOf,
  stackLine,
  startsFrom,
} from '../fates.js'
import type { Comes, FateSheet } from '../fates.js'
import { named, playerName } from '../names.js'
import { colorOf } from '../theme.js'
import { GrandMark } from './ChapterInterlude.js'

interface Face {
  readonly key: string
  readonly label: string
  readonly art: string
  /** What the card is, where it is now or when it comes, in full: said of the card that is open. */
  readonly note: string | undefined
  /**
   * The list it is in: the act's own cards, over the others; when the act brings it; or `before`, for
   * what is still in play from an earlier act.
   */
  readonly group: 'own' | Comes | 'before'
  /** The note in a word or two, beside its name in the list. Absent where the list says it all. */
  readonly tag?: string | undefined
  /** Whether the tag is off the table, as who holds the card, and not only what kind it is. */
  readonly live?: boolean
}

/** The abilities of an act that are scrapped before the next. */
const SPENT_ABILITIES: readonly string[] = [SPREADING_THE_FAITH, UNCOVERING_CLUES, CLUES_TO_THE_PORTAL]

/** The act a fate is read for, asked for `act`: none before the one it is drawn for. */
function actReadFor(fate: FateId, act: Act): Act {
  const drawn = actDrawnFor(fate)
  return act < drawn ? drawn : act
}

/**
 * Whether a fate is read in full for `act`: its objective by name, and the cards its setup gives. It
 * must be built for that act.
 */
export function readInFull(fate: FateId, act: Act = 1): boolean {
  return isBuilt(fate, actReadFor(fate, act))
}

/** The acts a fate is played in. */
function actsOf(fate: FateId): Act[] {
  return ([1, 2, 3] as const).filter((act) => act >= actDrawnFor(fate))
}

/**
 * Everything of a fate there is to read in an act, the objective first: it is what a player comes
 * back to. For a fate not read in full, the two sides of its objective card for the act and its Fate
 * card.
 */
export function fateFaces(fate: FateId, sheet?: FateSheet | undefined, act: Act = sheet?.act ?? 1): Face[] {
  const art = fateArt(fate, act)
  const own: Face[] = [
    { key: 'objective', label: 'Objective', art: art.objective, note: undefined, group: 'own' },
    { key: 'setup', label: 'Setup', art: art.setup, note: undefined, group: 'own' },
    ...(art.resolution === undefined
      ? []
      : [{ key: 'resolution', label: 'Resolution', art: art.resolution, note: undefined, group: 'own' } as const]),
    { key: 'fate', label: 'Fate card', art: art.card, note: undefined, group: 'own' },
  ]
  if (!readInFull(fate, act)) return own
  const faces = [...own, ...cardFaces(fate, fateInfo(fate, act), sheet)]
  if (actReadFor(fate, act) === actDrawnFor(fate)) return faces
  // A kept fate completed the objective of each act before: what those acts gave it, less the cards
  // sent into the Court, and with its edicts in the rules booklet for good. An ability of its own
  // that Act II makes a law gives way to the law: the Partisan's Partisan Seizing. And the
  // Believer's Spreading the Faith is scrapped as Act I ends, the Pathfinder's two search cards as
  // the Portal is found or Act II ends, and the Founder's Call for Armistice at the setup of
  // Act III. A law or an edict that comes only with an objective failed never came.
  const earlier = earlierActs(fate, actReadFor(fate, act))
  const laws = [fateInfo(fate, act), ...earlier].flatMap((info) => info.laws ?? [])
  const kept = earlier.map(({ toCourt: _sent, laws: before, edicts, abilities, ...rest }) => ({
    ...rest,
    laws: (before ?? []).filter((l) => l.failed !== true),
    abilities: (abilities ?? []).filter((a) => !SPENT_ABILITIES.includes(a.id) && !laws.some((l) => l.name === a.name)),
    edicts: (edicts ?? []).filter((e) => e.failed !== true && e.id !== CALL_FOR_ARMISTICE).map(({ id, name }) => ({ id, name })),
  }))
  return [
    ...faces,
    ...kept.flatMap((info) => cardFaces(fate, info, sheet)).map((face) => ({ ...face, group: 'before' as const })),
  ]
}

/** The cards a fate has in one act, past its Fate card and its objective card. */
function cardFaces(fate: FateId, info: FateActInfo, sheet: FateSheet | undefined): Face[] {
  return [
    // A fate's cards are numbered within its set and drawn from its folder, in a game or before one.
    ...info.cards.map((id) => {
      const where = sheet?.cards.find((c) => c.id === id)?.where
      return {
        key: id,
        label: courtCard(id).name,
        art: fateCardArt(id)!,
        note: where,
        group: 'setup' as const,
        tag: where ?? (courtCard(id).kind === 'lore' ? 'lore' : 'Guild card'),
        live: where !== undefined,
      }
    }),
    // Its own abilities, which the fate holds and nothing takes.
    ...(info.abilities ?? []).map((ability) => {
      // The pieces on Breaking Worlds, which are out of play.
      const on = ability.id === BREAKING_WORLDS ? (sheet?.broken ?? []) : []
      return {
        key: ability.id,
        label: ability.name,
        art: fateCardArt(ability.id)!,
        note: [
          ability.held === undefined ? `the ${FATE[fate].name}'s own ability` : `held by ${ability.held}`,
          ...(on.length === 0 ? [] : [`On it: ${on.join(', ')}`]),
        ].join('. '),
        group: 'setup' as const,
        tag: on.length > 0 ? `${on.length} on it` : ability.held === undefined ? 'ability' : `for ${ability.held}`,
        live: on.length > 0,
      }
    }),
    // The laws it brings into force, at its setup or from its Resolution. They bind every player,
    // but for Martial Law, which binds the Regents it names.
    ...(info.laws ?? []).map((law) => ({
      key: law.id,
      label: law.name,
      art: fateCardArt(law.id)!,
      note: `a law in force for ${law.id === MARTIAL_LAW ? 'the Regents it binds' : 'every player'}${law.when === undefined ? '' : ` ${law.when}`}`,
      group: comes(law.when),
      tag: 'law',
    })),
    // The kept Believer's Doctrine card, which that law reads: the side that is up. Before Act II's
    // setup it has none, and either may come.
    ...(info.laws?.some((law) => law.id === DOCTRINAL_FAITH) !== true
      ? []
      : [
          {
            key: 'doctrine',
            label: 'Doctrine',
            art: doctrineArt(sheet?.doctrine ?? 'Zeal'),
            note:
              sheet?.doctrine === undefined
                ? 'Zeal if the Believer has the initiative at the setup, and Wisdom if not'
                : `${sheet.doctrine}, until Set Doctrine turns it over`,
            group: 'setup' as const,
            tag: sheet?.doctrine ?? 'Zeal or Wisdom',
            live: sheet?.doctrine !== undefined,
          },
        ]),
    // And the kept Magnate's Economy card, the side that is up. Before Act III's setup, either may
    // be.
    ...(info.laws?.some((law) => law.id === CLOSED_AND_OPEN_ECONOMY) !== true
      ? []
      : [
          {
            key: 'economy',
            label: 'Economy',
            art: fateCardArt(ECONOMY[sheet?.economy ?? 'closed'].id)!,
            note:
              sheet?.economy === undefined
                ? 'Closed while the Magnate is a Regent, and Open while an Outlaw'
                : `${ECONOMY[sheet.economy].name}, as the Magnate is ${sheet.economy === 'closed' ? 'a Regent' : 'an Outlaw'}`,
            group: 'setup' as const,
            tag: sheet?.economy ?? 'closed or open',
            live: sheet?.economy !== undefined,
          },
        ]),
    // The titles one of its laws gives: the Warden's six Lords, each held with its cluster's Seat,
    // and the kept Founder's two, of which a player may lose the Member's.
    ...(info.titles ?? []).map((title) => {
      const members = title.id === MEMBER_TITLES[0] ? sheet?.members : undefined
      const held = members === undefined ? title.held : `by ${members.length === 0 ? 'nobody now' : members.join(', ')}`
      return {
        key: title.id,
        label: title.name,
        art: fateCardArt(title.id)!,
        note: `held ${held}`,
        group: 'setup' as const,
        tag: members === undefined ? 'title' : `held ${held}`,
        live: members !== undefined,
      }
    }),
    // The Believer's Faithful stack, by its top card: the next one Spreading the Faith's Teach
    // attaches. Before a game it is all nine, the 9 on top; once empty there is nothing to show.
    ...(info.abilities?.some((ability) => ability.id === SPREADING_THE_FAITH) !== true || sheet?.stack?.length === 0
      ? []
      : [
          {
            key: 'stack',
            label: 'Faithful stack',
            art: faithfulArt(sheet?.stack === undefined ? 9 : parseCardId(sheet.stack[0]!).strength),
            note: sheet?.stack === undefined ? '9 Faithful cards, the 9 on top' : stackLine(sheet.stack),
            group: 'setup' as const,
            tag: `${sheet?.stack?.length ?? 9} left`,
            live: sheet?.stack !== undefined,
          },
        ]),
    // The edicts it adds to the rules booklet, which resolve with the others.
    ...(info.edicts ?? []).map((edict) => ({
      key: edict.id,
      label: edict.name,
      art: fateCardArt(edict.id)!,
      note: ['an edict in the rules booklet', edict.until === undefined ? undefined : `until ${edict.until}`, edict.when]
        .filter((part) => part !== undefined)
        .join(' '),
      group: comes(edict.when),
      tag: 'edict',
    })),
    // The cards it adds to the Summit's rules: the kept Advocate's Guild Negotiations, and the kept
    // Caretaker's Knowledge Set Free.
    ...(info.summits ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: 'a rule of the Summit, for every player',
      group: 'setup' as const,
      tag: 'Summit rule',
    })),
    // The cards of its set that any player may come to have: the kept Magnate's Monopolies.
    ...(info.shared ?? []).map((card) => {
      const holder = sheet?.monopolies?.[card.id]
      return {
        key: card.id,
        label: card.name,
        art: fateCardArt(card.id)!,
        note:
          holder === undefined
            ? 'for whoever has more than half of its resource in play, as the Edicts resolve'
            : holder === 'scrapped'
              ? 'scrapped, out of the game'
              : `held by ${holder}`,
        group: 'setup' as const,
        tag: holder === undefined ? 'to be gained' : holder === 'scrapped' ? 'scrapped' : `held by ${holder}`,
        live: holder !== undefined,
      }
    }),
    // The cards it gains in play, not at its setup.
    ...(info.gained ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: `gained ${card.when}`,
      group: comes(card.when),
      tag: comes(card.when) === 'during' ? card.when : 'yours',
    })),
    // The cards it sends into the Court in play.
    ...(info.toCourt ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: `into the Court ${card.when}`,
      group: comes(card.when),
      // The lists for the act's end say of these that they go into the Court.
      tag: comes(card.when) === 'during' ? card.when : comes(card.when) === 'setup' ? 'into the Court' : undefined,
    })),
  ]
}

/**
 * The two grand ambitions of a fate kept into Act III, and the chart of what they pay. In a game,
 * each has a mark for whether it is fulfilled as the table stands, and why, and Portal Seekers adds
 * its own for its holder. None for a "C" fate without that card.
 */
function GrandRows({ fate, sheet }: { fate: FateId; sheet: FateSheet | undefined }): JSX.Element | null {
  const now = sheet?.grand
  const asked = (now?.tests ?? FATE_ACTS[fate][3]?.grandAmbitions ?? []).map(({ asks }) => asks)
  if (asked.length === 0) return null
  const last = now?.last
  return (
    <>
      <ul className="fate-grand">
        {asked.map((asks, i) => {
          const test = now?.tests[i]
          return (
            <li key={asks}>
              {test === undefined ? <b className="grand-mark">•</b> : <GrandMark met={test.met} />}
              <span>
                {asks}
                {test === undefined ? null : <em>Now: {named(test.why)}</em>}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="fate-grand-pay">
        <img
          className="fate-grand-chart"
          src={asset(`game-assets/grand-ambitions-${now?.chapter ?? 1}.webp`)}
          alt={`Grand ambitions chart, one fulfilled and both, by chapter: ${Object.values(GRAND_POWER).map((p) => p.join('/')).join(', ')}`}
        />
        <span className="fate-now">
          {now === undefined ? null : `${grandPays(now)}. `}
          {GRAND_AMBITIONS_PAY}
          {last === undefined ? null : ` The last chapter paid ${last}.`}
        </span>
      </div>
    </>
  )
}

/** What an act is to the player whose fate it is, for the path. Nothing outside a game. */
function actState(fate: FateId, act: Act, sheet: FateSheet | undefined): 'past' | 'now' | 'failed' | 'next' | undefined {
  // A fate chosen for the next act is held before that act begins.
  if (sheet === undefined || sheet.act < actDrawnFor(fate)) return undefined
  if (act < sheet.act) return 'past'
  if (act > sheet.act) return sheet.ended === false ? undefined : 'next'
  return sheet.ended === undefined ? 'now' : sheet.ended ? 'past' : 'failed'
}

const STATE_WORDS = { past: '✓ completed', now: 'now', failed: '✗ failed', next: 'if kept' } as const

/**
 * How far an act's objective has to go: as the marker stands, in the act being played, and where it
 * starts in any other. Before a game that is by the number of players, for each number there may be.
 */
function toGo(fate: FateId, act: Act, sheet: FateSheet | undefined): string {
  if (sheet !== undefined && act === sheet.act) {
    const grand = grandForMarker(sheet)
    if (grand !== undefined) return `${grandMet(grand)} of ${grand.tests.length} grand ambitions now`
    return progressOf(sheet) + (sheet.left === 0 || sheet.start === undefined ? '' : `, from ${sheet.start}`)
  }
  const starts = startsFrom(fate, act)
  if (starts === undefined) return '2 grand ambitions'
  if (sheet !== undefined) return `${starts[sheet.players]} to go`
  const each = [2, 3, 4].map((players) => starts[players])
  return each.every((n) => n === each[0]) ? `${each[0]} to go` : `${each.join(' / ')} to go, for 2 / 3 / 4 players`
}

/** The acts of a fate as steps, each to be read. None for a fate with a single act. */
function ActPath({
  fate,
  act,
  sheet,
  onAct,
}: {
  fate: FateId
  act: Act
  sheet: FateSheet | undefined
  onAct: (act: Act) => void
}): JSX.Element | null {
  const acts = actsOf(fate)
  if (acts.length === 1) return null
  return (
    <div className="fate-path">
      {acts.map((step) => {
        const state = actState(fate, step, sheet)
        return (
          <button
            key={step}
            type="button"
            className={['fate-step', ...(state === undefined ? [] : [state]), ...(step === act ? ['on'] : [])].join(' ')}
            aria-pressed={step === act}
            onClick={() => onAct(step)}
          >
            <span className="fate-step-act">
              Act {ACT_NAME[step]}
              {state === undefined ? null : <em>{STATE_WORDS[state]}</em>}
            </span>
            <span className="fate-step-objective">{fateInfo(fate, step).objective}</span>
            {state === 'past' ? null : <span className="fate-step-left">{toGo(fate, step, sheet)}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Cards in a list, a card printed more than once on one line. A long one may go in two columns. */
function Rows({
  faces,
  two = false,
  open,
  onFace,
}: {
  faces: readonly Face[]
  two?: boolean
  open: string
  onFace: (key: string) => void
}): JSX.Element {
  const rows: Face[][] = []
  for (const face of faces) {
    const same = rows.find(([first]) => first!.label === face.label && first!.note === face.note)
    if (same === undefined) rows.push([face])
    else same.push(face)
  }
  return (
    <div className={`fate-rows${two && rows.length > 5 ? ' two' : ''}`}>
      {rows.map((copies) => {
        const { key, label, note, tag, live } = copies[0]!
        const on = copies.some((c) => c.key === open)
        return (
          <button
            key={key}
            type="button"
            className={`fate-row${on ? ' on' : ''}`}
            aria-pressed={on}
            title={note === undefined ? undefined : named(note)}
            onClick={() => onFace(key)}
          >
            <span>
              {label}
              {copies.length === 1 ? null : ` ×${copies.length}`}
            </span>
            {tag === undefined ? null : <em className={live === true ? 'live' : undefined}>{named(tag)}</em>}
          </button>
        )
      })}
    </div>
  )
}

/** What a card that comes with the objective failed asks besides: for a Cartel, that nobody has its Monopoly. */
function onlyWhile({ note }: Face): string | undefined {
  return /\bfailed (while [^,]+)/.exec(note ?? '')?.[1]
}

/** One side of an act's Resolution card: the cards it brings. A card either side brings is on both. */
function Outcome({
  side,
  faces,
  faded,
  open,
  onFace,
}: {
  side: 'completed' | 'failed'
  faces: readonly Face[]
  /** The side an act that has ended did not take. */
  faded: boolean
  open: string
  onFace: (key: string) => void
}): JSX.Element {
  // What is the player's own with the objective completed goes to the Court with it failed, if at all.
  const cards = faces
    .filter((f) => f.group === side || f.group === 'either')
    .map((f) => (side === 'failed' && f.tag === 'yours' ? { ...f, tag: undefined } : f))
  const asks = (face: Face): string => (side === 'failed' ? (onlyWhile(face) ?? '') : '')
  // The cards that ask nothing first, so that none reads as under another's condition.
  const asked = [...new Set(cards.map(asks))].sort()
  return (
    <div className={`fate-outcome ${side}${faded ? ' faded' : ''}`}>
      <div className="cm-agents-head">
        If {side} <em>{side === 'completed' ? 'keep the fate' : 'take a new one'}</em>
      </div>
      {cards.length === 0 ? (
        <div className="fate-none">no new cards</div>
      ) : (
        asked.map((only) => (
          <div key={only}>
            {only === '' ? null : <div className="fate-none">only {only}</div>}
            <Rows faces={cards.filter((f) => asks(f) === only)} open={open} onFace={onFace} />
          </div>
        ))
      )}
    </div>
  )
}

/** The reader's contents, apart from the layer it floats in, so they can be drawn without a browser. */
export function FateReaderBody({
  fate,
  sheet,
  act = sheet?.act ?? 1,
  face,
  onFace,
  onAct = () => {},
  onClose,
}: {
  fate: FateId
  sheet?: FateSheet | undefined
  /** The act being read. In a game, the act being played until another is picked. */
  act?: Act
  face: string
  onFace: (key: string) => void
  onAct?: (act: Act) => void
  onClose: () => void
}): JSX.Element {
  const info = FATE[fate]
  const readFor = actReadFor(fate, act)
  const { objective, advances, when } = fateInfo(fate, readFor)
  const faces = fateFaces(fate, sheet, readFor)
  const shown = faces.find((f) => f.key === face) ?? faces[0]!
  // How the table stands says nothing of an act already played, or still to come.
  const live = sheet !== undefined && sheet.act === readFor ? sheet : undefined
  const state = actState(fate, readFor, sheet)
  // A fate kept into Act III has no marker there: its card is two grand ambitions.
  const marker = startsFrom(fate, readFor) !== undefined
  const list = (group: Face['group'], head: string): JSX.Element | null => {
    const cards = faces.filter((f) => f.group === group)
    return cards.length === 0 ? null : (
      <div className="fate-list">
        <div className="cm-agents-head">{head}</div>
        <Rows two faces={cards} open={shown.key} onFace={onFace} />
      </div>
    )
  }
  return (
    <div
      className={`court-modal-inner fate-window${actsOf(fate).length === 1 ? ' one-act' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="cm-frame" aria-hidden="true" />
      <div className="fate-head">
        <div>
          <div className="cm-name">{info.name}</div>
          <div className="cm-kind">
            {sheet === undefined ? (
              readFor === 1 ? 'Fate' : `Fate for Act ${ACT_NAME[readFor]}`
            ) : (
              <span style={{ color: colorOf(sheet.faction) }}>{playerName(sheet.faction)}&rsquo;s fate</span>
            )}
          </div>
        </div>
        <button className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <ActPath fate={fate} act={readFor} sheet={sheet} onAct={onAct} />
      <div className="fate-body">
        <img className="court-modal-art" src={shown.art} alt={`${info.name}: ${shown.label}`} />
        {/* Keyed, so that each act's list opens at its top. */}
        <div key={readFor} className="fate-cards">
          <div className="fate-objective">
            <span className="fate-objective-name">{objective}</span>
            <span className={`fate-progress${state === 'past' || live?.left === 0 ? ' done' : ''}`}>
              {marker ? <img src={asset('game-assets/icon/objective.webp')} alt="Objective marker" /> : null}
              <b>{state === 'past' && live === undefined ? 'completed' : toGo(fate, readFor, sheet)}</b>
            </span>
          </div>
          <div className="fate-own">
            {faces
              .filter((f) => f.group === 'own')
              .map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`fate-row${f.key === shown.key ? ' on' : ''}`}
                  aria-pressed={f.key === shown.key}
                  onClick={() => onFace(f.key)}
                >
                  <span>{f.label}</span>
                </button>
              ))}
          </div>
          <div className="fate-moves">
            {marker ? (
              <>
                <div className="cm-agents-head">Moves the marker</div>
                <ul>
                  {(advances ?? []).map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                {when === undefined || when === 'at any time' ? null : (
                  <span className="fate-none">{when.startsWith('while') ? `Only ${when}` : when[0]!.toUpperCase() + when.slice(1)}.</span>
                )}
              </>
            ) : null}
            {/* Portal Seekers gives its holder one of its own, whether their fate has a marker or not. */}
            {marker && live?.grand === undefined ? null : (
              <>
                <div className="cm-agents-head">Grand ambitions</div>
                <GrandRows fate={fate} sheet={live} />
              </>
            )}
            {live?.standing === undefined ? null : <span className="fate-standing">{live.standing}</span>}
            {live?.now === undefined ? null : <span className="fate-now">{live.now}</span>}
          </div>
          {list('setup', 'From the setup')}
          {list('during', 'During the act')}
          {readFor === 3 ? null : (
            <div className="fate-split">
              {(['completed', 'failed'] as const).map((side) => (
                <Outcome
                  key={side}
                  side={side}
                  faces={faces}
                  faded={side === 'failed' ? state === 'past' : state === 'failed'}
                  open={shown.key}
                  onFace={onFace}
                />
              ))}
            </div>
          )}
          {list('before', 'Still in play from before')}
          {/* The open card's note in full, which its line in the list has a word or two of. */}
          <div className="cm-note fate-note">
            {shown.note !== undefined
              ? `${shown.label}: ${named(shown.note)}`
              : marker
                ? `The marker moves down the Power track. ${readFor === 3 ? FINAL_OBJECTIVE_WINS : 'At 0 the objective is complete.'}`
                : null}
          </div>
        </div>
      </div>
    </div>
  )
}

export function FateReader({
  fate,
  sheet,
  act = sheet?.act ?? 1,
  first = 'objective',
  onClose,
}: {
  fate: FateId
  sheet?: FateSheet | undefined
  /** The act it opens on: 2 shows the fate's Act II cards. In a game, the sheet's. */
  act?: Act
  /**
   * The face it opens on. A board's portrait is cropped from the Fate card and opens on that, and
   * Clues to the Portal and a Lord title on a board open on their own cards, by their ids.
   */
  first?: string
  onClose: () => void
}): JSX.Element {
  const [at, setAt] = useState({ act, face: first })
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  /** Opens a card. Where all of the window scrolls, as on a phone, the lists are under the card. */
  const pick = (face: string): void => {
    setAt((now) => ({ ...now, face }))
    const reader = layer.current?.firstElementChild
    if (reader !== null && reader !== undefined && reader.scrollHeight > reader.clientHeight + 9) {
      reader.querySelector('.court-modal-art')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  }

  return createPortal(
    <div ref={layer} className="court-modal" onClick={onClose} role="presentation">
      <FateReaderBody
        fate={fate}
        sheet={sheet}
        act={at.act}
        face={at.face}
        onFace={pick}
        onAct={(next) => setAt({ act: next, face: 'objective' })}
        onClose={onClose}
      />
    </div>,
    document.body,
  )
}
