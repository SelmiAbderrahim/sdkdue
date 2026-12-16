// The CSV import (`/dashboard/import`): the template, the file or pasted text, the preview, apply and the result.
import type { LiveGuideTargetKind } from "../types";

export const IMPORT_TARGETS = {
	"import.template": "region",
	"import.csv": "field",
	"import.preview": "commit",
	"import.review": "region",
	"import.apply": "commit",
	"import.result": "region",
} as const satisfies Record<string, LiveGuideTargetKind>;
