import { useState, type ReactElement } from "react";

/**
 * Keeps the first redirect element it was given. TanStack's `<Navigate>` navigates again whenever it receives new props,
 * and a route guard re-renders while the target commits: without this it loops (React error #185). Give each redirect
 * of one component its own `key`.
 */
export function RedirectOnce({ children }: { children: ReactElement }) {
	const [first] = useState(children);
	return first;
}
