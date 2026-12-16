import { expect, it, vi } from "vitest";

// The site's content policy refuses `new Function`, and Zod tries it while an object schema is created and used.
it("creates and runs a shared object schema without compiling code", async () => {
	const compile = vi.fn(() => {
		throw new EvalError("refused by the content policy");
	});
	vi.stubGlobal("Function", compile);
	try {
		const { z } = await import("./zod");
		expect(z.object({ name: z.string() }).strict().parse({ name: "Example" })).toEqual({ name: "Example" });
		expect(compile).not.toHaveBeenCalled();
	} finally {
		vi.unstubAllGlobals();
	}
});
