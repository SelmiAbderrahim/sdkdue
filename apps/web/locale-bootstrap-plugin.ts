import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * Inlines `locale-bootstrap.js` into `<script data-locale-bootstrap>` so the
 * pre-paint language step needs no request and nothing render-blocking or
 * uncacheable is referenced by a page.
 */
export function localeBootstrap(): Plugin {
  return { name: "sdkdue-locale-bootstrap", transformIndexHtml: {
    order: "pre",
    handler: html => {
      const source = readFileSync(path.join(import.meta.dirname, "locale-bootstrap.js"), "utf8")
        .split("\n").filter(line => !/^\s*\/\//.test(line)).join("\n").trim();
      if (!html.includes("<script data-locale-bootstrap></script>")) throw new Error("index.html has no <script data-locale-bootstrap></script>");
      return html.replace("<script data-locale-bootstrap></script>", () => `<script>${source.replace(/<\/script/gi, "<\\/script")}</script>`);
    },
  } };
}
