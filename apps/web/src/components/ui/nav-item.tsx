import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
/** Names an icon-only sidebar control on hover and focus. Needs a TooltipProvider above it. */
export function NavTooltip({ label, children }: { label: string; children: React.ReactElement }) {
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent side={document.documentElement.dir === "rtl" ? "left" : "right"}>{label}</TooltipContent></Tooltip>;
}
export interface NavItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { asChild?: boolean; active?: boolean; /** Accessible name and tooltip for when the visible label is hidden. */ tooltip?: string }
export const NavItem = React.forwardRef<HTMLButtonElement, NavItemProps>(
  ({ asChild = false, active = false, tooltip, className, ...props }, ref) => {
    const Component = asChild ? Slot : "button";
    const item = <Component ref={ref} {...(!asChild ? { type: "button" as const } : {})} aria-label={tooltip} aria-current={active ? "page" : undefined} data-active={active || undefined}
      className={cn("flex min-h-[var(--control-height)] w-full min-w-0 shrink-0 items-center gap-3 rounded-md px-3 py-2 text-start text-sm font-medium [overflow-wrap:anywhere] transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0", active ? "bg-accent text-accent-foreground" : "text-muted-foreground", className)} {...props} />;
    return tooltip ? <NavTooltip label={tooltip}>{item}</NavTooltip> : item;
  },
);
NavItem.displayName = "NavItem";
