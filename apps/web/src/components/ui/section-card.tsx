import * as React from "react";
import { cn } from "@/lib/utils";
export interface SectionCardProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  headerEnd?: React.ReactNode;
  headingLevel?: "h2" | "h3" | "h4";
  headingId?: string;
}
export const SectionCard = React.forwardRef<HTMLElement, SectionCardProps>(
  ({ title, description, headerEnd, headingLevel: Heading = "h2", headingId, className, children, ...props }, ref) => {
    const generatedId = React.useId();
    const id = headingId ?? generatedId;
    return <section ref={ref} aria-labelledby={id} className={cn("min-w-0 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-6", className)} {...props}>
      {/* Below md the header end stands under the title at full width; from md it stands beside it and may shrink
          and wrap (a badge that refused to shrink squeezed the title to one word a line). */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4" data-section-card-header>
        <div className="min-w-0 md:flex-1"><Heading id={id} className="text-base font-semibold">{title}</Heading>{description && <div className="mt-1.5 text-sm text-muted-foreground">{description}</div>}</div>
        {headerEnd && <div className="flex min-w-0 flex-wrap items-center gap-2 md:max-w-[50%] md:justify-end" data-section-card-end>{headerEnd}</div>}
      </div>
      {children && <div className="mt-4 min-w-0">{children}</div>}
    </section>;
  },
);
SectionCard.displayName = "SectionCard";
