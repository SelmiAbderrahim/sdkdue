/**
 * The size of each navigation group, for the shell skeleton: the entry chunk carries these few numbers, not the
 * navigation lists. `app-navigation-shape.test.ts` holds them equal to `PRODUCT_NAV` and `ACCOUNT_NAV`
 * (`app-navigation.ts`), so the skeleton and the sidebar cannot drift.
 *
 * @module components/app-navigation-shape
 */

/** Links per group: Workspace, Settings, Developers, then the links the Account group always has. */
export const NAVIGATION_SHAPE = [3, 2, 2, 1] as const;
