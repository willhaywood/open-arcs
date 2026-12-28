/**
 * On an iPhone or iPad, whether this page was opened from the Home Screen (`true`) or is a tab
 * (`false`). `undefined` everywhere else.
 *
 * It is Apple's own flag. The standard one, `display-mode`, needs a manifest, which this site does
 * without (`index.html` says why).
 */
export function fromHomeScreen(): boolean | undefined {
  return (navigator as { standalone?: boolean }).standalone
}
