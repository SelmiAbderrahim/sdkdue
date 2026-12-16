// Express `Request` augmentation for the public REST API. The API-key auth
// middleware attaches the resolved caller, their effective access level, the
// authenticating key id (rate-limit bucket), and a request-scoped translator.

import type { ApiAccessLevel } from "../services/api-keys/api-key-service";
import type { Translator } from "../lib/i18n";

declare global {
	namespace Express {
		interface Request {
			apiUser?: { id: string };
			apiAccess?: ApiAccessLevel;
			apiKeyId?: string;
			apiTranslator?: Translator;
		}
	}
}

export {};
