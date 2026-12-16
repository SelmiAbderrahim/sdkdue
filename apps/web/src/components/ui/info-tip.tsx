import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The detail behind a one-sentence explanation: an icon button that is
 * a 44 px target, reachable with Tab, opening on hover or focus. The detail is
 * also its accessible description, so screen readers get it without the tooltip.
 */
export function InfoTip({ label, children, boundary }: { label: string; children: ReactNode; boundary?: Element | null }) {
  return <TooltipProvider delayDuration={0}><Tooltip>
    <TooltipTrigger asChild><button type="button" data-info-tip className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md align-middle text-muted-foreground transition-colors duration-150 hover:bg-muted/50" aria-label={label}><Info aria-hidden className="size-4" /></button></TooltipTrigger>
    <TooltipContent collisionBoundary={boundary ?? undefined} collisionPadding={8} className="max-w-[var(--radix-tooltip-content-available-width)] whitespace-normal break-words"><span className="block max-w-xs">{children}</span></TooltipContent>
  </Tooltip></TooltipProvider>;
}
