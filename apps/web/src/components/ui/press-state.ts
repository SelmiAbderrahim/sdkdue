// Blur feedback during a pointer press. Pressing a control moves the focus out of the field before the press ends;
// a message inserted then moves that control (and everything below the field) between pointerdown and pointerup, and
// the press is lost: the API-key expiry calendar did not open after the name field. Blur feedback made
// during a press therefore waits until the press ends, one task after pointerup, so the click lands first.
// One document-wide record, installed when this module loads (before the first press).

let pressing = false;
let queued: (() => void)[] = [];

const flush = () => { const run = queued; queued = []; run.forEach(job => job()); };
const end = () => { if (!pressing) return; pressing = false; if (queued.length) window.setTimeout(flush, 0); };

if (typeof document !== "undefined") {
	document.addEventListener("pointerdown", () => { pressing = true; }, true);
	// A press can end without a pointerup reaching the document (released outside the window, a synthetic press):
	// any later click or key press also ends it.
	for (const type of ["pointerup", "pointercancel", "click", "keydown", "dragend"]) document.addEventListener(type, end, true);
}

/** Runs `job` now, or when the pointer press in progress ends. */
export function afterPress(job: () => void): void {
	if (!pressing) { job(); return; }
	queued.push(job);
	// Never held for long: a press whose end the document never sees still shows the message.
	window.setTimeout(() => { const at = queued.indexOf(job); if (at >= 0) { queued.splice(at, 1); job(); } }, 1500);
}
