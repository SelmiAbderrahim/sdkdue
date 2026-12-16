/**
 * The shared file picker (the ESLint rule sends every `type="file"` here): a real button that opens the browser's
 * file dialog, plus a drop area for a dragged file. The native input stays hidden and out of the Tab order; the
 * button is the control, so keyboard and screen-reader users get the same path.
 *
 * @module components/ui/file-dropzone
 */

import { FileUp } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FileDropzoneProps {
	/** Id of the hidden native input (tests and labels). */
	id?: string;
	/** Button text ("Upload a CSV file"). */
	label: ReactNode;
	/** Text beside the button ("or drop it here"). */
	hint?: ReactNode;
	accept?: string;
	disabled?: boolean;
	/** Id(s) of the text that describes the control (limits, an error). */
	describedBy?: string;
	onFile: (file: File) => void;
	className?: string;
	children?: ReactNode;
}

export function FileDropzone({ id, label, hint, accept, disabled, describedBy, onFile, className, children }: FileDropzoneProps) {
	const input = useRef<HTMLInputElement>(null);
	const [over, setOver] = useState(false);
	const take = (files: FileList | null | undefined) => {
		const file = files?.[0];
		if (file) onFile(file);
	};
	return (
		<div
			data-file-dropzone
			data-over={over || undefined}
			className={cn("flex flex-col gap-3 rounded-lg border border-dashed bg-card p-4 transition-colors duration-150 data-[over]:border-primary data-[over]:bg-accent", className)}
			onDragOver={(event) => {
				if (disabled) return;
				event.preventDefault();
				setOver(true);
			}}
			onDragLeave={() => setOver(false)}
			onDrop={(event) => {
				event.preventDefault();
				setOver(false);
				if (!disabled) take(event.dataTransfer?.files);
			}}
		>
			<input
				ref={input}
				id={id}
				type="file"
				accept={accept}
				hidden
				aria-hidden="true"
				tabIndex={-1}
				onChange={(event) => {
					take(event.target.files);
					// The same file chosen again still reports a change.
					event.target.value = "";
				}}
			/>
			<div className="flex flex-wrap items-center gap-3">
				<Button type="button" variant="outline" className="min-h-11" disabled={disabled} aria-describedby={describedBy} onClick={() => input.current?.click()}>
					<FileUp className="h-4 w-4" aria-hidden="true" />
					{label}
				</Button>
				{hint && <span className="text-sm text-muted-foreground">{hint}</span>}
			</div>
			{children}
		</div>
	);
}
