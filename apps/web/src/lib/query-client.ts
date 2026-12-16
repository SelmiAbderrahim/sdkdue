import { QueryClient } from "@tanstack/react-query";

/**
 * The app's one QueryClient. Route loaders import it to start a page's queries
 * while the route's code loads (and on hover intent), so the page's hooks find
 * their requests already in flight.
 */
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			retry: 1,
			refetchOnWindowFocus: false,
		},
	},
});
