import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { reactI18nextMock } from "@/test/i18n-mock";
import { CopyValue } from "./copy-value";

vi.mock("react-i18next", () => reactI18nextMock());

describe("CopyValue", () => {
	it("copies the value and says whether that worked", async () => {
		const user = userEvent.setup();
		const write = vi.spyOn(navigator.clipboard, "writeText");
		render(<CopyValue value="abc" label="Key" />);
		expect(screen.getByLabelText("Key")).toHaveAttribute("type", "text");
		expect(screen.queryByRole("button", { name: "copyValue.show" })).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "copyValue.copy: Key" }));
		expect(write).toHaveBeenCalledWith("abc");
		await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("copyValue.copied"));
		write.mockRejectedValueOnce(new Error("denied"));
		await user.click(screen.getByRole("button", { name: "copyValue.copy: Key" }));
		await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("copyValue.failed"));
	});
});
