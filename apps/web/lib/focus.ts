/**
 * Puts the focus on the title of the page. For after something is deleted: the
 * button that had the focus is gone, and the keyboard would start at the top.
 */
export function focusTitle() {
  document.querySelector<HTMLElement>("h1[tabindex]")?.focus({ preventScroll: true });
}
