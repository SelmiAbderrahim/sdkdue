import { z } from "./zod";
import { FORM_FACTORS, NOTE_MAX } from "./listing-constants";
import { apiLevelSchema, httpsUrlSchema, isoDateSchema } from "./validation-listing";

// ---------------------------------------------------------------------------
// Zod contract of the policy-rule data file (`apps/server/policy-rules.json`). A
// published rule needs both levels and its date; a provisional one may leave
// them open.
// ---------------------------------------------------------------------------

const ruleFields = {
	state: z.enum(["published", "provisional"]),
	newUpdateMinApi: apiLevelSchema.nullable(),
	existingMinApi: apiLevelSchema.nullable(),
	effectiveDate: isoDateSchema.nullable(),
	extensionUntil: isoDateSchema.nullable(),
	sourceUrl: httpsUrlSchema,
	checkedAt: isoDateSchema,
	note: z.string().trim().max(NOTE_MAX).transform((value) => value || null).nullable(),
};

type RuleFields = { state: string; newUpdateMinApi: number | null; existingMinApi: number | null; effectiveDate: string | null; extensionUntil: string | null };

function checkRule(rule: RuleFields, ctx: z.RefinementCtx): void {
	const issue = (path: keyof RuleFields, message = "validation.required") => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
	if (rule.state === "published") {
		for (const field of ["newUpdateMinApi", "existingMinApi", "effectiveDate"] as const) if (rule[field] === null) issue(field);
	}
	// Google never asks more of an existing app than of a new upload.
	if (rule.newUpdateMinApi !== null && rule.existingMinApi !== null && rule.existingMinApi > rule.newUpdateMinApi) issue("existingMinApi", "validation.existingAboveUpdate");
	if (rule.effectiveDate !== null && rule.extensionUntil !== null && rule.extensionUntil < rule.effectiveDate) issue("extensionUntil", "validation.date");
}

export const policyRuleEntry = z
	.object({ cycle: z.string().regex(/^20\d{2}$/), formFactor: z.enum(FORM_FACTORS), ...ruleFields })
	.strict()
	.superRefine(checkRule);

/** Every rule in force. A second rule of one cycle and form factor needs its own date, and never stands beside a provisional one. */
export const policyRulesFile = z.array(policyRuleEntry).min(1).superRefine((rules, ctx) => {
	rules.forEach((rule, index) => {
		const earlier = rules.slice(0, index).filter((other) => other.cycle === rule.cycle && other.formFactor === rule.formFactor);
		if (earlier.some((other) => other.state === "provisional" || rule.state === "provisional" || other.effectiveDate === rule.effectiveDate)) {
			ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index], message: "Another rule of the file already covers this cycle, form factor and date." });
		}
	});
});

export type PolicyRuleEntry = z.output<typeof policyRuleEntry>;
