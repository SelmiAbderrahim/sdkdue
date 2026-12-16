import { describe, expect, it } from 'vitest'
import { BESIDE_MAX, CARD_GAP, CARD_MARGIN, CUTOUT_PAD, cardBand, MIN_LIT_HEIGHT, centreCard, coverScore, distance, keepsClear, keptPlace, placeCardKept, cutoutBox, dimAround, dimBoxes, fitCutout, overlapArea, placeCard, sheetDock, unionBox, type Box } from './place'

const VIEW = { width: 1280, height: 800 }
const CARD = { width: 300, height: 180 }
const box = (x: number, y: number, width = 120, height = 40): Box => ({ x, y, width, height })

describe('placeCard', () => {
  it('auto: below a target near the top, above one near the bottom', () => {
    expect(placeCard(box(500, 80), CARD, VIEW, 'ltr').side).toBe('bottom')
    expect(placeCard(box(500, 720), CARD, VIEW, 'ltr').side).toBe('top')
  })

  it('auto takes the side with the most room', () => {
    // A tall target that fills the height: only the inline sides have room; the wider one wins.
    const tall = box(100, 0, 200, 800)
    expect(placeCard(tall, CARD, VIEW, 'ltr').side).toBe('end')
    expect(placeCard(tall, CARD, VIEW, 'rtl').side).toBe('start')
  })

  it('keeps the preferred side when the card fits there', () => {
    const middle = box(580, 380)
    for (const side of ['top', 'bottom', 'start', 'end'] as const) expect(placeCard(middle, CARD, VIEW, 'ltr', side).side).toBe(side)
  })

  it('flips to the opposite side when the preferred one has no room', () => {
    expect(placeCard(box(500, 20), CARD, VIEW, 'ltr', 'top').side).toBe('bottom')
    expect(placeCard(box(500, 740), CARD, VIEW, 'ltr', 'bottom').side).toBe('top')
    expect(placeCard(box(20, 380), CARD, VIEW, 'ltr', 'start').side).toBe('end')
    expect(placeCard(box(1140, 380), CARD, VIEW, 'ltr', 'end').side).toBe('start')
  })

  it('start and end follow the reading direction', () => {
    const middle = box(580, 380)
    const ltrEnd = placeCard(middle, CARD, VIEW, 'ltr', 'end')
    const rtlEnd = placeCard(middle, CARD, VIEW, 'rtl', 'end')
    // Left to right, the end is to the right of the target; right to left, to its left.
    expect(ltrEnd.x).toBe(middle.x + middle.width + CARD_GAP)
    expect(rtlEnd.x).toBe(middle.x - CARD_GAP - CARD.width)
    const ltrStart = placeCard(middle, CARD, VIEW, 'ltr', 'start')
    const rtlStart = placeCard(middle, CARD, VIEW, 'rtl', 'start')
    expect(ltrStart.x).toBe(rtlEnd.x)
    expect(rtlStart.x).toBe(ltrEnd.x)
    // A target at the left edge has its start side closed left to right, and open right to left.
    expect(placeCard(box(20, 380), CARD, VIEW, 'ltr', 'start').side).toBe('end')
    expect(placeCard(box(20, 380), CARD, VIEW, 'rtl', 'start').side).toBe('start')
  })

  it('centres on the target, then shifts to stay in the viewport', () => {
    const centred = placeCard(box(580, 100), CARD, VIEW, 'ltr', 'bottom')
    expect(centred.shift).toBe(0)
    expect(centred.x).toBe(580 + 60 - 150)
    expect(centred.y).toBe(100 + 40 + CARD_GAP)
    const atStart = placeCard(box(0, 100), CARD, VIEW, 'ltr', 'bottom')
    expect(atStart.x).toBe(CARD_MARGIN)
    expect(atStart.shift).toBeGreaterThan(0)
    const atEnd = placeCard(box(1200, 100, 80), CARD, VIEW, 'ltr', 'bottom')
    expect(atEnd.x).toBe(VIEW.width - CARD.width - CARD_MARGIN)
    expect(atEnd.shift).toBeLessThan(0)
    const side = placeCard(box(580, 0, 120, 40), CARD, VIEW, 'ltr', 'end')
    expect(side.y).toBe(CARD_MARGIN)
  })

  it('always stays inside the viewport, even where nothing fits', () => {
    const small = { width: 320, height: 480 }
    for (const direction of ['ltr', 'rtl'] as const) {
      for (const target of [box(0, 0, 320, 480), box(100, 200, 120, 40), box(300, 470, 20, 10)]) {
        const place = placeCard(target, CARD, small, direction)
        expect(place.x).toBeGreaterThanOrEqual(CARD_MARGIN)
        expect(place.y).toBeGreaterThanOrEqual(CARD_MARGIN)
        expect(place.x + CARD.width).toBeLessThanOrEqual(small.width - CARD_MARGIN)
        expect(place.y + CARD.height).toBeLessThanOrEqual(small.height - CARD_MARGIN)
      }
    }
  })

  it('never covers the target when a side fits', () => {
    for (const direction of ['ltr', 'rtl'] as const) {
      for (const target of [box(40, 40), box(1100, 40), box(40, 700), box(1100, 700), box(580, 380)]) {
        const place = placeCard(target, CARD, VIEW, direction)
        const apart = place.x >= target.x + target.width || place.x + CARD.width <= target.x || place.y >= target.y + target.height || place.y + CARD.height <= target.y
        expect(apart, JSON.stringify({ direction, target })).toBe(true)
      }
    }
  })
})

describe('the cutout and the dim layer', () => {
  it('the cutout is the target with 4 px around, inside the viewport', () => {
    expect(cutoutBox(box(100, 100, 50, 20), VIEW)).toEqual({ x: 100 - CUTOUT_PAD, y: 100 - CUTOUT_PAD, width: 50 + 2 * CUTOUT_PAD, height: 20 + 2 * CUTOUT_PAD })
    expect(cutoutBox(box(0, 0, 50, 20), VIEW)).toEqual({ x: 0, y: 0, width: 50 + CUTOUT_PAD, height: 20 + CUTOUT_PAD })
    expect(cutoutBox(box(1260, 790, 50, 20), VIEW)).toEqual({ x: 1256, y: 786, width: 24, height: 14 })
  })

  it('four rectangles and the cutout tile the viewport, and none covers the cutout', () => {
    const cutout = cutoutBox(box(400, 300, 200, 60), VIEW)
    const dim = dimBoxes(cutout, VIEW)
    const area = (b: Box) => b.width * b.height
    expect(area(dim.above) + area(dim.below) + area(dim.before) + area(dim.after) + area(cutout)).toBe(VIEW.width * VIEW.height)
    const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height
    const cx = cutout.x + cutout.width / 2
    const cy = cutout.y + cutout.height / 2
    for (const part of Object.values(dim)) expect(inside(part, cx, cy)).toBe(false)
    // A point just outside each edge of the cutout is in exactly one rectangle.
    for (const [x, y] of [[cx, cutout.y - 1], [cx, cutout.y + cutout.height], [cutout.x - 1, cy], [cutout.x + cutout.width, cy]] as const) {
      expect(Object.values(dim).filter((part) => inside(part, x, y))).toHaveLength(1)
    }
  })
})

describe('the centred card and the phone sheet', () => {
  it('centres', () => {
    expect(centreCard(CARD, VIEW)).toEqual({ x: 490, y: 310 })
    expect(centreCard(CARD, { width: 200, height: 100 })).toEqual({ x: CARD_MARGIN, y: CARD_MARGIN })
  })

  it('docks at the bottom, or at the top when the target is in the lower half', () => {
    const phone = { width: 390, height: 844 }
    expect(sheetDock(box(20, 100), phone)).toBe('bottom')
    expect(sheetDock(box(20, 600), phone)).toBe('top')
    expect(sheetDock(null, phone)).toBe('bottom')
  })

  it('docks away from the lit parts and never over them; at the bottom when they fill the screen', () => {
    const phone = { width: 390, height: 844 }
    const sheet = 260
    // The lit parts in the upper half: the sheet at the bottom; in the lower half: at the top.
    expect(sheetDock(box(0, 60, 390, 300), phone, sheet)).toBe('bottom')
    expect(sheetDock(box(0, 500, 390, 300), phone, sheet)).toBe('top')
    // Lit in the middle, too tall to leave room above but room below: below, where it does not cover them.
    expect(sheetDock(box(0, 200, 390, 360), phone, sheet)).toBe('bottom')
    expect(sheetDock(box(0, 300, 390, 300), phone, sheet)).toBe('top')
    // A window over the whole screen: the bottom, where the page scrolls under it.
    expect(sheetDock(box(0, 0, 390, 844), phone, sheet)).toBe('bottom')
  })
})

describe('unionBox: the target with the list it opened', () => {
  it('holds every box, and nothing for no box', () => {
    expect(unionBox([])).toBeNull()
    expect(unionBox([{ x: 1160, y: 12, width: 72, height: 40 }, { x: 895, y: 60, width: 337, height: 388 }])).toEqual({ x: 895, y: 12, width: 337, height: 436 })
  })

  it('the card placed around the union does not cover the open list', () => {
    const button = { x: 1160, y: 12, width: 72, height: 40 }
    const menu = { x: 895, y: 60, width: 337, height: 388 }
    const card = { width: 300, height: 250 }
    const view = { width: 1280, height: 800 }
    const place = placeCard(unionBox([button, menu])!, card, view, 'ltr')
    const overlaps = place.x < menu.x + menu.width && place.x + card.width > menu.x && place.y < menu.y + menu.height && place.y + card.height > menu.y
    expect(overlaps).toBe(false)
    // Around the button alone the card would sit on the list.
    const alone = placeCard(button, card, view, 'ltr')
    expect(alone.y < menu.y + menu.height && alone.y + card.height > menu.y && alone.x + card.width > menu.x).toBe(true)
  })
})

describe('placeCard: a target as large as the window', () => {
  it('stands at the bottom edge, in the middle, instead of over the middle of the target', () => {
    const view = { width: 1280, height: 800 }
    const card = { width: 300, height: 210 }
    const place = placeCard({ x: 300, y: 70, width: 930, height: 720 }, card, view, 'ltr')
    expect(place.y).toBe(view.height - card.height - CARD_MARGIN)
    expect(place.x).toBe((view.width - card.width) / 2)
  })
})

describe('placeCard keeps clear of what the step needs', () => {
  const VIEW_ = { width: 1280, height: 800 }
  const CARD_ = { width: 300, height: 220 }
  const placed = (place: { x: number; y: number }): Box => ({ x: place.x, y: place.y, width: CARD_.width, height: CARD_.height })

  it('a tab: never over the other tabs of its row nor the notice under them', () => {
    const tab = { x: 520, y: 180, width: 96, height: 40 }
    const row = { x: 280, y: 176, width: 960, height: 48 }
    const notice = { x: 280, y: 232, width: 960, height: 56 }
    for (const direction of ['ltr', 'rtl'] as const) {
      const place = placeCard(cutoutBox(tab, VIEW_), CARD_, VIEW_, direction, 'auto', { lit: [cutoutBox(tab, VIEW_)], row, others: [notice] })
      expect(overlapArea(placed(place), cutoutBox(tab, VIEW_)), direction).toBe(0)
      expect(overlapArea(placed(place), row), direction).toBe(0)
      expect(overlapArea(placed(place), notice), direction).toBe(0)
    }
  })

  it('a toolbar control: never over the rest of its row nor the page’s primary action', () => {
    const tab = { x: 300, y: 80, width: 110, height: 40 }
    const row = { x: 280, y: 76, width: 980, height: 48 }
    const create = { x: 1140, y: 12, width: 110, height: 40 }
    const title = { x: 280, y: 12, width: 260, height: 40 }
    const place = placeCard(cutoutBox(tab, VIEW_), CARD_, VIEW_, 'ltr', 'auto', { lit: [cutoutBox(tab, VIEW_)], row, primary: create, others: [title] })
    expect(overlapArea(placed(place), row)).toBe(0)
    expect(overlapArea(placed(place), create)).toBe(0)
  })

  it('a step drawn at the page’s start: never over the page’s title', () => {
    const target = { x: 280, y: 70, width: 600, height: 120 }
    const title = { x: 280, y: 8, width: 420, height: 48 }
    const place = placeCard(cutoutBox(target, VIEW_), CARD_, VIEW_, 'ltr', 'top', { lit: [cutoutBox(target, VIEW_)], others: [title] })
    expect(overlapArea(placed(place), title)).toBe(0)
    expect(overlapArea(placed(place), cutoutBox(target, VIEW_))).toBe(0)
  })

  it('a region beside the header: never over the page’s name nor its primary action', () => {
    const photo = { x: 420, y: 150, width: 160, height: 32 }
    const name = { x: 420, y: 100, width: 300, height: 40 }
    const share = { x: 1100, y: 12, width: 150, height: 40 }
    for (const direction of ['ltr', 'rtl'] as const) {
      const place = placeCard(cutoutBox(photo, VIEW_), CARD_, VIEW_, direction, 'auto', { lit: [cutoutBox(photo, VIEW_)], primary: share, others: [name] })
      expect(overlapArea(placed(place), name), direction).toBe(0)
      expect(overlapArea(placed(place), share), direction).toBe(0)
    }
  })

  it('a target in a sheet: the whole sheet is lit, the card stands beside it', () => {
    const sheet = { x: 760, y: 0, width: 520, height: 800 }
    const save = { x: 1100, y: 740, width: 140, height: 40 }
    const place = placeCard(cutoutBox(save, VIEW_), CARD_, VIEW_, 'ltr', 'auto', { lit: [cutoutBox(save, VIEW_), sheet] })
    expect(overlapArea(placed(place), sheet)).toBe(0)
  })

  it('the order when not everything fits: a lit part first, then the row, then the primary action', () => {
    // A small window: the card cannot avoid both the row and the primary; it keeps off the row.
    const view = { width: 700, height: 600 }
    const target = { x: 200, y: 160, width: 100, height: 40 }
    const row = { x: 0, y: 150, width: 700, height: 60 }
    // Below the row is the only room, and the primary action fills it: the card stands on the primary, not the row.
    const primary = { x: 0, y: 260, width: 700, height: 340 }
    const place = placeCard(target, CARD_, view, 'ltr', 'auto', { lit: [target], row, primary })
    const box_ = { x: place.x, y: place.y, width: CARD_.width, height: CARD_.height }
    expect(overlapArea(box_, target)).toBe(0)
    expect(overlapArea(box_, row)).toBe(0)
  })

  it('a control at the end of a list row: beside it, just past the row, never far down the screen', () => {
    // "Show me" on the setup checklist at 1094 × 807: the listing step's Add listing button at the end of its row.
    const view = { width: 1094, height: 807 }
    const card = { width: 352, height: 268 }
    const button = { x: 800, y: 279, width: 134, height: 52 }
    const row = { x: 280, y: 263, width: 662, height: 84 }
    const header = { x: 0, y: 0, width: 1094, height: 56 }
    const sidebar = { x: 0, y: 56, width: 256, height: 751 }
    for (const direction of ['ltr', 'rtl'] as const) {
      const target = cutoutBox(direction === 'ltr' ? button : { ...button, x: view.width - button.x - button.width }, view)
      const ownRow = direction === 'ltr' ? row : { ...row, x: view.width - row.x - row.width }
      const side = direction === 'ltr' ? sidebar : { ...sidebar, x: view.width - sidebar.width }
      const place = placeCard(target, card, view, direction, 'auto', { lit: [target], row: ownRow, chrome: [header, side] })
      const placed_ = { x: place.x, y: place.y, ...card }
      expect(overlapArea(placed_, target), direction).toBe(0)
      expect(overlapArea(placed_, ownRow), direction).toBe(0)
      // Beside it: no farther than the rest of the row below the target and the card's gap.
      expect(distance(placed_, target), direction).toBeLessThanOrEqual(ownRow.y + ownRow.height - (target.y + target.height) + CARD_GAP + 1)
      expect(placed_.x >= 0 && placed_.y >= 0 && placed_.x + card.width <= view.width && placed_.y + card.height <= view.height, direction).toBe(true)
    }
  })

  it('a field in a wide window: the card stands next to the field, over the window, not at the window’s far edge', () => {
    // The "Add listing" window at 1440 × 900 and its Package name field; the window's header is chrome.
    const view = { width: 1440, height: 900 }
    const card = { width: 352, height: 268 }
    const window_ = { x: 256, y: 45, width: 928, height: 810 }
    const header = { x: 256, y: 45, width: 928, height: 106 }
    const field = cutoutBox({ x: 728, y: 207, width: 431, height: 94 }, view)
    const place = placeCard(field, card, view, 'ltr', 'auto', { lit: [field], chrome: [header], window: window_ })
    const placed_ = { x: place.x, y: place.y, ...card }
    expect(overlapArea(placed_, field)).toBe(0)
    expect(overlapArea(placed_, header)).toBe(0)
    expect(distance(placed_, field)).toBeLessThanOrEqual(CARD_GAP + 1)
  })

  it('outside the window wins when it is as near the target', () => {
    // A narrow window with room beside it: the card stands outside, next to the field.
    const window_ = { x: 510, y: 100, width: 400, height: 600 }
    const field = { x: 520, y: 300, width: 360, height: 44 }
    const place = placeCard(field, CARD_, VIEW_, 'ltr', 'auto', { lit: [field], window: window_ })
    expect(overlapArea({ x: place.x, y: place.y, ...CARD_ }, window_)).toBe(0)
  })

  it('between two places beside the target, the preferred side still decides', () => {
    const target = { x: 600, y: 360, width: 120, height: 40 }
    for (const side of ['top', 'bottom', 'start', 'end'] as const) expect(placeCard(target, CARD_, VIEW_, 'ltr', side, { lit: [target] }).side).toBe(side)
  })

  it('with nothing to keep clear, the place is the plain one', () => {
    const target = box(580, 380)
    expect(placeCard(target, CARD, VIEW, 'ltr', 'auto', { lit: [target] })).toEqual(placeCard(target, CARD, VIEW, 'ltr', 'auto'))
  })
})

describe('dimAround: the dim layer around every lit part', () => {
  const area = (parts: Box[]) => parts.reduce((sum, part) => sum + part.width * part.height, 0)
  const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height

  it('tiles the viewport less the lit parts: every lit point is free, every other point is dimmed once', () => {
    const lit = [box(100, 100, 200, 50), box(700, 300, 400, 400), box(250, 120, 100, 100)]
    const dim = dimAround(lit, VIEW)
    const litArea = area([box(100, 100, 200, 50), box(700, 300, 400, 400)]) + area([box(250, 120, 100, 100)]) - overlapArea(box(100, 100, 200, 50), box(250, 120, 100, 100))
    expect(area(dim)).toBe(VIEW.width * VIEW.height - litArea)
    for (const [x, y] of [[150, 120], [900, 500], [300, 200]] as const) expect(dim.filter((part) => inside(part, x, y))).toHaveLength(0)
    for (const [x, y] of [[10, 10], [650, 400], [1200, 790], [320, 90]] as const) expect(dim.filter((part) => inside(part, x, y))).toHaveLength(1)
  })

  it('one cutout gives the same area as the four rectangles', () => {
    const cutout = cutoutBox(box(400, 300, 200, 60), VIEW)
    expect(area(dimAround([cutout], VIEW))).toBe(area(Object.values(dimBoxes(cutout, VIEW))))
  })
})

describe('a lit region too large for the card (a whole list)', () => {
  const card = { width: 352, height: 214 }
  const band = card.height + CARD_GAP + CARD_MARGIN
  const view = { width: 1280, height: 860 }

  it('keeps its top lit down to the band the card needs, and the card then stands below it, clear of it', () => {
    const list = { x: 252, y: 68, width: 1000, height: 792 }
    const lit = fitCutout(list, band, view, card)
    expect(lit).toEqual({ x: 252, y: 68, width: 1000, height: view.height - band - 68 })
    const place = placeCard(lit, card, view, 'ltr')
    expect(place.side).toBe('bottom')
    expect(overlapArea({ x: place.x, y: place.y, ...card }, lit)).toBe(0)
  })

  it('on a phone leaves the sheet its height at the bottom, so the sheet docks there over nothing lit', () => {
    const phone = { width: 390, height: 844 }
    const lit = fitCutout({ x: 12, y: 68, width: 366, height: 776 }, 237, phone)
    expect(lit.y + lit.height).toBe(phone.height - 237)
    expect(sheetDock(lit, phone, 237)).toBe('bottom')
  })

  it('leaves a region with room on a side, or with too little left above the band, as it is', () => {
    expect(fitCutout({ x: 400, y: 100, width: 400, height: 300 }, band, view, card)).toEqual({ x: 400, y: 100, width: 400, height: 300 })
    const narrow = { x: 700, y: 0, width: 300, height: 860 }
    expect(fitCutout(narrow, band, view, card)).toEqual(narrow)
    const low = { x: 0, y: view.height - band - MIN_LIT_HEIGHT + 10, width: 1280, height: 400 }
    expect(fitCutout(low, band, view, card)).toEqual(low)
  })
})

describe("the card keeps its place", () => {
	const view = { width: 1440, height: 900 };
	const card = { width: 360, height: 200 };
	const target = { x: 100, y: 100, width: 200, height: 40 };
	it("stays where it was while that place keeps clear and stands beside the target", () => {
		const clear = { lit: [target] };
		// 20 px to the end of the target: not where a fresh placement would put it, but beside it, so it stays.
		expect(placeCardKept({ x: 320, y: 100 }, target, card, view, "ltr", "auto", clear)).toMatchObject({ x: 320, y: 100 });
	});
	it("is placed again when the kept place stands far from the target (a place found while a window opened)", () => {
		const clear = { lit: [target] };
		const place = placeCardKept({ x: 900, y: 500 }, target, card, view, "ltr", "auto", clear);
		expect(place).not.toMatchObject({ x: 900, y: 500 });
		expect(distance({ x: place.x, y: place.y, ...card }, target)).toBeLessThanOrEqual(CARD_GAP + 1);
	});
	it("moves when staying would cover the target, the chrome or the next step's control", () => {
		expect(placeCardKept({ x: 80, y: 80 }, target, card, view, "ltr", "auto", { lit: [target] })).not.toMatchObject({ x: 80, y: 80 });
		const header = { x: 0, y: 0, width: 1440, height: 56 };
		expect(placeCardKept({ x: 900, y: 10 }, target, card, view, "ltr", "auto", { lit: [target], chrome: [header] })).not.toMatchObject({ x: 900, y: 10 });
		const nextPart = { x: 950, y: 550, width: 100, height: 40 };
		expect(placeCardKept({ x: 900, y: 500 }, target, card, view, "ltr", "auto", { lit: [target], next: nextPart })).not.toMatchObject({ x: 900, y: 500 });
	});
	it("stays under the pointer or while the person types unless it would cover the target", () => {
		const nextPart = { x: 950, y: 550, width: 100, height: 40 };
		expect(placeCardKept({ x: 900, y: 500 }, target, card, view, "ltr", "auto", { lit: [target], next: nextPart }, true)).toMatchObject({ x: 900, y: 500 });
		expect(placeCardKept({ x: 80, y: 80 }, target, card, view, "ltr", "auto", { lit: [target] }, true)).not.toMatchObject({ x: 80, y: 80 });
	});
	it("never covers the target plus 8 px, the chrome or the next control when room exists", () => {
		const header = { x: 0, y: 0, width: 1440, height: 56 };
		const clear = { lit: [target], chrome: [header], next: { x: 100, y: 160, width: 200, height: 40 } };
		const place = placeCardKept(null, target, card, view, "ltr", "auto", clear);
		expect(keepsClear({ x: place.x, y: place.y, ...card }, view, clear)).toBe(true);
		expect(coverScore({ x: place.x, y: place.y, ...card }, clear).slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
	});
});

describe("cardBand (the floating card's room below a wide target)", () => {
  const card = { width: 352, height: 300 }
  const view = { width: 1094, height: 807 }
  it('is 0 when the card fits beside the target, at either side', () => {
    expect(cardBand({ x: 600, y: 200, width: 400, height: 100 }, card, view)).toBe(0)
    expect(cardBand({ x: 40, y: 200, width: 400, height: 100 }, card, view, 'rtl')).toBe(0)
  })
  it("keeps the card's height and gaps free below a full-width target", () => {
    expect(cardBand({ x: 248, y: 268, width: 828, height: 240 }, card, view)).toBe(300 + CARD_GAP + CARD_MARGIN)
  })
})

describe("the target comes before what it opened", () => {
	it("leaves the search field clear even when its open results run past the window (1094 px, every-guide walk)", () => {
		const view = { width: 1094, height: 807 };
		const card = { width: 352, height: 294 };
		const field = { x: 232, y: 61, width: 630, height: 64 };
		const results = { x: 244, y: 213, width: 606, height: 688 };
		const clear = { lit: [field, results], chrome: [{ x: 0, y: 0, width: 1094, height: 56 }] };
		const place = placeCardKept(null, field, card, view, "ltr", "auto", clear);
		expect(coverScore({ x: place.x, y: place.y, ...card }, clear)[0]).toBe(0);
	});
});

describe('keptPlace: only a place found beside a lit target is kept', () => {
  const lit = { x: 10, y: 10, width: 100, height: 40 }
  it('drops the centred place of a step whose target was not on the page yet', () => {
    expect(keptPlace({ key: 'g:1:ltr:1440x900', lit: null }, 'g:1')).toBeNull()
    expect(keptPlace({ key: 'g:1:ltr:1440x900' }, 'g:1')).toBeNull()
  })
  it('drops another step\'s place and keeps this step\'s place beside its target', () => {
    expect(keptPlace({ key: 'g:0:ltr:1440x900', lit }, 'g:1')).toBeNull()
    const previous = { key: 'g:1:ltr:1440x900', lit }
    expect(keptPlace(previous, 'g:1')).toBe(previous)
  })
})

describe('no card touches the viewport edge', () => {
  const card = { width: 352, height: 180 }
  const viewport = { width: 1094, height: 807 }
  const clearOf = (target: Box) => ({ lit: [target] })
  const atEdge = (place: { x: number; y: number }, view = viewport) =>
    place.x < CARD_MARGIN || place.y < CARD_MARGIN || place.x + card.width > view.width - CARD_MARGIN || place.y + card.height > view.height - CARD_MARGIN

  it.each([
    ['top start corner', { x: 0, y: 0, width: 200, height: 44 }],
    ['bottom end corner', { x: 900, y: 760, width: 194, height: 47 }],
    ['a full-width row', { x: 0, y: 300, width: 1094, height: 60 }],
    ['the end edge', { x: 1050, y: 400, width: 44, height: 44 }],
  ])('keeps 8 px from every edge beside %s, in both directions', (_name, target) => {
    for (const direction of ['ltr', 'rtl'] as const) {
      expect(atEdge(placeCard(target, card, viewport, direction, 'auto', clearOf(target)))).toBe(false)
      expect(atEdge(placeCard(target, card, viewport, direction))).toBe(false)
    }
  })

  it('does not count a place that touches an edge as clear, and does not keep it', () => {
    const target = { x: 400, y: 300, width: 200, height: 44 }
    expect(keepsClear({ x: 0, y: 500, ...card }, viewport, clearOf(target))).toBe(false)
    expect(keepsClear({ x: CARD_MARGIN, y: 500, ...card }, viewport, clearOf(target))).toBe(true)
    const kept = placeCardKept({ x: 2, y: 400 }, target, card, viewport, 'ltr', 'auto', clearOf(target), true)
    expect(atEdge(kept)).toBe(false)
  })
})

describe('a step that lights a group keeps its card off every control in it', () => {
  it('stands beside the file button and the text box, covering neither', () => {
    const viewport = { width: 1094, height: 807 }
    const card = { width: 352, height: 200 }
    // The import page's source group: the "Choose a CSV file" button above the paste box, lit together.
    const dropzone = { x: 300, y: 260, width: 700, height: 96 }
    const textarea = { x: 300, y: 372, width: 700, height: 180 }
    const group = unionBox([dropzone, textarea])!
    const place = placeCard(group, card, viewport, 'ltr', 'auto', { lit: [group] })
    const box = { x: place.x, y: place.y, ...card }
    expect(overlapArea(box, dropzone)).toBe(0)
    expect(overlapArea(box, textarea)).toBe(0)
  })
})

// A next part as large as a page card, right under a wide target, sent the card
// past it, 250 px from its target. Beside the target comes first; within BESIDE_MAX the next part is still kept clear.
describe("placeCard: beside the target before the next step's part", () => {
	const view = { width: 1440, height: 900 }
	const card = { width: 352, height: 292 }
	const header = { x: 0, y: 0, width: 1440, height: 56 }
	const target = { x: 256, y: 224, width: 1152, height: 126 }

	it("stands within 96 px of a wide target even over a large next part", () => {
		const next = { x: 256, y: 374, width: 1152, height: 230 }
		const place = placeCard(target, card, view, "ltr", "auto", { lit: [target], chrome: [header], next })
		const box = { x: place.x, y: place.y, width: card.width, height: card.height }
		expect(distance(box, target)).toBeLessThanOrEqual(BESIDE_MAX)
		expect(coverScore(box, { lit: [target] })[0]).toBe(0)
	})

	it("still keeps a small next part clear when a place beside the target does", () => {
		const small = { x: 256, y: 224, width: 200, height: 44 }
		const next = { x: 256, y: 280, width: 200, height: 44 }
		const place = placeCard(small, card, view, "ltr", "auto", { lit: [small], chrome: [header], next })
		const box = { x: place.x, y: place.y, width: card.width, height: card.height }
		expect(overlapArea(box, next)).toBe(0)
		expect(distance(box, small)).toBeLessThanOrEqual(BESIDE_MAX)
	})
})

describe("sheetDock keeps the target's row clear where it can", () => {
	const view = { width: 390, height: 844 }
	it("docks at the top when the row runs below the screen and the top has room", () => {
		const link = { x: 68, y: 400, width: 298, height: 32 }
		const row = { x: 16, y: 392, width: 358, height: 520 }
		expect(sheetDock(link, view, 258)).toBe("bottom")
		expect(sheetDock(link, view, 258, row)).toBe("top")
	})
	it("keeps the old choice when no side holds the row", () => {
		const link = { x: 68, y: 300, width: 298, height: 32 }
		const row = { x: 16, y: 100, width: 358, height: 700 }
		expect(sheetDock(link, view, 258, row)).toBe(sheetDock(link, view, 258))
	})
})

// The Add listing dialog's Save stands in its sticky footer (chrome). The card stood outside the
// dialog, 178 px above it, because no place just above the footer was tried.
it("stands just above a dialog footer that holds the target", () => {
	const view = { width: 1440, height: 900 }
	const card = { width: 352, height: 316 }
	const target = { x: 1059, y: 786, width: 100, height: 44 }
	const footer = { x: 256, y: 761, width: 928, height: 94 }
	const header = { x: 256, y: 45, width: 928, height: 106 }
	const dialog = { x: 256, y: 45, width: 928, height: 810 }
	const place = placeCard(target, card, view, "ltr", "auto", { lit: [target], chrome: [header, footer], window: dialog })
	const box = { x: place.x, y: place.y, width: card.width, height: card.height }
	expect(overlapArea(box, footer)).toBe(0)
	expect(distance(box, target)).toBeLessThanOrEqual(BESIDE_MAX)
})
