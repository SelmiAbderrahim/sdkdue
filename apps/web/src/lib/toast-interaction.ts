/**
 * The toast is portalled from the root React tree, even when its DOM is in a modal. The live guide's layer (its card,
 * dim bands and ring, `data-guide-layer`) is exempt the same way: a press on it never closes the dialog under it.
 */
export function isToastInteraction(event: Event): boolean {
  return event.target instanceof Element && Boolean(event.target.closest("[data-toast-host],[data-guide-layer]"));
}
