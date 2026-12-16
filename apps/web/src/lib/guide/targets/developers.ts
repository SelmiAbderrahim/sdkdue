// API keys (`/dashboard/api-keys`) with the create dialog, and the build-pipeline step on the API docs page.
import type { LiveGuideTargetKind } from "../types";

export const DEVELOPER_TARGETS = {
	"api-keys.create": "open",
	"api-keys.list": "region",
	"api-keys.docs": "nav",
	"api-key-dialog.name": "field",
	"api-key-dialog.scope": "field",
	"api-key-dialog.submit": "commit",
	"api-key-dialog.secret": "region",
	"api-docs.ci-push": "region",
} as const satisfies Record<string, LiveGuideTargetKind>;
