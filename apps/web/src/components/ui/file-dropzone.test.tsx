import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FileDropzone } from "./file-dropzone";

const csv = () => new File(["package_name\n"], "list.csv", { type: "text/csv" });

describe("FileDropzone", () => {
	it("opens the file dialog from a real button and keeps the native input out of the Tab order", async () => {
		render(<FileDropzone id="f" label="Choose a file" onFile={vi.fn()} />);
		const input = document.getElementById("f") as HTMLInputElement;
		const click = vi.spyOn(input, "click");
		await userEvent.click(screen.getByRole("button", { name: "Choose a file" }));
		expect(click).toHaveBeenCalled();
		expect(input).toHaveAttribute("tabindex", "-1");
		expect(input).toHaveAttribute("aria-hidden", "true");
	});

	it("reports a chosen file and a dropped file", async () => {
		const onFile = vi.fn();
		const { container } = render(<FileDropzone id="f" label="Choose a file" onFile={onFile} />);
		await userEvent.upload(document.getElementById("f") as HTMLInputElement, csv());
		expect(onFile).toHaveBeenCalledTimes(1);
		const zone = container.querySelector("[data-file-dropzone]")!;
		fireEvent.dragOver(zone, { dataTransfer: { files: [csv()] } });
		expect(zone).toHaveAttribute("data-over", "true");
		fireEvent.drop(zone, { dataTransfer: { files: [csv()] } });
		expect(onFile).toHaveBeenCalledTimes(2);
		expect(zone).not.toHaveAttribute("data-over");
	});

	it("ignores a drop while disabled", () => {
		const onFile = vi.fn();
		const { container } = render(<FileDropzone label="Choose a file" disabled onFile={onFile} />);
		fireEvent.drop(container.querySelector("[data-file-dropzone]")!, { dataTransfer: { files: [csv()] } });
		expect(onFile).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Choose a file" })).toBeDisabled();
	});
});
