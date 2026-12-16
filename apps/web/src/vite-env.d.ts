/// <reference types="vite/client" />

interface ImportMetaEnv {
	/** Server origin override for the auth/tRPC client (optional). */
	readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
