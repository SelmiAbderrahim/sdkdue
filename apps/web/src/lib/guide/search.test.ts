import { describe, expect, it } from "vitest";
import en from "../../../public/locales/en/guide.json";
import { closestGuides, GUIDE_SEARCH_NEAR_ONE_FROM, GUIDE_SEARCH_NEAR_TWO_FROM, guideSearchDistance, guideSearchFold, guideSearchIgnoreList, guideSearchRank, guideUnsupportedIn, searchGuides } from "./search";
import { fixtureId } from "@/test/guide-fixtures/ids";

describe("the guides' search", () => {
	const rows = [
		{ id: "a", title: "How to add an app listing", keywords: ["website", "package"] },
		{ id: "b", title: "How to connect Slack, Discord or Telegram", keywords: ["chat, alerts"] },
		{ id: "c", title: "How to add a reminder", keywords: ["agent"] },
	];
	const ids = (query: string) => searchGuides(rows, query).map((row) => row.id);

	it("tolerates no edit under 4 letters, 1 from 4 and 2 from 8", () => {
		expect(GUIDE_SEARCH_NEAR_ONE_FROM).toBe(4);
		expect(GUIDE_SEARCH_NEAR_TWO_FROM).toBe(8);
		expect(guideSearchRank("cht", "x", ["chat"])).toBeNull();
		expect(guideSearchRank("chap", "x", ["chat"])).toBe("near");
		expect(guideSearchRank("chat", "x", ["chat"])).toBe("exact");
		expect(guideSearchRank("cha", "x", ["chat"])).toBe("prefix");
		expect(guideSearchRank("slakc", "x", ["slack"])).toBe("near");
		expect(guideSearchRank("sxxck", "x", ["slack"])).toBeNull();
		expect(guideSearchRank("telegarm", "x", ["telegram"])).toBe("near");
		expect(guideSearchRank("telegrm", "x", ["telegram"])).toBe("near");
		expect(guideSearchRank("tlgarmxx", "x", ["telegram"])).toBeNull();
	});

	it("counts a transposition as one edit", () => {
		expect(guideSearchDistance("slakc", "slack", 2)).toBe(1);
		expect(guideSearchDistance("kitten", "sitting", 5)).toBe(3);
		expect(guideSearchDistance("abc", "abc", 0)).toBe(0);
	});

	it("needs every typed word to match", () => {
		expect(ids("app listing")).toEqual(["a"]);
		expect(ids("app slack")).toEqual([]);
		expect(ids("conect tele")).toEqual(["b"]);
		expect(ids("")).toEqual(["a", "b", "c"]);
	});

	it("sorts exact, then prefix, then near, keeping the order within a rank", () => {
		expect(ids("add")).toEqual(["a", "c"]);
		const ranked = [
			{ id: "near", title: "alrets", keywords: [] },
			{ id: "prefix", title: "alertsx", keywords: [] },
			{ id: "exact", title: "alerts", keywords: [] },
		];
		expect(searchGuides(ranked, "alerts").map((row) => row.id)).toEqual(["exact", "prefix", "near"]);
	});

	it("folds case, accents, Arabic vowel marks and the control marker", () => {
		expect(guideSearchRank("SURVEILLANCE", "x", ["surveillance"])).toBe("exact");
		expect(guideSearchRank("créer", "x", ["creer"])).toBe("exact");
		expect(guideSearchRank("Überwachung", "x", ["uberwachung"])).toBe("exact");
		expect(guideSearchRank("مُراقِب", "x", ["المراقب"])).toBe("exact");
		expect(guideSearchRank("أضف", "x", ["اضف"])).toBe("exact");
		expect(guideSearchFold("Select <ui>common:nav.channels</ui>")).toBe("select common:nav.channels");
	});

	it("reads Arabic: the article and a joined preposition are not part of the word", () => {
		expect(guideSearchRank("مراقب", "إضافة المراقب", [])).toBe("exact");
		expect(guideSearchRank("المراقب", "مراقب جديد", [])).toBe("exact");
		expect(guideSearchRank("تنبي", "x", ["تنبيه"])).toBe("prefix");
	});

	it("splits on punctuation and the Arabic comma", () => {
		expect(guideSearchRank("applications", "Ajouter l’applications", [])).toBe("exact");
		expect(guideSearchRank("تنبيه", "x", ["بريد، تنبيه"])).toBe("exact");
	});
});

describe("the guides' search with the English ignore list", () => {
	const rows = [
		{ id: "download-a-report", title: "How to download a report", keywords: ["pdf", "csv"] },
		{ id: "add-an-item", title: "How to add an item", keywords: ["website", "create"] },
		{ id: "add-many-items", title: "How to add many items at once", keywords: ["csv", "bulk"] },
		{ id: "connect-a-channel", title: "How to connect Slack or Discord", keywords: ["chat", "webhook"] },
		{ id: "get-alerts-by-email", title: "How to get alerts by email", keywords: ["mail", "inbox"] },
		{ id: "act-when-a-sync-is-down", title: "What to do when a sync is down", keywords: [] },
	];
	const ignore = guideSearchIgnoreList(en.search.ignore);
	const find = (query: string) => searchGuides(rows, query, { ignore }).map((row) => row.id);

	it.each([
		["emial", "get-alerts-by-email"],
		["webhok", "connect-a-channel"],
		["report", "download-a-report"],
		["how do i connect slack", "connect-a-channel"],
	])("finds %s: %s first", (query, first) => {
		expect(find(query)[0]).toBe(first);
	});

	it("reads a question as its words", () => {
		expect(find("how do i add an item")).toEqual(expect.arrayContaining(["add-an-item"]));
		expect(find("how do i add an item")).toEqual(find("add item"));
	});

	it("ranks whole words and titles before starts and keywords", () => {
		const down = find("down");
		expect(down.indexOf("act-when-a-sync-is-down")).toBeLessThan(down.indexOf("download-a-report"));
	});

	it("finds by a shared keyword every guide that has it", () => {
		expect(find("csv")).toEqual(expect.arrayContaining(["add-many-items", "download-a-report"]));
	});

	it("offers the closest guides when nothing matches every word", () => {
		expect(find("slack zebra")).toEqual([]);
		expect(closestGuides(rows, "slack zebra", { ignore }).map((row) => row.id)).toContain("connect-a-channel");
	});

	it("names what SDKDue does not have, from a closed list", () => {
		const listed = [{ id: "sms", guide: fixtureId("connect-a-channel") }, { id: "password", guide: null }];
		const terms = (id: string) => (id === "sms" ? ["sms", "text message"] : id === "password" ? ["change password"] : []);
		expect(guideUnsupportedIn("sms alerts", terms, listed)).toEqual(["sms"]);
		expect(guideUnsupportedIn("send a text message", terms, listed)).toEqual(["sms"]);
		expect(guideUnsupportedIn("change password", terms, listed)).toEqual(["password"]);
		expect(guideUnsupportedIn("add an item", terms, listed)).toEqual([]);
		expect(guideUnsupportedIn("", terms, listed)).toEqual([]);
		// SDKDue's own list: an id it does not list is never named.
		expect(guideUnsupportedIn("change password", terms)).toEqual([]);
		expect(guideUnsupportedIn("sms alerts", terms)).toEqual(["sms"]);
		// With its English words, every entry of SDKDue's own list is found.
		const english = (id: string) => (en.search.unsupported as Record<string, { terms: string }>)[id]!.terms.split(",").map((term) => term.trim());
		expect(guideUnsupportedIn("sync play console", english)).toEqual(["playconsole"]);
		expect(guideUnsupportedIn("invite a team member", english)).toEqual(["team"]);
		expect(guideUnsupportedIn("set up 2fa", english)).toEqual(["twofactor"]);
	});
});
