import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const loadNamespaces = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const reloadResources = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const bundles = vi.hoisted(() => new Set<string>());
vi.mock("@/i18n", () => ({ default: { loadNamespaces, reloadResources, languages: ["de", "en"], hasResourceBundle: (lng: string, namespace: string) => bundles.has(`${lng}/${namespace}`) } }));

describe("route-only locale namespaces", async () => {
  const { ROUTE_NAMESPACES, loadRouteNamespaces } = await import("./route-namespaces");
  it("are not loaded with the app's first namespaces", async () => {
    const source = readFileSync("src/i18n.ts", "utf8");
    const listed = /export const NAMESPACES = \[([\s\S]*?)\]/.exec(source)?.[1] ?? "";
    expect(listed).toContain('"common"');
    for (const namespace of ROUTE_NAMESPACES) expect(listed).not.toContain(`"${namespace}"`);
  });
  it("ask again for words that did not arrive, and only for those", async () => {
    reloadResources.mockClear();
    await loadRouteNamespaces(["help"]);
    expect(reloadResources).toHaveBeenLastCalledWith(["de", "en"], ["help"]);
    reloadResources.mockImplementationOnce(async () => void bundles.add("de/help"));
    await loadRouteNamespaces(["help"]);
    await loadRouteNamespaces(["help"]);
    expect(reloadResources).toHaveBeenCalledTimes(2);
  });
  it("load through the route's loader", async () => {
    await loadRouteNamespaces(["channels"]);
    expect(loadNamespaces).toHaveBeenCalledWith(["channels"]);
    const routes = { apiKeys: "src/routes/_app/dashboard_.api-keys.tsx", channels: "src/routes/_app/dashboard_.settings.channels.tsx" };
    for (const [namespace, file] of Object.entries(routes)) expect(readFileSync(file, "utf8")).toContain(`loader: () => loadRouteNamespaces(["${namespace}"])`);
  });
});
