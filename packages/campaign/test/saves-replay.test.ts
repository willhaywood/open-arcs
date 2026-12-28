/**
 * Every checked-in campaign save still replays.
 *
 * The campaign's half of the engine's test of the same name, and for its reason: a save is
 * options and a journal, so a question added or moved anywhere before the point it was parked
 * makes it stop loading, at the moment someone reaches for it. Summits did exactly that to every
 * campaign save made before them, and an event's stops did it again to the ones made for Summits.
 *
 * Each save under `saves/campaigns` must replay its whole journal and land on a question with
 * something to choose. If this fails after a rules change that was meant, rebuild them with
 * `npm run saves:campaign` and check the README still says where each one stops.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `boundary.test.ts` is. It still runs under vitest.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PROSPECTORS,
  AMBITIONS,
  ARSENAL_KEEPERS,
  BLIGHT_SOCIETY,
  CATAPULT_OVERDRIVE,
  CLAIMS_OF_NOBILITY,
  COMMAND_CHAOS,
  CardLocation,
  CourtPile,
  GUILD_OVERSEERS,
  HAPPY_HOSTS,
  IMPERIAL_OFFICERS,
  LIBRARIANS,
  Location,
  MIND_MANAGERS,
  OATH_OF_PEACE,
  PASSAGE_STORMS,
  PLANET_HAMMER,
  REFUGEES,
  PIRATE_FLEET,
  PIRATE_HOARD,
  PORTAL_SEEKERS,
  SONG_OF_THE_BANNER,
  THE_PROPHET,
  SPORE_GUIDES,
  SPORE_SHIPS,
  SYCOPHANTS,
  TWISTED_PASSAGE,
  SOWER_OF_DIVISION,
  VOW_OF_FAIRNESS,
  VOW_OF_SURVIVAL,
  FREEDOM_FIGHTERS,
  SPIRIT_OF_FREEDOM,
  WARDENS_LEVY,
  WELL_OF_EMPATHY,
  applyExternal,
  attachedCards,
  attachedTo,
  battleFleet,
  canCatapult,
  captiveTokens,
  contentsOf,
  courtCard,
  freeSlots,
  hasGuild,
  hasLore,
  isProtected,
  loadGame,
  locationOf,
  outragedResources,
  parseFigureId,
  planetResource,
  present,
  replayGame,
  resourcesHad,
  rules,
  securedCards,
  slotsInCourt,
  system,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, FigureId, GameState, NewGameOptions, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADVOCATES_DEMAND,
  BUNKERS_LAW,
  CAPTIVE_RELEASE,
  demandedOf,
  governsWithAuthority,
  navyClusters,
  shipsRequisitioned,
  sponsoredAmbition,
  trustTokens,
  FOR_THE_HAVEN,
  agentsOnRumor,
  rumorsOf,
  rumorsPlaced,
  seesRumor,
  smuggles,
  PILGRIMS,
  POWER_FOR_A_SHIP,
  SEEKERS_ASK,
  pilgrimMoves,
  pilgrimsAt,
  pilgrimsDelivered,
  portalSystem,
  seeksTucked,
  COUNCIL_SLOT,
  EMPATHY_FOR_ALL,
  EVENT_CONTINUE,
  GUILDS_DECRY_TERROR,
  JUDGE_SETS_AGENDA,
  FATE_SETS,
  FEUDAL_LAW,
  GUILD_NEGOTIATIONS,
  KNOWLEDGE_SET_FREE,
  IMPERIAL_QUORUM,
  MARTIAL_LAW,
  REBUKE_OF_THE_EMPATHS,
  SEATS_AND_FIEFS,
  WARDEN_OBJECTIVE,
  armisticeAt,
  armisticeStands,
  arbiter,
  bannerSystems,
  bannersInSupply,
  bannersOnMap,
  barredFrom,
  boundByMartialLaw,
  bunkerPlanets,
  bunkersInSupply,
  boardPieces,
  callerForArmistice,
  balksAt,
  controlledIn,
  brokenWorlds,
  FRAGMENTS,
  empathyProvokes,
  favorsOf,
  fragmentsOnMap,
  campaignRegistry,
  campaignState,
  BREAKING_THE_FAITH,
  DOMINANT_FAITH,
  closedByIdeal,
  closedTo,
  closedToUnfaithful,
  closedWithoutIdeal,
  conspiraciesLeft,
  demandCards,
  economyOf,
  edictInForce,
  exits,
  faithInForce,
  fearAlone,
  keepersRebuke,
  finalRanking,
  GOLEMS_SATE_THEIR_APPETITE,
  golemsInPlay,
  grandChoosing,
  grandPower,
  grandResults,
  isAwake,
  guildSupremacy,
  leastPower,
  peaceful,
  warring,
  resolutionOf,
  hostingBanners,
  pacifiable,
  heroOutrages,
  highestFaithfulHolder,
  monopoliesOf,
  monopolist,
  monopolyScrapped,
  PARTISAN_SEIZING_LAW,
  flagshipOf,
  flagshipSites,
  flagshipSystem,
  freshBoardStarports,
  golemGate,
  hammerToken,
  harmProvokes,
  hoardTokens,
  inFiefOf,
  leagueTokens,
  lordOf,
  FEUDAL_COURTS,
  LORDS_GAIN_POWER,
  onWardensLevy,
  vassalsIn,
  objectiveOf,
  onBlightHunger,
  openSlots,
  passagesOnMap,
  placedConspiracies,
  PACIFIST_OBJECTIVE,
  PATHFINDER_START,
  PEACEKEEPER_OBJECTIVE,
  arsenalOf,
  playerToTheRight,
  planetBreakerOf,
  portalSearch,
  powerRejected,
  quorumCount,
  seatsOnMap,
  UNDER_BREAKING_WORLDS,
  slipstreamReady,
  slotLabel,
  sowable,
  spawnSystems,
  wellTokens,
  witnessSystems,
  witnessesAt,
  witnessesOnMap,
  commonwealthOn,
  freedCities,
  membersOf,
  CALL_FOR_ARMISTICE,
  MASS_CALL_FOR_ARMISTICE,
  revoltAt,
} from '../src/index.js'
import { rumorsToShare } from '../src/rumors.js'

import { UNSTABLE as UNSTABLE_OF, golemKind, golemsHeld } from '../src/caretaker.js'
import { COURT_SCRAP } from '../src/effects.js'
import { lawInForce } from '../src/state.js'

import { chooseOn } from './read-on.js'
import { FLAGSHIP_WATCH, checkFlagships, flagshipWatch } from './watch-flagships.js'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
const registry = campaignRegistry()

describe('checked-in campaign saves', () => {
  const files = readdirSync(DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()

  it('there are some: an empty folder would pass every test below', () => {
    expect(files.length).toBeGreaterThan(3)
  })

  for (const file of files) {
    it(`${file} replays to a question with something to choose`, () => {
      const json = readFileSync(join(DIR, file), 'utf8')
      const { options, result } = loadGame(json, registry)
      expect(options.factions.length).toBeGreaterThan(1)
      // The journal was consumed, not cut short at an entry the rules no longer take.
      expect(result.state.journal).toEqual((JSON.parse(json) as { journal: string[] }).journal)
      expect(result.continue.kind).toBe('ask')
      if (result.continue.kind === 'ask') expect(result.continue.actions.length).toBeGreaterThan(0)
    })
  }

  it('in each with a Flagship, every step keeps it in a system, undamaged, with its board in order', () => {
    const watched = campaignRegistry().register(flagshipWatch)
    const flagged = files.filter((f) => f.startsWith('flagship-'))
    expect(flagged.length).toBeGreaterThan(3)
    for (const file of flagged) {
      const save = JSON.parse(readFileSync(join(DIR, file), 'utf8')) as { options: NewGameOptions; journal: string[] }
      const options = { ...save.options, modules: [FLAGSHIP_WATCH, ...(save.options.modules ?? [])] }
      const { state } = replayGame(options, save.journal, watched)
      // Not placed yet in the first, and in the last two of one game Resettled.
      const without = ['flagship-place.json', 'flagship-resettle-build.json', 'flagship-resettle-ship.json']
      expect(state.factions.some((f) => flagshipOf(checkFlagships(state), f) !== undefined) || without.includes(file), file).toBe(true)
    }
  })

  it('each is parked where its name and the README say: in a Summit, or on an event\'s stop', () => {
    const STOPS: Record<string, string> = { dice: 'roll', blight: 'blight', court: 'court', heavy: 'roll' }
    for (const file of files.filter((f) => !/^(magnate|advocate|caretaker|partisan|founder|admiral|believer|steward|blight-speaker|pirate|pathfinder|hegemon|planet-breaker|peacekeeper|pacifist|warden|kept|flagship|overlord|redeemer|guardian|naturalist|survivalist|judge|act|edicts|gate-wraith|conspirator|happy-hosts|power-bloc|planet-eater|blight-hunger|martial-law|guild-supremacy|guide-the-flock|feudal-courts|secure-freedom|consume-lore|content-riches|nonviolence|peaceful|sponsor|pilgrims|haven)-/.test(f))) {
      const { result } = loadGame(readFileSync(join(DIR, file), 'utf8'), registry)
      const types = result.continue.kind === 'ask' ? result.continue.actions.map((a) => a.type) : []
      const stop = /^crises-([a-z]+)(-fates)?\.json$/.exec(file)?.[1]
      if (stop === undefined) {
        expect(file).toMatch(/^summit-/)
        expect(types.some((t) => t.startsWith('campaign/summit-')), file).toBe(true)
      } else {
        expect(types, file).toEqual([EVENT_CONTINUE])
        expect(campaignState(result.state).step?.kind, file).toBe(STOPS[stop])
      }
    }
  })

  it('there is a stop of each kind among them', () => {
    expect(files.filter((f) => f.startsWith('crises-'))).toEqual([
      'crises-blight.json',
      'crises-court.json',
      'crises-dice.json',
      'crises-heavy-fates.json',
    ])
  })

  it('the Edicts\' one is stopped on the Imperial Demand, for the First Regent to send on', () => {
    expect(files.filter((f) => f.startsWith('edicts-'))).toEqual(['edicts-demand.json'])
    const { result } = loadGame(readFileSync(join(DIR, 'edicts-demand.json'), 'utf8'), registry)
    const { step, firstRegent } = campaignState(result.state)
    expect(result.continue.kind === 'ask' && result.continue.actions.map((a) => a.type)).toEqual([EVENT_CONTINUE])
    expect(result.continue.kind === 'ask' && result.continue.faction).toBe(firstRegent)
    expect(step).toMatchObject({ kind: 'edict', part: 'demand' })
    expect(step?.kind === 'edict' && step.lines.length).toBeGreaterThan(2)
  })

  it('the heavy one is the dice of a whole Crisis: ships beside Blight in several systems, and two Vox cards', () => {
    const { result } = loadGame(readFileSync(join(DIR, 'crises-heavy-fates.json'), 'utf8'), registry)
    const { step, lastEvent } = campaignState(result.state)
    expect(lastEvent?.outcome).toBe('crises')
    if (step?.kind !== 'roll') throw new Error('not stopped on the dice')
    expect(step.struck.length).toBeGreaterThanOrEqual(3)
    expect(step.vox.length).toBeGreaterThanOrEqual(2)
  })
})

describe('the Magnate\'s saves', () => {
  const load = (file: string) => loadGame(readFileSync(join(DIR, file), 'utf8'), registry)
  const types = (file: string): string[] => {
    const { result } = load(file)
    return result.continue.kind === 'ask' ? result.continue.actions.map((a) => a.type) : []
  }

  it('there are four, and the Magnate is blue in each', () => {
    const magnate = readdirSync(DIR).filter((f) => f.startsWith('magnate-') && !f.startsWith('magnate-resolution-')).sort()
    expect(magnate).toEqual([
      'magnate-fate-crisis.json',
      'magnate-league-gain.json',
      'magnate-summit-export.json',
      'magnate-summit-trade.json',
    ])
    for (const file of magnate) expect(campaignState(load(file).result.state).fates['blue'], file).toBe('magnate')
  })

  it('the gain: the Merchant League asks what to gain', () => {
    expect(types('magnate-league-gain.json')).toContain('campaign/league-gain')
  })

  it('the export: the Magnate has the floor and may export', () => {
    expect(types('magnate-summit-export.json')).toContain('campaign/summit-export')
  })

  it('the trade: the Magnate has the floor with resources on the card', () => {
    const { result } = load('magnate-summit-trade.json')
    expect(types('magnate-summit-trade.json')).toContain('campaign/summit-pass')
    expect(leagueTokens(result.state).length).toBeGreaterThan(0)
  })

  it('the Fate Crisis: the dice, with the Merchant League\'s Crisis ahead and resources on it', () => {
    const { result } = load('magnate-fate-crisis.json')
    expect(types('magnate-fate-crisis.json')).toEqual([EVENT_CONTINUE])
    const step = campaignState(result.state).step
    expect(step?.kind).toBe('roll')
    if (step?.kind === 'roll') expect(step.fate).toEqual([{ card: 'f03-02', holder: 'blue' }])
    expect(leagueTokens(result.state).length).toBeGreaterThan(0)
  })

  it('there are three for the Advocate, and the Advocate is blue in each', () => {
    const advocate = readdirSync(DIR).filter((f) => f.startsWith('advocate-') && !f.startsWith('advocate-resolution-')).sort()
    expect(advocate).toEqual(['advocate-attached.json', 'advocate-prelude.json', 'advocate-recover.json'])
    for (const file of advocate) expect(campaignState(load(file).result.state).fates['blue'], file).toBe('advocate')
  })

  it('the Recover: the Advocate at a Move, with Recover on offer', () => {
    const { result } = load('advocate-recover.json')
    expect(result.continue.kind === 'ask' && result.continue.faction).toBe('blue')
    const offered = result.continue.kind === 'ask' ? result.continue.actions : []
    expect(offered.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover')).toBe(true)
  })

  it('the Prelude: the Advocate holding Guild Overseers, with a Guild card\'s Prelude action open', () => {
    const { result } = load('advocate-prelude.json')
    expect(types('advocate-prelude.json')).toContain('turn/prelude-guild')
    expect(hasGuild(result.state, 'blue', GUILD_OVERSEERS)).toBe(true)
  })

  it('there are four for the Caretaker, and the Caretaker is blue in each', () => {
    const caretaker = readdirSync(DIR)
      .filter((f) => f.startsWith('caretaker-') && !f.startsWith('caretaker-resolution-'))
      .sort()
    expect(caretaker).toEqual(['caretaker-awaken.json', 'caretaker-place.json', 'caretaker-spend.json', 'caretaker-stone.json'])
    for (const file of caretaker) expect(campaignState(load(file).result.state).fates['blue'], file).toBe('caretaker')
    const stone = load('caretaker-stone.json').result.continue
    expect(stone.kind === 'ask' && stone.actions.some((a) => a.type === 'campaign/stone-take')).toBe(true)
  })

  it('there are three for the Partisan, the Partisan is blue in each, and each is parked on its ask', () => {
    const partisan = readdirSync(DIR).filter((f) => f.startsWith('partisan-') && !f.startsWith('partisan-resolution-')).sort()
    expect(partisan).toEqual(['partisan-return.json', 'partisan-seize.json', 'partisan-spy.json'])
    for (const file of partisan) expect(campaignState(load(file).result.state).fates['blue'], file).toBe('partisan')
    const parked = (file: string, test: (a: { type: string; [k: string]: unknown }) => boolean): boolean => {
      const c = load(file).result.continue
      return c.kind === 'ask' && c.actions.some(test)
    }
    expect(parked('partisan-spy.json', (a) => a.type === 'action/guild-alt' && a['alt'] === 'spy')).toBe(true)
    expect(parked('partisan-return.json', (a) => a.type === 'campaign/spy-return')).toBe(true)
    expect(parked('partisan-seize.json', (a) => a.type === 'campaign/partisan-seize')).toBe(true)
  })

  /** The Partisan's Act I Resolution card, applied from rules version 8 (docs/27 section 3). */
  it("three of the Partisan's Resolution in Act II: completed, failed, and Outrage Spreads' Crisis", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('partisan-resolution-')).sort()).toEqual([
      'partisan-resolution-completed.json',
      'partisan-resolution-crisis.json',
      'partisan-resolution-failed.json',
    ])
    const LOYAL = ['f06-05', 'f06-06', 'f06-07', 'f06-08', 'f06-09']
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['partisan-resolution-completed.json', 'partisan-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(8)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('partisan')
    }
    const completed = load('partisan-resolution-completed.json').result.state
    for (const card of LOYAL) expect(inCourt(completed, card), card).toBe(true)
    expect(locationOf(completed.courtCards, 'f06-10')).toBe(CourtPile.secured('blue'))
    const failed = load('partisan-resolution-failed.json').result.state
    for (const card of ['f06-10', 'f06-11', 'f06-12', 'f06-13', 'f06-14']) expect(inCourt(failed, card), card).toBe(true)
    expect(failed.outraged['blue'] ?? []).toEqual([])

    const { result } = load('partisan-resolution-crisis.json')
    const step = campaignState(result.state).step
    expect(step?.kind === 'court' && ['f06-13', 'f06-14'].includes(step.card)).toBe(true)
    expect(result.continue.kind === 'ask' && result.continue.actions[0]!.type).toBe(EVENT_CONTINUE)
    expect(result.state.log.some((l) => l.startsWith('Outrage Spreads: every player provokes'))).toBe(true)
  })

  /** The Magnate's Act I Resolution card, applied from rules version 9 (docs/27 section 4). */
  it("three of the Magnate's Resolution in Act II: completed, failed, and a new Cartel's steal", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('magnate-resolution-')).sort()).toEqual([
      'magnate-resolution-completed.json',
      'magnate-resolution-failed.json',
      'magnate-resolution-steal.json',
    ])
    const THREE = ['f03-04', 'f03-05', 'f03-06']
    const CARTELS = ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11']
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['magnate-resolution-completed.json', 'magnate-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(9)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('magnate')
    }
    // Completed: the three in the Court, and the Cartels set aside, then scrapped at Choose Fate.
    const completed = load('magnate-resolution-completed.json').result.state
    for (const card of THREE) expect(inCourt(completed, card), card).toBe(true)
    for (const card of CARTELS) expect(locationOf(completed.courtCards, card), card).toBe(COURT_SCRAP)
    const failed = load('magnate-resolution-failed.json').result.state
    for (const card of CARTELS) expect(inCourt(failed, card), card).toBe(true)
    for (const card of THREE) expect(locationOf(failed.courtCards, card), card).toBe(COURT_SCRAP)

    const { result } = load('magnate-resolution-steal.json')
    const offered = result.continue.kind === 'ask' ? result.continue.actions : []
    expect(
      offered.some((a) => a.type === 'turn/prelude-guild' && a['ability'] === 'cartel' && CARTELS.slice(2).includes(String(a['card']))),
    ).toBe(true)
  })

  /** The Founder's Act I Resolution card, applied from rules version 10 (docs/27 section 5). */
  it("four of the Founder's Resolution in Act II: completed, failed, Political Intrigue's Crisis and a Free build", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('founder-resolution-')).sort()).toEqual([
      'founder-resolution-completed.json',
      'founder-resolution-crisis.json',
      'founder-resolution-failed.json',
      'founder-resolution-free-build.json',
    ])
    const BOOK = 'f02-04'
    const INTRIGUES = ['f02-05', 'f02-06', 'f02-07']
    const UNIONS = ['f02-08', 'f02-09', 'f02-10', 'f02-11']
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['founder-resolution-completed.json', 'founder-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(10)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('founder')
    }
    // Completed: the Book with blue, the Intrigues in the Court, the Unions scrapped.
    const completed = load('founder-resolution-completed.json').result.state
    expect(completed.lores['blue']).toContain(BOOK)
    for (const card of INTRIGUES) expect(inCourt(completed, card), card).toBe(true)
    for (const card of UNIONS) expect(locationOf(completed.courtCards, card), card).toBe(COURT_SCRAP)
    const failed = load('founder-resolution-failed.json').result.state
    expect(failed.lores['blue'] ?? []).not.toContain(BOOK)
    for (const card of UNIONS) expect(inCourt(failed, card), card).toBe(true)
    for (const card of [BOOK, ...INTRIGUES]) expect(locationOf(failed.courtCards, card), card).toBe(COURT_SCRAP)

    const crisis = load('founder-resolution-crisis.json').result
    const step = campaignState(crisis.state).step
    expect(step?.kind === 'court' && INTRIGUES.includes(step.card)).toBe(true)
    expect(crisis.continue.kind === 'ask' && crisis.continue.actions[0]!.type).toBe(EVENT_CONTINUE)
    expect(crisis.state.log.some((l) => /^Political Intrigue: (Arrow|Crescent|Hex) rolled/.test(l))).toBe(true)

    const build = load('founder-resolution-free-build.json').result
    expect(build.continue.kind === 'ask' && build.continue.faction).toBe('blue')
    const offered = build.continue.kind === 'ask' ? build.continue.actions : []
    expect(offered.some((a) => a.type === 'campaign/free-build')).toBe(true)
  })

  it("three of the Caretaker's Resolution in Act II: completed, failed and an Unstable card's Crisis", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('caretaker-resolution-')).sort()).toEqual([
      'caretaker-resolution-completed.json',
      'caretaker-resolution-crisis.json',
      'caretaker-resolution-failed.json',
    ])
    const UNSTABLE = ['f05-08', 'f05-09', 'f05-10', 'f05-11']
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['caretaker-resolution-completed.json', 'caretaker-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(11)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('caretaker')
      // No Golem is left on the map: each went onto the Hearth, or was scrapped.
      expect(golemsInPlay(state).filter((g) => golemGate(state, g) !== undefined), file).toEqual([])
    }
    // Completed: every Golem still in play, and the four Unstable cards in the Court.
    const completed = load('caretaker-resolution-completed.json').result.state
    expect(golemsInPlay(completed)).toHaveLength(4)
    for (const card of UNSTABLE) expect(inCourt(completed, card), card).toBe(true)
    // Failed: the Unstable cards of the Golems still in play in the Court, the others scrapped.
    const failed = load('caretaker-resolution-failed.json').result.state
    const kept = golemsInPlay(failed).map((g) => UNSTABLE_OF[golemKind(g)].id)
    expect(kept.length).toBeGreaterThan(0)
    for (const card of UNSTABLE) expect(inCourt(failed, card), card).toBe(kept.includes(card))

    const crisis = load('caretaker-resolution-crisis.json').result
    const step = campaignState(crisis.state).step
    expect(step?.kind === 'court' && UNSTABLE.includes(step.card)).toBe(true)
    expect(crisis.continue.kind === 'ask' && crisis.continue.actions[0]!.type).toBe(EVENT_CONTINUE)
    expect(crisis.state.log.some((l) => /^Unstable (Harvester|Seeker|Protector|Warrior): /.test(l))).toBe(true)
  })

  it("four of the Believer's Resolution in Act II: completed, failed, Plot to Kidnap's Crisis and a placing", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('believer-resolution-')).sort()).toEqual([
      'believer-resolution-completed.json',
      'believer-resolution-crisis.json',
      'believer-resolution-failed.json',
      'believer-resolution-placing.json',
    ])
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['believer-resolution-completed.json', 'believer-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(12)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('believer')
    }
    // Completed: blue holds The Young Light, and Plot to Kidnap is in the Court.
    const completed = load('believer-resolution-completed.json').result.state
    expect(locationOf(completed.courtCards, 'f08-16')).toBe(CourtPile.secured('blue'))
    expect(inCourt(completed, 'f08-17')).toBe(true)
    // Failed: The Prodigal One and Secret Order are in the Court.
    const failed = load('believer-resolution-failed.json').result.state
    for (const card of ['f08-18', 'f08-19']) expect(inCourt(failed, card), card).toBe(true)

    const crisis = load('believer-resolution-crisis.json').result
    const step = campaignState(crisis.state).step
    expect(step?.kind === 'court' && step.card).toBe('f08-17')
    expect(crisis.continue.kind === 'ask' && crisis.continue.actions[0]!.type).toBe(EVENT_CONTINUE)
    expect(step?.kind === 'court' && attachedTo(crisis.state, step.slot)).toBe('f08-16')
    expect(crisis.state.log).toContain('Plot to Kidnap: The Young Light was taken from blue and attached to it')

    const placing = load('believer-resolution-placing.json').result
    expect(placing.continue.kind === 'ask' && placing.continue.faction).toBe('blue')
    expect(types('believer-resolution-placing.json')).toContain('campaign/place-by')
  })

  it("six of the Advocate's Resolution in Act II: completed, failed, an attach, a gain, Overseers' search and a gift", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('advocate-resolution-')).sort()).toEqual([
      'advocate-resolution-attach.json',
      'advocate-resolution-completed.json',
      'advocate-resolution-failed.json',
      'advocate-resolution-gain.json',
      'advocate-resolution-overseers.json',
      'advocate-resolution-struggle.json',
    ])
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['advocate-resolution-completed.json', 'advocate-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(13)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['blue']?.at(-1)?.fate, file).toBe('advocate')
      expect(inCourt(state, GUILD_OVERSEERS), file).toBe(true)
    }
    // Completed: the 5 Liaisons and Diplomatic Fiasco are in the Court.
    const completed = load('advocate-resolution-completed.json').result.state
    for (const card of ['f04-05', 'f04-06', 'f04-07', 'f04-08', 'f04-09', 'f04-10']) expect(inCourt(completed, card), card).toBe(true)
    // Failed: Guild Struggle and at least one Liaison are in the Court.
    const failed = load('advocate-resolution-failed.json').result.state
    expect(inCourt(failed, 'f04-11')).toBe(true)
    expect(['f04-05', 'f04-06', 'f04-07', 'f04-08', 'f04-09'].some((card) => inCourt(failed, card))).toBe(true)

    expect(types('advocate-resolution-attach.json')).toContain('campaign/liaison')
    expect(types('advocate-resolution-gain.json')).toContain('campaign/liaison-take')
    expect(types('advocate-resolution-overseers.json')).toContain('campaign/overseers-take')
    expect(types('advocate-resolution-struggle.json').filter((t) => t === 'campaign/struggle-give').length).toBeGreaterThan(1)
  })

  it("five of the Steward's Resolution in Act II: completed, failed, a spared system, Empire Falls' Crisis and a Lesser Regent", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('steward-resolution-')).sort()).toEqual([
      'steward-resolution-completed.json',
      'steward-resolution-failed.json',
      'steward-resolution-falls.json',
      'steward-resolution-lesser.json',
      'steward-resolution-spared.json',
    ])
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['steward-resolution-completed.json', 'steward-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(14)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['red']?.at(-1)?.fate, file).toBe('steward')
    }
    // Completed: Council Intrigue, Tax Collectors and Hunter Squads in the Court, the law in force.
    const completed = load('steward-resolution-completed.json').result.state
    for (const card of ['f01-05', 'f01-06', 'f01-07']) expect(inCourt(completed, card), card).toBe(true)
    expect(campaignState(completed).laws).toEqual(['f01-08'])
    // Failed: Empire Falls and the 2 Lesser Regents in the Court, and no law.
    const failed = load('steward-resolution-failed.json').result.state
    for (const card of ['f01-09', 'f01-10', 'f01-11']) expect(inCourt(failed, card), card).toBe(true)
    expect(campaignState(failed).laws).toBeUndefined()

    const spared = campaignState(load('steward-resolution-spared.json').result.state).step
    expect(spared?.kind === 'roll' && (spared.spared?.length ?? 0) > 0).toBe(true)
    const falls = load('steward-resolution-falls.json').result.state
    expect(campaignState(falls).step).toMatchObject({ kind: 'court', card: 'f01-09' })
    expect(campaignState(falls).regents).toEqual([])
    expect(types('steward-resolution-lesser.json')).toContain('campaign/lesser-regent')
  })

  it("six of the Admiral's Resolution in Act II: completed, failed, the Defectors' Crisis, the Foundries, and Rogue Admirals' Prelude and battle", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('admiral-resolution-')).sort()).toEqual([
      'admiral-resolution-completed.json',
      'admiral-resolution-defectors.json',
      'admiral-resolution-failed.json',
      'admiral-resolution-foundries.json',
      'admiral-resolution-rogue-battle.json',
      'admiral-resolution-rogue-prelude.json',
    ])
    const inCourt = (state: GameState, card: string): boolean => {
      const at = locationOf(state.courtCards, card)
      return at === CourtPile.deck() || slotsInCourt(state).some((n) => at === CourtPile.slot(n))
    }
    for (const file of ['admiral-resolution-completed.json', 'admiral-resolution-failed.json']) {
      const { state } = load(file).result
      expect(state.rulesVersion, file).toBeGreaterThanOrEqual(15)
      expect([state.act, state.chapter], file).toEqual([2, 1])
      expect(campaignState(state).resolutions['red']?.at(-1)?.fate, file).toBe('admiral')
    }
    // Completed: Honor Guard red's, the Rogue Admirals and Court Enforcers in the Court, and the
    // Foundries in force.
    const completed = load('admiral-resolution-completed.json').result.state
    expect(locationOf(completed.courtCards, 'f07-05')).toBe(CourtPile.secured('red'))
    for (const card of ['f07-06', 'f07-07', 'f07-08', 'f07-09']) expect(inCourt(completed, card), card).toBe(true)
    expect(campaignState(completed).scrappedEdicts).toBeUndefined()
    // Failed: the Foundries scrapped, the Court Enforcers and Defectors in the Court.
    const failed = load('admiral-resolution-failed.json').result.state
    for (const card of ['f07-08', 'f07-09', 'f07-10', 'f07-11']) expect(inCourt(failed, card), card).toBe(true)
    expect(campaignState(failed).scrappedEdicts).toEqual(['f07-03'])

    const defectors = load('admiral-resolution-defectors.json').result.state
    expect(campaignState(defectors).step).toMatchObject({ kind: 'court' })
    expect(['f07-10', 'f07-11']).toContain((campaignState(defectors).step as { card: string }).card)
    expect(types('admiral-resolution-foundries.json')).toContain('campaign/foundry')
    expect(campaignState(load('admiral-resolution-foundries.json').result.state).fates['red']).not.toBe('admiral')
    expect(types('admiral-resolution-rogue-prelude.json')).toContain('campaign/rogue-admirals')
    const battle = load('admiral-resolution-rogue-battle.json').result
    const offered = battle.continue.kind === 'ask' ? battle.continue.actions : []
    expect(offered.some((a) => a.type === 'battle/target' && typeof a['imperial'] === 'number')).toBe(true)
  })

  it('four of an Admiral kept for Act II: the choice, a capture that advances, Command Chaos\'s Crisis and its question', () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-admiral-')).sort()).toEqual([
      'kept-admiral-capture.json',
      'kept-admiral-choose.json',
      'kept-admiral-crisis.json',
      'kept-admiral-join.json',
    ])
    const choice = load('kept-admiral-choose.json').result
    if (choice.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(choice.continue.faction).toBe('red')
    expect(choice.continue.actions.map((a) => a['fate'])).toEqual(['admiral', 'pathfinder'])

    const secure = load('kept-admiral-capture.json').result
    if (secure.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(campaignState(secure.state).fates['red']).toBe('admiral')
    const moved = secure.continue.actions
      .filter((a) => a.type === 'action/secure')
      .map((a) => objectiveOf(secure.state, 'red')! - objectiveOf(applyExternal(secure, a, registry).state, 'red')!)
    expect(Math.max(...moved)).toBeGreaterThanOrEqual(2)

    const crisis = load('kept-admiral-crisis.json').result.state
    expect(campaignState(crisis).step).toMatchObject({ kind: 'court', card: COMMAND_CHAOS })
    const slot = slotsInCourt(crisis).find((n) => contentsOf(crisis.courtCards, CourtPile.slot(n)).includes(COMMAND_CHAOS))!
    expect(attachedCards(crisis, slot)).toContain(IMPERIAL_OFFICERS)

    const join = load('kept-admiral-join.json').result
    if (join.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction, actions } = join.continue
    expect(campaignState(join.state).regents).not.toContain(faction)
    const joined = applyExternal(join, actions.find((a) => a.type === 'campaign/chaos-join')!, registry)
    expect(campaignState(joined.state).regents).toContain(faction)
    expect(locationOf(joined.state.courtCards, COMMAND_CHAOS)).toBe(CourtPile.deck())
  })

  it("four of a Steward kept for Act II: the choice, the Quorum's Demand, and its Action and Policy each asked of a Regent who is not First Regent", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-steward-')).sort()).toEqual([
      'kept-steward-action.json',
      'kept-steward-choose.json',
      'kept-steward-demand.json',
      'kept-steward-policy.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const choice = parked('kept-steward-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['steward', 'warden'])

    const demand = parked('kept-steward-demand.json')
    expect(edictInForce(demand.state, IMPERIAL_QUORUM)).toBe(true)
    expect(campaignState(demand.state).step).toMatchObject({ kind: 'edict', part: 'demand', firstRegent: 'red', by: 'red' })
    expect([quorumCount(demand.state, 'Starport').most, quorumCount(demand.state, 'City').most]).toEqual(['yellow', 'blue'])
    const next = applyExternal(demand.result, demand.actions[0]!, registry)
    expect(next.continue.kind === 'ask' && [next.continue.faction, next.continue.actions[0]!.type]).toEqual(['yellow', 'campaign/imperial-action'])

    const action = parked('kept-steward-action.json')
    expect(action.actions.map((a) => a.type)).toEqual(['campaign/imperial-action', 'campaign/quorum-pass'])
    expect(quorumCount(action.state, 'Starport').most).toBe(action.faction)
    expect(campaignState(action.state).firstRegent).not.toBe(action.faction)

    const policy = parked('kept-steward-policy.json')
    // They hold Oath of Peace, so Escalation may change to Peace and not to War.
    expect(policy.actions.map((a) => [a.type, a['to']])).toEqual([
      ['campaign/policy-leave', undefined],
      ['campaign/policy-switch', 'peace'],
    ])
    expect(quorumCount(policy.state, 'City').most).toBe(policy.faction)
    expect(campaignState(policy.state).firstRegent).not.toBe(policy.faction)
  })

  it("four of a Partisan kept for Act II: the choice, a lead with the initiative, a rival's seize under the law, and People's Hero", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-partisan-')).sort()).toEqual([
      'kept-partisan-choose.json',
      'kept-partisan-hero.json',
      'kept-partisan-lead.json',
      'kept-partisan-seize.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const choice = parked('kept-partisan-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['partisan', 'pathfinder'])

    const lead = parked('kept-partisan-lead.json')
    expect(lead.faction).toBe('red')
    expect(lawInForce(lead.state, PARTISAN_SEIZING_LAW)).toBe(true)
    const led = applyExternal(lead.result, lead.actions.find((a) => a.type === 'turn/lead')!, registry)
    expect([objectiveOf(lead.state, 'red'), objectiveOf(led.state, 'red')]).toEqual([14, 13])

    const seize = parked('kept-partisan-seize.json')
    expect(seize.faction).toBe('yellow')
    expect([...new Set(seize.actions.map((a) => a.type))]).toEqual(['campaign/partisan-seize', 'turn/skip-seize'])
    expect(contentsOf(seize.state.cards, CardLocation.hand('yellow')).length).toBeGreaterThan(0)

    const hero = parked('kept-partisan-hero.json')
    expect(hero.faction).toBe('red')
    expect(hero.actions.map((a) => a['label'])).toEqual(['Clear Material Outrage', 'Clear none'])
    expect(heroOutrages(hero.state, 'red').filter((o) => !o.open && o.mine > 0).length).toBeGreaterThan(0)
    const cleared = applyExternal(hero.result, hero.actions[0]!, registry)
    expect([objectiveOf(hero.state, 'red'), objectiveOf(cleared.state, 'red')]).toEqual([4, 1])
  })

  it("five of an Advocate kept for Act II: the choice, the Demand, a rival's answer, a deal waiting for consent, and one to force", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-advocate-')).sort()).toEqual([
      'kept-advocate-answer.json',
      'kept-advocate-choose.json',
      'kept-advocate-consent.json',
      'kept-advocate-demand.json',
      'kept-advocate-force.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const choice = parked('kept-advocate-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['advocate', 'pathfinder'])

    const demand = parked('kept-advocate-demand.json')
    expect(demand.faction).toBe('red')
    expect(edictInForce(demand.state, ADVOCATES_DEMAND)).toBe(true)
    expect(lawInForce(demand.state, GUILD_NEGOTIATIONS)).toBe(true)
    const named = demand.actions.filter((a) => a.type === 'campaign/advocate-name')
    expect(new Set(named.map((a) => a['rival'])).size).toBe(2)
    expect(demandCards(demand.state, 'red').length).toBe(named.length + 1)

    const answer = parked('kept-advocate-answer.json')
    expect(answer.actions.map((a) => a.type)).toEqual(['campaign/advocate-give', 'campaign/advocate-keep'])
    const card = String(answer.actions[0]!['card'])
    const [given, kept] = answer.actions.map((a) => applyExternal(answer.result, a, registry).state)
    expect([securedCards(given!, 'red').includes(card), securedCards(kept!, answer.faction).includes(card)]).toEqual([true, true])

    const consent = parked('kept-advocate-consent.json')
    expect(consent.faction).toBe('red')
    const deal = campaignState(consent.state).summit!.deal!
    expect([deal.by, deal.with]).not.toContain('red')
    expect(deal).toMatchObject({ offered: true, waiting: ['red'] })
    expect(consent.actions.map((a) => a.type)).toEqual(['campaign/summit-consent', 'campaign/summit-withhold'])

    const force = parked('kept-advocate-force.json')
    expect(force.faction).not.toBe('red')
    const guild = force.actions.filter((a) => a['consent'] === 'red')
    expect(guild.map((a) => a['paid'] === true).sort()).toEqual([false, true])
    const paid = applyExternal(force.result, guild.find((a) => a['paid'] === true)!, registry)
    const moved = (guild[0]!['item'] as { card: string }).card
    expect(securedCards(paid.state, force.faction)).toContain(moved)
  })

  it("six of a Caretaker kept for Act II: the choice, a lore card to secure, Librarians' draw and its Crisis, a deal, and a Golem to force", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-caretaker-')).sort()).toEqual([
      'kept-caretaker-choose.json',
      'kept-caretaker-crisis.json',
      'kept-caretaker-deal.json',
      'kept-caretaker-draw.json',
      'kept-caretaker-force.json',
      'kept-caretaker-secure.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const isLore = (id: string): boolean => courtCard(id).kind === 'lore'
    const choice = parked('kept-caretaker-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['caretaker', 'peacekeeper'])

    const secure = parked('kept-caretaker-secure.json')
    expect(secure.faction).toBe('red')
    expect(lawInForce(secure.state, KNOWLEDGE_SET_FREE)).toBe(true)
    const take = secure.actions.find((a) => a.type === 'action/secure' && attachedCards(secure.state, a['slot'] as number).some(isLore))!
    const taken = applyExternal(secure.result, take, registry).state
    expect(objectiveOf(taken, 'red')).toBe(objectiveOf(secure.state, 'red')! - 2)

    const draw = parked('kept-caretaker-draw.json')
    expect(hasGuild(draw.state, draw.faction, LIBRARIANS)).toBe(true)
    expect(draw.actions.map((a) => a.type)).toEqual(['campaign/librarians-draw', 'action/skip'])
    const slot = draw.actions[0]!['slot'] as number
    const attached = attachedCards(applyExternal(draw.result, draw.actions[0]!, registry).state, slot)
    expect(attached.filter(isLore)).toHaveLength(1)

    const crisis = parked('kept-caretaker-crisis.json')
    expect(hasGuild(crisis.state, crisis.faction, LIBRARIANS)).toBe(true)
    expect(new Set(crisis.actions.map((a) => a.type))).toEqual(new Set(['campaign/librarians-attach']))
    const to = crisis.actions[0]!['slot'] as number
    expect(attachedCards(applyExternal(crisis.result, crisis.actions[0]!, registry).state, to)).toContain(LIBRARIANS)

    const deal = parked('kept-caretaker-deal.json')
    const { items } = campaignState(deal.state).summit!.deal!
    expect(items.map((item) => item.kind)).toEqual(expect.arrayContaining(['lore', 'golem']))
    const agreed = applyExternal(deal.result, deal.actions.find((a) => a.type === 'campaign/summit-accept')!, registry).state
    for (const item of items) if (item.kind === 'lore') expect(agreed.lores[item.to]).toContain(item.card)

    const force = parked('kept-caretaker-force.json')
    const golem = force.actions.find((a) => (a['item'] as { kind: string } | undefined)?.kind === 'golem')!
    const item = golem['item'] as { golem: string }
    expect(golemsHeld(applyExternal(force.result, golem, registry).state, force.faction)).toContain(item.golem)
  })

  it('five of a Believer kept for Act II: the choice, a lead, a declaration with ambitions closed, Set Doctrine, and a win with an Ideal', () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-believer-')).sort()).toEqual([
      'kept-believer-choose.json',
      'kept-believer-declare.json',
      'kept-believer-doctrine.json',
      'kept-believer-lead.json',
      'kept-believer-win.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const choice = parked('kept-believer-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['believer', 'pacifist'])

    const lead = parked('kept-believer-lead.json')
    const sides = lead.actions.filter((a) => a.type === 'turn/lead' && String(a['card']).startsWith('Faithful-')).map((a) => a['suit'])
    expect(new Set(sides)).toEqual(new Set([faithInForce(lead.state)!.doctrine]))

    const declare = parked('kept-believer-declare.json')
    const before = faithInForce(declare.state)!
    const offered = declare.actions.flatMap((a) => (a.type === 'ambition/declare' ? [a['ambition'] as Ambition] : []))
    const closed = declare.state.ambitions.filter((a) => closedByIdeal(declare.state, declare.faction, a) !== undefined)
    expect(closed.length).toBeGreaterThan(0)
    expect([...offered, ...closed].sort()).toEqual([...declare.state.ambitions].sort())
    const open = offered.find((a) => before.ideals[a] === undefined)!
    const declared = applyExternal(declare.result, declare.actions.find((a) => a['ambition'] === open)!, registry).state
    expect(faithInForce(declared)!.ideals).toEqual({ ...before.ideals, [open]: before.doctrine })

    const doctrine = parked('kept-believer-doctrine.json')
    expect(doctrine.faction).toBe('red')
    const turn = doctrine.actions.find((a) => a['side'] !== faithInForce(doctrine.state)!.doctrine)!
    expect(faithInForce(applyExternal(doctrine.result, turn, registry).state)!.doctrine).toBe(turn['side'])

    const win = parked('kept-believer-win.json')
    expect(win.actions).toHaveLength(1)
    expect(objectiveOf(applyExternal(win.result, win.actions[0]!, registry).state, 'red')).toBe(objectiveOf(win.state, 'red')! - 5)
  })

  it('five of a Magnate kept for Act II: the choice, a Monopoly gained, a chapter that pays for them, a consent, and one forced', () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-magnate-')).sort()).toEqual([
      'kept-magnate-choose.json',
      'kept-magnate-consent.json',
      'kept-magnate-force.json',
      'kept-magnate-gain.json',
      'kept-magnate-score.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const choice = parked('kept-magnate-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['magnate', 'pacifist'])

    const gain = parked('kept-magnate-gain.json')
    expect(gain.actions).toHaveLength(1)
    const gained = applyExternal(gain.result, gain.actions[0]!, registry).state
    expect([monopolist(gain.state, 'Weapon'), monopolist(gained, 'Weapon')]).toEqual([undefined, 'red'])
    expect(objectiveOf(gained, 'red')).toBe(objectiveOf(gain.state, 'red')! - 1)

    const score = parked('kept-magnate-score.json')
    expect(score.actions).toHaveLength(1)
    const held = monopoliesOf(score.state, 'red').length
    expect(held).toBeGreaterThan(0)
    expect(objectiveOf(applyExternal(score.result, score.actions[0]!, registry).state, 'red')).toBe(objectiveOf(score.state, 'red')! - held)

    const consent = parked('kept-magnate-consent.json')
    expect(consent.faction).toBe('red')
    expect(consent.actions.map((a) => a.type)).toEqual(['campaign/summit-consent', 'campaign/summit-withhold'])
    const given = applyExternal(consent.result, consent.actions[0]!, registry).state
    expect(given.resources).not.toEqual(consent.state.resources)
    expect(applyExternal(consent.result, consent.actions[1]!, registry).state.resources).toEqual(consent.state.resources)

    const force = parked('kept-magnate-force.json')
    const paid = force.actions.find((a) => a['consent'] === 'red' && a['paid'] === true)!
    const { resource } = paid['item'] as { resource: Resource }
    expect(monopolist(force.state, resource)).toBe('red')
    const taken = applyExternal(force.result, paid, registry).state
    expect(resourcesHad(taken, force.faction, resource)).toBe(resourcesHad(force.state, force.faction, resource) + 1)
  })

  it('seven of a Founder kept for Act II: the choice, the marker, an Armistice attached and one secured, a Disgrace, and two scorings', () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('kept-founder-')).sort()).toEqual([
      'kept-founder-attach.json',
      'kept-founder-beaten.json',
      'kept-founder-choose.json',
      'kept-founder-disgrace.json',
      'kept-founder-mark.json',
      'kept-founder-move.json',
      'kept-founder-score.json',
    ])
    const parked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, state: result.state, faction: result.continue.faction, actions: result.continue.actions }
    }
    const answered = ({ result, actions }: ReturnType<typeof parked>, i = 0) => applyExternal(result, actions[i]!, registry)
    const choice = parked('kept-founder-choose.json')
    expect(choice.faction).toBe('red')
    expect(choice.actions.map((a) => a['fate'])).toEqual(['founder', 'planet-breaker'])

    const mark = parked('kept-founder-mark.json')
    expect([mark.faction, mark.actions.map((a) => a.type)]).toEqual(['red', ['campaign/commonwealth-mark', 'action/skip']])
    expect([commonwealthOn(mark.state), commonwealthOn(answered(mark).state)]).toEqual([undefined, 'Tycoon'])

    const attach = parked('kept-founder-attach.json')
    expect(attach.faction).toBe(callerForArmistice(attach.state))
    expect([armisticeStands(attach.state), armisticeStands(answered(attach).state)]).toEqual([false, true])

    const moving = parked('kept-founder-move.json')
    const slot = (moving.actions[0]!['then'] as Action)['slot'] as number
    expect(armisticeAt(moving.state, slot)).toBeDefined()
    const agents = contentsOf(moving.state.figures, Location.court(slot)).length
    let after = moving.result
    for (let i = 0; i < agents; i++) {
      if (after.continue.kind !== 'ask') throw new Error('the agents stopped being asked about')
      after = applyExternal(after, after.continue.actions[0]!, registry)
    }
    expect(contentsOf(after.state.figures, Location.court(slot))).toEqual([])
    expect(armisticeAt(after.state, slot)).toBeUndefined()

    const disgrace = parked('kept-founder-disgrace.json')
    expect(disgrace.actions.every((a) => a.type !== 'battle/roll' || a['enemy'] === 'free')).toBe(true)
    expect(membersOf(disgrace.state)).toContain(disgrace.faction)

    const score = parked('kept-founder-score.json')
    expect(score.actions).toHaveLength(1)
    expect(commonwealthOn(score.state)).toBe('Warlord')
    // 6 for the Commonwealth's three Members, and the Free cities as the chapter ends.
    const scored = answered(score).state
    expect(objectiveOf(scored, 'red')).toBe(objectiveOf(score.state, 'red')! - 6 - freedCities(scored))

    const beaten = parked('kept-founder-beaten.json')
    expect(beaten.actions).toHaveLength(1)
    expect(membersOf(beaten.state)).not.toContain('blue')
    // The act ends with it, and halves everyone's Power.
    expect(answered(beaten).state.log).toContain('blue won Empath against the Commonwealth for 26 power')
  })

  it('two for the Admiral, blue: Use Imperial Foundries with a ship to replace, and Imperial ships to move alone', () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('admiral-') && !f.startsWith('admiral-resolution-'))).toEqual([
      'admiral-alone.json',
      'admiral-foundry.json',
    ])
    const { result } = load('admiral-foundry.json')
    expect(campaignState(result.state).fates['blue']).toBe('admiral')
    const offered = result.continue.kind === 'ask' ? result.continue.actions : []
    expect(result.continue.kind === 'ask' && result.continue.faction).toBe('blue')
    expect(offered.some((a) => a.type === 'campaign/foundry' && a['ship'] !== undefined)).toBe(true)
    const alone = load('admiral-alone.json').result
    expect(campaignState(alone.state).fates['blue']).toBe('admiral')
    expect(alone.continue.kind === 'ask' && alone.continue.faction).toBe('blue')
    expect(types('admiral-alone.json')).toContain('campaign/imperial-pick')
  })

  it("three for the Believer, blue: Teach on offer, a lead with a Faithful card's two sides, and a declaration Faithful Disciples adds to", () => {
    expect(readdirSync(DIR).filter((f) => f.startsWith('believer-') && !f.startsWith('believer-resolution-'))).toEqual([
      'believer-disciples.json',
      'believer-lead.json',
      'believer-teach.json',
    ])
    const teach = load('believer-teach.json').result
    expect(campaignState(teach.state).fates['blue']).toBe('believer')
    expect(teach.continue.kind === 'ask' && teach.continue.faction).toBe('blue')
    const offered = teach.continue.kind === 'ask' ? teach.continue.actions : []
    expect(offered.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'teach')).toBe(true)
    const lead = load('believer-lead.json').result
    expect(campaignState(lead.state).fates['blue']).toBe('believer')
    const leads = lead.continue.kind === 'ask' ? lead.continue.actions.filter((a) => a.type === 'turn/lead') : []
    const sides = leads.filter((a) => String(a['card']).startsWith('Faithful-')).map((a) => a['suit'])
    expect(sides).toEqual(expect.arrayContaining(['Zeal', 'Wisdom']))
    const disciples = load('believer-disciples.json').result
    const declares = disciples.continue.kind === 'ask' ? disciples.continue.actions.filter((a) => a.type === 'ambition/declare') : []
    expect(disciples.continue.kind === 'ask' && disciples.continue.faction).toBe('blue')
    // Which ambition it is depends on where the walk parked: the builder keeps any that gains the pip.
    const blessed = declares.filter((a) =>
      applyExternal(disciples, a, registry).state.log.includes('blue gained one more action pip with Faithful Disciples'),
    )
    expect(blessed.length).toBeGreaterThan(0)
  })

  it('the Awaken, a spend and a pass-on: each parked on its ask', () => {
    const awaken = load('caretaker-awaken.json').result
    const offered = awaken.continue.kind === 'ask' ? awaken.continue.actions : []
    expect(awaken.continue.kind === 'ask' && awaken.continue.faction).toBe('blue')
    expect(offered.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'awaken')).toBe(true)
    expect(types('caretaker-spend.json')).toContain('campaign/golem-spend')
    expect(types('caretaker-place.json')).toContain('campaign/golem-place')
  })

  it('the attached card: a Secure on offer of a Court card with a card attached to it', () => {
    const { result } = load('advocate-attached.json')
    const offered = result.continue.kind === 'ask' ? result.continue.actions : []
    const slots = offered.filter((a) => a.type === 'action/secure').map((a) => a['slot'] as number)
    expect(slots.some((n) => attachedTo(result.state, n) !== undefined)).toBe(true)
  })

  it('the end of Act I: every choice ends the act, with a Resolution for each of the four fates', () => {
    const { result } = load('act-end.json')
    const offered = result.continue.kind === 'ask' ? result.continue.actions : []
    expect(offered.length).toBeGreaterThan(0)
    expect(campaignState(result.state).dealUnbuiltFates).toBe(true)
    for (const action of offered) {
      const next = chooseOn(applyExternal(result, action, registry), registry)
      // The fates chosen, the game stops between the acts.
      expect(next.continue.kind === 'ask' && next.continue.actions.map((a) => a.type)).toEqual(['campaign/act-setup'])
      expect(Object.keys(campaignState(next.state).resolutions).sort()).toEqual(['blue', 'red', 'white', 'yellow'])
      expect(Object.keys(campaignState(next.state).nextFates).sort()).toEqual(['blue', 'red', 'white', 'yellow'])
    }
  })

  it('the same game on the first choice of a fate for Act II, between two cards', () => {
    const { result } = load('act-choose-fate.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.actions.map((a) => a.type)).toEqual(['campaign/choose-fate', 'campaign/choose-fate'])
    expect(result.continue.faction).toBe(result.state.initiativeOrder[0])
  })

  it('Act II under the development option: the stop between the acts, and the same game in its first chapter', () => {
    const begin = load('act-two-begin.json').result
    if (begin.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(campaignState(begin.state).dealUnbuiltFates).toBe(true)
    expect(begin.continue.actions.map((a) => a['label'])).toEqual(['Begin Act II'])
    expect(begin.continue.faction).toBe(begin.state.initiativeOrder[0])

    const chapter = load('act-two-chapter-one.json').result
    expect(chapter.state.act).toBe(2)
    expect(chapter.state.chapter).toBe(1)
    expect(chapter.state.ambitionable.map((m) => `${m.high}/${m.low}`)).toEqual(['3/2', '5/3', '4/2'])
    expect(chapter.state.journal.slice(0, begin.state.journal.length)).toEqual(begin.state.journal)
    // The fates chosen between the acts are the ones played, and a Blight Speaker among them set up.
    expect(campaignState(chapter.state).fates).toEqual(campaignState(begin.state).nextFates)
    const speaker = chapter.state.factions.find((f) => campaignState(chapter.state).fates[f] === 'blight-speaker')
    if (speaker !== undefined) expect(hasGuild(chapter.state, speaker, SPORE_SHIPS)).toBe(true)
  })

  it('Act III under the development option: a fate to keep, the stop before the act, and the last question', () => {
    const choose = load('act-three-choose.json').result
    if (choose.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction } = choose.continue
    expect(choose.state.act).toBe(2)
    expect(choose.continue.actions.every((a) => a.type === 'campaign/choose-fate')).toBe(true)
    expect(choose.continue.actions.map((a) => a['fate'])).toContain(campaignState(choose.state).fates[faction])

    const begin = load('act-three-begin.json').result
    if (begin.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(begin.continue.actions.map((a) => a['label'])).toEqual(['Begin Act III'])
    expect(begin.state.journal.slice(0, choose.state.journal.length)).toEqual(choose.state.journal)

    const end = load('act-three-end.json').result
    if (end.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect([end.state.act, end.state.chapter]).toEqual([3, 4])
    expect(campaignState(end.state).fates).toEqual(campaignState(begin.state).nextFates)
    for (const action of end.continue.actions) {
      const over = applyExternal(end, action, registry)
      expect(over.continue).toMatchObject({ kind: 'gameOver', winners: [finalRanking(over.state)[0]] })
    }
  })

  it("the Blight Speaker's setup: its player at the first of 2 ships to scrap, the card and the marker given", () => {
    const { result } = load('blight-speaker-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const speaker = result.continue.faction
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[speaker]).toBe('blight-speaker')
    expect(result.continue.actions.every((a) => a.type === 'campaign/blight-speaker-scrap' && a['left'] === 2)).toBe(true)
    expect(hasGuild(result.state, speaker, SPORE_SHIPS)).toBe(true)
    expect(objectiveOf(result.state, speaker)).toBe(14)
  })

  it("Spore Ships' Spawn: the Blight Speaker at a Build in Act II, with Spawn on offer", () => {
    const { result } = load('blight-speaker-spawn.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const speaker = result.continue.faction
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[speaker]).toBe('blight-speaker')
    expect(result.continue.actions.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'spawn')).toBe(true)
    expect(spawnSystems(result.state, speaker).length).toBeGreaterThan(0)
    expect(objectiveOf(result.state, speaker)).toBeGreaterThan(0)
  })

  it("the Pirate's setup: a game of two in Act II with no option, the Pirate asked for its Flagship's system", () => {
    const { options, result } = load('pirate-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pirate = result.continue.faction
    expect(options.factions).toHaveLength(2)
    expect(campaignState(result.state).dealUnbuiltFates).toBe(false)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[pirate]).toBe('pirate')
    expect(result.continue.actions.every((a) => a.type === 'campaign/flagship-place')).toBe(true)
    expect(hasGuild(result.state, pirate, PIRATE_FLEET)).toBe(true)
    expect(result.state.lores[pirate]).toContain(PIRATE_HOARD)
    expect(objectiveOf(result.state, pirate)).toBe(24)
  })

  it("the Pirate Hoard's question: a stolen resource in the Pirate's open slot, the Hoard or the slot", () => {
    const { result } = load('pirate-stash.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pirate = result.continue.faction
    expect(campaignState(result.state).fates[pirate]).toBe('pirate')
    expect(result.continue.actions.map((a) => [a.type, a['into']])).toEqual([
      ['campaign/pirate-stash', 'hoard'],
      ['campaign/pirate-stash', 'slot'],
    ])
    const onto = applyExternal(result, result.continue.actions[0]!, registry)
    expect(hoardTokens(onto.state, pirate)).toContain(result.continue.actions[0]!['token'])
  })

  it('the Pirate Fleet: the Pirate choosing dice where only the Fleet opens raid dice, on its terms', () => {
    const { result } = load('pirate-fleet.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pirate = result.continue.faction
    expect(campaignState(result.state).fates[pirate]).toBe('pirate')
    const rolls = result.continue.actions.filter((a) => a.type === 'battle/roll')
    const raiding = rolls.filter((a) => Number(a['raid']) > 0)
    expect(raiding.length).toBeGreaterThan(0)
    expect(raiding.every((a) => a['limited'] === true)).toBe(true)
    // The game the seeded play found with the most raid dice open: more than one, whatever the deal.
    expect(Math.max(...raiding.map((a) => Number(a['raid'])))).toBeGreaterThanOrEqual(3)
  })

  it("the Pathfinder's secret: a game of three in Act II with no option, the player to its right asked for a planet", () => {
    const { options, result } = load('pathfinder-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const chooser = result.continue.faction
    const search = portalSearch(result.state)!
    expect(options.factions).toHaveLength(3)
    expect(campaignState(result.state).dealUnbuiltFates).toBe(false)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[search.pathfinder]).toBe('pathfinder')
    expect(chooser).toBe(search.chooser)
    expect(chooser).toBe(playerToTheRight(result.state, search.pathfinder))
    expect(search.planet).toBeUndefined()
    expect(result.continue.actions.every((a) => a.type === 'campaign/pathfinder-secret')).toBe(true)
    expect(result.continue.actions).toHaveLength(18)
    expect(objectiveOf(result.state, search.pathfinder)).toBe(8)
    expect(flagshipOf(result.state, search.pathfinder)).toBeDefined()
  })

  it("the Pathfinder's search: a Prelude with Uncovering Clues on offer at the Flagship's planet", () => {
    const { result } = load('pathfinder-search.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pathfinder = result.continue.faction
    const offers = result.continue.actions.filter((a) => a.type === 'campaign/pathfinder-search')
    expect(campaignState(result.state).fates[pathfinder]).toBe('pathfinder')
    expect(offers.length).toBeGreaterThan(0)
    expect(offers.every((a) => a['system'] === flagshipSystem(result.state, pathfinder))).toBe(true)
    expect(portalSearch(result.state)!.clues.length).toBeGreaterThan(0)
    const after = applyExternal(result, offers[0]!, registry)
    expect(after.state.log.slice(result.state.log.length)[0]).toMatch(/ on Uncovering Clues to search /)
  })

  it("the Hegemon's setup: a game of four in Act II with no option, its player at the first of 4 ships to scrap", () => {
    const { options, result } = load('hegemon-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const hegemon = result.continue.faction
    expect(options.factions).toHaveLength(4)
    expect(campaignState(result.state).dealUnbuiltFates).toBe(false)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[hegemon]).toBe('hegemon')
    expect(result.continue.actions.every((a) => a.type === 'campaign/hegemon-scrap' && a['left'] === 4)).toBe(true)
    expect(result.state.lores[hegemon]).toContain(SONG_OF_THE_BANNER)
    expect(bannersInSupply(result.state, hegemon)).toHaveLength(8)
    expect(objectiveOf(result.state, hegemon)).toBe(14)
    // Replenished to 6 ships on the map.
    const ships = result.state.board.systems.flatMap((s) =>
      contentsOf(result.state.figures, `system:${s}`).filter((id) => parseFigureId(id).color === hegemon && parseFigureId(id).piece === 'Ship'),
    )
    expect(ships.length).toBeGreaterThanOrEqual(6)
  })

  it("Planting Banners: the Hegemon at a Prelude, a Banner to plant at the Flagship's planet", () => {
    const { result } = load('hegemon-plant.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const hegemon = result.continue.faction
    const plants = result.continue.actions.filter((a) => a.type === 'campaign/hegemon-plant')
    expect(campaignState(result.state).fates[hegemon]).toBe('hegemon')
    expect(plants.map((a) => a['system'])).toEqual([flagshipSystem(result.state, hegemon)])
    expect(bannersOnMap(result.state)).toBeGreaterThan(0)
    const after = applyExternal(result, plants[0]!, registry)
    expect(bannersOnMap(after.state)).toBe(bannersOnMap(result.state) + 1)
  })

  it('Song of the Banner: the Hegemon at a Build with Call Bodies on offer, Banners on the map', () => {
    const { result } = load('hegemon-song.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const hegemon = result.continue.faction
    expect(campaignState(result.state).fates[hegemon]).toBe('hegemon')
    const call = result.continue.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'bodies')
    expect(call).toBeDefined()
    expect(bannersOnMap(result.state)).toBeGreaterThanOrEqual(2)
    const asked = applyExternal(result, call!, registry)
    const picks = asked.continue.kind === 'ask' ? asked.continue.actions.filter((a) => a.type === 'campaign/hegemon-bodies') : []
    expect(picks.map((a) => a['system']).sort()).toEqual([...bannerSystems(result.state)].sort())
  })

  it("the Planet Breaker's setup: a game of three in Act II, a Fragment on each planet of the symbol rolled, its Flagship to place", () => {
    const { options, result } = load('planet-breaker-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(options.factions).toHaveLength(3)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[breaker]).toBe('planet-breaker')
    expect(planetBreakerOf(result.state)).toBe(breaker)
    expect(result.continue.actions.every((a) => a.type === 'campaign/flagship-place')).toBe(true)
    const fragments = fragmentsOnMap(result.state)
    expect(fragments).toHaveLength(FRAGMENTS)
    expect(new Set(fragments.map((s) => system(s).symbol)).size).toBe(1)
    expect(hasGuild(result.state, breaker, SYCOPHANTS)).toBe(true)
    expect(objectiveOf(result.state, breaker)).toBe(12)
  })

  it('Repair Hammer: the Planet Breaker at a Repair with it on offer; taken, a Fragment leaves the map and the objective moves', () => {
    const { result } = load('planet-breaker-repair.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(planetBreakerOf(result.state)).toBe(breaker)
    const hammer = result.continue.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'hammer')
    expect(hammer).toBeDefined()
    const asked = applyExternal(result, hammer!, registry)
    const picks = asked.continue.kind === 'ask' ? asked.continue.actions.filter((a) => a.type === 'campaign/planet-breaker-repair') : []
    expect(picks.length).toBeGreaterThan(0)
    for (const pick of picks) expect(rules(result.state, breaker, pick['system'] as SystemId)).toBe(true)
    const after = applyExternal(asked, picks[0]!, registry)
    expect(fragmentsOnMap(after.state)).toHaveLength(fragmentsOnMap(result.state).length - 1)
    expect(objectiveOf(after.state, breaker)).toBe(objectiveOf(result.state, breaker)! - 1)
  })

  it("Sycophants: the Planet Breaker asked for a planet of the Outrage's type, or to decline", () => {
    const { result } = load('planet-breaker-sycophants.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(planetBreakerOf(result.state)).toBe(breaker)
    const types = result.continue.actions.map((a) => a.type)
    expect(types).toContain('campaign/planet-breaker-sycophants')
    expect(types.filter((t) => t === 'campaign/planet-breaker-decline')).toHaveLength(1)
    expect(new Set(types)).toEqual(new Set(['campaign/planet-breaker-sycophants', 'campaign/planet-breaker-decline']))
  })

  it("Sycophants' Prelude: the Planet Breaker at a Prelude with the card's 3 ships on offer", () => {
    const { result } = load('planet-breaker-prelude.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(planetBreakerOf(result.state)).toBe(breaker)
    const offer = result.continue.actions.find((a) => a.type === 'turn/prelude-guild' && a['card'] === SYCOPHANTS)
    expect(offer).toBeDefined()
    expect(offer!['ability']).toBe('ships')
  })

  it('Prepare: the Planet Breaker holding the Planet Hammer at a Build with it on offer; taken, the Hammer token is placed', () => {
    const { result } = load('planet-breaker-prepare.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(planetBreakerOf(result.state)).toBe(breaker)
    expect(hasLore(result.state, breaker, PLANET_HAMMER)).toBe(true)
    expect(fragmentsOnMap(result.state)).toEqual([])
    const prepare = result.continue.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'prepare')
    expect(prepare).toBeDefined()
    const asked = applyExternal(result, prepare!, registry)
    const picks = asked.continue.kind === 'ask' ? asked.continue.actions.filter((a) => a.type === 'campaign/planet-breaker-prepare') : []
    expect(picks.length).toBeGreaterThan(0)
    for (const pick of picks) expect(rules(result.state, breaker, pick['system'] as SystemId)).toBe(true)
    const after = applyExternal(asked, picks[0]!, registry)
    expect(hammerToken(after.state)).toBe(picks[0]!['system'])
  })

  it('Break World: on offer at a Battle on a later turn, at the Hammer token the Planet Breaker controls', () => {
    const { result } = load('planet-breaker-break.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const breaker = result.continue.faction
    expect(planetBreakerOf(result.state)).toBe(breaker)
    const token = hammerToken(result.state)
    expect(token).toBeDefined()
    expect(rules(result.state, breaker, token!)).toBe(true)
    expect(result.continue.actions.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'break')).toBe(true)
  })

  it("Breaking Worlds' battles: a rival with ships there asked to battle the Planet Breaker first, or Decline", () => {
    const { result } = load('planet-breaker-rivals.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const rival = result.continue.faction
    const breaker = planetBreakerOf(result.state)!
    expect(rival).not.toBe(breaker)
    const token = hammerToken(result.state)!
    const targets = result.continue.actions.filter((a) => a.type === 'battle/target')
    expect(targets.length).toBeGreaterThan(0)
    for (const t of targets) expect([t['faction'], t['system'], t['enemy']]).toEqual([rival, token, breaker])
    expect(result.continue.actions.filter((a) => a.type === 'campaign/planet-breaker-hold')).toHaveLength(1)
  })

  it('a planet broken: its Broken World with no slots, and the Refugees card of its type out of the box', () => {
    const { result } = load('planet-breaker-broken.json')
    const [broken] = brokenWorlds(result.state)
    expect(broken).toBeDefined()
    expect(freeSlots(result.state, broken!)).toBe(0)
    expect(hammerToken(result.state)).toBeUndefined()
    const card = REFUGEES.find((c) => courtCard(c).suit === planetResource(result.state, broken!))!
    const inCourt = slotsInCourt(result.state).some((n) => contentsOf(result.state.courtCards, CourtPile.slot(n)).includes(card))
    expect(inCourt || contentsOf(result.state.courtCards, CourtPile.deck())[0] === card).toBe(true)
  })

  it('Resettle: a rival holding a Refugees card at a Build with it on offer; taken, a Free city and the card tucked back', () => {
    const { result } = load('planet-breaker-resettle.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const holder = result.continue.faction
    const offer = result.continue.actions.find((a) => a.type === 'action/guild-alt' && String(a['alt']).startsWith('resettle-'))
    expect(offer).toBeDefined()
    const card = String(offer!['alt']).slice('resettle-'.length)
    expect(hasGuild(result.state, holder, card)).toBe(true)
    const asked = applyExternal(result, offer!, registry)
    const picks = asked.continue.kind === 'ask' ? asked.continue.actions.filter((a) => a.type === 'campaign/planet-breaker-resettle') : []
    expect(picks.length).toBeGreaterThan(0)
    for (const pick of picks) expect(planetResource(result.state, pick['system'] as SystemId)).toBe(courtCard(card).suit)
    const at = picks[0]!['system'] as SystemId
    const free = (r: RuleResult): number =>
      contentsOf(r.state.figures, Location.system(at)).filter((id) => parseFigureId(id).color === 'free' && parseFigureId(id).piece === 'City').length
    const after = applyExternal(asked, picks[0]!, registry)
    expect(free(after)).toBe(free(result) + 1)
    expect(locationOf(after.state.courtCards, card)).toBe(UNDER_BREAKING_WORLDS)
  })

  it("the Peacekeeper's setup: a game of two in Act II, its player at a ship to place, the cards and marker given", () => {
    const { options, result } = load('peacekeeper-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const keeper = result.continue.faction
    expect(options.factions).toHaveLength(2)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[keeper]).toBe('peacekeeper')
    expect(result.continue.actions.every((a) => a.type === 'campaign/replenish')).toBe(true)
    expect(result.continue.actions).toHaveLength(result.state.board.systems.length)
    expect(hasGuild(result.state, keeper, ARSENAL_KEEPERS)).toBe(true)
    expect(result.state.lores[keeper]).toContain(OATH_OF_PEACE)
    expect(objectiveOf(result.state, keeper)).toBe(PEACEKEEPER_OBJECTIVE[2])
  })

  it("Arsenal Keepers' question: the Peacekeeper took a Weapon; onto the card, it is there and not in a slot", () => {
    const { result } = load('peacekeeper-arsenal.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const keeper = result.continue.faction
    expect(campaignState(result.state).fates[keeper]).toBe('peacekeeper')
    expect(result.continue.actions.map((a) => [a.type, a['onto']])).toEqual([
      ['campaign/arsenal', true],
      ['campaign/arsenal', false],
    ])
    const token = result.continue.actions[0]!['token'] as string
    const onto = applyExternal(result, result.continue.actions[0]!, registry)
    expect(arsenalOf(onto.state, keeper)).toContain(token)
  })

  it('the Edicts with the Peacekeeper the First Regent: no answer of War among them', () => {
    const { result } = load('peacekeeper-edicts.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const keeper = result.continue.faction
    expect(campaignState(result.state).fates[keeper]).toBe('peacekeeper')
    expect(result.continue.actions.some((a) => a.type === 'campaign/policy-switch')).toBe(true)
    expect(result.continue.actions.every((a) => a['to'] !== 'war' && !/War/.test(String(a['label'])))).toBe(true)
  })

  it("the Pacifist's setup: a game of two in Act II, its player at a ship to place, a Witness at each Weapon planet", () => {
    const { options, result } = load('pacifist-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pacifist = result.continue.faction
    expect(options.factions).toHaveLength(2)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[pacifist]).toBe('pacifist')
    expect(result.continue.actions.every((a) => a.type === 'campaign/replenish')).toBe(true)
    expect(result.continue.actions).toHaveLength(result.state.board.systems.length)
    expect(result.state.lores[pacifist]).toContain(WELL_OF_EMPATHY)
    expect(objectiveOf(result.state, pacifist)).toBe(PACIFIST_OBJECTIVE[2])
    expect(witnessSystems(result.state, pacifist)).toEqual(
      result.state.board.systems.filter((s) => planetResource(result.state, s) === 'Weapon'),
    )
  })

  it("the Witnesses' move: how many of the 2 beside a fleet go with it, and the 2 named go", () => {
    const { result } = load('pacifist-carry.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pacifist = result.continue.faction
    expect(campaignState(result.state).fates[pacifist]).toBe('pacifist')
    expect(result.continue.actions.map((a) => [a.type, a['carry']])).toEqual([
      ['campaign/witness-along', 2],
      ['campaign/witness-along', 1],
      ['campaign/witness-along', 0],
    ])
    const to = result.continue.actions[0]!['to'] as SystemId
    const before = witnessesAt(result.state, pacifist, to).length
    let after = applyExternal(result, result.continue.actions[0]!, registry)
    // They are a regent, so the Imperial ships there are asked about next, before anything moves.
    if (after.continue.kind === 'ask' && after.continue.actions[0]!.type === 'campaign/escort') {
      after = applyExternal(after, after.continue.actions[0]!, registry)
    }
    expect(witnessesAt(after.state, pacifist, to)).toHaveLength(before + 2)
  })

  it("a Witness's flip: taken as a Psionic in the Prelude, and Empath then declared with no zero marker", () => {
    const { result } = load('pacifist-flip.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pacifist = result.continue.faction
    const flip = result.continue.actions.find((a) => a.type === 'campaign/witness-flip')!
    let r = applyExternal(result, flip, registry)
    expect(witnessesOnMap(r.state)).toBe(witnessesOnMap(result.state) - 1)
    while (r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type.startsWith('resources/arrange-'))) {
      const settle = r.continue.actions.find((a) => a.type === 'resources/arrange-done') ?? r.continue.actions[0]!
      r = applyExternal(r, settle, registry)
    }
    expect(r.continue.kind === 'ask' && r.continue.actions.map((a) => a.type)).toEqual(['campaign/witness-declare', 'action/skip'])
    const declared = applyExternal(r, r.continue.kind === 'ask' ? r.continue.actions[0]! : flip, registry)
    expect(declared.state.declared.at(-1)).toMatchObject({ ambition: 'Empath' })
    expect(declared.state.lead?.zeroed).toBe(result.state.lead?.zeroed)
    expect(campaignState(declared.state).fates[pacifist]).toBe('pacifist')
  })

  it('the Well of Empathy beside the slots: its Psionic taken off into an open slot', () => {
    const { result } = load('pacifist-well.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const pacifist = result.continue.faction
    const well = wellTokens(result.state, pacifist)
    expect(well.length).toBeGreaterThan(0)
    const off = result.continue.actions.find((a) => a.type === 'resources/arrange-move' && well.includes(a['token'] as string))!
    const after = applyExternal(result, off, registry)
    expect(wellTokens(after.state, pacifist)).toHaveLength(well.length - 1)
  })

  it("the Warden's setup: a game of two in Act II, its player at a ship to place, the card held and both laws in force", () => {
    const { options, result } = load('warden-setup.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const warden = result.continue.faction
    expect(options.factions).toHaveLength(2)
    expect(result.state.act).toBe(2)
    expect(campaignState(result.state).fates[warden]).toBe('warden')
    expect(result.continue.actions.every((a) => a.type === 'campaign/replenish')).toBe(true)
    expect(result.state.lores[warden]).toContain(CLAIMS_OF_NOBILITY)
    expect(campaignState(result.state).laws).toEqual(expect.arrayContaining([SEATS_AND_FIEFS, FEUDAL_LAW]))
    expect(objectiveOf(result.state, warden)).toBe(WARDEN_OBJECTIVE[2])
    expect(seatsOnMap(result.state)).toEqual([])
  })

  it('Claim Fief: the Court card first, by the Tax or by the Crisis, which has no Cancel; then the city, and its Lord', () => {
    for (const [file, forced] of [['warden-claim.json', false], ['warden-crisis.json', true]] as const) {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const holder = result.continue.faction
      expect(result.state.lores[holder]).toContain(CLAIMS_OF_NOBILITY)
      expect(result.continue.actions.some((a) => a.type !== 'campaign/claim-fief'), file).toBe(!forced)
      const pick = result.continue.actions.find((a) => a.type === 'campaign/claim-fief')!
      const after = applyExternal(result, pick, registry)
      expect(attachedTo(after.state, pick['slot'] as number)).toBe(CLAIMS_OF_NOBILITY)
      expect(after.state.lores[holder] ?? []).not.toContain(CLAIMS_OF_NOBILITY)
    }
    const { result } = load('warden-seat.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction, actions } = result.continue
    expect(actions.map((a) => a.type)).toEqual(['campaign/claim-seat', 'campaign/claim-seat'])
    const after = applyExternal(result, actions[0]!, registry)
    expect(lordOf(after.state, system(actions[0]!['system'] as SystemId).cluster)).toBe(faction)
  })

  it("a Lord's Tax: a Vassal's city taxed, and its Captive taken", () => {
    const { result } = load('warden-tax.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction, actions } = result.continue
    const tax = actions.find(
      (a) => a.type === 'action/tax-city' && parseFigureId(a['city'] as string).color !== faction && inFiefOf(result.state, faction, a['system'] as SystemId),
    )!
    const captives = (state: GameState): number => contentsOf(state.figures, Location.captives(faction)).length
    const after = applyExternal(result, tax, registry)
    expect(after.state.taxedThisTurn).toContain(tax['city'])
    expect(captives(after.state)).toBe(captives(result.state) + 1)
  })

  it('an attack Feudal Law says is harm: its Outrages provoked whatever the dice roll', () => {
    const { result } = load('warden-harm.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction, actions } = result.continue
    const roll = actions.find((a) => a.type === 'battle/roll')!
    const types = harmProvokes(result.state, faction, roll['enemy'] as ColorId, roll['system'] as SystemId)!
    expect(types.length).toBeGreaterThan(0)
    let r = applyExternal(result, roll, registry)
    for (let i = 0; i < 40 && !r.state.log.some((l) => l.startsWith('Feudal Law: ')) && r.continue.kind === 'ask'; i++) {
      r = applyExternal(r, r.continue.actions[0]!, registry)
    }
    expect(r.state.log.some((l) => l.startsWith(`Feudal Law: ${faction} harmed`))).toBe(true)
    expect(r.state.outraged[faction]).toEqual(expect.arrayContaining(types))
  })

  it("a Flagship's system: red, the Pathfinder, asked at Act II's setup, before its first chapter, with nothing gained yet", () => {
    const { result } = load('flagship-place.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    expect([result.state.act, result.state.chapter]).toEqual([2, 0])
    expect(campaignState(result.state).fates['red']).toBe('pathfinder')
    expect(result.continue.actions.every((a) => a.type === 'campaign/flagship-place')).toBe(true)
    expect(result.continue.actions.map((a) => a['system'])).toEqual(flagshipSites(result.state, 'red'))
    expect(flagshipOf(result.state, 'red')).toBeUndefined()
  })

  it("a Flagship in play: the same game in Act II's first chapter, the piece placed and its board set", () => {
    const place = load('flagship-place.json').result
    const { result } = load('flagship-board.json')
    expect(result.state.journal.slice(0, place.state.journal.length)).toEqual(place.state.journal)
    expect(result.state.chapter).toBe(1)
    expect(flagshipSites(place.state, 'red')).toContain(flagshipSystem(result.state, 'red'))
    expect(boardPieces(result.state, 'red').map((p) => [p.slot, p.row, p.piece, p.damaged])).toEqual([
      ['slipstream', 'upgrade', PATHFINDER_START.slipstream, false],
      ['hull', 'upgrade', PATHFINDER_START.hull, false],
    ])
    // Their buildings on the map are Free now, and each Flagship at the table came with its fate.
    const mine = [...result.state.figures.at].filter(([id, at]) => /^red\/(City|Starport)\//.test(id) && at.startsWith('system:'))
    expect(mine).toEqual([])
    const fates = result.state.factions.filter((f) => flagshipOf(result.state, f) !== undefined).map((f) => campaignState(result.state).fates[f])
    expect(fates).toContain('pathfinder')
    expect(fates.every((fate) => ['pirate', 'pathfinder', 'hegemon', 'planet-breaker'].includes(fate!))).toBe(true)
  })

  it("a Flagship's Build: the same game at red's first Build, with slots of the board, a ship at the Flagship and one at a Free starport", () => {
    const board = load('flagship-board.json').result
    const { result } = load('flagship-build.json')
    expect(result.state.journal.slice(0, board.state.journal.length)).toEqual(board.state.journal)
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    expect(result.continue.prompt).toBe('Build')
    const offered = result.continue.actions
    // A city and a starport for each open slot, and no building on the map.
    const open = openSlots(result.state, 'red')
    expect(open.length).toBeGreaterThan(0)
    expect(offered.filter((a) => a.type === 'campaign/flagship-build').map((a) => `${String(a['slot'])} ${String(a['row'])} ${String(a['piece'])}`)).toEqual(
      open.flatMap((o) => [`${o.slot} ${o.row} City`, `${o.slot} ${o.row} Starport`]),
    )
    expect(offered.filter((a) => a.type === 'action/build').map((a) => a['piece'])).toEqual(['Ship'])
    expect(offered.filter((a) => a.type === 'campaign/flagship-ship').map((a) => a['system'])).toEqual([flagshipSystem(result.state, 'red')])
  })

  it("a Flagship's Repair: a piece built damaged on the board, where a rival controls, offered by its name", () => {
    const place = load('flagship-place.json').result
    const { result } = load('flagship-repair.json')
    expect(result.state.journal.slice(0, place.state.journal.length)).toEqual(place.state.journal)
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    expect(result.continue.prompt).toBe('Repair')
    const worn = boardPieces(result.state, 'red').filter((p) => p.damaged)
    expect(worn).toHaveLength(1)
    const repairs = result.continue.actions.filter((a) => a.type === 'action/repair')
    expect(repairs.map((a) => [a['figure'], a['label']])).toEqual([[worn[0]!.id, `Repair ${slotLabel(worn[0]!.slot, worn[0]!.row)}`]])
    // It arrived damaged because a rival, and not red, controls the Flagship's system.
    const s = flagshipSystem(result.state, 'red')!
    expect(rules(result.state, 'red', s)).toBe(false)
    expect(result.state.factions.some((f) => f !== 'red' && rules(result.state, f, s))).toBe(true)
    expect(result.state.log.some((l) => l.includes('on their Flagship board, as the') && l.includes('(damaged: '))).toBe(true)
    // Red's ships left the Flagship behind, which the move now asks about.
    expect(result.state.journal.some((entry) => entry.includes('campaign/flagship-along'))).toBe(true)
  })

  it("a Flagship's Slipstream Drive: on offer in its player's Prelude, in the flagship-board game", () => {
    const board = load('flagship-board.json').result
    const { result } = load('flagship-slipstream.json')
    expect(result.state.journal.slice(0, board.state.journal.length)).toEqual(board.state.journal)
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    expect(result.continue.actions.filter((a) => a.type === 'campaign/slipstream')).toHaveLength(1)
    expect(result.continue.actions.some((a) => a.type === 'turn/prelude-done')).toBe(true)
    expect(slipstreamReady(result.state, 'red')).toBe(true)
  })

  it("a Flagship's Move: its player's fleet beside it, and a starport they control to launch a run to the gate", () => {
    const prelude = load('flagship-slipstream.json').result
    const { result } = load('flagship-move.json')
    expect(result.state.journal.slice(0, prelude.state.journal.length)).toEqual(prelude.state.journal)
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    const home = flagshipSystem(result.state, 'red')!
    const fromHome = result.continue.actions.filter((a) => a.type === 'action/move-pick' && a['from'] === home)
    expect(fromHome.length).toBeGreaterThan(0)
    // Its player has ships beside it, so the Flagship alone is in the fleet's own question.
    expect(result.continue.actions.some((a) => a.type === 'campaign/flagship-pick')).toBe(false)
    const toGate = fromHome.find((a) => system(a['to'] as SystemId).isGate)!
    expect(canCatapult(result.state, 'red', home, toGate['to'] as SystemId)).toBe(true)
    const size = applyExternal(result, toGate, registry)
    const options = size.continue.kind === 'ask' ? size.continue.actions : []
    const only = options.find((a: Action) => a.type === 'campaign/flagship-move')!
    expect(only['label']).toBe('Only your Flagship')
    // Ships that leave are asked about the Flagship, and it goes alone without the question.
    const fleet = applyExternal(size, options.find((a: Action) => a.type === 'action/move-ships')!, registry)
    expect(fleet.continue.kind === 'ask' ? fleet.continue.actions.map((a) => a.type) : []).toEqual([
      'campaign/flagship-along',
      'campaign/flagship-along',
    ])
    // An Imperial ship stands beside it, and red is a regent: the Flagship is a Loyal ship to go with.
    const escort = applyExternal(size, only, registry)
    const escorts = escort.continue.kind === 'ask' ? escort.continue.actions.filter((a) => a.type === 'campaign/escort') : []
    expect(escorts.map((a) => a['imperial'])).toEqual([1, 0])
    const alone = applyExternal(escort, escorts[1]!, registry)
    expect(flagshipSystem(alone.state, 'red')).toBe(toGate['to'])
    expect(alone.continue.kind === 'ask' ? alone.continue.actions.some((a) => a.type === 'action/move-more') : false).toBe(true)
  })

  it("the Flagship's Resettle at Act III's setup: asked, then the buildings, then the ships, one game", () => {
    const ask = load('flagship-resettle.json').result
    if (ask.continue.kind !== 'ask') throw new Error('not parked on a question')
    const { faction } = ask.continue
    expect([ask.state.act, ask.state.chapter]).toEqual([3, 0])
    expect(FATE_SETS.C as readonly string[]).toContain(campaignState(ask.state).fates[faction])
    expect(ask.continue.actions.map((a) => a['label'])).toEqual(['Resettle your Flagship', 'Keep your Flagship'])
    expect(boardPieces(ask.state, faction).length).toBeGreaterThan(2)

    const build = load('flagship-resettle-build.json').result
    expect(build.state.journal.slice(0, ask.state.journal.length)).toEqual(ask.state.journal)
    if (build.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(build.continue.faction).toBe(faction)
    expect(build.continue.actions.every((a) => a.type === 'campaign/flagship-resettle-build')).toBe(true)
    expect(new Set(build.continue.actions.map((a) => a['piece']))).toEqual(new Set(['City', 'Starport']))
    expect(flagshipOf(build.state, faction)).toBeUndefined()

    const ship = load('flagship-resettle-ship.json').result
    expect(ship.state.journal.slice(0, build.state.journal.length)).toEqual(build.state.journal)
    if (ship.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(ship.continue.actions.every((a) => a.type === 'campaign/flagship-resettle-ship' && present(ship.state, faction, a['system'] as SystemId))).toBe(true)
  })

  it('the Overlord: its setup, the stop before the Edict, a chapter that counts both ways, and the win', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'overlord')!
      return { result, who, actions: result.continue.actions, left: objectiveOf(result.state, who) }
    }
    const setup = asked('overlord-setup.json')
    expect(setup.result.continue).toMatchObject({ faction: setup.who })
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, 20])
    expect(new Set(setup.actions.map((a) => a.type))).toEqual(new Set(['campaign/overlord-outrage', 'campaign/overlord-decline']))

    const edict = asked('overlord-edict.json')
    expect(edict.actions.map((a) => a.type)).toEqual([EVENT_CONTINUE])
    const taken = applyExternal(edict.result, edict.actions[0]!, registry).state
    const cost = powerRejected(edict.result.state, edict.who)
    expect(cost).toBeGreaterThan(0)
    expect(taken.log.slice(edict.result.state.log.length).join()).toContain(`${edict.who}, the Overlord, lost ${cost} Power for`)

    const chapter = asked('overlord-chapter.json')
    const { resources, planets } = fearAlone(chapter.result.state, chapter.who)
    expect(Math.min(resources.length, planets.length)).toBeGreaterThan(0)
    const scored = chapter.actions.map((a) => applyExternal(chapter.result, a, registry).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect(objectiveOf(scored, chapter.who)).toBe(chapter.left! - resources.length - 2 * planets.length)

    const wins = asked('overlord-wins.json')
    expect(wins.result.state.chapter).toBe(3)
    const over = wins.actions.map((a) => applyExternal(wins.result, a, registry)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
    expect(finalRanking(over.state)[0]).toBe(wins.who)
  })

  it('the Redeemer: the answer before its setup, the Edict that costs, the one that asks, the scrap, and the win', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'redeemer')!
      return { result, who, actions: result.continue.actions, left: objectiveOf(result.state, who) }
    }
    // A game of two with no development option, which goes on into Act III.
    const setup = asked('redeemer-setup.json')
    expect(setup.actions.map((a) => a['label'])).toEqual(['Resettle your Flagship', 'Keep your Flagship'])
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, undefined])
    expect(campaignState(setup.result.state).dealUnbuiltFates).toBe(false)
    const begun = applyExternal(setup.result, setup.actions[1]!, registry).state
    expect([begun.chapter, objectiveOf(begun, setup.who)]).toEqual([1, 16])
    expect(begun.outraged[setup.who]).toContain('Relic')
    expect(begun.log).toContain('1 Relic on the Keeper box went back to the supply')

    const edict = asked('redeemer-edict.json')
    expect(edict.actions.map((a) => a.type)).toEqual([EVENT_CONTINUE])
    const cost = keepersRebuke(edict.result.state, edict.who)
    expect(cost).toBeGreaterThan(0)
    const taken = applyExternal(edict.result, edict.actions[0]!, registry).state
    expect(taken.log).toContain(`${edict.who}, the Redeemer, is not winning Keeper and lost ${cost} Power (Rebuke of the Keepers)`)

    const declare = asked('redeemer-declare.json')
    expect(declare.actions.map((a) => a.type)).toEqual(['campaign/rebuke-declare', 'action/skip'])
    expect(declare.result.continue).not.toMatchObject({ faction: declare.who })
    const declared = applyExternal(declare.result, declare.actions[0]!, registry).state
    expect(declared.declared.map((d) => d.ambition)).toContain('Keeper')

    const scrap = asked('redeemer-scrap.json')
    expect(scrap.actions.map((a) => a.type)).toEqual(['campaign/redeemer-scrap', 'campaign/redeemer-scrap', 'campaign/redeemer-scrapped'])
    const wins = asked('redeemer-wins.json')
    expect(wins.result.state.journal.slice(0, scrap.result.state.journal.length)).toEqual(scrap.result.state.journal)
    expect([scrap.left, wins.left]).toEqual([4, 2])
    const over = applyExternal(wins.result, wins.actions[0]!, registry)
    expect(over.continue).toMatchObject({ kind: 'gameOver', winners: [wins.who], reason: expect.stringContaining('final objective complete') })
    // Done there leaves 2 to go, and the campaign's last chapter is counted on Power.
    const done = applyExternal(wins.result, wins.actions[1]!, registry)
    expect(done.continue).toMatchObject({ kind: 'gameOver', reason: expect.not.stringContaining('final objective complete') })
  })

  it('the Guardian in Act III: the setup, Edenguard to declare, the vault to fill, and a chapter and a campaign to score', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'guardian')!
      return { result, who, actions: result.continue.actions, left: objectiveOf(result.state, who) }
    }
    // A game of two with no development option, on the last of the Guardian's Resettle.
    const setup = asked('guardian-setup.json')
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, undefined])
    expect(setup.result.state.ambitions).toEqual(AMBITIONS)
    const begun = applyExternal(setup.result, setup.actions[0]!, registry).state
    expect([begun.chapter, objectiveOf(begun, setup.who)]).toEqual([1, 20])
    expect(begun.ambitions).toEqual(['Tycoon', 'Edenguard', ...AMBITIONS.slice(1)])
    expect(begun.outraged[setup.who]).toEqual(expect.arrayContaining(['Material', 'Fuel']))
    expect(begun.log).toContain('2 Material and 2 Fuel on the Tycoon box went back to the supply')

    // The others are games of three, which go on into Act III with no option too.
    const declare = asked('guardian-declare.json')
    expect(declare.result.state.factions).toHaveLength(3)
    expect(campaignState(declare.result.state).dealUnbuiltFates).toBe(false)
    expect(declare.result.continue).toMatchObject({ faction: declare.who })
    expect(declare.actions.flatMap((a) => (a['ambition'] === undefined ? [] : [a['ambition']]))).toEqual(['Edenguard'])
    const declared = applyExternal(declare.result, declare.actions.find((a) => a['ambition'] === 'Edenguard')!, registry).state
    expect(declared.declared.map((d) => d.ambition)).toContain('Edenguard')

    const vault = asked('guardian-vault.json')
    expect(vault.actions.map((a) => a['label'])).toEqual([
      'Put 3 Material in your Captives',
      'Put 2 Material in your Captives',
      'Put 1 Material in your Captives',
      'Keep them all',
    ])
    const held = (state: GameState): number => captiveTokens(state.resources, vault.who).length
    const had = held(vault.result.state)
    expect(vault.actions.map((a) => held(applyExternal(vault.result, a, registry).state) - had)).toEqual([3, 2, 1, 0])

    // 1 for the Fuel in their Captives, with Tyrant won, and 1 for each of their 2 planets.
    const chapter = asked('guardian-chapter.json')
    expect([captiveTokens(chapter.result.state.resources, chapter.who).length, chapter.left]).toEqual([1, 18])
    const scored = chapter.actions.map((a) => applyExternal(chapter.result, a, registry).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect(objectiveOf(scored, chapter.who)).toBe(15)
    expect(captiveTokens(scored.resources, chapter.who)).toEqual([])

    const wins = asked('guardian-wins.json')
    const over = wins.actions.map((a) => applyExternal(wins.result, a, registry)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it('the Naturalist in Act III: the setup, Blight to bring, a Seed, the Crises, and a chapter and a campaign to score', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'naturalist')!
      // Games of four with no development option, which go on into Act III.
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who, actions: result.continue.actions, left: objectiveOf(result.state, who) }
    }
    const setup = asked('naturalist-setup.json')
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, undefined])
    const begun = applyExternal(setup.result, setup.actions.find((a) => a.type === 'campaign/flagship-keep')!, registry).state
    expect([objectiveOf(begun, setup.who), hasLore(begun, setup.who, BLIGHT_SOCIETY), hasGuild(begun, setup.who, SPORE_GUIDES)]).toEqual([14, true, true])
    expect(begun.ambitions.slice(-2)).toEqual(['Empath', 'Blightkin'])

    // Every way to split two Blight, and none.
    const along = asked('naturalist-move.json')
    expect(along.result.continue).toMatchObject({ faction: along.who })
    expect(along.actions.map((a) => a.type)).toEqual(along.actions.map(() => 'campaign/blight-along'))
    expect(along.actions.map((a) => Number(a['fresh']) + Number(a['damaged']))).toEqual(expect.arrayContaining([2, 1, 0]))
    const to = Location.system(along.actions[0]!['to'] as SystemId)
    const blight = (state: GameState): number => contentsOf(state.figures, to).filter((id) => parseFigureId(id).piece === 'Blight').length
    const had = blight(along.result.state)
    expect(along.actions.map((a) => blight(applyExternal(along.result, a, registry).state) - had)).toEqual(along.actions.map((a) => Number(a['fresh']) + Number(a['damaged'])))

    const seed = asked('naturalist-seed.json')
    expect(new Set(seed.actions.map((a) => a.type))).toEqual(new Set(['campaign/seed-place', 'campaign/seed-change']))
    const place = seed.actions.find((a) => a.type === 'campaign/seed-place')!
    expect(applyExternal(seed.result, place, registry).state.log).toContainEqual(expect.stringContaining(`${seed.who} placed a damaged Blight in ${String(place['system'])}`))

    const crises = asked('naturalist-crises.json')
    const [spend, leave] = crises.actions
    expect(crises.actions).toHaveLength(2)
    expect([(spend!['spared'] as unknown[]).length, (spend!['struck'] as unknown[]).length]).toEqual([2, 7])
    const steps = (a: Action): number => (campaignState(applyExternal(crises.result, a, registry).state).step as { of: number }).of
    expect([steps(spend!), steps(leave!)]).toEqual([5, 7])

    const chapter = asked('naturalist-chapter.json')
    const scored = chapter.actions.map((a) => applyExternal(chapter.result, a, registry).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect([chapter.left, objectiveOf(scored, chapter.who)]).toEqual([12, 10])

    const wins = asked('naturalist-wins.json')
    const over = wins.actions.map((a) => applyExternal(wins.result, a, registry)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it('the Survivalist in Act III: the setup, a Bunker, Captives to scrap and to keep, the edict, and a chapter and a campaign to score', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'survivalist')!
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who, actions: result.continue.actions, asks: result.continue.faction, left: objectiveOf(result.state, who) }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    const captives = (state: GameState, who: FactionId): number => contentsOf(state.figures, Location.captives(who)).length
    const agentsIn = (state: GameState, loc: string): number => contentsOf(state.figures, loc).filter((id) => parseFigureId(id).piece === 'Agent').length

    const setup = asked('survivalist-setup.json')
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, undefined])
    const begun = take(setup, setup.actions.find((a) => a.type === 'campaign/flagship-keep')!).state
    expect([objectiveOf(begun, setup.who), hasLore(begun, setup.who, VOW_OF_SURVIVAL), bunkersInSupply(begun, setup.who).length]).toEqual([14, true, 9])
    expect(campaignState(begun).laws).toContain(BUNKERS_LAW)
    expect(campaignState(begun).edicts).toContain(CAPTIVE_RELEASE)

    // A Bunker, for an agent out of the game and another captured.
    const bunker = asked('survivalist-bunker.json')
    const builds = bunker.actions.filter((a) => a.type === 'campaign/bunker-build')
    expect([bunker.asks, builds.length]).toEqual([bunker.who, 3])
    const built = take(bunker, builds[0]!)
    expect(new Set(bunkerPlanets(built.state))).toEqual(new Set([...bunkerPlanets(bunker.result.state), builds[0]!['system']]))
    if (built.continue.kind !== 'ask') throw new Error('no Rival to pick')
    expect(new Set(built.continue.actions.map((a) => a.type))).toEqual(new Set(['campaign/bunker-capture']))
    const taken = applyExternal(built, built.continue.actions[0]!, registry).state
    const home = Location.reserve(bunker.who)
    expect(agentsIn(taken, home)).toBe(agentsIn(bunker.result.state, home) - 1)
    expect(captives(taken, bunker.who)).toBe(captives(bunker.result.state, bunker.who) + 1)

    const scrap = asked('survivalist-scrap.json')
    expect(scrap.asks).not.toBe(scrap.who)
    expect(scrap.actions.map((a) => a.type)).toEqual(['campaign/bunker-scrap', 'campaign/bunker-scrap'])
    expect(captives(take(scrap, scrap.actions[0]!).state, scrap.who)).toBe(captives(scrap.result.state, scrap.who) - 1)

    // As many Captives left once Tyrant is scored as there are Bunkers on the map.
    const keep = asked('survivalist-keep.json')
    let r = keep.result
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/keep-captive') r = applyExternal(r, r.continue.actions[0]!, registry)
    expect(captives(keep.result.state, keep.who)).toBeGreaterThan(2)
    expect([bunkerPlanets(keep.result.state).length, captives(r.state, keep.who)]).toEqual([2, 2])

    const release = asked('survivalist-release.json')
    expect(release.asks).not.toBe(release.who)
    const answer = take(release, release.actions.find((a) => a.type === 'campaign/release-name')!)
    if (answer.continue.kind !== 'ask') throw new Error('no answer to give')
    expect([answer.continue.faction, answer.continue.actions.map((a) => a.type)]).toEqual([release.who, ['campaign/release-return', 'campaign/release-outrage']])

    const chapter = asked('survivalist-chapter.json')
    const scored = chapter.actions.map((a) => take(chapter, a).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect([chapter.left, objectiveOf(scored, chapter.who)]).toEqual([14, 11])

    const wins = asked('survivalist-wins.json')
    const over = wins.actions.map((a) => take(wins, a)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it("the Judge in Act III: the setup, the Judge's ships in a move and an attack, a raid, the edict, gifts, and a chapter and a campaign to score", () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'judge')!
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who, actions: result.continue.actions, asks: result.continue.faction, left: objectiveOf(result.state, who) }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    const shipsAt = (state: GameState, s: string, color: FactionId): number =>
      contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === 'Ship').length

    const setup = asked('judge-setup.json')
    expect([setup.result.state.act, setup.result.state.chapter, setup.left]).toEqual([3, 0, undefined])
    const begun = take(setup, setup.actions.find((a) => String(a['label']).includes('4-Arrow'))!).state
    expect([objectiveOf(begun, setup.who), hasLore(begun, setup.who, VOW_OF_FAIRNESS), arbiter(begun)]).toEqual([6, true, setup.who])
    expect(campaignState(begun).edicts).toContain(JUDGE_SETS_AGENDA)
    // Nobody is the Chosen before the first Edicts.
    expect(campaignState(begun).chosen).toBeUndefined()

    // The holder's ships move, and the Judge's with them.
    const moves = asked('judge-move.json')
    expect(moves.asks).toBe(campaignState(moves.result.state).chosen)
    const [along] = moves.actions
    const to = String(along!['to'])
    const gone = take(moves, along!).state
    const went = (along!['pieces'] as string[]).filter((id) => parseFigureId(id).piece === 'Ship').length
    expect(shipsAt(gone, to, moves.who)).toBe(shipsAt(moves.result.state, to, moves.who) + went)
    expect(shipsAt(gone, to, moves.asks)).toBe(shipsAt(moves.result.state, to, moves.asks) + Number(along!['count']))

    // An attack with the Judge's ships collects their dice too, and never one on the Judge.
    const attack = asked('judge-attack.json')
    expect(attack.asks).toBe(campaignState(attack.result.state).chosen)
    expect(attack.actions.filter((a) => a['judges'] === true).map((a) => a['enemy'])).not.toContain(attack.who)
    const dice = (a: Action): number => {
      const c = take(attack, a).continue
      return c.kind === 'ask' ? Math.max(...c.actions.map((x) => Number(x['skirmish'] ?? 0) + Number(x['assault'] ?? 0) + Number(x['raid'] ?? 0))) : 0
    }
    const both = attack.actions.find((a) => a['judges'] === true && a['own'] !== false)!
    const alone = attack.actions.find((a) => a['judges'] === false && a['enemy'] === both['enemy'] && a['own'] !== false)!
    expect(dice(both)).toBeGreaterThan(dice(alone))

    const raid = asked('judge-raid.json')
    const piece = raid.actions.find((a) => a['kind'] === 'piece')!
    expect([raid.asks === raid.who, piece['cost']]).toEqual([false, 1])
    const raided = take(raid, piece).state
    expect(raid.result.state.figures.at.get(String(piece['target']))).toMatch(new RegExp(`:${raid.who}$`))
    expect(raided.figures.at.get(String(piece['target']))).toMatch(new RegExp(`:${raid.asks}$`))

    // The Edict: an ambition, a marker and what it costs, and then the title.
    const agenda = asked('judge-agenda.json')
    expect(agenda.asks).toBe(agenda.who)
    let r = take(agenda, agenda.actions.find((a) => a.type === 'campaign/agenda-ambition')!)
    const pick = (type: string): Action => {
      if (r.continue.kind !== 'ask') throw new Error('no question')
      const found = r.continue.actions.find((a) => a.type === type)
      if (found === undefined) throw new Error(`no ${type}, among: ${r.continue.actions.map((a) => a.type).join(', ')}`)
      return found
    }
    const marker = pick('campaign/agenda-marker')
    const { low } = marker['marker'] as { low: number }
    r = applyExternal(r, marker, registry)
    expect(r.state.power[agenda.who]).toBe(agenda.result.state.power[agenda.who]! - low)
    expect(r.state.declared).toHaveLength(agenda.result.state.declared.length + 1)
    const title = pick('campaign/agenda-chosen')
    expect(campaignState(applyExternal(r, title, registry).state).chosen).toBe(title['rival'])

    const gifts = asked('judge-gifts.json')
    expect(gifts.asks).toBe(gifts.who)
    expect(new Set(gifts.actions.map((a) => a['what'])).size).toBeGreaterThan(2)
    const given = take(gifts, gifts.actions.find((a) => a['what'] === 'resource')!)
    expect(given.state.log.at(-1)).toMatch(new RegExp(`^${gifts.who} gave \\w+ 1 \\w+ \\(The Arbiter\\)$`))

    const chapter = asked('judge-chapter.json')
    const scored = chapter.actions.map((a) => take(chapter, a).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect([chapter.left, objectiveOf(scored, chapter.who)]).toEqual([6, 5])

    const wins = asked('judge-wins.json')
    const over = wins.actions.map((a) => take(wins, a)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it('the Gate Wraith in Act III: the first gate, a Catapult that breaks another, the way through the center, Passage Storms attached, secured and in a Crisis, and a chapter and a campaign to score', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'gate-wraith')!
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who, actions: result.continue.actions, asks: result.continue.faction, left: objectiveOf(result.state, who) }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    const ships = (state: GameState, s: string, color: FactionId): number =>
      contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === 'Ship').length

    const setup = asked('gate-wraith-setup.json')
    expect([setup.asks === setup.who, setup.actions.length, setup.result.state.board.broken]).toEqual([true, 6, undefined])
    const begun = take(setup, setup.actions[0]!).state
    expect(begun.board.broken).toEqual([setup.actions[0]!['system']])
    expect([objectiveOf(begun, setup.who), passagesOnMap(begun), hasLore(begun, setup.who, CATAPULT_OVERDRIVE)]).toEqual([18, 1, true])

    // Breaking a gate loses the starport and stops the ships in the center; the other answer does
    // not.
    const launch = asked('gate-wraith-launch.json')
    const [breaks, plain] = launch.actions
    const { from, to } = breaks as unknown as { from: SystemId; to: SystemId }
    const ports = (state: GameState): number =>
      contentsOf(state.figures, Location.system(from)).filter((id) => parseFigureId(id).piece === 'Starport').length
    // Imperial ships may go along, which is asked first.
    const going = (a: Action): GameState => {
      const r = take(launch, a)
      const alone = r.continue.kind === 'ask' ? r.continue.actions.find((x) => x['label'] === 'No Imperial ships') : undefined
      return alone === undefined ? r.state : applyExternal(r, alone, registry).state
    }
    const broke = going(breaks!)
    expect(broke.board.broken).toEqual([...launch.result.state.board.broken!, to])
    expect(ports(broke)).toBe(ports(launch.result.state) - 1)
    expect(ships(broke, TWISTED_PASSAGE, launch.who)).toBeGreaterThan(ships(launch.result.state, TWISTED_PASSAGE, launch.who))
    const moved = going(plain!)
    expect([moved.board.broken, ports(moved)]).toEqual([launch.result.state.board.broken, ports(launch.result.state)])
    expect(ships(moved, to, launch.who)).toBeGreaterThan(ships(launch.result.state, to, launch.who))

    // Out of the center to a planet with the die's symbol, in any cluster, and to nowhere else.
    const passage = asked('gate-wraith-passage.json')
    const out = passage.actions.filter((a) => a.type === 'action/move-pick' && a['from'] === TWISTED_PASSAGE).map((a) => String(a['to']))
    expect(out).toEqual(exits(passage.result.state))
    expect(out).toHaveLength(6)

    const attach = asked('gate-wraith-attach.json')
    // Someone else has seized the initiative since the round began, and so has it now.
    expect(attach.asks).toBe(attach.result.state.seized)
    expect(attach.asks).not.toBe(attach.result.state.initiativeOrder[0])
    const attached = take(attach, attach.actions[0]!).state
    expect(attachedCards(attached, Number(attach.actions[0]!['slot']))).toEqual([PASSAGE_STORMS])

    // Passage Storms' moves are to any planet, whatever the die, and end with Done moving.
    const storms = asked('gate-wraith-storms.json')
    expect(storms.actions.filter((a) => a.type === 'action/move-pick').map((a) => a['from'])).toEqual(Array(18).fill(TWISTED_PASSAGE))
    const done = take(storms, storms.actions.find((a) => a.type === 'campaign/storms-done')!).state
    expect(ships(done, TWISTED_PASSAGE, storms.asks)).toBe(ships(storms.result.state, TWISTED_PASSAGE, storms.asks))

    const crisis = asked('gate-wraith-crisis.json')
    expect(campaignState(crisis.result.state).step).toMatchObject({ kind: 'court', card: PASSAGE_STORMS, systems: [TWISTED_PASSAGE] })

    const chapter = asked('gate-wraith-chapter.json')
    const scored = chapter.actions.map((a) => take(chapter, a).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
    expect([chapter.left, objectiveOf(scored, chapter.who)]).toEqual([18, 14])

    const wins = asked('gate-wraith-wins.json')
    const over = wins.actions.map((a) => take(wins, a)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it('the Conspirator in Act III: a declaration with no marker, the secret choice, the Court refilled, a guess, and a chapter each way and a campaign to score', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'conspirator')!
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who, actions: result.continue.actions, asks: result.continue.faction, left: objectiveOf(result.state, who) }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    const placed = (state: GameState) => placedConspiracies(state).map((c) => [c.ambition, c.color])

    const setup = asked('conspirator-setup.json')
    expect([setup.left, placed(setup.result.state)]).toEqual([undefined, []])
    const begun = take(setup, setup.actions[0]!).state
    expect([objectiveOf(begun, setup.who), conspiraciesLeft(begun).length]).toEqual([6, 8])

    // Declaring puts no marker there: a token of the color they then choose, and no more.
    const declare = asked('conspirator-declare.json')
    expect(declare.asks).toBe(declare.who)
    const box = declare.actions.find((a) => a.type === 'ambition/declare')!
    const choosing = take(declare, box)
    if (choosing.continue.kind !== 'ask') throw new Error('not asked for a Conspiracy')
    expect(choosing.continue.actions.map((a) => [a.type, a['ambition']])).toEqual(Array(4).fill(['campaign/conspiracy-place', box['ambition']]))
    const chosen = applyExternal(choosing, choosing.continue.actions[2]!, registry).state
    expect([chosen.declared, chosen.ambitionable]).toEqual([declare.result.state.declared, declare.result.state.ambitionable])
    expect(placed(chosen)).toEqual([[box['ambition'], choosing.continue.actions[2]!['color']]])

    const secret = asked('conspirator-place.json')
    expect([secret.asks, placed(secret.result.state).length]).toEqual([secret.who, 2])
    for (const a of secret.actions) {
      const { state } = take(secret, a)
      expect(placed(state)).toEqual([...placed(secret.result.state), [a['ambition'], a['color']]])
      // The log names no color.
      expect(state.log.slice(secret.result.state.log.length).join()).toBe(`${secret.who} put a Conspiracy face down on ${String(a['ambition'])}`)
    }

    // A card of theirs goes to the slot the secure left empty, or the deck fills it.
    const refill = asked('conspirator-refill.json')
    const [give] = refill.actions
    const boxes = take(refill, give!)
    if (boxes.continue.kind !== 'ask') throw new Error('not asked for a box')
    const pick = applyExternal(boxes, boxes.continue.actions[0]!, registry)
    const at = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.slot(Number(give!['slot'])))
    expect(at(refill.result.state)).toEqual([])
    expect(at(pick.state)).toEqual([give!['card']])
    const drew = take(refill, refill.actions.find((a) => a.type === 'campaign/conspirator-draw')!).state
    expect(at(drew)).toHaveLength(1)
    expect(securedCards(drew, refill.who)).toContain(give!['card'])

    const guess = asked('conspirator-guess.json')
    expect(guess.asks).not.toBe(guess.who)
    const held = placedConspiracies(guess.result.state)
    for (const a of guess.actions.filter((x) => x.type === 'campaign/foil-guess')) {
      const { state } = take(guess, a)
      const right = held[Number(a['index'])]!.color === a['color']
      expect([placed(state).length, objectiveOf(state, guess.who)]).toEqual(right ? [held.length - 1, guess.left] : [held.length, guess.left! - 1])
    }

    for (const [file, from, to] of [['conspirator-chapter.json', 3, 2], ['conspirator-back.json', 6, 7]] as const) {
      const chapter = asked(file)
      const scored = chapter.actions.map((a) => take(chapter, a).state).find((x) => objectiveOf(x, chapter.who) !== chapter.left)!
      expect([chapter.left, objectiveOf(scored, chapter.who)], file).toEqual([from, to])
    }

    const wins = asked('conspirator-wins.json')
    const over = wins.actions.map((a) => take(wins, a)).find((x) => x.continue.kind === 'gameOver')!
    expect(over.continue).toMatchObject({ winners: [wins.who], reason: expect.stringContaining('final objective complete') })
  })

  it('the Hegemon in Act III: the setup, Pacify, the Captives to keep, Mind Managers, one grand ambition and both, and a Banner for a Trophy', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const who = result.state.factions.find((f) => campaignState(result.state).fates[f] === 'hegemon')
      expect([result.state.factions.length, campaignState(result.state).dealUnbuiltFates]).toEqual([4, false])
      return { result, who: who!, actions: result.continue.actions, asks: result.continue.faction }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    const captives = (state: GameState, who: FactionId) => contentsOf(state.figures, Location.captives(who))

    const setup = asked('happy-hosts-setup.json')
    expect(securedCards(setup.result.state, setup.who)).toContain(MIND_MANAGERS)
    expect(securedCards(setup.result.state, setup.who)).not.toContain(HAPPY_HOSTS)
    const begun = setup.actions.map((a) => take(setup, a).state).find((state) => securedCards(state, setup.who).includes(HAPPY_HOSTS))!
    expect([begun.act, objectiveOf(begun, setup.who)]).toEqual([3, undefined])

    const pacify = asked('happy-hosts-pacify.json')
    const ships = pacifiable(pacify.result.state, pacify.who).map((p) => p.ship)
    expect([pacify.asks, ships.length]).toEqual([pacify.who, 3])
    const taken = take(pacify, pacify.actions.find((a) => a['alt'] === 'pacify')!).state
    expect(captives(taken, pacify.who)).toEqual([...captives(pacify.result.state, pacify.who), ...ships])

    // One Captive more than the Banners they control, or that nobody does.
    const keep = asked('happy-hosts-keep.json')
    expect([keep.asks, keep.actions.length, hostingBanners(keep.result.state, keep.who)]).toEqual([keep.who, 4, 3])
    expect(keep.actions.every((a) => a.type === 'campaign/keep-captive')).toBe(true)

    const minds = asked('happy-hosts-minds.json')
    const look = take(minds, minds.actions.find((a) => a.type === 'campaign/manipulate')!)
    if (look.continue.kind !== 'ask') throw new Error('not asked for a card')
    expect([look.continue.faction, look.continue.actions[0]!.type]).toEqual([minds.who, 'campaign/manipulate-take'])

    for (const [file, met, power] of [['happy-hosts-one.json', 1, 3], ['happy-hosts-both.json', 2, 4]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const scored = chapter.actions.map((a) => take(chapter, a).state).find((x) => grandResults(x) !== before && grandResults(x).length > 0)!
      const [result] = grandResults(scored)
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power], file).toEqual([chapter.who, met, power])
    }

    // A game where the Hegemon failed, and somebody else secured the card.
    const against = asked('happy-hosts-against.json')
    expect(against.who).toBeUndefined()
    const banner = against.actions.find((a) => a.type === 'campaign/hegemony-take')!
    expect(bannersOnMap(take(against, banner).state)).toBe(bannersOnMap(against.result.state) - 1)
  })

  it('the Partisan in Act III: the setup, Sower of Division, the edict, the Council with its Fiasco, Terror Strike, one grand ambition and both', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      expect([result.state.factions.length, campaignState(result.state).fates['red']], file).toEqual([3, 'partisan'])
      return { result, actions: result.continue.actions, asks: result.continue.faction }
    }
    const take = (at: { result: RuleResult }, a: Action): RuleResult => applyExternal(at.result, a, registry)
    /** The first answer after which `found` holds, which is the one the README's table names. */
    const answered = (at: { result: RuleResult; actions: readonly Action[] }, found: (after: GameState) => boolean): GameState =>
      at.actions.map((a) => take(at, a).state).find(found)!

    const setup = asked('power-bloc-setup.json')
    const begun = answered(setup, (state) => hasLore(state, 'red', SOWER_OF_DIVISION))
    expect([begun.act, objectiveOf(begun, 'red')]).toEqual([3, undefined])
    expect(campaignState(begun).edicts).toContain(GUILDS_DECRY_TERROR)

    const sow = asked('power-bloc-sow.json')
    const slots = sow.actions.filter((a) => a.type === 'campaign/sow')
    expect([sow.asks, slots.length, sowable(sow.result.state, 'red').length]).toEqual(['red', 8, 8])
    const { rival, resource } = slots[0] as unknown as { rival: FactionId; resource: Resource }
    expect(take(sow, slots[0]!).state.outraged[rival]).toContain(resource)

    const decry = asked('power-bloc-decry.json')
    expect(attachedCards(decry.result.state, COUNCIL_SLOT)).toEqual([])
    const attached = answered(decry, (state) => attachedCards(state, COUNCIL_SLOT).length > 0)
    expect([attachedCards(attached, COUNCIL_SLOT), campaignState(attached).council]).toEqual([['cc13'], 'in session'])

    const council = asked('power-bloc-council.json')
    expect(attachedCards(council.result.state, COUNCIL_SLOT)).toEqual(['cc13'])
    const secured = take(council, council.actions.find((a) => a.type === 'action/secure' && a['slot'] === COUNCIL_SLOT)!).state
    expect([attachedCards(secured, COUNCIL_SLOT), campaignState(secured).councilSecuredBy]).toEqual([[], council.asks])

    const strike = asked('power-bloc-strike.json')
    expect(strike.actions.map((a) => a.type)).toEqual([EVENT_CONTINUE])
    const { step } = campaignState(strike.result.state)
    expect(step).toMatchObject({ kind: 'court' })
    for (const s of (step as { systems: readonly SystemId[] }).systems) {
      expect(contentsOf(strike.result.state.figures, Location.system(s)).filter((id) => strike.result.state.damaged.includes(id)), s).toEqual([])
    }

    for (const [file, met, power] of [['power-bloc-one.json', 1, 2], ['power-bloc-both.json', 2, 8]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const scored = answered(chapter, (x) => grandResults(x) !== before && grandResults(x).length > 0)
      const result = grandResults(scored).find((x) => x.faction === 'red')!
      expect([result.tests.filter((t) => t.met).length, result.power], file).toEqual([met, power])
    }
  })

  it('the Planet Breaker in Act III: the setup, one grand ambition and both, and Planet-Eater Loose after a failure', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { fates } = campaignState(result.state)
      return { result, actions: result.continue.actions, who: result.state.factions.find((f) => fates[f] === 'planet-breaker') }
    }
    const answered = (at: { result: RuleResult; actions: readonly Action[] }, found: (after: GameState) => boolean): GameState =>
      at.actions.map((a) => applyExternal(at.result, a, registry).state).find(found)!
    const PLANET_EATER = 'f11-11'
    const slotOf = (state: GameState): number =>
      slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0] === PLANET_EATER)!

    const setup = asked('planet-eater-setup.json')
    const begun = answered(setup, (state) => state.log.some((l) => l.includes('is the Planet Breaker: Break the Worlds of the Reach')))
    expect([begun.act, setup.who, objectiveOf(begun, 'red')]).toEqual([3, 'red', undefined])
    expect([hasLore(begun, 'red', PLANET_HAMMER), brokenWorlds(begun).length > 0]).toEqual([true, true])

    for (const [file, met, power] of [['planet-eater-one.json', 1, 3], ['planet-eater-both.json', 2, 4]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const scored = answered(chapter, (x) => grandResults(x) !== before && grandResults(x).length > 0)
      const [result] = grandResults(scored)
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power], file).toEqual([chapter.who, met, power])
    }

    const loose = asked('planet-eater-loose.json')
    const { step } = campaignState(loose.result.state)
    expect(step).toMatchObject({ kind: 'court', card: PLANET_EATER })
    expect(brokenWorlds(loose.result.state)).toEqual(expect.arrayContaining([...(step as { systems: readonly SystemId[] }).systems]))
    expect(slotOf(loose.result.state)).toBe((step as { slot: number }).slot)

    const secure = asked('planet-eater-secure.json')
    const slot = slotOf(secure.result.state)
    const agents = contentsOf(secure.result.state.figures, Location.court(slot)).length
    const rolled = applyExternal(secure.result, secure.actions.find((a) => a.type === 'action/secure' && a['slot'] === slot)!, registry)
    expect(campaignState(rolled.state).step).toMatchObject({ kind: 'subdue', needs: 3 })
    expect((campaignState(rolled.state).step as { rolls: readonly unknown[] }).rolls).toHaveLength(agents)

    const roll = asked('planet-eater-roll.json')
    expect(campaignState(roll.result.state).step).toMatchObject({ kind: 'subdue', hits: 3, needs: 3 })
    const buried = applyExternal(roll.result, roll.actions[0]!, registry).state
    expect(contentsOf(buried.courtCards, CourtPile.deck()).at(-1)).toBe(PLANET_EATER)
  })

  it("the Blight Speaker in Act III: the setup, Anger, Harvest, one grand ambition and both, and two Crises", () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { fates } = campaignState(result.state)
      return { result, actions: result.continue.actions, who: result.state.factions.find((f) => fates[f] === 'blight-speaker')! }
    }
    const answered = (at: { result: RuleResult; actions: readonly Action[] }, found: (after: GameState) => boolean): GameState =>
      at.actions.map((a) => applyExternal(at.result, a, registry).state).find(found)!

    const setup = asked('blight-hunger-setup.json')
    const begun = answered(setup, (state) => state.log.some((l) => l.includes('is the Blight Speaker: Gorge the Blight with Bodies')))
    expect([begun.act, objectiveOf(begun, setup.who), onBlightHunger(begun)]).toEqual([3, undefined, []])
    expect(begun.lores[setup.who]).toEqual(expect.arrayContaining(['f13-04', 'f13-13']))

    const anger = asked('blight-hunger-anger.json')
    const go = anger.actions.find((a) => a.type === 'campaign/anger-go')!
    expect(anger.actions.filter((a) => a.type === 'campaign/anger-change').length).toBeGreaterThan(0)
    const struck = applyExternal(anger.result, go, registry)
    expect(campaignState(struck.state).step).toMatchObject({ kind: 'blight', system: (go['systems'] as readonly SystemId[])[0], anger: anger.who })

    const harvest = asked('blight-hunger-harvest.json')
    const reaps = harvest.actions.filter((a) => a.type === 'campaign/reap')
    expect(reaps).toHaveLength(3)
    const planet = reaps.find((a) => !String(a['system']).endsWith('Gate'))
    if (planet !== undefined) {
      expect(applyExternal(harvest.result, planet, registry).state.log.some((l) => l.includes('destroyed a damaged Blight') && l.includes('Blight Reapers'))).toBe(true)
    }

    for (const [file, met, power] of [['blight-hunger-one.json', 1, 2], ['blight-hunger-both.json', 2, 8]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const scored = answered(chapter, (x) => grandResults(x) !== before && grandResults(x).length > 0)
      const [result] = grandResults(scored)
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power], file).toEqual([chapter.who, met, power])
      // What was on Blight Hunger went home once it had counted.
      expect(onBlightHunger(scored), file).toEqual([])
    }

    expect(campaignState(asked('blight-hunger-purge.json').result.state).step).toMatchObject({ kind: 'court' })
    const panic = asked('blight-hunger-panic.json')
    expect(panic.actions.map((a) => [a.type, a['left']])).toEqual(Array(3).fill(['campaign/panic-return', 3]))
    const slot = Number(panic.actions[0]!['slot'])
    const agents = (state: GameState): number => contentsOf(state.figures, Location.court(slot)).length
    expect(agents(applyExternal(panic.result, panic.actions[0]!, registry).state)).toBe(agents(panic.result.state) - 1)
  })

  it('the Admiral in Act III: the setup, the turn of a Regent bound by Martial Law, Mass Uprising, and a grand ambition', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction }
    }
    const setup = asked('martial-law-setup.json')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Admiral: Keep the Monopoly on Force')))!
    expect([begun.act, objectiveOf(begun, 'red'), campaignState(begun).laws?.includes(MARTIAL_LAW)]).toEqual([3, undefined, true])

    // Yellow has ships beside Imperial ones, and is not asked about them.
    const bound = asked('martial-law-bound.json')
    const state = bound.result.state
    expect([bound.faction, boundByMartialLaw(state, 'yellow'), barredFrom(state, '5-Arrow')]).toEqual(['yellow', true, ['yellow']])
    const take = (action: string): RuleResult =>
      applyExternal(bound.result, bound.actions.find((a) => a.type === 'action/take' && a['action'] === action)!, registry)
    const moving = take('Move')
    const pick = moving.continue.kind === 'ask' ? moving.continue.actions.find((a) => a['from'] === '5-Arrow') : undefined
    let moved = applyExternal(moving, pick!, registry)
    if (moved.continue.kind === 'ask' && moved.continue.actions[0]!.type === 'action/move-ships') {
      moved = applyExternal(moved, moved.continue.actions[0]!, registry)
    }
    expect(moved.continue.kind === 'ask' ? moved.continue.prompt : '').not.toContain('Imperial')

    const uprising = campaignState(asked('martial-law-uprising.json').result.state).step
    expect(uprising).toMatchObject({ kind: 'court' })
    expect(uprising?.kind === 'court' ? uprising.lines.join() : '').toContain('every damaged ship was destroyed')

    const chapter = asked('martial-law-one.json')
    const before = grandResults(chapter.result.state)
    const [result] = chapter.actions
      .map((a) => grandResults(applyExternal(chapter.result, a, registry).state))
      .find((x) => x !== before && x.length > 0)!
    expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power]).toEqual(['red', 1, 4])
  })

  it('the Advocate in Act III: the setup, a steal, Guild Fair, the grand ambitions, and Guilds Withdraw', () => {
    const asked = (file: string) => {
      const { result } = load(file)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction }
    }
    const setup = asked('guild-supremacy-setup.json')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Advocate: Consolidate Guild Supremacy')))!
    expect([begun.act, objectiveOf(begun, 'red'), guildSupremacy(begun)]).toEqual([3, undefined, true])

    const steal = asked('guild-supremacy-steal.json')
    expect(steal.actions.map((a) => a.type)).toEqual(['campaign/guildmasters-steal', 'action/skip'])
    const [taken] = steal.actions
    const after = applyExternal(steal.result, taken!, registry).state
    expect(securedCards(steal.result.state, 'red')).toContain(taken!['stolen'])
    expect(securedCards(after, steal.faction)).toContain(taken!['stolen'])

    const fair = campaignState(asked('guild-supremacy-fair.json').result.state).step
    expect(fair?.kind === 'court' ? fair.lines.join() : '').toMatch(/players secure every Guild card they can.* secured /)

    for (const [file, met, power] of [['one', 1, 3], ['both', 2, 4]] as const) {
      const chapter = asked(`guild-supremacy-${file}.json`)
      const before = grandResults(chapter.result.state)
      const [result] = chapter.actions
        .map((a) => grandResults(applyExternal(chapter.result, a, registry).state))
        .find((x) => x !== before && x.length > 0)!
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power]).toEqual(['red', met, power])
    }

    const withdraw = asked('guild-supremacy-withdraw.json')
    expect(withdraw.actions.map((a) => a.type)).toEqual(Array(3).fill('campaign/withdraw-bury'))
    expect(resolutionOf(withdraw.result.state, 'red', 2)?.completed).toBe(false)
  })

  it('the Believer in Act III: the setup, the ambitions closed, Breaking the Faith, the grand ambitions, and a failed Act II', () => {
    const asked = (file: string) => {
      const { result } = load(`guide-the-flock-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction, types: result.continue.actions.map((a) => a.type) }
    }
    const ideals = (state: GameState) => campaignState(state).faith!.ideals
    const setup = asked('setup')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Believer: Guide the Flock')))!
    expect([begun.act, objectiveOf(begun, 'red'), securedCards(begun, 'red').includes(THE_PROPHET)]).toEqual([3, undefined, true])
    expect(campaignState(begun).laws?.slice(-2)).toEqual([DOMINANT_FAITH, BREAKING_THE_FAITH])
    expect(ideals(begun)).toEqual(ideals(setup.result.state))

    const closed = asked('closed')
    expect(closed.result.state.lead?.cardId).toBe('Administration-2')
    expect(closed.actions.map((a) => a['ambition'])).toEqual(['Edenguard', undefined])
    expect(closedToUnfaithful(closed.result.state, closed.faction, 'Tycoon')).toBe(true)

    const broken = asked('break')
    expect(broken.types).toEqual([...Array(broken.types.length - 1).fill('campaign/remove-ideal'), 'campaign/leave-ideals'])
    const [off] = broken.actions
    const without = applyExternal(broken.result, off!, registry).state
    expect(Object.keys(ideals(without))).toEqual(Object.keys(ideals(broken.result.state)).filter((a) => a !== off!['ambition']))

    for (const [file, met] of [['one', 1], ['both', 2]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const [result] = chapter.actions
        .map((a) => grandResults(applyExternal(chapter.result, a, registry).state))
        .find((x) => x !== before && x.length > 0)!
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power]).toEqual(['red', met, 4])
    }

    const lay = asked('lay')
    expect(lay.types).toEqual(['campaign/doctrine', 'campaign/doctrine'])
    expect(highestFaithfulHolder(lay.result.state)).toBe(lay.faction)
    expect(resolutionOf(lay.result.state, 'red', 2)?.completed).toBe(false)
    const repressed = asked('repressed')
    const { state } = repressed.result
    expect(state.ambitions.filter((a) => closedWithoutIdeal(state, repressed.faction, a))).toEqual(state.ambitions.filter((a) => ideals(state)[a] === undefined))
  })

  it("the Warden in Act III: the setup, a Court token to place and one that closes a card, the edict, Warden's Levy, Feast Day and the grand ambitions", () => {
    const asked = (file: string) => {
      const { result } = load(`feudal-courts-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction, types: result.continue.actions.map((a) => a.type) }
    }
    const courts = (state: GameState) => campaignState(state).courts ?? {}
    const setup = asked('setup')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Warden: Return to the Old Ways')))!
    expect([begun.act, objectiveOf(begun, 'blue'), hasLore(begun, 'blue', WARDENS_LEVY)]).toEqual([3, undefined, true])
    expect([lawInForce(begun, FEUDAL_COURTS), edictInForce(begun, LORDS_GAIN_POWER), courts(begun)]).toEqual([true, true, {}])

    const token = asked('token')
    expect(token.types).toEqual(['campaign/court-token', 'campaign/court-token', 'campaign/court-token-none'])
    const [first] = token.actions
    expect(courts(applyExternal(token.result, first!, registry).state)[first!['slot'] as number]).toBe(first!['cluster'])

    const closed = asked('closed')
    const shut = Object.entries(courts(closed.result.state)).filter(([slot]) => !closed.actions.some((a) => a['slot'] === Number(slot)))
    expect(shut).toHaveLength(1)
    const cluster = shut[0]![1]!
    expect(lordOf(closed.result.state, cluster)).not.toBe(closed.faction)
    expect(vassalsIn(closed.result.state, cluster)).not.toContain(closed.faction)

    const edict = asked('edict')
    expect(edict.types).toEqual(['action/influence', 'action/secure', 'campaign/lord-pass'])
    expect(lordOf(edict.result.state, courts(edict.result.state)[edict.actions[0]!['slot'] as number]!)).toBe(edict.faction)

    const levy = asked('levy')
    expect(levy.actions.map((a) => a['vassal'])).toEqual(['yellow', 'blue', undefined])
    const levied = applyExternal(levy.result, levy.actions[0]!, registry).state
    expect(onWardensLevy(levied)).toHaveLength(onWardensLevy(levy.result.state).length + 1)
    const hits = asked('hits')
    expect(hits.types.length).toBeGreaterThan(1)
    expect(hits.actions.map((a) => a['target'])).toEqual(expect.arrayContaining([...onWardensLevy(hits.result.state)]))
    expect(hits.types).toEqual(onWardensLevy(hits.result.state).map(() => 'battle/hit'))

    const feast = asked('feast')
    expect(feast.types).toEqual(['campaign/feast-seat', 'vox/done'])
    const [seat] = feast.actions
    expect(lordOf(feast.result.state, seat!['cluster'] as number)).not.toBe(feast.faction)
    expect(lordOf(applyExternal(feast.result, seat!, registry).state, seat!['cluster'] as number)).toBe(feast.faction)

    for (const [file, warden, met, power] of [['one', 'blue', 1, 2], ['both', 'red', 2, 4]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const [result] = chapter.actions
        .map((a) => grandResults(applyExternal(chapter.result, a, registry).state))
        .find((x) => x !== before && x.length > 0)!
      expect([result!.faction, result!.tests.filter((t) => t.met).length, result!.power]).toEqual([warden, met, power])
    }
  })

  it('the Founder in Act III: the setup, both halves of Mass Call for Armistice, Incite Revolt, a tie with Spirit of Freedom and the grand ambitions', () => {
    const asked = (file: string) => {
      const { result } = load(`secure-freedom-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction, types: result.continue.actions.map((a) => a.type) }
    }
    const setup = asked('setup')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Founder: Secure Freedom for All')))!
    expect([begun.act, objectiveOf(begun, 'red'), hasLore(begun, 'red', SPIRIT_OF_FREEDOM), hasGuild(begun, 'red', FREEDOM_FIGHTERS)]).toEqual([3, undefined, true, true])
    expect([edictInForce(begun, MASS_CALL_FOR_ARMISTICE), edictInForce(begun, CALL_FOR_ARMISTICE)]).toEqual([true, false])

    const powers = (state: GameState): number[] => membersOf(state).map((f) => state.power[f]!)
    const member = asked('member')
    expect(member.result.state.power[member.faction]).toBe(Math.min(...powers(member.result.state)))
    const founder = asked('founder')
    expect(founder.faction).toBe('red')
    for (const { result, actions, types } of [member, founder]) {
      expect(new Set(types.slice(0, -1))).toEqual(new Set(['campaign/armistice-attach']))
      const slot = actions[0]!['slot'] as number
      expect(armisticeAt(result.state, slot)).toBeUndefined()
      expect(armisticeAt(applyExternal(result, actions[0]!, registry).state, slot)).toBeDefined()
    }

    const revolt = asked('revolt')
    const where = applyExternal(revolt.result, revolt.actions.find((a) => a['alt'] === 'revolt')!, registry)
    const at = where.continue.kind === 'ask' ? where.continue.actions.filter((a) => a.type === 'campaign/revolt') : []
    expect(at).toHaveLength(2)
    for (const a of at) {
      const { doomed } = revoltAt(where.state, 'red', a['system'] as string)!
      const { figures } = applyExternal(where, a, registry).state
      expect(doomed.filter((id) => figures.at.get(id) === `system:${String(a['system'])}`)).toEqual([])
    }
    const spared = asked('spared')
    const some = spared.actions.find((a) => String(a['label']).includes('cannot be harmed now'))!
    const { spared: safe } = revoltAt(spared.result.state, 'red', some['system'] as string)!
    expect(membersOf(spared.result.state)).toEqual(expect.arrayContaining(['red', ...safe]))
    const after = applyExternal(spared.result, some, registry).state
    const ships = (state: GameState) => contentsOf(state.figures, Location.system(some['system'] as string)).filter((id) => safe.some((c) => id.startsWith(`${c}/Ship/`)))
    expect(ships(after)).toEqual(ships(spared.result.state))

    const tie = asked('tie')
    const agents = (slot: number, f: string): number =>
      contentsOf(tie.result.state.figures, Location.court(slot)).filter((id) => id.startsWith(`${f}/Agent/`)).length
    const card = tie.actions.find((a) => a.type === 'action/secure' && ['yellow', 'blue'].some((f) => agents(a['slot'] as number, f) === agents(a['slot'] as number, 'red')))!
    const rivals = ['yellow', 'blue'].filter((f) => agents(card['slot'] as number, f) === agents(card['slot'] as number, 'red'))
    expect(rivals.some((f) => !membersOf(tie.result.state).includes(f as FactionId))).toBe(true)
    const [prize] = contentsOf(tie.result.state.courtCards, CourtPile.slot(card['slot'] as number))
    expect(hasGuild(applyExternal(tie.result, card, registry).state, 'red', prize!)).toBe(true)

    for (const [file, met, power] of [['one', 1, 3], ['both', 2, 14]] as const) {
      const chapter = asked(file)
      const before = grandResults(chapter.result.state)
      const [result] = chapter.actions
        .map((a) => grandResults(applyExternal(chapter.result, a, registry).state))
        .find((x) => x !== before && x.length > 0)!
      expect([result!.faction, result!.tests.filter((q) => q.met).length, result!.power]).toEqual(['red', met, power])
    }
  })

  it("the Caretaker in Act III: the setup, both questions at a chapter's end, Golems Sate Their Appetite and Golem Worship", () => {
    const asked = (file: string) => {
      const { result } = load(`consume-lore-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction }
    }
    const setup = asked('setup')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Caretaker: Consume Dangerous Lore')))!
    expect([begun.act, objectiveOf(begun, 'red'), edictInForce(begun, GOLEMS_SATE_THEIR_APPETITE)]).toEqual([3, undefined, true])
    for (const id of ['f05-17', 'f05-18', 'f05-19']) expect(begun.courtCards.at.has(id), id).toBe(true)

    // A lore card and then a Golem, and the chapter is paid and over.
    const lore = asked('lore')
    expect([lore.faction, grandChoosing(lore.result.state)]).toEqual(['red', true])
    const card = lore.actions[0]!['card'] as string
    const then = applyExternal(lore.result, lore.actions[0]!, registry)
    expect(then.state.courtCards.at.get(card)).toBe(COURT_SCRAP)
    for (const from of [then, asked('golem').result]) {
      if (from.continue.kind !== 'ask') throw new Error('not asked for a Golem')
      expect(from.continue.actions.map((a) => a.type)).toContain('campaign/silence-golem')
      const { state } = applyExternal(from, from.continue.actions[0]!, registry)
      const { chapter } = from.state
      expect(grandResults(state).find((r) => r.faction === 'red')).toMatchObject({ tests: [{ met: true }, { met: true }], power: grandPower(chapter, 2) })
      expect(state.power['red']! - from.state.power['red']!).toBe(grandPower(chapter, 2))
      expect(golemsInPlay(state)).toHaveLength(golemsInPlay(from.state).length - 1)
    }

    const guild = asked('guild')
    const spent = guild.actions[0]!['card'] as string
    expect(applyExternal(guild.result, guild.actions[0]!, registry).state.courtCards.at.get(spent)).toBe(COURT_SCRAP)
    const court = asked('court')
    const lines = court.actions.flatMap((a) => applyExternal(court.result, a, registry).state.log.slice(court.result.state.log.length))
    expect(lines.some((l) => /^Golems Sate Their Appetite: blue has no Guild card, so Relic Cartel was scrapped/.test(l))).toBe(true)

    const crisis = asked('crisis')
    const city = crisis.actions[1]!
    const home = applyExternal(crisis.result, city, registry).state
    expect([city.type, home.figures.at.get(city['figure'] as string)]).toEqual(['campaign/worship-city', 'reserve:red'])
    const secured = asked('secured')
    const take = secured.actions.find((a) => a.type === 'campaign/worship-take')!
    const taken = applyExternal(secured.result, take, registry).state
    expect([golemsHeld(taken, secured.faction).includes(take['golem'] as string), isAwake(taken, take['golem'] as string)]).toEqual([true, true])
  })

  it("the Magnate in Act III: the setup, the Monopoly to scrap, both sides of the Economy, Prospectors and Extortion", () => {
    const asked = (file: string) => {
      const { result } = load(`content-riches-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction }
    }
    const cityOf = (state: GameState, f: FactionId, s: SystemId) => contentsOf(state.figures, Location.system(s)).find((id) => id.startsWith(`${f}/City/`))
    const setup = asked('setup')
    const begun = setup.actions
      .map((a) => applyExternal(setup.result, a, registry).state)
      .find((state) => state.log.some((l) => l.includes('is the Magnate: Escape the Reach')))!
    expect([begun.act, objectiveOf(begun, 'red'), economyOf(begun)]).toEqual([3, undefined, 'closed'])
    expect(hasGuild(begun, 'red', PROSPECTORS)).toBe(true)

    // The Monopoly chosen goes, with the last of its type red has, and the chapter is over.
    const scrap = asked('scrap')
    expect([scrap.faction, scrap.actions.length]).toEqual(['red', 4])
    const gone = scrap.actions[0]!['resource'] as Resource
    const after = applyExternal(scrap.result, scrap.actions[0]!, registry).state
    expect([monopolyScrapped(after, gone), resourcesHad(after, 'red', gone), after.chapter]).toEqual([true, 0, scrap.result.state.chapter + 1])

    // Yellow's own city is barred to them, and no Tax on offer is there.
    const closed = asked('closed')
    const barred = closed.result.state.board.systems.filter((s) => closedTo(closed.result.state, 'yellow', s) !== undefined && cityOf(closed.result.state, 'yellow', s) !== undefined)
    expect([closed.faction, economyOf(closed.result.state), barred]).toEqual(['yellow', 'closed', ['6-Crescent']])
    expect(closed.actions.some((a) => a.type === 'action/tax-city')).toBe(true)
    expect(closed.actions.map((a) => a['system'])).not.toContain('6-Crescent')

    const open = asked('open')
    const again = open.actions.find((a) => a.type === 'action/tax-city' && a['system'] === '5-Crescent')!
    const { taxedThisTurn } = open.result.state
    expect([economyOf(open.result.state), contentsOf(open.result.state.figures, Location.system('5-Crescent')).some((id) => taxedThisTurn.includes(id))]).toEqual(['open', true])
    expect(applyExternal(open.result, again, registry).state.log.length).toBeGreaterThan(open.result.state.log.length)

    const prospect = asked('prospect')
    const here = (state: GameState, s: SystemId) => contentsOf(state.figures, Location.system(s)).filter((id) => id.startsWith('red/'))
    const far = prospect.actions.filter((a) => a.type === 'action/build' && here(prospect.result.state, a['system'] as SystemId).length === 0)
    expect(far.map((a) => a['piece'])).toEqual(['City', 'City'])
    const built = applyExternal(prospect.result, far[0]!, registry).state
    expect(here(built, far[0]!['system'] as SystemId).map((id) => id.split('/')[1])).toEqual(['City'])

    const crisis = asked('crisis')
    const lines = applyExternal(crisis.result, crisis.actions[0]!, registry).state.log.slice(crisis.result.state.log.length)
    expect(lines).toContain('Extortion: a crisis')
    expect(lines.some((l) => /^Extortion: .* discarded 1/.test(l))).toBe(true)

    const secured = asked('secured')
    const steal = secured.actions[0]!
    const [rival, resource] = [steal['rival'] as FactionId, steal['resource'] as Resource]
    const taken = applyExternal(secured.result, steal, registry).state
    expect(steal.type).toBe('campaign/extort')
    expect(resourcesHad(taken, rival, resource)).toBe(resourcesHad(secured.result.state, rival, resource) - 1)
    expect(resourcesHad(taken, secured.faction, resource)).toBe(resourcesHad(secured.result.state, secured.faction, resource) + 1)
  })

  it('the Pacifist in Act III: the setup, Empathy for All, Forgive in a Summit, the Rebuke, the scorings and the Empaths', () => {
    const asked = (file: string) => {
      const { result } = load(`nonviolence-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      return { result, actions: result.continue.actions, faction: result.continue.faction }
    }
    /** What an answer's lines say, and the table after it. */
    const after = (r: RuleResult, a: Action) => {
      const next = applyExternal(r, a, registry)
      return { next, state: next.state, lines: next.state.log.slice(r.state.log.length) }
    }
    const setup = asked('setup')
    const begun = after(setup.result, setup.actions[0]!)
    expect(begun.lines).toContain('blue is the Pacifist: Demonstrate Nonviolence')
    expect([begun.state.act, objectiveOf(begun.state, 'blue'), lawInForce(begun.state, EMPATHY_FOR_ALL), edictInForce(begun.state, REBUKE_OF_THE_EMPATHS)]).toEqual([3, undefined, true, true])
    expect(witnessesOnMap(begun.state)).toBe(0)

    // The attack provokes its Outrage, whatever the dice say.
    const battle = asked('battle')
    const roll = battle.actions.find((a) => a.type === 'battle/roll')!
    const type = empathyProvokes(battle.result.state, battle.faction, roll['system'] as SystemId)!
    let fought: RuleResult = battle.result
    expect(outragedResources(fought.state, battle.faction)).not.toContain(type)
    for (let i = 0; i < 30 && !outragedResources(fought.state, battle.faction).includes(type); i++) {
      if (fought.continue.kind !== 'ask') throw new Error('the attack asks nothing more')
      fought = applyExternal(fought, fought.continue.actions[0]!, registry)
    }
    expect(fought.state.log.some((l) => l.startsWith('Empathy for All: '))).toBe(true)

    // Forgive, from the Call to Order: a Psionic of the caller's for an Outrage of the Rival's.
    const summit = asked('summit')
    const pardon = summit.actions.find((a) => a.type === 'campaign/summit-pardon')!
    for (const from of [after(summit.result, pardon).next, asked('forgive').result]) {
      if (from.continue.kind !== 'ask') throw new Error('not asked which Outrage')
      const one = from.continue.actions.find((a) => a.type === 'campaign/summit-forgive')!
      const { from: rival, to: caller, resource } = one['item'] as { from: FactionId; to: FactionId; resource: Resource }
      const { state } = after(from, one)
      expect([outragedResources(from.state, rival).includes(resource), outragedResources(state, rival).includes(resource)]).toEqual([true, false])
      expect(resourcesHad(state, caller, 'Psionic')).toBe(resourcesHad(from.state, caller, 'Psionic') - 1)
      expect(favorsOf(state, caller).length).toBe(favorsOf(from.state, caller).length + 1)
    }

    const rebuke = asked('rebuke')
    const { lines } = after(rebuke.result, rebuke.actions[0]!)
    expect(lines.some((l) => /^Rebuke of the Empaths: .* which match their Outrage$/.test(l))).toBe(true)
    expect(lines.some((l) => /^Rebuke of the Empaths: \w+ gained 1 Psionic$/.test(l))).toBe(true)

    for (const [stop, chapter, met] of [['one', 2, 1], ['both', 1, 2]] as const) {
      const { result, actions } = asked(stop)
      const paid = actions.map((a) => after(result, a)).find((next) => next.lines.some((l) => l.startsWith('blue fulfilled ')))!
      expect(result.state.chapter, stop).toBe(chapter)
      const grand = grandResults(paid.state).find((r) => r.faction === 'blue')!
      expect([grand.tests.filter((t) => t.met).length, grand.power], stop).toEqual([met, grandPower(chapter, met)])
    }

    const empaths = asked('empaths')
    const poorest = leastPower(empaths.result.state)
    const crisis = after(empaths.result, empaths.actions[0]!)
    expect(crisis.lines.some((l) => new RegExp(`^Itinerant Empaths: a crisis .* ${poorest} has \\d+ empty slots? and gained \\d Psionic`).test(l))).toBe(true)
  })

  it('the Peacekeeper in Act III: the setup, a Ceasefire ended, Peace brokered, both edicts, Arms Interest and the scorings', () => {
    const asked = (file: string) => {
      const { result } = load(`peaceful-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { actions, faction } = result.continue
      return { result, actions, faction, of: (type: string) => actions.filter((a) => a.type === type) }
    }
    /** What an answer's lines say, and the table after it. */
    const after = (r: RuleResult, a: Action) => {
      const next = applyExternal(r, a, registry)
      return { next, state: next.state, lines: next.state.log.slice(r.state.log.length) }
    }
    const setup = asked('setup')
    const begun = after(setup.result, setup.actions[0]!)
    expect(begun.lines).toContain('blue is the Peacekeeper: A Peaceful Reach')
    expect([begun.state.act, objectiveOf(begun.state, 'blue'), peaceful(setup.result.state)]).toEqual([3, undefined, undefined])
    // Peace where they control a system, and War in the rest of the six.
    const calm = [1, 2, 3, 4, 5, 6].filter((c) => controlledIn(begun.state, ['blue'], c) > 0)
    expect([peaceful(begun.state), warring(begun.state).length]).toEqual([calm, 6 - calm.length])
    for (const id of ['f15-05', 'f15-06']) expect(begun.state.courtCards.at.get(id), id).toBeDefined()

    const attack = asked('ceasefire')
    const end = attack.of('campaign/end-ceasefire')[0]!
    const cluster = Number(end['cluster'])
    const paid = after(attack.result, end)
    expect([peaceful(attack.result.state)!.includes(cluster), peaceful(paid.state)!.includes(cluster)]).toEqual([true, false])
    expect(resourcesHad(paid.state, attack.faction, end['resource'] as Resource)).toBe(
      resourcesHad(attack.result.state, attack.faction, end['resource'] as Resource) - 1,
    )
    if (paid.next.continue.kind !== 'ask') throw new Error('the attack did not go on')
    expect(paid.next.continue.actions.some((a) => a.type === 'battle/roll')).toBe(true)

    // Peace, from the floor and from whose consent to have, each a Rival's by asking.
    const broker = asked('broker')
    const start = after(broker.result, broker.of('campaign/summit-broker')[0]!)
    expect(start.next.continue.kind).toBe('ask')
    const consent = asked('consent')
    const which = Number(consent.of('campaign/summit-broker-ask')[0]!['cluster'])
    const bought = after(consent.result, consent.of('campaign/summit-broker')[0]!)
    expect(peaceful(consent.result.state)).not.toContain(which)
    expect(peaceful(bought.state)).toContain(which)
    expect(favorsOf(bought.state, consent.faction).length).toBe(favorsOf(consent.result.state, consent.faction).length - 1)

    const balk = asked('balk')
    const turned = balk.of('campaign/balk')[0]!
    expect(balksAt(balk.result.state)).toContain(turned['cluster'])
    expect(peaceful(after(balk.result, turned).state)).not.toContain(turned['cluster'])

    const dividends = asked('dividends')
    const pays = after(dividends.result, dividends.actions[0]!)
    expect(pays.lines.filter((l) => /^Peace Dividends: \w+ gained \d+ Power for \d+ systems?/.test(l))).toHaveLength(2)

    const arms = asked('arms')
    const built = after(arms.result, arms.actions.find((a) => a['alt'] === 'assemble')!)
    expect(resourcesHad(built.state, arms.faction, 'Weapon')).toBe(resourcesHad(arms.result.state, arms.faction, 'Weapon') + 1)

    for (const [stop, who, least] of [['one', 'blue', 2], ['both', 'red', 5]] as const) {
      const { result, actions } = asked(stop)
      expect(result.state.chapter, stop).toBe(1)
      const scored = actions.map((a) => after(result, a)).find((next) => next.lines.some((l) => l.startsWith(`${who} fulfilled `)))!
      const grand = grandResults(scored.state).find((r) => r.faction === who)!
      const met = stop === 'one' ? 1 : 2
      expect([grand.tests.filter((t) => t.met).length, grand.power], stop).toEqual([met, grandPower(1, met)])
      expect(peaceful(scored.state)!.length, stop).toBeGreaterThanOrEqual(least)
    }
  })

  it('the Steward in Act III: the setup, Imperial Sponsor, a Sponsored ambition declared, each of the Policies\' new parts, the two cards and the scorings', () => {
    const asked = (file: string) => {
      const { result } = load(`sponsor-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { actions, faction } = result.continue
      return { result, actions, faction, of: (type: string) => actions.filter((a) => a.type === type) }
    }
    /** What an answer's lines say, and the table after it. */
    const after = (r: RuleResult, a: Action) => {
      const next = applyExternal(r, a, registry)
      return { next, state: next.state, lines: next.state.log.slice(r.state.log.length) }
    }
    const inTrust = (state: GameState): number => trustTokens(state).length

    const setup = asked('setup')
    expect([campaignState(setup.result.state).sponsored, objectiveOf(setup.result.state, 'red')]).toEqual(['tile', undefined])
    expect([campaignState(setup.result.state).firstRegent, governsWithAuthority(setup.result.state)]).toEqual([setup.faction, true])
    const escalation = after(setup.result, setup.of('campaign/authority').find((a) => a['to'] === 'escalation')!)
    expect([campaignState(escalation.state).policy, shipsRequisitioned(escalation.state)]).toEqual(['escalation', 4])
    // The three cards that the completed Act II brought.
    for (const id of ['f01-15', 'f01-16', 'f01-17']) expect(setup.result.state.courtCards.at.get(id), id).toBeDefined()

    const token = asked('token')
    const from = sponsoredAmbition(token.result.state)!
    const [stay, go] = [token.of('campaign/sponsor').find((a) => a['ambition'] === from)!, token.of('campaign/sponsor').find((a) => a['ambition'] !== from)!]
    expect(sponsoredAmbition(after(token.result, stay).state)).toBe(from)
    expect(sponsoredAmbition(after(token.result, go).state)).toBe(go['ambition'])

    const trust = asked('trust')
    expect(inTrust(after(trust.result, trust.of('campaign/collect')[0]!).state)).toBe(inTrust(trust.result.state) + 1)
    expect(inTrust(after(trust.result, trust.of('campaign/sponsor-pass')[0]!).state)).toBe(inTrust(trust.result.state))

    // An Outlaw who declared the Sponsored ambition: a resource, second place's Power, and the
    // Empire.
    const take = asked('take')
    const picked = take.of('campaign/sponsored-take')[0]!
    const joined = after(take.result, picked)
    expect(campaignState(take.result.state).regents).not.toContain(take.faction)
    expect(campaignState(joined.state).regents).toContain(take.faction)
    expect(campaignState(joined.state).sponsored).toBe('tile')
    expect(inTrust(joined.state)).toBe(inTrust(take.result.state) - 1)
    expect(joined.state.power[take.faction]! - take.result.state.power[take.faction]!).toBe(picked['power'])
    expect(picked['power']).toBe(take.result.state.declared.at(-1)!.marker.low)

    const demand = asked('demand')
    const payer = demand.of('campaign/collect')[0]!['payer'] as FactionId
    expect(campaignState(demand.result.state).regents).not.toContain(payer)
    expect(demandedOf(demand.result.state, demand.faction)).toContain(payer)

    const arms = asked('arms')
    const given = arms.of('campaign/provided').find((a) => a['resource'] !== undefined)!
    const [to, resource] = [given['to'] as FactionId, given['resource'] as Resource]
    expect(resourcesHad(after(arms.result, given).state, to, resource)).toBe(resourcesHad(arms.result.state, to, resource) + 1)

    const navy = asked('navy')
    for (const deed of ['crisis', 'hit'] as const) {
      const where = after(navy.result, navy.of('campaign/navy').find((a) => a['deed'] === deed)!)
      if (where.next.continue.kind !== 'ask') throw new Error('no cluster was asked for')
      const clusters = where.next.continue.actions.filter((a) => a.type === 'vox/uprising')
      expect(clusters.map((a) => a['cluster']), deed).toEqual(navyClusters(navy.result.state, navy.faction, deed))
      expect(after(where.next, clusters[0]!).lines.some((l) => l.startsWith('Navy Reprisal: in ')), deed).toBe(true)
    }

    const insiders = asked('insiders')
    expect(campaignState(insiders.result.state).council).toBe('decided')
    expect(campaignState(after(insiders.result, insiders.of('campaign/insiders-flip')[0]!).state).council).toBe('in session')

    for (const stop of ['one', 'both'] as const) {
      const { result, actions } = asked(stop)
      expect(result.state.chapter, stop).toBe(1)
      const scored = actions.map((a) => after(result, a)).find((next) => next.lines.some((l) => l.startsWith('red fulfilled ')))!
      const grand = grandResults(scored.state).find((r) => r.faction === 'red')!
      const met = stop === 'one' ? 1 : 2
      expect([grand.tests.filter((t) => t.met).length, grand.power], stop).toEqual([met, grandPower(1, met)])
    }
  })

  it('the Pathfinder in Act III: the build their Resolution card gives, the setup, the Pilgrims, the Portal, its cards and the scorings', () => {
    const asked = (file: string) => {
      const { result } = load(`pilgrims-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { actions, faction } = result.continue
      return { result, state: result.state, actions, faction, of: (type: string) => actions.filter((a) => a.type === type) }
    }
    /** What an answer's lines say, and the table after it. */
    const after = (r: RuleResult, a: Action) => {
      const next = applyExternal(r, a, registry)
      return { next, state: next.state, lines: next.state.log.slice(r.state.log.length) }
    }
    const onMap = (state: GameState): number => state.board.systems.reduce((n, s) => n + pilgrimsAt(state, s).length, 0)
    const shipsOf = (state: GameState, s: SystemId): number =>
      contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Ship').length

    // The end of Act II: a build in any slot with room, wherever the Flagship is.
    const build = asked('build')
    expect(build.state.act).toBe(2)
    expect(build.actions.every((a) => a.type === 'campaign/flagship-build' && a['anywhere'] === true)).toBe(true)
    const built = after(build.result, build.actions[0]!)
    expect(built.lines.some((l) => l.startsWith(`${build.faction} built `))).toBe(true)

    const setup = asked('setup')
    const begun = setup.actions.map((a) => after(setup.result, a)).find(({ lines }) => lines.some((l) => /is the Pathfinder: See the Pilgrims Delivered/.test(l)))!
    expect([onMap(begun.state), pilgrimsDelivered(begun.state), seeksTucked(begun.state).length]).toEqual([PILGRIMS, 0, 2])

    // One Pilgrim moved, and it does not move again this turn.
    const walk = asked('move')
    const [step] = walk.of('campaign/pilgrim-move')
    const moved = after(walk.result, step!)
    expect(pilgrimsAt(moved.state, step!['to'] as SystemId).length).toBe(pilgrimsAt(walk.state, step!['to'] as SystemId).length + 1)
    if (moved.next.continue.kind !== 'ask') throw new Error('no other Pilgrim was asked for')
    const onward = moved.next.continue.actions.filter((a) => a.type === 'campaign/pilgrim-move')
    const [went] = onward[0]!['moved'] as FigureId[]
    expect(pilgrimsAt(moved.state, step!['to'] as SystemId)).toContain(went)
    expect(onward.map((a) => [a['from'], a['to']])).toEqual(pilgrimMoves(moved.state, walk.faction, [went!]).map((m) => [m.from, m.to]))

    const portal = asked('portal')
    const at = portalSystem(portal.state)!
    const here = pilgrimsAt(portal.state, at).length
    const used = after(portal.result, portal.of('campaign/use-portal')[0]!)
    expect(here).toBeGreaterThan(0)
    expect([pilgrimsAt(used.state, at).length, pilgrimsDelivered(used.state)]).toEqual([0, pilgrimsDelivered(portal.state) + here])
    expect(seeksTucked(used.state).length).toBe(seeksTucked(portal.state).length - 1)

    // Seek the Portal: a ship of the player's own for its Crisis, and any at the Portal for 2
    // Power.
    const crisis = asked('crisis')
    const lost = crisis.of('campaign/seek-scrap')[0]!
    const from = lost['system'] as SystemId
    expect(shipsOf(after(crisis.result, lost).state, from)).toBeLessThan(shipsOf(crisis.state, from))
    const secure = asked('secure')
    const there = portalSystem(secure.state)!
    const scrapped = after(secure.result, secure.of('campaign/seek-ship')[0]!)
    expect(shipsOf(scrapped.state, there)).toBe(shipsOf(secure.state, there) - 1)
    expect((scrapped.state.power[secure.faction] ?? 0) - (secure.state.power[secure.faction] ?? 0)).toBe(POWER_FOR_A_SHIP)

    const suit = asked('suit')
    const [pick] = suit.of('campaign/call-suit')
    const gone = after(suit.result, pick!)
    for (const f of suit.state.factions.filter((x) => x !== suit.faction)) {
      const left = securedCards(gone.state, f).filter((id) => courtCard(id).kind === 'guild' && courtCard(id).suit === pick!['resource'])
      expect(left.every((id) => isProtected(id)), f).toBe(true)
    }

    for (const stop of ['one', 'both', 'seekers'] as const) {
      const { result, actions, state } = asked(stop)
      const finder = state.factions.find((f) => campaignState(state).fates[f] === 'pathfinder')
      const who = stop === 'seekers' ? state.factions.find((f) => hasGuild(state, f, PORTAL_SEEKERS))! : finder!
      const scored = actions.map((a) => after(result, a)).find((next) => next.lines.some((l) => l.startsWith(`${who} fulfilled `)))!
      const grand = grandResults(scored.state).find((r) => r.faction === who)!
      const met = grand.tests.filter((t) => t.met).length
      if (stop === 'seekers') expect(grand.tests.find((t) => t.asks === SEEKERS_ASK)?.met).toBe(true)
      else expect([grand.tests.length, met], stop).toEqual([2, stop === 'one' ? 1 : 2])
      expect(grand.power, stop).toBe(grandPower(state.chapter, Math.min(met, 2)))
    }
  })

  it('the Pirate in Act III: the Hoard emptied, the Rumors placed, the agents on them, the Smugglers, the declarations and the guesses', () => {
    const asked = (file: string) => {
      const { result } = load(`haven-${file}.json`)
      if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
      const { state } = result
      const { actions, faction } = result.continue
      const pirate = state.factions.find((f) => campaignState(state).fates[f] === 'pirate')!
      return { result, state, actions, faction, pirate, of: (type: string) => actions.filter((a) => a.type === type) }
    }
    /** What an answer's lines say, and the table after it. */
    const after = (r: RuleResult, a: Action) => {
      const next = applyExternal(r, a, registry)
      return { next, state: next.state, lines: next.state.log.slice(r.state.log.length) }
    }

    // The end of Act II: an action for a resource of the Hoard's, or all of it placed or returned.
    const empty = asked('empty')
    expect([empty.state.act, empty.faction]).toEqual([2, empty.pirate])
    const on = hoardTokens(empty.state, empty.pirate).length
    expect(hoardTokens(after(empty.result, empty.of('campaign/hoard-spend')[0]!).state, empty.pirate).length).toBe(on - 1)
    expect(hoardTokens(after(empty.result, empty.of('campaign/hoard-place')[0]!).state, empty.pirate)).toEqual([])
    const returned = after(empty.result, empty.of('campaign/hoard-return')[0]!)
    expect(hoardTokens(returned.state, empty.pirate)).toEqual([])
    // Their own slots are as they were.
    expect(resourcesHad(returned.state, empty.pirate)).toBe(resourcesHad(empty.state, empty.pirate))

    // The four Rumors, on four planets, and the log says only where they are.
    const setup = asked('setup')
    let r = setup.result
    for (let n = 1; n <= 4; n++) {
      if (r.continue.kind !== 'ask') throw new Error('not asked for a Rumor')
      expect([r.continue.faction, r.continue.actions[0]!.type]).toEqual([setup.pirate, 'campaign/rumor-place'])
      r = applyExternal(r, r.continue.actions[n]!, registry)
    }
    expect(new Set(rumorsPlaced(r.state).map((x) => x.system)).size).toBe(4)
    expect(rumorsPlaced(r.state).map((x) => x.face).sort()).toEqual(['cluster', 'false', 'false', 'symbol'])
    expect(r.state.log.slice(setup.state.log.length).join('\n')).not.toMatch(/True|False|cluster|symbol/)

    // An agent on a Rumor, whose player may look at it from then on.
    for (const stop of ['secured', 'raid'] as const) {
      const { result, state, faction, of } = asked(stop)
      const pick = of('campaign/rumor-agent')[0]!
      expect(pick['chance'], stop).toBe(stop)
      const rumor = rumorsPlaced(state).find((x) => x.system === pick['system'])!
      const put = after(result, pick).state
      expect([seesRumor(state, faction, rumor), seesRumor(put, faction, rumor)], stop).toEqual([false, true])
      expect(agentsOnRumor(put, rumor.system).length, stop).toBe(agentsOnRumor(state, rumor.system).length + 1)
    }

    const share = asked('share')
    const deal = share.of('campaign/summit-add').map((a) => a['item'] as SummitItem).find((x) => x.kind === 'rumor')
    if (deal?.kind !== 'rumor') throw new Error('no Rumor to share')
    expect(rumorsToShare(share.state, deal.from, deal.to)).toContain(deal.system)
    expect([deal.from, deal.to]).not.toContain(share.pirate)

    const crisis = asked('crisis')
    const up = (state: GameState): number => rumorsPlaced(state).filter((x) => x.up).length
    expect(crisis.actions.map((a) => after(crisis.result, a)).some((next) => up(next.state) > up(crisis.state))).toBe(true)

    const smuggle = asked('smuggle')
    const city = smuggle.of('action/tax-city').find((a) => !rules(smuggle.state, smuggle.faction, a['system'] as SystemId))!
    expect(smuggles(smuggle.state, smuggle.faction, city['system'] as SystemId)).toBe(true)

    // Both declarations, for what the chapter pays for two.
    const declare = asked('declare')
    expect(declare.of('campaign/haven-declare').map((a) => a['says'])).toEqual(['both', 'empty', 'held', 'nothing'])
    const says = after(declare.result, declare.of('campaign/haven-declare')[0]!)
    const grand = grandResults(says.state).find((x) => x.faction === declare.pirate)!
    expect([grand.tests.map((t) => t.met), grand.power]).toEqual([[true, true], grandPower(declare.state.chapter, 2)])

    // The guesses to the end: 10 Power for each who is right, from the Pirate, or for the Pirate.
    const guess = asked('guess')
    let g = guess.result
    while (g.continue.kind === 'ask' && g.continue.actions[0]!.type === 'campaign/haven-guess') g = applyExternal(g, g.continue.actions[0]!, registry)
    expect(g.continue.kind).toBe('gameOver')
    const { guesses, known } = rumorsOf(g.state)!
    const right = guesses!.filter((x) => x.system === known).map((x) => x.faction)
    const moved = (f: FactionId): number => (g.state.power[f] ?? 0) - (guess.state.power[f] ?? 0)
    expect(moved(guess.pirate)).toBe(right.length === 0 ? FOR_THE_HAVEN : -FOR_THE_HAVEN)
    for (const f of right) expect(moved(f), f).toBe(FOR_THE_HAVEN)
  })

  it('a Flagship attacking: red at the dice, with one for each ship and each fresh starport on the board', () => {
    const { result } = load('flagship-attack.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    expect(result.continue.faction).toBe('red')
    const rolls = result.continue.actions.filter((a) => a.type === 'battle/roll')
    const s = rolls[0]!['system'] as SystemId
    expect(flagshipSystem(result.state, 'red')).toBe(s)
    const ships = battleFleet(result.state, s, 'red').length
    const ports = freshBoardStarports(result.state, 'red')
    expect([ships, ports].every((n) => n > 1)).toBe(true)
    expect(Math.max(...rolls.map((a) => Number(a['skirmish']) + Number(a['assault']) + Number(a['raid'])))).toBe(ships + ports)
  })

  it('a Flagship attacked: a rival with interception to take, and more hits than the ship beside it can', () => {
    const { result } = load('flagship-defend.json')
    if (result.continue.kind !== 'ask') throw new Error('not parked on a question')
    const rival = result.continue.faction
    expect(rival).not.toBe('red')
    const ctx = result.continue.actions[0]!['ctx'] as { system: SystemId; intercepted: number; ships: number; buildings: number }
    const s = ctx.system
    expect(flagshipSystem(result.state, 'red')).toBe(s)
    // The Defense Array's hits are over and above the fresh ships'.
    const ships = battleFleet(result.state, s, 'red')
    const fresh = ships.filter((id) => !result.state.damaged.includes(id)).length
    expect(freshBoardStarports(result.state, 'red')).toBeGreaterThan(0)
    expect(ctx.intercepted).toBe(fresh + freshBoardStarports(result.state, 'red'))
    expect(ctx.ships).toBeGreaterThan(2 * ships.length)
    expect(ctx.buildings).toBeGreaterThan(0)

    // Placed on the first piece offered each time, the hits reach red's board, an Upgrade only
    // once its Armor is gone.
    let r: RuleResult = result
    const offered: string[][] = []
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'battle/hit') {
      const open = r.continue.actions.map((a) => String(a['target']))
      const pieces = boardPieces(r.state, 'red')
      offered.push(open.filter((id) => pieces.some((p) => p.id === id)))
      for (const p of pieces.filter((b) => b.row === 'armor')) {
        expect(open).not.toContain(pieces.find((b) => b.row === 'upgrade' && b.slot === p.slot)?.id)
      }
      r = applyExternal(r, r.continue.actions[0]!, registry)
    }
    expect(offered.at(-1)!.length).toBeGreaterThan(0)
    expect(r.state.log.some((l) => l.startsWith(`${rival} damaged red's `))).toBe(true)
    expect(flagshipSystem(r.state, 'red')).toBe(s)
  })
})
