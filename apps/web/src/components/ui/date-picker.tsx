/**
 * The one date control: a day-only calendar in a popover, with month and year selects (react-day-picker's own
 * dropdown caption, drawn with our Select) and a typed `YYYY-MM-DD` field that goes through the same bounds.
 * `min` / `max` disable the days outside them; values are calendar days, never times.
 *
 * @module components/ui/date-picker
 */
import { useId, useRef, useState, type ChangeEvent, type ComponentPropsWithoutRef, type KeyboardEvent } from 'react';
import { DayPicker, type DropdownProps } from 'react-day-picker';
import { enUS, ar, fr, de, es } from 'react-day-picker/locale';
import { useControlReady } from './control-readiness';
import { CalendarDays, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/date-format';
import { Popover, PopoverTrigger, PopoverContent } from './popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, controlTriggerClasses, type ControlSize } from './select';
import { Button } from './button';
import { Input } from './input';

const locales = { en: enUS, ar, fr, de, es };
/** Without bounds the year select runs from the first Android release to ten years ahead. */
const FIRST_YEAR = 2008;
const YEARS_AHEAD = 10;

function day(value?: string) {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
	const [y, m, d] = value.split('-').map(Number);
	const date = new Date(y!, m! - 1, d!, 12);
	return date.getFullYear() === y && date.getMonth() === m! - 1 && date.getDate() === d ? date : undefined;
}
function dayValue(date: Date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Why a typed value is refused, or null when it can be used. */
export function typedDateIssue(value: string, min?: string, max?: string): 'format' | 'before' | 'after' | null {
	const trimmed = value.trim();
	if (!day(trimmed)) return 'format';
	if (min && trimmed < min) return 'before';
	if (max && trimmed > max) return 'after';
	return null;
}

/** react-day-picker's month and year dropdowns, drawn with the shared Select (no native `<select>`). */
function CaptionSelect({ options, value, onChange, 'aria-label': label, disabled }: DropdownProps) {
	const change = (next: string) => onChange?.({ target: { value: next } } as unknown as ChangeEvent<HTMLSelectElement>);
	return (
		<Select value={value === undefined ? undefined : String(value)} onValueChange={change} disabled={disabled}>
			<SelectTrigger size="sm" aria-label={label} className="min-h-11 w-auto min-w-24">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{options?.map((option) => (
					<SelectItem key={option.value} value={String(option.value)} disabled={option.disabled}>{option.label}</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

export type DatePickerProps = Omit<ComponentPropsWithoutRef<'button'>, 'value' | 'onChange' | 'size'> & { value?: string; onValueChange: (value: string | undefined) => void; min?: string; max?: string; size?: ControlSize };

export function DatePicker({ value, onValueChange, min, max, size = 'default', className, ...props }: DatePickerProps) {
	const ready = useControlReady();
	const calendar = useRef<HTMLDivElement>(null);
	const typedId = useId();
	const { t, i18n } = useTranslation('common');
	const [open, setOpen] = useState(false);
	const [typed, setTyped] = useState('');
	const [typedIssue, setTypedIssue] = useState<ReturnType<typeof typedDateIssue>>(null);
	const locale = i18n.language?.split('-')[0] as keyof typeof locales;
	const selected = day(value), first = day(min), last = day(max);
	const startMonth = first ?? new Date(FIRST_YEAR, 0, 1, 12);
	const endMonth = last ?? new Date(new Date().getFullYear() + YEARS_AHEAD, 11, 31, 12);
	const pick = (next: string | undefined) => { onValueChange(next); setOpen(false); };
	const applyTyped = () => {
		const issue = typedDateIssue(typed, min, max);
		setTypedIssue(issue);
		if (!issue) pick(typed.trim());
	};
	const onTypedKey = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); applyTyped(); } };
	const issueText = typedIssue === 'format'
		? t('controls.typedDateFormat')
		: typedIssue === 'before'
			? t('controls.typedDateBefore', { date: formatDate(min!, i18n.language, 'UTC', { dateStyle: 'medium' }) })
			: typedIssue === 'after'
				? t('controls.typedDateAfter', { date: formatDate(max!, i18n.language, 'UTC', { dateStyle: 'medium' }) })
				: null;
	return <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) { setTyped(value ?? ''); setTypedIssue(null); } }}>
		<PopoverTrigger asChild><button type="button" className={cn(controlTriggerClasses(size), className)} {...props} disabled={props.disabled || !ready} aria-busy={!ready || undefined}><span className="truncate">{selected ? formatDate(value!, i18n.language, 'UTC', { dateStyle: 'medium' }) : t('controls.chooseDate')}</span><span data-control-icon className="pointer-events-none absolute end-3 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center">{ready ? <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" /> : <Loader2 aria-hidden="true" className="size-4 animate-spin text-muted-foreground" />}</span></button></PopoverTrigger>
		<PopoverContent ref={calendar} data-date-picker onOpenAutoFocus={event => { event.preventDefault(); const root = calendar.current; const target = root?.querySelector<HTMLButtonElement>('[data-selected] button:not(:disabled)') ?? root?.querySelector<HTMLButtonElement>('[data-today] button:not(:disabled)') ?? root?.querySelector<HTMLButtonElement>('[data-day] button:not(:disabled)'); target?.focus(); }} aria-label={t('controls.chooseDate')} className="p-3">
			<DayPicker mode="single" autoFocus selected={selected} defaultMonth={selected ?? (last && last < new Date() ? last : first)} startMonth={startMonth} endMonth={endMonth} captionLayout="dropdown" components={{ Dropdown: CaptionSelect }} disabled={[...(first ? [{ before: first }] : []), ...(last ? [{ after: last }] : [])]} locale={locales[locale] ?? enUS} dir={locale === 'ar' ? 'rtl' : 'ltr'} onSelect={date => pick(date ? dayValue(date) : undefined)}
				labels={{ labelNext: () => t('controls.nextMonth'), labelPrevious: () => t('controls.previousMonth'), labelMonthDropdown: () => t('controls.month'), labelYearDropdown: () => t('controls.year'), labelGrid: date => formatDate(date, i18n.language, undefined, { month: 'long', year: 'numeric' }), labelDayButton: date => formatDate(date, i18n.language, undefined, { dateStyle: 'full' }) }}
				classNames={{ root: 'relative text-sm', months: 'flex flex-col', month: 'space-y-3', month_caption: 'flex min-h-11 items-center justify-center px-11 font-medium', dropdowns: 'flex items-center gap-2', caption_label: 'sr-only', nav: 'absolute inset-x-0 top-0 flex justify-between', button_previous: 'flex size-11 items-center justify-center rounded-md hover:bg-accent aria-disabled:opacity-50 aria-disabled:cursor-not-allowed', button_next: 'flex size-11 items-center justify-center rounded-md hover:bg-accent aria-disabled:opacity-50 aria-disabled:cursor-not-allowed', chevron: 'size-4 fill-current rtl:scale-x-[-1]', month_grid: 'w-full border-collapse', weekdays: '', weekday: 'size-9 text-xs font-normal text-muted-foreground', day: 'size-9 p-0 text-center', day_button: 'size-9 rounded-md hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring', selected: 'bg-primary text-primary-foreground rounded-md [&>button:hover]:bg-primary', today: 'font-semibold underline', outside: 'text-muted-foreground', disabled: '[&>button]:bg-muted [&>button]:text-muted-foreground [&>button]:cursor-not-allowed', hidden: 'invisible' }} />
			<div className="mt-3 grid gap-1.5 border-t pt-3">
				<label htmlFor={typedId} className="text-xs font-medium text-muted-foreground">{t('controls.typeDate')}</label>
				<div className="flex items-start gap-2">
					<Input id={typedId} dir="ltr" inputMode="numeric" autoComplete="off" placeholder="YYYY-MM-DD" value={typed} onChange={event => { setTyped(event.target.value); setTypedIssue(null); }} onKeyDown={onTypedKey} aria-invalid={typedIssue ? true : undefined} aria-describedby={typedIssue ? `${typedId}-error` : undefined} className="data min-w-0 flex-1" />
					<Button type="button" variant="outline" className="min-h-11" onClick={applyTyped}>{t('controls.useDate')}</Button>
				</div>
				{issueText && <p id={`${typedId}-error`} role="alert" className="text-xs text-destructive">{issueText}</p>}
			</div>
			<div className="mt-3 flex justify-end border-t pt-3"><Button type="button" variant="ghost" disabled={!value} onClick={() => pick(undefined)}>{t('controls.clearDate')}</Button></div>
		</PopoverContent>
	</Popover>;
}
