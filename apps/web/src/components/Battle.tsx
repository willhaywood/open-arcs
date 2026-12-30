/**
 * The battle window — one modal for the whole engagement, from picking dice to placing the last
 * hit. Driven entirely by whatever Ask the engine is offering: like the rest of the UI it invents
 * nothing, it reads `cont.actions` and dispatches one.
 *
 * There used to be two surfaces: a small tray floating over the board for choosing dice, and a
 * modal for the damage. Splitting them meant the thing you were deciding about — the two fleets
 * in the system — was only visible for half the decision, even though the dice you may roll are
 * capped by the ships you have there and Raid dice need enemy buildings to aim at. The window now
 * keeps the same frame and the same fleet layout throughout; only the panel under them changes:
 *
 *   - `battle/target` on offer  — pick which enemy colour to attack (only when a system holds
 *     more than one, so the fleets are not shown yet: there is no single opponent to lay out),
 *     or, for a campaign regent beside Imperial ships, whether to attack with them or alone, and
 *     for the holder of Judge's Chosen beside the Judge's ships, whose attack;
 *   - `battle/roll` on offer    — gather the dice pool;
 *   - `battle/reroll` on offer  — Skirmishers, Seeker Torpedoes, Tricky and Empath's Vision:
 *     pick which of the dice just rolled go back in the cup;
 *   - `state.lastRoll` set      — the roll, then hit assignment (`DamageAssign.tsx`).
 *
 * `state.lastRoll` is a view of the seeded roll the engine already made; the animation is purely
 * cosmetic and never decides a face.
 */

import { attackingFlagships, empathyProvokes, harmDisgraces, harmProvokes, judge } from '@arcs/campaign'
import { tallyOf } from '@arcs/engine'
import type { Action, ColorId, Continue, DieRoll, DieType, FactionId, GameState } from '@arcs/engine'
import { useMemo, useState } from 'react'

import { dieArt } from '../dice-art.js'
import { rolledAt } from '../dice-throw.js'
import { playerName, systemName } from '../names.js'
import { store } from '../store.js'
import { useModalDrag } from '../modal-drag.js'
import { colorName, colorOf, textOn } from '../theme.js'
import { owns } from '../surfaces.js'
import { DamageAssign, Forces } from './DamageAssign.js'
import { DiceSoundButton, useRoll } from './Dice3D.js'

const DICE: readonly DieType[] = ['Skirmish', 'Assault', 'Raid']

interface Props {
  state: GameState
  cont: Continue
}

export function Battle({ state, cont }: Props): JSX.Element | null {
  if (!owns('battle', cont)) return null
  const actions = cont.kind === 'ask' ? cont.actions : []
  const rollOpts = actions.filter((a) => a.type === 'battle/roll')
  const targetOpts = actions.filter((a) => a.type === 'battle/target')
  const hitOpts = actions.filter((a) => a.type === 'battle/hit')
  // `action/back` is the Cancel that gives the pip back, before the battle is under way.
  const cancel = actions.find((a) => a.type === 'battle/cancel' || a.type === 'action/back')
  const done = actions.find((a) => a.type === 'battle/finish')
  // Campaign: a rival asked whether to battle the Planet Breaker before its Break World, who may Decline.
  const hold = actions.find((a) => a.type === 'campaign/planet-breaker-hold')

  // Resolution: the dice are rolled and hits are being placed. Assignment always ends on a
  // `battle/finish` confirm, so one of these two is present for the whole of it.
  const ctx = (hitOpts[0] ?? done)?.['ctx'] as Parameters<typeof DamageAssign>[0]['ctx'] | undefined
  if (ctx !== undefined) {
    /*
     * A `ctx` is enough on its own; requiring `state.lastRoll` too used to deadlock the game.
     *
     * The Railgun Arrays volley (lore12) assigns a hit *before* the attacker collects dice, so
     * `lastRoll` is undefined at that point — this branch fell through, no other branch matched,
     * and `battle/hit` is hidden from the action panel because this window is supposed to own it.
     * The result was an ask with nothing anywhere on screen able to answer it.
     *
     * The volley is also passed **no** roll rather than whatever `lastRoll` still holds: on any
     * battle after the first that is the *previous* battle's dice, and showing those would be a
     * worse bug than showing none.
     */
    return (
      <Shell system={ctx.system} faction={ctx.faction} enemy={ctx.enemy}>
        <DamageAssign
          state={state}
          ctx={ctx}
          hits={hitOpts}
          done={done}
          lastRoll={ctx.railgun === true ? undefined : state.lastRoll}
        />
      </Shell>
    )
  }

  /*
   * A reroll is a decision *about dice that are already on the table*, so it has to show them.
   * It used to fall through every branch here and render nothing, leaving the choice as a list of
   * "Reroll 2 dice (3, 5)" buttons in the action panel with the dice themselves nowhere on screen
   * — you could not see what you were rerolling away, nor what you got back.
   *
   * It comes before the resolution branch because a reroll ask carries no `battle/hit` or
   * `battle/finish`, so `ctx` is undefined and that branch cannot draw it either.
   */
  const rerollOpts = actions.filter((a) => a.type === 'battle/reroll')
  if (rerollOpts.length > 0) {
    const first = rerollOpts[0]!
    return (
      <Shell
        system={String(first['system'])}
        faction={String(first['faction'])}
        enemy={String(first['enemy'])}
      >
        {/* One to a question: a second card's reroll starts with no dice chosen. */}
        <RerollTray
          key={state.journal.length}
          options={rerollOpts}
          prompt={cont.kind === 'ask' ? cont.prompt : undefined}
          journal={state.journal}
        />
      </Shell>
    )
  }

  if (rollOpts.length > 0) {
    const first = rollOpts[0]!
    const system = String(first['system'])
    const faction = String(first['faction'])
    const enemy = String(first['enemy'])
    return (
      <Shell system={system} faction={faction} enemy={enemy}>
        <DiceGather
          rolls={rollOpts}
          cancel={cancel}
          flagships={attackingFlagships(state, faction as FactionId, system)}
          faction={faction as FactionId}
          empathy={empathyProvokes(state, faction as FactionId, system)}
          feudal={harmProvokes(state, faction as FactionId, enemy as ColorId, system)}
          disgraces={harmDisgraces(state, faction as FactionId, enemy as ColorId)}
        >
          <Forces state={state} system={system} faction={faction} enemy={enemy} />
        </DiceGather>
      </Shell>
    )
  }

  if (targetOpts.length > 0) {
    const first = targetOpts[0]!
    return (
      <Shell system={String(first['system'])} faction={String(first['faction'])} enemy={undefined}>
        <TargetChooser
          targets={targetOpts}
          cancel={cancel ?? hold}
          prompt={hold !== undefined && cont.kind === 'ask' ? cont.prompt : undefined}
          judge={judge(state)}
          empathy={empathyProvokes(state, first['faction'] as FactionId, String(first['system']))}
        />
      </Shell>
    )
  }

  /*
   * The table says this window owns the Ask, and no branch above matched.
   *
   * **Returning null here is what deadlocked the game once already.** The fallback strip steps aside for
   * anything this window claims, so a claim it cannot draw leaves the Ask with no surface at all and
   * the turn cannot be advanced. Railgun Arrays reached exactly this state: an assignment with no
   * roll, which every branch declined.
   *
   * So the last resort is a plain list of whatever is on offer. It is deliberately ugly — a battle
   * step drawn as bare buttons is a bug worth noticing — but it is *playable*, which is the
   * difference that matters. `test/surfaces.test.ts` asserts every Ask has an owner; this makes
   * sure the owner always draws something.
   */
  return (
    <Shell system={undefined} faction={cont.kind === 'ask' ? cont.faction : undefined} enemy={undefined}>
      <div className="da-prompt">{cont.kind === 'ask' ? cont.prompt : 'Battle'}</div>
      <div className="da-fallback">
        {actions.map((a, i) => (
          <button key={`${a.type}-${i}`} className="da-ghost" onClick={() => store.apply(a)}>
            {String(a['label'] ?? a.type)}
          </button>
        ))}
      </div>
    </Shell>
  )
}

/** The window itself: backdrop, frame, and the "who is fighting where" header. */
function Shell({
  system,
  faction,
  enemy,
  children,
}: {
  /** Absent in the fallback, which has no single system to name. */
  system: string | undefined
  faction: string | undefined
  /** Absent until a target is chosen. */
  enemy: string | undefined
  children: React.ReactNode
}): JSX.Element {
  const drag = useModalDrag()
  return (
    <div className={`da-backdrop${drag.dragged ? ' aside' : ''}`}>
      <div ref={drag.ref} className="da-modal" style={drag.style}>
        <div className="da-head" {...drag.handle}>
          <span className="da-title">{system === undefined ? 'Battle' : `Battle in ${systemName(system)}`}</span>
          <span className="da-vs">
            {faction !== undefined ? <Swatch color={faction} /> : null}
            {enemy !== undefined ? (
              <>
                <span className="da-vs-x">vs</span>
                <Swatch color={enemy} />
              </>
            ) : null}
            <DiceSoundButton />
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}

function Swatch({ color }: { color: string }): JSX.Element {
  return (
    <span className="da-swatch" style={{ background: colorOf(color), color: textOn(color) }}>
      {colorName(color)}
    </span>
  )
}

// --- gather ----------------------------------------------------------------

/** What a die's face shows, in words: "2 hits, 1 self-hit". */
export function faceWords(roll: DieRoll): string {
  const { hits, buildings, keys, self, intercept } = tallyOf([roll])
  const some = (n: number, one: string): string[] => (n === 0 ? [] : [`${n} ${one}${n === 1 ? '' : 's'}`])
  const shows = [
    ...some(hits, 'hit'),
    ...some(buildings, 'building hit'),
    ...some(keys, 'key'),
    ...some(self, 'self-hit'),
    ...(intercept > 0 ? ['intercept'] : []),
  ]
  return shows.length === 0 ? 'blank' : shows.join(', ')
}

/**
 * The reroll of the dice picked, by their places in the roll, or nothing if it is not on offer.
 *
 * The engine offers one reroll for each set of faces, as two dice that show the same are one choice
 * to it. The offer may then name another die than the one picked, and it is the picked one that has
 * to go back in the cup. With Empath's Vision, which takes any dice, the two may not even be of a
 * kind.
 */
export function rerollOf(options: readonly Action[], picked: readonly number[]): Action | undefined {
  const dice = (options[0]?.['rolls'] ?? []) as readonly DieRoll[]
  const facesOf = (idx: readonly number[]): string =>
    idx
      .map((i) => dice[i]?.face ?? 0)
      .sort((a, b) => a - b)
      .join(',')
  const want = facesOf(picked)
  const offer = options.find((o) => facesOf((o['indices'] ?? []) as readonly number[]) === want)
  return offer === undefined ? undefined : { ...offer, indices: [...picked].sort((a, b) => a - b) }
}

/**
 * Pick which dice go back in the cup.
 *
 * **The engine enumerates reroll options by the *faces* they take, not by which physical die.**
 * `offerReroll` dedupes on the sorted face list, so rerolling "the 3 and the 5" is one option no
 * matter which two dice show a 3 and a 5. This tray therefore lets you click dice, then looks up
 * the option whose faces match the selection, and sends it with the dice you clicked (`rerollOf`).
 *
 * Dice this source cannot touch are shown but locked: Seeker Torpedoes rerolls assault dice only,
 * and seeing the skirmish dice sitting there greyed is what makes that legible. The eligible set
 * is read off the options rather than re-derived from the card, so the tray cannot disagree with
 * the engine about what is allowed. A die that shows the same as one the options name is as good as
 * it, and with a limit of one the options name only the first.
 */
function RerollTray({
  options,
  prompt,
  journal,
}: {
  options: readonly Action[]
  prompt: string | undefined
  journal: readonly string[]
}): JSX.Element {
  const dice = (options[0]?.['rolls'] ?? []) as readonly DieRoll[]
  const source = String(options[0]?.['source'] ?? 'Reroll')

  // Which dice any option is willing to take, and the most that may go at once.
  const { eligible, limit } = useMemo(() => {
    const named = new Set<number>()
    let max = 0
    for (const o of options) {
      const idx = (o['indices'] ?? []) as readonly number[]
      for (const i of idx) named.add(i)
      max = Math.max(max, idx.length)
    }
    const alike = (a: DieRoll, b: DieRoll): boolean => a.die === b.die && a.face === b.face
    const set = new Set(dice.flatMap((d, i) => ([...named].some((n) => alike(d, dice[n]!)) ? [i] : [])))
    return { eligible: set, limit: max }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options])

  const [picked, setPicked] = useState<readonly number[]>([])

  // The action matching the current selection — the "keep" option is simply the empty one.
  const chosen = useMemo(() => rerollOf(options, picked), [options, picked])

  function toggle(i: number): void {
    if (!eligible.has(i)) return
    setPicked((cur) => {
      if (cur.includes(i)) return cur.filter((x) => x !== i)
      if (cur.length >= limit) return cur
      return [...cur, i]
    })
  }

  // The dice on the table came from the last entry: the roll, or the reroll before this one.
  const { rolling, row } = useRoll({ dice }, rolledAt(journal, journal.length - 1, dice.length), {
    chosen: picked,
    eligible,
    title: (i) => `${dice[i]!.die} — ${faceWords(dice[i]!)}${eligible.has(i) ? '' : `. ${source} cannot reroll this`}`,
    toggle,
  })
  if (rolling) return <>{row}</>

  return (
    <>
      {row}
      <div className="da-prompt">{prompt ?? `${source} — choose dice to reroll`}</div>
      <div className="bt-tally">
        <span className="bt-chip">
          <strong>{source}</strong>
        </span>
        <span className="bt-chip">
          up to <strong>{limit}</strong>
        </span>
        <span className="bt-chip">
          chosen <strong>{picked.length}</strong>
        </span>
      </div>
      <div className="da-actions">
        {picked.length > 0 ? (
          <button className="da-ghost" onClick={() => setPicked([])}>
            Clear
          </button>
        ) : null}
        <span className="da-spacer" />
        <button
          className="da-confirm"
          disabled={chosen === undefined}
          onClick={() => {
            if (chosen !== undefined) store.apply(chosen)
          }}
        >
          {picked.length === 0
            ? 'Keep these dice'
            : `Reroll ${picked.length} ${picked.length === 1 ? 'die' : 'dice'}`}
        </button>
      </div>
    </>
  )
}

/**
 * Choose a dice pool. The engine offers every legal split as its own `battle/roll` action; this
 * is a friendlier face over that set — one card per die type, capped by the ships present (the
 * largest offered total) and by which dice are legal at all (Raid only against buildings, which
 * is why its card simply does not appear when there is nothing to raid).
 */
function DiceGather({
  rolls,
  cancel,
  flagships,
  faction,
  empathy,
  feudal,
  disgraces,
  children,
}: {
  rolls: readonly Action[]
  cancel: Action | undefined
  /**
   * Campaign: whose Flagships attack, each collecting dice for its board's fresh starports: the
   * attacker's, and for the holder of Judge's Chosen the Judge's.
   */
  flagships: readonly FactionId[]
  faction: FactionId
  /** Campaign: the Outrage Empathy for All makes this attack provoke, if any. */
  empathy: string | undefined
  /** Campaign: what Feudal Law makes this attack Provoke Outrage with, where it is between Lord and Vassal. */
  feudal: readonly string[] | undefined
  /** Campaign: this attack ends the attacker's title as a Member of the Commonwealth. */
  disgraces: boolean
  /** The two fleets. Rendered just above the footer, where they also sit during assignment, so
      they hold the same place on screen as the window moves from gathering to resolving. */
  children: React.ReactNode
}): JSX.Element {
  // Every offered split, keyed for O(1) validity checks and action lookup.
  const byCombo = useMemo(() => {
    const m = new Map<string, Action>()
    for (const a of rolls) m.set(`${a['skirmish']}/${a['assault']}/${a['raid']}`, a)
    return m
  }, [rolls])

  const maxTotal = useMemo(
    () => Math.max(...rolls.map((a) => Number(a['skirmish']) + Number(a['assault']) + Number(a['raid']))),
    [rolls],
  )
  const maxOf = (key: 'skirmish' | 'assault' | 'raid'): number =>
    Math.max(0, ...rolls.map((a) => Number(a[key])))

  const cap = { Skirmish: maxOf('skirmish'), Assault: maxOf('assault'), Raid: maxOf('raid') }
  const [pool, setPool] = useState<Record<DieType, number>>({ Skirmish: 1, Assault: 0, Raid: 0 })

  /** What a die is collected for. */
  const boards = flagships.map((f) => (f === faction ? 'your' : `${playerName(f)}'s`)).join(' and ')
  const each =
    flagships.length === 0
      ? 'ship here'
      : `other ship here and per fresh starport on ${boards} Flagship board${flagships.length === 1 ? '' : 's'}`

  const total = pool.Skirmish + pool.Assault + pool.Raid
  const chosen = byCombo.get(`${pool.Skirmish}/${pool.Assault}/${pool.Raid}`)
  // Campaign: raid dice the Pirate Fleet opens, on its terms (`limited` on the pool).
  const limited = rolls.some((a) => a['limited'] === true)

  const bump = (die: DieType, delta: number): void => {
    setPool((p) => {
      const next = Math.min(cap[die], Math.max(0, p[die] + delta))
      const others = p.Skirmish + p.Assault + p.Raid - p[die]
      // Keep the whole pool within the ship count.
      if (others + next > maxTotal) return p
      return { ...p, [die]: next }
    })
  }

  return (
    <>
      {limited ? (
        <div className="da-note">
          Raid dice here are the Pirate Fleet's: the raid takes resources only, one for each damaged
          defending ship.
        </div>
      ) : null}
      <EmpathyNote type={empathy} />
      {feudal !== undefined ? (
        <div className="da-note">
          Feudal Law: a Lord and their Vassal. This attack provokes Outrage with the Fief&rsquo;s cities, hits or none:{' '}
          {feudal.length === 0 ? 'it has none now' : feudal.join(', ')}.
        </div>
      ) : null}
      {disgraces ? (
        <div className="da-note">
          Commonwealth Membership: a battle with the Free States harms their buildings, hits or none. You
          will no longer be a Member of the Commonwealth, and cannot become one again.
        </div>
      ) : null}
      <div className="da-prompt">
        Gather your dice — up to {maxTotal}, one per {each}
      </div>

      <div className="dg-cards">
        {DICE.filter((d) => cap[d] > 0).map((die) => (
          <div className={`dg-card${pool[die] > 0 ? ' on' : ''}`} key={die}>
            <img className="dg-die" src={dieArt(die, 0)} alt={die} />
            <div className="dg-name">{die}</div>
            <div className="dg-stepper">
              <button className="bt-step" onClick={() => bump(die, -1)} disabled={pool[die] === 0}>
                −
              </button>
              <span className="dg-count">{pool[die]}</span>
              <button
                className="bt-step"
                onClick={() => bump(die, 1)}
                disabled={pool[die] >= cap[die] || total >= maxTotal}
              >
                +
              </button>
            </div>
          </div>
        ))}
      </div>

      {children}

      <div className="da-actions">
        {cancel ? (
          <button className="da-ghost" onClick={() => store.apply(cancel)}>
            Cancel
          </button>
        ) : null}
        <span className="da-spacer" />
        <span className="da-remaining">
          {total} of {maxTotal} dice
        </span>
        <button
          className="da-confirm"
          disabled={chosen === undefined}
          onClick={() => chosen && store.apply(chosen)}
        >
          Roll
        </button>
      </div>
    </>
  )
}

// --- target chooser --------------------------------------------------------

/*
 * A campaign regent with ships of its own beside Imperial ships is offered each target twice:
 * `alone: false` with the Imperial ships, `alone: true` without them. Any other battle offers each
 * target once, with no `alone`.
 */
const ALONE_NOTE: Record<string, string> = { false: 'with the Imperial ships', true: 'alone' }

/** Rogue Admirals' holder attacking a rival Regent says how many Imperial ships, and how many damaged. */
function imperialNote(a: Action): string | undefined {
  const n = a['imperial']
  if (typeof n !== 'number') return typeof a['alone'] === 'boolean' ? ALONE_NOTE[String(a['alone'])] : undefined
  if (n === 0) return 'alone'
  const damaged = typeof a['damaged'] === 'number' ? `, ${a['damaged']} damaged` : ''
  return `with ${n} Imperial ship${n === 1 ? '' : 's'}${damaged}`
}

/**
 * Whose ships attack, for the holder of Judge's Chosen beside the Judge's: "with your ships and
 * Alex's", "with the Imperial ships and Alex's". Undefined where the question is not theirs.
 */
export function attackersNote(a: Action, judge: FactionId | undefined): string | undefined {
  if (typeof a['judges'] !== 'boolean' || judge === undefined) return undefined
  const n = a['imperial']
  const damaged = typeof a['damaged'] === 'number' ? ` (${a['damaged']} damaged)` : ''
  const imperial = typeof n === 'number' && n > 0 ? `${n} Imperial ship${n === 1 ? '' : 's'}${damaged}` : 'the Imperial ships'
  const sides = [
    ...(a['own'] === false ? [] : ['your ships']),
    ...(a['alone'] === false ? [imperial] : []),
    ...(a['judges'] ? [`${playerName(judge)}'s ships`] : []),
  ]
  return `with ${sides.length < 2 ? sides.join('') : `${sides.slice(0, -1).join(', ')} and ${sides[sides.length - 1]}`}`
}

/**
 * Campaign: Empathy for All binds whoever attacks at a planet of a type they have a resource of.
 */
function EmpathyNote({ type }: { type: string | undefined }): JSX.Element | null {
  if (type === undefined) return null
  return (
    <div className="da-note">
      Empathy for All: you have {type}, the type of this planet. This attack provokes {type} Outrage, hits or none.
    </div>
  )
}

/**
 * Which enemy to attack, or for a regent whether to bring the Imperial ships, or whose ships attack
 * for the holder of Judge's Chosen. A `prompt` given says why the battle is asked instead, as Break
 * World's does, and a way out other than `battle/cancel` keeps its own label (Decline).
 */
export function TargetChooser({
  targets,
  cancel,
  prompt,
  judge,
  empathy,
}: {
  targets: readonly Action[]
  cancel: Action | undefined
  prompt?: string | undefined
  judge?: FactionId | undefined
  /** Campaign: the Outrage Empathy for All makes an attack on any of them provoke, if any. */
  empathy?: string | undefined
}): JSX.Element {
  const chosen = targets.some((a) => typeof a['judges'] === 'boolean')
  const regent = targets.some((a) => typeof a['alone'] === 'boolean')
  const rogue = targets.some((a) => typeof a['imperial'] === 'number')
  return (
    <>
      <EmpathyNote type={empathy} />
      <div className="da-prompt">
        {prompt ??
          (chosen
            ? 'Whose ships attack?'
            : rogue
              ? 'Which Imperial ships attack with you?'
              : regent
                ? 'Attack with the Imperial ships beside you, or alone?'
                : 'More than one enemy is here — choose who to attack')}
      </div>
      <div className="dg-targets">
        {targets.map((a, i) => {
          const enemy = String(a['enemy'])
          const note = attackersNote(a, judge) ?? imperialNote(a)
          return (
            <button
              key={`${enemy}-${i}`}
              className="dg-target"
              style={{ background: colorOf(enemy), color: textOn(enemy) }}
              onClick={() => store.apply(a)}
            >
              {colorName(enemy)}
              {note === undefined ? null : <span className="dg-target-note">{note}</span>}
            </button>
          )
        })}
      </div>
      <div className="da-actions">
        {cancel ? (
          <button className="da-ghost" onClick={() => store.apply(cancel)}>
            {cancel.type === 'battle/cancel' ? 'Cancel' : String(cancel['label'] ?? 'Cancel')}
          </button>
        ) : null}
      </div>
    </>
  )
}
