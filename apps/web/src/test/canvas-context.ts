/**
 * Recording CanvasRenderingContext2D stub for renderer and canvas tests.
 * Counts draw calls and keeps the style used for each fill/stroke. Install it
 * per test file with `installCanvasContext()`, never globally.
 */
import { vi } from "vitest";

export interface RecordingContext {
	ctx: CanvasRenderingContext2D;
	counts: Record<string, number>;
	fills: Array<{ style: string; alpha: number; subpaths: number }>;
	strokes: Array<{ style: string; alpha: number; lineWidth: number; subpaths: number }>;
	texts: Array<{ text: string; x: number; y: number }>;
	direction: () => string;
	reset(): void;
}

export function createRecordingContext(): RecordingContext {
	const counts: Record<string, number> = {};
	const fills: RecordingContext["fills"] = [];
	const strokes: RecordingContext["strokes"] = [];
	const texts: RecordingContext["texts"] = [];
	let subpaths = 0;
	const state = { fillStyle: "", strokeStyle: "", globalAlpha: 1, lineWidth: 1, font: "", direction: "ltr", textAlign: "start", textBaseline: "alphabetic", lineJoin: "miter" };
	const count = (name: string) => { counts[name] = (counts[name] ?? 0) + 1; };
	const target: Record<string, unknown> = {
		setTransform: () => count("setTransform"),
		clearRect: () => count("clearRect"),
		beginPath: () => { count("beginPath"); subpaths = 0; },
		moveTo: () => { count("moveTo"); subpaths++; },
		lineTo: () => count("lineTo"),
		arc: () => count("arc"),
		rect: () => { count("rect"); subpaths++; },
		fill: () => { count("fill"); fills.push({ style: state.fillStyle, alpha: state.globalAlpha, subpaths }); },
		stroke: () => { count("stroke"); strokes.push({ style: state.strokeStyle, alpha: state.globalAlpha, lineWidth: state.lineWidth, subpaths }); },
		measureText: (text: string) => { count("measureText"); return { width: text.length * 7 } as TextMetrics; },
		fillText: (text: string, x: number, y: number) => { count("fillText"); texts.push({ text, x, y }); },
		strokeText: () => count("strokeText"),
		drawImage: () => count("drawImage"),
	};
	const ctx = new Proxy(target, {
		get: (object, key: string) => (key in object ? object[key] : state[key as keyof typeof state]),
		set: (_object, key: string, value) => { (state as Record<string, unknown>)[key] = value; return true; },
	}) as unknown as CanvasRenderingContext2D;
	return {
		ctx, counts, fills, strokes, texts,
		direction: () => state.direction,
		reset() {
			for (const key of Object.keys(counts)) delete counts[key];
			fills.length = 0; strokes.length = 0; texts.length = 0;
		},
	};
}

/** Stub `HTMLCanvasElement.prototype.getContext` for one test file. Returns the shared recorder. */
export function installCanvasContext(): RecordingContext {
	const recorder = createRecordingContext();
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => recorder.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext);
	return recorder;
}
