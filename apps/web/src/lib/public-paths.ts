/**
 * Public marketing routes — the pages rendered inside `PublicLayout`.
 *
 * The list lives in `@sdkdue/db/public-paths`. The pre-paint script `apps/web/locale-bootstrap.js` carries an identical
 * list (it runs before any module loads); its test compares the two.
 *
 * @module lib/public-paths
 */

export { isPublicPath } from "@sdkdue/db/public-paths";
