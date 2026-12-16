# Frontend rules

Rules for `apps/web`. Read [ARCHITECTURE.md](../ARCHITECTURE.md) for the system and [domain.md](domain.md) for statuses and
their words.

## Data

`component → hook (hooks/<area>) → service (services/<area>) → trpcQuery / trpcMutation (lib/api/trpc.ts)`

- Types are inferred from `AppRouter`, never copied by hand.
- Each area has one query-key factory (`hooks/<area>/queryKeys.ts`). A mutation invalidates only what it changes.
- Calls to `import.*` go in a request of their own; they have a larger body limit.

## Look

The theme is "Ledger": paper, ink and ruled tables. Tokens are in `src/styles/globals.css`.

- Use semantic tokens (`bg-card`, `text-muted-foreground`, `border-border`). No hex values, no light-only colours.
- Cards and dialogs have a 6 px radius, buttons and fields 4 px, chips 3 px. `shadow-sm` is the deepest shadow.
- No lift, zoom, pulse or bounce, no gradients, no glass. Colour transitions last 150 ms. Spinners and skeletons are the
  only things that move by themselves.
- Data (package names, levels, versions) is set in `.data`: monospace, tabular digits.
- Every target is at least 44 × 44 px. Never size a `Switch` with `min-h` or `min-w`; give its row the height.
- No product label is cut off in any language. Labels wrap inside their box; words break with a hyphen.
- Tables show from 1024 px. Below that, cards carry the same actions.
- The public pages have their own stylesheet (`components/public/public.css`), which also allows a short entrance
  animation. The app never imports it.

## Arabic and right to left

`dir="rtl"` is set on `<html>`, so flex rows turn around by themselves.

- Use logical properties: `ms-*`, `pe-*`, `text-start`, `border-s`, `start-*`. Never `ml-*`, `text-left` or
  `rtl:flex-row-reverse`.
- Mirror icons that point along the line of reading with `rtl:scale-x-[-1]`.
- Package names, levels, versions and dates stay left to right with Latin digits (`dir="ltr"` or `<bdi>`).

## Words

Five languages: en, ar, fr, de, es, in `public/locales/<language>/`. Every key exists in all of them.
`make translations-check` is the gate. People never read about server logs, environment variables or configuration: say
what they see, and log the detail on the server.

## Forms

Use `useFormValidation`, `FormField`, `FormFooter` and `useDraftComparison`.

- Save is disabled while nothing changed or while saving. A failed save keeps the draft.
- An invalid field shows its message under the field. On submit, focus moves to the first one; two or more also get a
  summary. Server field errors map to their fields.
- Closing a window, changing the route and leaving the page all ask before a changed draft is lost.
- Optional fields are marked, required ones are not.
- Nothing in a form moves while a person types or presses.

## State in the URL

Tabs, filters, sorting and pages live in the URL. The route declares `validateSearch` with a tested pure function; unknown
values are dropped and defaults stay out of the address. Changes use `replace: true` and `resetScroll: false`. Never put an
email address or a token in a URL.

## Lists with a selection

`useBulkSelection` holds the ids. The toolbar reserves its own height, so the last row stays reachable. Removing asks for
the typed word; archiving and restoring offer Undo. One toast reports all, some or none.

## Public pages

- One address per page, without a trailing slash. English is the bare address, other languages add `?lng=`. Every address
  is built from `VITE_APP_URL` (`lib/site.ts`).
- `src/prerender/routes.tsx` is the list of public pages. Each is rendered at build time in every language. The app then
  takes over without changing the title, the heading or the layout.
- `MarketingSeo` writes the head: one title, one description, canonical, language alternates, Open Graph and JSON-LD. No
  ratings or reviews without real data.
- An unknown address is a real 404. A new route must be known to `docker/web.nginx.conf`; a test fails otherwise.
- Every level and date comes from the rule data (`lib/public-rules/`). Every page carries the non-affiliation notice.
- **No request to another host.** Fonts, pictures and scripts are served by the site. App pages have a
  Content-Security-Policy (`scripts/app-shell-headers.mjs`), and the browser checks fail on any violation.
- Scripts and styles have size budgets in `bundle-budget.json`, checked by every build. Raise one only for a measured reason,
  and write the reason there.

## Live guides

`lib/guide/` holds the step-by-step guides that point at real controls, and the public `/guide` pages made from the same
registry.

- A guide names its targets with `data-guide` attributes. Renaming or moving a control means updating its guide; tests
  compare the two.
- A step waits for what the person really did (`guideDid`), never for a timer. A guide never sends, deletes or saves by
  itself.
- The card never covers its target, and the launcher steps aside for anything a person can press.
- The pictures on `/guide` are taken by `make guide-shots` and checked by `make guide-check`.

## Checks

`make qa-web-test TESTS="<names>"` for the area. `make qa-responsive`, `make qa-translations`, `make qa-public-pages`,
`make qa-dashboard` and `make qa-guide` open the pages in a browser. [TESTING.md](TESTING.md) says what each one proves.
