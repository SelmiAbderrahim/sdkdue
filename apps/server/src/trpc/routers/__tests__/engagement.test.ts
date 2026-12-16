import { describe, expect, it, vi } from "vitest";
import { accountPreference, db, notificationChannel, playListing, registerExport, reminderLog, reminderPlan } from "@sdkdue/db";
import { eq } from "drizzle-orm";
import { createCountingDb } from "../../../../test/counting-db";
import { createTestUser, useCleanDatabase } from "../../../../test/db";
import { markSetupSteps, readSetupProgress } from "../../../services/engagement/setup-progress";
import { getTranslator } from "../../../lib/i18n";
import { sendSampleReminder } from "../../../services/reminders/views";
import { authedCaller, publicCaller } from "../../../../test/trpc-caller";

// The shipped registry is empty until the product's guides are written: these are fixture ids.
vi.mock("@sdkdue/db/guide-ids", async (importActual) => ({
	...(await importActual<object>()),
	isLiveGuideId: (value: unknown) => value === "fixture-first" || value === "fixture-second",
}));

useCleanDatabase();
describe("engagement preferences", () => {
  it("shows the setup checklist until the caller dismisses it, per account", async () => {
    const owner = await createTestUser(), other = await createTestUser();
    expect(await authedCaller(owner).engagement.preferences()).toMatchObject({ setupChecklistDismissed: false });
    await authedCaller(owner).engagement.dismissSetupChecklist();
    await authedCaller(owner).engagement.dismissSetupChecklist();
    expect(await authedCaller(owner).engagement.preferences()).toMatchObject({ setupChecklistDismissed: true });
    expect(await authedCaller(other).engagement.preferences()).toMatchObject({ setupChecklistDismissed: false });
    expect(await db.select().from(accountPreference).where(eq(accountPreference.userId, other.id))).toEqual([]);
  });
  it("rejects unknown input and anonymous callers", async () => {
    const owner = await createTestUser();
    const foreign = { userId: "someone-else" } as unknown as Record<string, never>;
    await expect(authedCaller(owner).engagement.dismissSetupChecklist(foreign)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(publicCaller().engagement.preferences()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(publicCaller().engagement.dismissSetupChecklist()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("live guide preferences", () => {
  it("shows the Guide me button by default and remembers the choice per account", async () => {
    const owner = await createTestUser(), other = await createTestUser();
    expect(await authedCaller(owner).engagement.preferences()).toMatchObject({ guideLauncher: true, guidesCompleted: [] });
    expect(await authedCaller(owner).engagement.setGuideLauncher({ shown: false })).toMatchObject({ guideLauncher: false });
    expect(await authedCaller(owner).engagement.preferences()).toMatchObject({ guideLauncher: false });
    expect(await authedCaller(other).engagement.preferences()).toMatchObject({ guideLauncher: true });
    expect(await authedCaller(owner).engagement.setGuideLauncher({ shown: true })).toMatchObject({ guideLauncher: true });
  });

  it("appends a finished guide once, keeps what another device added and drops ids that no longer exist", async () => {
    const owner = await createTestUser();
    await authedCaller(owner).engagement.completeGuide({ id: "fixture-first" });
    await authedCaller(owner).engagement.completeGuide({ id: "fixture-first" });
    await db.update(accountPreference).set({ guidesCompleted: ["fixture-first", "a-retired-guide"] }).where(eq(accountPreference.userId, owner.id));
    const after = await authedCaller(owner).engagement.completeGuide({ id: "fixture-second" });
    expect(after.guidesCompleted).toEqual(["fixture-first", "fixture-second"]);
    const [row] = await db.select({ guidesCompleted: accountPreference.guidesCompleted }).from(accountPreference).where(eq(accountPreference.userId, owner.id));
    expect(row?.guidesCompleted).toEqual(["a-retired-guide", "fixture-first", "fixture-second"]);
  });

  it("refuses an id outside the closed list, extra fields and anonymous callers", async () => {
    const owner = await createTestUser();
    const bad = { id: "create-your-account" } as unknown as { id: "fixture-first" };
    await expect(authedCaller(owner).engagement.completeGuide(bad)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const extra = { shown: true, userId: "someone-else" } as unknown as { shown: boolean };
    await expect(authedCaller(owner).engagement.setGuideLauncher(extra)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(publicCaller().engagement.setGuideLauncher({ shown: false })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(publicCaller().engagement.completeGuide({ id: "fixture-first" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("account language", () => {
  it("remembers one of the five languages per account", async () => {
    const owner = await createTestUser();
    expect(await authedCaller(owner).engagement.syncLocale({ locale: "ar" })).toEqual({ locale: "ar" });
    expect(await authedCaller(owner).engagement.syncLocale({ locale: "de" })).toEqual({ locale: "de" });
    expect(await authedCaller(owner).engagement.preferences()).toMatchObject({ locale: "de" });
    await expect(authedCaller(owner).engagement.syncLocale({ locale: "it" as "en" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("setup checklist progress", () => {
  const listing = (userId: string, n: number, archived = false) =>
    db.insert(playListing).values({ userId, packageName: `com.example.app${n}`, title: `App ${n}`, archivedAt: archived ? new Date().toISOString() : null });

  it("starts empty and completes from the account's own rows only", async () => {
    const owner = await createTestUser(), other = await createTestUser();
    const empty = { listings: 0, remindersReady: false, registerExported: false, stepsDone: [] };
    expect(await authedCaller(owner).engagement.setupProgress()).toEqual(empty);

    // Another account's rows never count.
    for (let n = 0; n < 4; n += 1) await listing(other.id, n);
    await db.insert(reminderPlan).values({ userId: other.id });
    await db.insert(notificationChannel).values({ userId: other.id, type: "email", name: "Team", config: "sealed" });
    await db.insert(registerExport).values({ userId: other.id, format: "csv", rowCount: 4, ruleVersion: "2026 v1" });
    expect(await authedCaller(owner).engagement.setupProgress()).toEqual(empty);
    expect(await authedCaller(other).engagement.setupProgress()).toEqual({ listings: 3, remindersReady: true, registerExported: true, stepsDone: ["listing", "portfolio", "reminders", "export"] });

    // Archived listings do not count; the count stops at three.
    await listing(owner.id, 1, true);
    expect(await authedCaller(owner).engagement.setupProgress()).toMatchObject({ listings: 0 });
    await listing(owner.id, 2);
    expect(await authedCaller(owner).engagement.setupProgress()).toMatchObject({ listings: 1 });
    for (let n = 3; n < 7; n += 1) await listing(owner.id, n);
    expect(await authedCaller(owner).engagement.setupProgress()).toMatchObject({ listings: 3 });

    await db.insert(registerExport).values({ userId: owner.id, format: "pdf", rowCount: 5, ruleVersion: "2026 v1" });
    expect(await authedCaller(owner).engagement.setupProgress()).toEqual({ listings: 3, remindersReady: false, registerExported: true, stepsDone: ["listing", "portfolio", "export"] });
  });

  it("never goes back: archiving, removing and a channel removed keep the steps done", async () => {
    const owner = await createTestUser();
    const caller = authedCaller(owner);
    const ids: string[] = [];
    for (let n = 0; n < 3; n += 1) ids.push((await caller.listing.create({ packageName: `com.example.kept${n}`, title: `Kept ${n}` })).listingId);
    // Stored inside the creating write: no progress read happened yet.
    const [stored] = await db.select({ steps: accountPreference.setupStepsDone }).from(accountPreference).where(eq(accountPreference.userId, owner.id));
    expect(stored!.steps).toEqual(["listing", "portfolio"]);
    const { channelId } = await caller.channel.create({ type: "email", name: "Team" });
    await caller.listing.bulkArchive({ listingIds: ids.slice(0, 2) });
    await caller.listing.remove({ listingId: ids[2]! });
    await caller.channel.remove({ channelId });
    // The best count reached is shown, never less than what made the step done.
    expect(await caller.engagement.setupProgress()).toEqual({ listings: 3, remindersReady: true, registerExported: false, stepsDone: ["listing", "portfolio", "reminders"] });
  });

  it("completes the reminders step with a sample sent, and writes nothing to the reminder log", async () => {
    const owner = await createTestUser();
    await sendSampleReminder(owner.id, getTranslator("en"), { send: async () => ({ status: "sent" as const }) });
    expect(await authedCaller(owner).engagement.setupProgress()).toMatchObject({ remindersReady: true, stepsDone: ["reminders"] });
    expect(await db.$count(reminderLog, eq(reminderLog.userId, owner.id))).toBe(0);
  });

  it("drops unknown stored ids and appends only once", async () => {
    const owner = await createTestUser();
    await db.insert(accountPreference).values({ userId: owner.id, setupStepsDone: ["baseline", "export"] });
    expect(await authedCaller(owner).engagement.setupProgress()).toMatchObject({ registerExported: true, stepsDone: ["export"] });
    await markSetupSteps(owner.id, ["export", "reminders"]);
    await markSetupSteps(owner.id, ["reminders"]);
    const [row] = await db.select({ steps: accountPreference.setupStepsDone }).from(accountPreference).where(eq(accountPreference.userId, owner.id));
    expect(row!.steps).toEqual(["baseline", "export", "reminders"]);
  });

  it("keeps a checklist finished that an older version finished with its baseline step", async () => {
    const owner = await createTestUser();
    await db.insert(accountPreference).values({ userId: owner.id, setupStepsDone: ["listing", "portfolio", "reminders", "export", "baseline"] });
    expect(await authedCaller(owner).engagement.setupProgress()).toEqual({ listings: 3, remindersReady: true, registerExported: true, stepsDone: ["listing", "portfolio", "reminders", "export"] });
  });

  it("counts a saved reminder plan or a notification channel as reminders ready", async () => {
    const planned = await createTestUser(), channelled = await createTestUser();
    await db.insert(reminderPlan).values({ userId: planned.id });
    await db.insert(notificationChannel).values({ userId: channelled.id, type: "webhook", name: "CI", config: "sealed" });
    expect(await authedCaller(planned).engagement.setupProgress()).toMatchObject({ remindersReady: true });
    expect(await authedCaller(channelled).engagement.setupProgress()).toMatchObject({ remindersReady: true });
  });

  it("reads in one statement for any account size", async () => {
    const owner = await createTestUser();
    const counting = createCountingDb();
    try {
      counting.reset();
      await readSetupProgress(owner.id, counting.database);
      expect(counting.statements).toHaveLength(1);
      for (let n = 0; n < 5; n += 1) await listing(owner.id, n);
      await db.insert(reminderPlan).values({ userId: owner.id });
      counting.reset();
      // Newly complete steps are stored with one conditional upsert; the next read is one statement again.
      expect(await readSetupProgress(owner.id, counting.database)).toMatchObject({ listings: 3, remindersReady: true });
      expect(counting.statements).toHaveLength(2);
      counting.reset();
      expect(await readSetupProgress(owner.id, counting.database)).toMatchObject({ listings: 3, remindersReady: true });
      expect(counting.statements).toHaveLength(1);
    } finally {
      await counting.close();
    }
  });

  it("refuses extra input and anonymous callers", async () => {
    const owner = await createTestUser();
    const foreign = { userId: "someone-else" } as unknown as Record<string, never>;
    await expect(authedCaller(owner).engagement.setupProgress(foreign)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(publicCaller().engagement.setupProgress()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
