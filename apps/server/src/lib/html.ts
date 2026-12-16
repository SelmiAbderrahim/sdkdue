// ---------------------------------------------------------------------------
// HTML escaping for values interpolated into outbound email/markup.
//
// Channel names, account names and similar values are free-form, user-controlled
// strings, so every value placed into an HTML body must be escaped to prevent
// HTML/script injection in the recipient's mail client or browser. Centralized
// here so every markup-building path shares one implementation.
// ---------------------------------------------------------------------------

export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}
