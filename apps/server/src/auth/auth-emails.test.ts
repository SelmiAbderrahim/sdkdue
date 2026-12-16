import { describe, expect, it } from "vitest";

import { createTestUser, db, useCleanDatabase } from "../../test/db";
import { accountPreference } from "@sdkdue/db";
import { SUPPORTED_LANGUAGES, getTranslator } from "../lib/i18n";
import { authEmailLanguage, buildAuthEmail } from "./auth-emails";

useCleanDatabase();

describe("buildAuthEmail", () => {
	it.each(SUPPORTED_LANGUAGES.flatMap((language) => (["verify", "reset"] as const).map((kind) => [kind, language] as const)))("%s in %s carries the brand, the link and the footer", (kind, language) => {
		const t = getTranslator(language);
		const url = "https://sdkdue.test/api/auth/verify?token=a&b=<c>";
		const email = buildAuthEmail(kind, language, url);
		expect(email.subject).toBe(t(`authEmail.${kind}.subject`));
		expect(email.html).toContain("email-mark.png");
		expect(email.html).toContain(`lang="${language}"`);
		expect(email.html).toContain('href="https://sdkdue.test/api/auth/verify?token=a&amp;b=&lt;c&gt;"');
		expect(email.text).toContain(url);
		expect(email.text).toContain(t(`authEmail.${kind}.reason`));
		expect(email.text).toContain(t("reminder.notice"));
	});
});

describe("authEmailLanguage", () => {
	it("prefers the saved account language, then the request, then English", async () => {
		const u = await createTestUser();
		const request = new Request("https://sdkdue.test/api/auth/sign-up/email", { headers: { "Accept-Language": "de-DE,de;q=0.9" } });
		expect(await authEmailLanguage(u.id, request)).toBe("de");
		expect(await authEmailLanguage(undefined, null)).toBe("en");
		await db.insert(accountPreference).values({ userId: u.id, locale: "ar" });
		expect(await authEmailLanguage(u.id, request)).toBe("ar");
	});
});
