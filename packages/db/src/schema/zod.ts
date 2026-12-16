/**
 * Zod for every shared schema. Zod tests whether it may compile validators with `new Function` while a schema is created;
 * the site's content policy refuses that and reports it, so compiling is turned off before the first schema exists.
 *
 * @module schema/zod
 */

import { z } from "zod";

z.config({ jitless: true });

export { z };
