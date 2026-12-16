import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const labelVariants = cva(
	"text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
);

/**
 * One convention on every dashboard form: an optional field's label carries `optional`, which
 * adds "(optional)" from one shared translation; a required field is unmarked and keeps `aria-required` / `required`.
 */
const Label = React.forwardRef<
	React.ElementRef<typeof LabelPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
		VariantProps<typeof labelVariants> & { optional?: boolean }
>(({ className, optional, children, ...props }, ref) => (
	<LabelPrimitive.Root
		ref={ref}
		className={cn(labelVariants(), className)}
		{...props}
	>
		{children}
		{optional && <OptionalMark />}
	</LabelPrimitive.Root>
));

function OptionalMark() {
	const { t } = useTranslation("common");
	return <span className="font-normal text-muted-foreground" data-optional> {t("formValidation.optional")}</span>;
}
Label.displayName = LabelPrimitive.Root.displayName;

export { Label };
