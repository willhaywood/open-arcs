import { store } from './store.js'

/** Hand the player the game on screen as a file, which Load opens. */
export function saveGame(): void {
  const json = store.toJSON()
  if (json === null) return
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `arcs-${Date.now()}.json`
  a.click()
  URL.revokeObjectURL(url)
}
