import * as React from 'react';
import { isToastInteraction } from '@/lib/toast-interaction';
import * as Primitive from '@radix-ui/react-popover';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
export const Popover = Primitive.Root;
export const PopoverTrigger = Primitive.Trigger;
export const PopoverAnchor = Primitive.Anchor;
/**
 * The content never grows past the room Radix measured on its side (`--radix-popover-content-available-height`) and
 * scrolls itself. A dialog's scroll lock (react-remove-scroll, a `wheel`/`touchmove` listener on `document`) cancels
 * every wheel and touch move outside the dialog, and this content is portalled to `<body>`: stopping those two events
 * here keeps them from reaching that listener, so a real wheel and a real swipe scroll the pop-over inside a dialog
 * (the date picker ran past the bottom of an 807 px window and could not be scrolled).
 * It stands at the alert dialog's level (`z-[60]`), so one opened in a confirmation is not drawn behind it.
 */
const stopScrollLock = (event: React.SyntheticEvent) => event.stopPropagation();
export const PopoverContent = React.forwardRef<React.ElementRef<typeof Primitive.Content>,React.ComponentPropsWithoutRef<typeof Primitive.Content>>(({className,align='start',sideOffset=4,style,onWheel,onTouchMove,...props},ref)=>{
  const {i18n}=useTranslation();
  return <Primitive.Portal><Primitive.Content ref={ref} dir={i18n.language?.startsWith('ar')?'rtl':'ltr'} align={align} sideOffset={sideOffset} collisionPadding={8} className={cn('z-[60] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-md border bg-popover text-popover-foreground shadow-sm outline-none',className)} style={{maxHeight:'var(--radix-popover-content-available-height)',...style}}
    onWheel={event=>{stopScrollLock(event);onWheel?.(event);}} onTouchMove={event=>{stopScrollLock(event);onTouchMove?.(event);}} {...props}
    // A press on the toast or on the live guide's card (or the focus moving there) leaves the popover open.
    onInteractOutside={event=>{if(isToastInteraction(event)){event.preventDefault();return;}props.onInteractOutside?.(event);}}/></Primitive.Portal>;
});
PopoverContent.displayName='PopoverContent';
