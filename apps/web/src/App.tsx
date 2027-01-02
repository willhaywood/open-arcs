import { Continue, asksOf, isWaiting } from '@arcs/engine'
import type { FactionId, RuleResult } from '@arcs/engine'
import { useEffect, useMemo, useRef, useState } from 'react'

import { measureBar } from './bar-height.js'
import { canForecast, crisisForecast } from './crisis-forecast.js'
import { edictForecast } from './edict-forecast.js'
import { AskModal } from './components/AskModal.js'
import { AskStrip } from './components/AskStrip.js'
import { AmbitionTrack } from './components/AmbitionTrack.js'
import type { Forecast } from './components/AmbitionTrack.js'
import { Attribution } from './components/Attribution.js'
import { Battle } from './components/Battle.js'
import { ChapterInterlude } from './components/ChapterInterlude.js'
import { Choosing } from './components/Choosing.js'
import { useEventDice } from './components/EventDice.js'
import { EventStop } from './components/EventStop.js'
import { GameOverScreen } from './components/GameOverScreen.js'
import { Board } from './components/Board.js'
import { FateCallout } from './components/FateCallout.js'
import { CourtPanel } from './components/CourtPanel.js'
import { DraftScreen } from './components/DraftScreen.js'
import { CrisisTable } from './components/CrisisTable.js'
import { EdictTable } from './components/EdictTable.js'
import { EmpireSheet, hasEmpire } from './components/EmpireSheet.js'
import { LearnedScreen } from './components/LearnedScreen.js'
import { ActionTray } from './components/ActionTray.js'
import { PreludeScreen } from './components/PreludeScreen.js'
import { SlotBoard } from './components/SlotBoard.js'
import { SummitModal } from './components/SummitModal.js'
import { CardShelf } from './components/CardShelf.js'
import { RaidModal } from './components/RaidModal.js'
import { Hand } from './components/Hand.js'
import { LogPanel, TakeBackTally } from './components/LogPanel.js'
import { TakeBackCallout } from './components/TakeBackCallout.js'
import { NamesForm } from './components/NamesForm.js'
import { NewGame } from './components/NewGame.js'
import { NotifyButton } from './components/NotifyButton.js'
import { PhoneTabs, askedOn, inTray, tabUp } from './components/PhoneTabs.js'
import type { Tab } from './components/PhoneTabs.js'
import { PlayedCards } from './components/PlayedCards.js'
import { PlayerBoards } from './components/PlayerBoards.js'
import { ReplayBar, ReplayOffer, ReplayTurns } from './components/Replay.js'
import { SeatBadge } from './components/SeatBadge.js'
import { ReportButton, ReportMark } from './components/Report.js'
import { HavenSecret, RumorLook } from './components/Rumors.js'
import { PortalSecret, SecretCover } from './components/SecretCover.js'
import { TurnMeta } from './components/TurnMeta.js'
import { SHORT_QUERY, useMedia } from './components/map-touch.js'
import { UpdateRules, offersUpdate } from './components/UpdateRules.js'
import { Watching } from './components/Watching.js'
import { YourGames } from './components/YourGames.js'
import { fromHomeScreen } from './home-screen.js'
import { multiplayerEnabled } from './multiplayer/config.js'
import { canAct, viewFor, waitedOn } from './multiplayer/seat.js'
import type { SeatView } from './multiplayer/seat.js'
import { namedAsk, playerName } from './names.js'
import { setupLabel } from './setups.js'
import { pastScreens } from './past-screens.js'
import { saveGame } from './save-file.js'
import { dialogFor, owns } from './surfaces.js'
import { colorOf } from './theme.js'
import { store, useGame, useInterlude, useMissed, useNames, useReplay } from './store.js'

/** Whose move it is in a position: more than one player's where they answer at once. */
const turnIn = ({ state, continue: cont }: RuleResult, view: SeatView): readonly FactionId[] => {
  if (isWaiting(cont)) return waitedOn(cont, view)
  return state.current === undefined ? [] : [state.current]
}

export function App(): JSX.Element {
  const game = useGame()
  const names = useNames()
  /*
   * A replay has the board show an earlier position, with nothing asked in it. The end of a chapter
   * covers the board, and is the game's own, so the game is what is under it.
   */
  useInterlude()
  const running = useReplay()
  const replay = store.interlude === null ? running : null
  const beat = replay?.beats[replay.at]
  const missed = useMissed()
  const result = beat?.result ?? game
  const seatView = store.seatView()
  const seat = seatView.kind === 'seat' ? seatView.faction : undefined
  /*
   * What the surfaces draw: the engine's ask, as this seat may see it, in the players' names. Kept
   * while none of the three changes, because surfaces hold what the player has picked for as long
   * as the ask is the same one.
   */
  const drawn = useRef<{ readonly cont: Continue; readonly among: boolean } | null>(null)
  const cont = useMemo(() => {
    if (beat !== undefined) return Continue.ask(beat.faction, [])
    if (game === null) return null
    const next = namedAsk(viewFor(game.continue, seatView, store.botSeats()))
    // One of several asked at once: another's answer changes the game and not this player's ask.
    const last = drawn.current
    const same = last !== null && last.among && JSON.stringify(last.cont) === JSON.stringify(next)
    drawn.current = { cont: same ? last.cont : next, among: asksOf(game.continue).length > 1 }
    return drawn.current.cont
  }, [game, beat, seatView.kind, seat, names])
  // Campaign: the dice at an event's stop, which are thrown over the map or in the panel. Not in a
  // replay, nor under the end of a chapter.
  const dice = useEventDice(replay === null && store.interlude === null ? result?.state : undefined, cont)
  const fileInput = useRef<HTMLInputElement>(null)
  /*
   * The log drawer. Local state, deliberately: nothing else reads it, and it must not entangle
   * with saves or undo. No backdrop either — the point of the drawer is reading the log while
   * the game stays playable behind it.
   */
  const [logOpen, setLogOpen] = useState(false)
  /** Whether a replay has its turns listed. It stays as it was for the next one. */
  const [turnsOpen, setTurnsOpen] = useState(false)
  const [hintSlot, setHintSlot] = useState<HTMLElement | null>(null)
  /** Campaign: the Empire sheet. A reference, so local state like the log and open to every seat. */
  const [empireOpen, setEmpireOpen] = useState(false)
  /** Campaign: the table of what the Crises or the Edicts would do. Local too, and everyone's. */
  const [forecastOpen, setForecastOpen] = useState<Forecast | null>(null)
  /** On a phone, the tab last tapped, and the question it was tapped during (`PhoneTabs`). */
  const [looked, setLooked] = useState<{ tab: Tab; during: Continue | null }>({ tab: 'hand', during: null })
  /** On a phone, the question whose dialog was put away to see the board. */
  const [away, setAway] = useState<Continue | null>(null)
  /** Whether it is one with no room for the hand under a tray. */
  const short = useMedia(SHORT_QUERY)
  /**
   * The toolbar's menu, on small screens: Save, Log, Load and New game fold behind one button
   * beside Undo. Wide screens show them in the row, and this has no effect there.
   */
  const [menuOpen, setMenuOpen] = useState(false)
  const toolbar = useRef<HTMLDivElement>(null)
  /** Local games: the form that names the players, under the toolbar. */
  const [namesOpen, setNamesOpen] = useState(false)
  /** A game on older rules: the offer to update it, in the same place. */
  const [updateOpen, setUpdateOpen] = useState(false)
  /** In the Home Screen app: the list of the player's games, in the same place. */
  const [gamesOpen, setGamesOpen] = useState(false)
  /** The list of chapters and acts that have ended, under the top bar's caption (`TurnMeta`). */
  const [pastOpen, setPastOpen] = useState(false)
  // Leaving a game closes them, so the next game does not open with the last one's sheet up.
  const inGame = result !== null
  // Read from another tab. Not in a local game, where it is always the turn of somebody here.
  const yourTurn = game !== null && seatView.kind === 'seat' && canAct(game.continue, seatView)
  useEffect(() => {
    document.title = yourTurn ? 'Your turn · Arcs' : 'Arcs'
  }, [yourTurn])
  // Whether what is asked is for somebody here. On one screen a bot's question is not, though
  // `canAct` has it so.
  const mine = game !== null && replay === null && canAct(game.continue, seatView) && store.botTurn() === undefined
  const dialog = cont === null ? undefined : dialogFor(cont)
  // The player's own dialog is back with their next question. A rival's stays away until it is
  // over: it changes with every step they take, and none is for this player to answer.
  const putAway = dialog !== undefined && away !== null && (!mine || away === cont)
  useEffect(() => setAway(null), [dialog, mine])
  useEffect(() => {
    if (!inGame) {
      setEmpireOpen(false)
      setForecastOpen(null)
      setMenuOpen(false)
      setNamesOpen(false)
      setUpdateOpen(false)
      setGamesOpen(false)
      setPastOpen(false)
    }
  }, [inGame])
  // An open menu or list of games closes on a click anywhere else, or on Escape.
  useEffect(() => {
    if (!menuOpen && !gamesOpen) return
    const close = (): void => {
      setMenuOpen(false)
      setGamesOpen(false)
    }
    const onDown = (e: PointerEvent): void => {
      if (!(e.target instanceof Node) || !toolbar.current?.contains(e.target)) close()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen, gamesOpen])
  useEffect(() => {
    if (!logOpen) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setLogOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [logOpen])

  async function loadGame(file: File | undefined): Promise<void> {
    if (file === undefined) return
    try {
      store.load(await file.text())
      // It holds the last game's names.
      setNamesOpen(false)
      setUpdateOpen(false)
    } catch (e) {
      alert(`Could not load: ${(e as Error).message}`)
    }
  }

  const loadControl = (
    <>
      <button className="ghost" onClick={() => fileInput.current?.click()}>
        Load
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          void loadGame(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </>
  )

  if (game === null || result === null || cont === null) {
    return (
      <div className="newgame-wrap">
        <NewGame />
        <div className="newgame-load">{loadControl}or load a saved game</div>
        <Attribution />
      </div>
    )
  }

  const { state, continue: engineCont } = result
  const past = pastScreens(game)
  /*
   * `waiting` is read from the engine's own answer, before the seat filter — it drives the board
   * highlight and the "waiting for" badge, both of which have to keep naming whoever is genuinely
   * acting. Whose turn it is has never been secret; only their cards are. The badge stays with the
   * game in a replay, as it says whether the table is waiting on this player.
   */
  const waiting = turnIn(result, seatView)
  // Whose board is the full one: this player's own, if they are among those asked.
  const current = seat !== undefined && waiting.includes(seat) ? seat : waiting[0]
  // The Crises and the Edicts are told of in the game as it stands, not in one being replayed.
  const forecasts = replay === null && canForecast(state)
  const told = forecasts ? forecastOpen : null
  const marked =
    told === 'crises'
      ? { systems: crisisForecast(state).systems, mark: 'struck' as const }
      : told === 'edicts'
        ? { systems: edictForecast(state)?.systems ?? [], mark: 'changed' as const }
        : undefined
  /*
   * Whether the controls work. Separate from what is *drawn* — a watcher sees the dice and the
   * court decisions, grayed and inert, and only the two private surfaces are withheld outright.
   */
  const acting = replay === null && canAct(engineCont, seatView)
  /*
   * What a phone shows under the map: where the question is answered, until the player looks at
   * something else.
   */
  const asked = askedOn(state, cont, mine)
  // On a short one the hand has a tab beside the tray's, and a player who waits has theirs in place
  // of a rival's tray.
  const apart = short && asked[0] === 'hand' && inTray(cont)
  const tab = tabUp(asked, cont, looked, apart)
  const trays = !short || (acting && tab !== 'cards')

  return (
    <div className="app">
      <header className="topbar" ref={measureBar}>
        <div className="topbar-left">
          <span className="brand">Arcs</span>
          <span className="board-name">{setupLabel(state.board.name)}</span>
          {/* Was the status panel's heading; the panel itself is gone, the player boards
              along the bottom carry everything else it showed. */}
          <TurnMeta
            state={state}
            past={past}
            open={pastOpen}
            setOpen={setPastOpen}
            onPick={(screen) => store.openPast(screen)}
          />
          <SeatBadge view={seatView} waiting={turnIn(game, seatView)} onRename={(name) => store.rename(name)} />
          <NotifyButton seat={store.notifySeat()} />
          <PortalSecret state={state} view={seatView} />
          <HavenSecret state={state} view={seatView} />
          <RumorLook state={state} view={seatView} bots={store.botSeats()} />
        </div>
        {waiting.length > 1 ? <Choosing players={waiting} /> : null}
        {waiting.length === 1 && current !== undefined ? (
          <span className="turn-badge">
            <span className="turn-badge-label">Turn</span>
            <span className="turn-badge-who" style={{ color: colorOf(current) }}>
              {playerName(current)}
            </span>
          </span>
        ) : null}
        <div className="toolbar" ref={toolbar}>
          <button
            className="ghost"
            onClick={() => store.undo()}
            disabled={replay !== null || !store.canUndo()}
            title={store.undoBlocked()}
          >
            Undo
          </button>
          <button
            className="ghost menu-toggle"
            aria-label="Menu"
            aria-expanded={menuOpen}
            aria-controls="game-menu"
            onClick={() => {
              setMenuOpen((v) => !v)
              setNamesOpen(false)
              setUpdateOpen(false)
              setGamesOpen(false)
            }}
          >
            <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
              <path d="M0 1h14M0 6h14M0 11h14" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
          {/* Any choice in it closes the menu; the Empire sheet opens from the ambition column. */}
          <div id="game-menu" className={`toolbar-menu${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)}>
            <button className="ghost" onClick={saveGame}>
              Save
            </button>
            <button className="ghost" onClick={() => setLogOpen((v) => !v)}>
              Log
            </button>
            {store.canReplay() ? (
              <button
                className="ghost"
                disabled={replay !== null}
                title={seat === undefined ? 'Replay this round so far' : 'Replay the moves since your last turn'}
                onClick={() => store.replayTurn()}
              >
                Replay
              </button>
            ) : null}
            {seatView.kind === 'hotseat' ? (
              <button
                className="ghost"
                aria-expanded={namesOpen}
                onClick={() => {
                  setNamesOpen((v) => !v)
                  setUpdateOpen(false)
                }}
              >
                Names
              </button>
            ) : null}
            {offersUpdate(game.state, seatView) ? (
              <button
                className="ghost"
                aria-expanded={updateOpen}
                onClick={() => {
                  setUpdateOpen((v) => !v)
                  setNamesOpen(false)
                  setGamesOpen(false)
                }}
              >
                Update rules
              </button>
            ) : null}
            {/* The caption opens the list too, but is small for a finger. */}
            {past.length === 0 ? null : (
              <button className="ghost menu-only" onClick={() => setPastOpen(true)}>
                Past chapters
              </button>
            )}
            {loadControl}
            {multiplayerEnabled() && fromHomeScreen() === true ? (
              <button
                className="ghost"
                aria-expanded={gamesOpen}
                onClick={() => {
                  setGamesOpen((v) => !v)
                  setUpdateOpen(false)
                }}
              >
                Your games
              </button>
            ) : (
              <button className="ghost" onClick={() => store.reset()}>
                New game
              </button>
            )}
            <ReportButton className="ghost" title="Report a problem">
              <ReportMark />
            </ReportButton>
          </div>
          {namesOpen && seatView.kind === 'hotseat' ? (
            <NamesForm
              seats={state.factions}
              onSave={(typed) => store.setNames(typed)}
              onClose={() => setNamesOpen(false)}
            />
          ) : null}
          {updateOpen && offersUpdate(game.state, seatView) ? (
            <UpdateRules result={game} onUpdate={() => store.updateRules()} onClose={() => setUpdateOpen(false)} />
          ) : null}
          {gamesOpen ? (
            <div className="games-panel">
              <YourGames open={store.sessionLink()?.gameId} />
              {/* Here and not beside it: an iPad held sideways has no room in the row for both. */}
              <button className="ghost" onClick={() => store.reset()}>
                New game
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main className="layout">
        <section className="board-col" data-tab={tab === 'cards' ? 'hand' : tab}>
          <div className="board-cell">
            {/*
              * Every click on the map dispatches an action, so it is gated like any other surface.
              * Nothing is dimmed: the dimming rule targets controls, and the map has none — a
              * watcher gets the board at full strength and simply cannot move anything on it.
              */}
            <Watching canAct={acting}>
              <Board state={state} cont={cont} hintSlot={hintSlot} forecast={marked} marks={dice.marks} />
            </Watching>
            {/* On a phone, what a watcher moves the map by and taps to look at a system (`map-touch.ts`). */}
            {acting ? null : <div className="map-glass" />}
            {/* Campaign: outside `Watching`, as anyone may press it to have the dice land. */}
            {dice.overlay}
            {/* Campaign: a banner over the map as an objective marker moves. Every seat sees it. */}
            <FateCallout key={replay === null ? 'game' : 'replay'} state={state} />
            {/* Joined games: a banner when another seat takes an action back (docs/17 7a). */}
            <TakeBackCallout notices={store.takeBackNotices()} />
          </div>
          {/* What the map asks, in words, between it and the hand. `Board` fills it. */}
          <div className="hint-band">
            {missed !== null && replay === null ? <ReplayOffer missed={missed} /> : null}
            <Watching canAct={acting}>
              <div className="hint-slot" ref={setHintSlot} />
            </Watching>
          </div>
          {/*
            * The decision surfaces. Wrapped so a watcher sees them and cannot touch them —
            * `Watching` is `display: contents`, so `.hand-row` and its siblings stay grid items of
            * `.board-col` exactly as before.
            */}
          {/*
            * A finished game has no actions to guard, and the strip's game-over band (New game,
            * View summary) must work for every seat and for spectators — `canAct` is false for a
            * gameOver continue, so inside `Watching` those buttons would be inert in joined games.
            */}
          {replay !== null ? (
            <ReplayBar replay={replay} listed={turnsOpen} onList={() => setTurnsOpen((v) => !v)} />
          ) : cont.kind === 'gameOver' ? (
            <AskStrip cont={cont} onNewGame={() => store.reset()} />
          ) : (
            <>
              {/* Outside `Watching`, so that a player who waits can raise their cards and read them. They
                  are their own, and have nothing to press: `Hand` gives a play to the asked player alone. */}
              <div className="hand-row">
                <Hand state={state} cont={cont} />
              </div>
              <Watching canAct={acting}>
                {trays ? (
                  <>
                    {/* Shares the hand's grid area, as a sibling: `.hand-row` clips its own children. */}
                    <PreludeScreen state={state} cont={cont} />
                    {/* The action phase, on the same terms as the Prelude: over the hand, map still visible. */}
                    <ActionTray state={state} cont={cont} />
                    {/* Every decision without a bespoke surface, in the same band — see AskStrip. */}
                    <AskStrip state={state} cont={cont} onNewGame={() => store.reset()} />
                  </>
                ) : null}
                {/* Campaign: an event's stops. Under the map, over the hand and the player boards. */}
                {dice.throwing === 'map' ? null : (
                  <EventStop
                    state={state}
                    cont={cont}
                    arriving={dice.overlay !== null}
                    onLanded={dice.onLanded}
                  />
                )}
              </Watching>
            </>
          )}
          {/* On a phone: the way back to a dialog put away. Everyone's, so it is outside `Watching`. */}
          {putAway ? (
            <button type="button" className="dialog-back" onClick={() => setAway(null)}>
              Back to {dialog}
            </button>
          ) : null}
          <PhoneTabs
            tab={tab}
            asked={asked}
            actions={asked[0] === 'hand' && !owns('hand', cont)}
            apart={apart}
            onTab={(t) => {
              setLooked({ tab: t, during: cont })
              setForecastOpen(null)
              // Its place is theirs, on a phone.
              setTurnsOpen(false)
            }}
          />
          {/*
            * What is read rather than answered. On a phone this is one box that scrolls between the
            * map and the tabs, with one of the four in it at a time; on anything larger it is
            * `display: contents`, and the four are grid items of `.board-col` with an area each
            * (docs/10 section 2ca).
            */}
          <div className="board-rest">
            <CourtPanel state={state} />
            <PlayedCards state={state} />
            <AmbitionTrack
              state={state}
              cont={cont}
              view={seatView}
              onEmpire={hasEmpire(state) ? () => setEmpireOpen(true) : undefined}
              onForecast={forecasts ? (which) => setForecastOpen((open) => (open === which ? null : which)) : undefined}
              forecast={told}
            />
            {/* The boards take a click only for an ask on a player's own board, and only from whoever may answer it. */}
            <PlayerBoards state={state} current={current} cont={acting ? cont : undefined} />
          </div>
          {/* Campaign: over the hand and the boards, as an event's stops are, with the map in play. */}
          {told === 'crises' ? <CrisisTable state={state} onClose={() => setForecastOpen(null)} /> : null}
          {told === 'edicts' ? <EdictTable state={state} onClose={() => setForecastOpen(null)} /> : null}
          {replay !== null && turnsOpen ? <ReplayTurns replay={replay} /> : null}
        </section>
        {logOpen ? (
          <div className="log-drawer" role="complementary" aria-label="Game log">
            <div className="log-drawer-head">
              <span>Log</span>
              <TakeBackTally takenBack={store.takenBack()} />
              <button className="ghost" onClick={() => setLogOpen(false)}>
                ✕
              </button>
            </div>
            <LogPanel log={state.log} takenBack={store.takenBack()} />
          </div>
        ) : null}
      </main>

      {/*
        * The interludes: chapter scoring and the game's end. Presentation, not decisions — every
        * seat and spectator sees them and dismisses their own — so they live outside `Watching`.
        */}
      <ChapterInterlude />
      <GameOverScreen state={state} cont={cont} />
      {empireOpen && hasEmpire(state) ? (
        <EmpireSheet state={state} onClose={() => setEmpireOpen(false)} />
      ) : null}

      {/*
        * A watcher's dialog docks in this box, and the box scrolls. It is outside the wrapper because
        * what is `inert` takes no wheel and no finger. For the player it is `display: contents`.
        */}
      <div className={putAway ? 'dialogs away' : 'dialogs'}>
        <Watching canAct={acting}>
          {/*
            * The battle window, with the dice. It used to be rendered from inside `Board` — harmless,
            * since it is a fixed-position modal, but it put the one surface a watcher most wants
            * outside the wrapper that governs them. Every decision surface is now in this file, which
            * is what makes one wrapper enough.
            */}
          <Battle state={state} cont={cont} />

          {/* Campaign: on one screen, the table passes it before the Pathfinder's Portal is hidden, and
              before the Conspirator picks a Conspiracy. */}
          <SecretCover
            cont={cont}
            view={seatView}
            alone={state.factions.length - store.botSeats().length === 1}
          />

          {/* The draft is its own screen, over the board it is about to populate. */}
          <DraftScreen state={state} cont={cont} />

          {/* The Archivist's post-setup draw, on the same terms as the draft it follows. */}
          <LearnedScreen cont={cont} />

          {/* Choosing what to keep when the slots are full. */}
          <SlotBoard state={state} cont={cont} />

          {/* Spending raid keys after a battle. */}
          <RaidModal state={state} cont={cont} />

          {/* Influence, Secure and Ransack — the court decisions, as the cards themselves. */}
          <CardShelf state={state} cont={cont} />

          {/* The focused matrices: resource picks, card gifts and steals, the Broker's trade. */}
          <AskModal state={state} cont={cont} />

          {/* Campaign: the Summit, from the call through the deals to the last pass. */}
          <SummitModal state={state} cont={cont} />
        </Watching>
        {/* On a phone a dialog covers the board, or what is under the map for a player who waits. */}
        {dialog !== undefined ? (
          <button type="button" className="dialog-away" onClick={() => setAway(cont)}>
            See the board
          </button>
        ) : null}
      </div>
    </div>
  )
}
