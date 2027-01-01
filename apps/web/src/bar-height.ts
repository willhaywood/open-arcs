/**
 * The top bar's height, kept in `--bar` for the dialogs, which are under it and open below it. It is
 * two rows high where its buttons do not fit beside the captions, as a campaign's may not with
 * Update rules among them.
 */

let watch: ResizeObserver | undefined

/** The ref of the bar. One function, so that React calls it as the bar comes and goes and no more. */
export function measureBar(bar: HTMLElement | null): void {
  watch?.disconnect()
  if (bar === null) return
  watch = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${bar.offsetHeight}px`))
  watch.observe(bar)
}
