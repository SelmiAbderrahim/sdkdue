import { formattingLocale } from "@/lib/formatting-locale";
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatePicker, typedDateIssue } from './date-picker';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './dialog';
const language=vi.hoisted(()=>({value:'en'}));
afterEach(()=>{language.value='en';});
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string,options?:Record<string,string>)=>options?.types?`${key} ${options.types}`:key,i18n:{language:language.value}})}));
describe('DatePicker',()=>{
  // The picker never grows past the room on its side and scrolls itself, also inside a dialog.
  it('limits its height to the room Radix measured, scrolls itself and keeps wheel and touch from the dialog scroll lock', async () => {
    const outside=vi.fn();
    document.addEventListener('wheel',outside);document.addEventListener('touchmove',outside);
    try{
      render(<Dialog open><DialogContent><DialogTitle>Extension</DialogTitle><DialogDescription>Until</DialogDescription><DatePicker aria-label="Until" onValueChange={()=>{}} /></DialogContent></Dialog>);
      await userEvent.click(screen.getByRole('button',{name:'Until'}));
      const content=document.querySelector<HTMLElement>('[data-date-picker]')!;
      expect(content.style.maxHeight).toBe('var(--radix-popover-content-available-height)');
      expect(content).toHaveClass('overflow-y-auto','overscroll-contain');
      content.querySelector('[data-day] button')!.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:120}));
      content.dispatchEvent(new Event('touchmove',{bubbles:true}));
      expect(outside).not.toHaveBeenCalled();
      // The month and year lists stand on the arrows' row (no caption row of its own).
      const caption=screen.getByRole('combobox',{name:'controls.month'}).closest('.px-11');
      expect(caption).not.toBeNull();expect(caption).not.toHaveClass('pt-12');
    }finally{document.removeEventListener('wheel',outside);document.removeEventListener('touchmove',outside);}
  });
  it('focuses today when an empty picker opens inside a dialog', async () => {
    render(<Dialog open><DialogContent><DialogTitle>New key</DialogTitle><DialogDescription>Choose expiry</DialogDescription><DatePicker aria-label="Expiry" onValueChange={()=>{}} /></DialogContent></Dialog>);
    await userEvent.click(screen.getByRole('button',{name:'Expiry'}));
    expect(screen.getByRole('grid').querySelector('[data-today] button')).toHaveFocus();
  });
  it('uses localized day-only dates, bounds, keyboard navigation, clearing and focus return',async()=>{
    function Demo(){const [value,setValue]=useState<string|undefined>('2026-10-14');return <><label htmlFor="expiry">Expiry</label><DatePicker id="expiry" value={value} onValueChange={setValue} min="2026-10-10" max="2026-10-20"/></>;}
    render(<Demo/>);const trigger=screen.getByRole('button',{name:'Expiry'});expect(trigger).toHaveClass('ps-3.5','pe-10');await userEvent.click(trigger);
    expect(screen.getByRole('grid')).toBeVisible();const selected=screen.getByRole('gridcell',{selected:true}).querySelector('button')!;expect(selected).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}{Enter}');await waitFor(()=>expect(trigger).toHaveTextContent('Oct 15, 2026'));
    await userEvent.click(trigger);await userEvent.click(screen.getByRole('button',{name:'controls.clearDate'}));await waitFor(()=>expect(trigger).toHaveFocus());expect(trigger).toHaveTextContent('controls.chooseDate');
  });
  it.each([
    ['en', '{Home}', '2026-10-11'],
    ['en', '{End}', '2026-10-17'],
    ['ar', '{Home}', '2026-10-10'],
    ['ar', '{End}', '2026-10-16'],
    ['en', '{ArrowRight}', '2026-10-15'],
    ['en', '{ArrowLeft}', '2026-10-13'],
    ['ar', '{ArrowRight}', '2026-10-13'],
    ['ar', '{ArrowLeft}', '2026-10-15'],
  ])('uses localized week boundaries and arrow direction for %s %s', async (locale, key, expected) => {
    language.value = locale;
    const change = vi.fn();
    render(<DatePicker aria-label="Date" value="2026-10-14" onValueChange={change} min="2026-10-10" max="2026-10-20" />);
    const trigger = screen.getByRole('button', { name: 'Date' });
    await userEvent.click(trigger);
    await userEvent.keyboard(key);
    const expectedName = new Intl.DateTimeFormat(formattingLocale(locale), { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(expected));
    expect(screen.getByRole('button', { name: expectedName })).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(change).toHaveBeenLastCalledWith(expected);
    await waitFor(() => expect(trigger).toHaveFocus());
  });
  it.each(['en','ar','fr','de','es'])('localizes and constrains dates in %s',async(locale)=>{
    language.value=locale;
    render(<DatePicker aria-label="Date" value="2026-10-14" onValueChange={()=>{}} min="2026-10-14" max="2026-10-14"/>);
    const trigger=screen.getByRole('button',{name:'Date'});
    expect(trigger).toHaveTextContent(new Intl.DateTimeFormat(formattingLocale(locale),{dateStyle:'medium',timeZone:'UTC'}).format(new Date('2026-10-14')));
    await userEvent.click(trigger);expect(screen.getByRole('dialog')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
    const days=screen.getByRole('grid').querySelectorAll('button');expect([...days].filter(button=>!button.disabled)).toHaveLength(1);
    expect(screen.getByRole('button',{name:'controls.previousMonth'})).toHaveAttribute('aria-disabled','true');expect(screen.getByRole('button',{name:'controls.nextMonth'})).toHaveAttribute('aria-disabled','true');
    const month=screen.getByRole('grid').getAttribute('aria-label');await userEvent.click(screen.getByRole('button',{name:'controls.nextMonth'}));expect(screen.getByRole('grid')).toHaveAttribute('aria-label',month);
    await userEvent.keyboard('{Escape}');await waitFor(()=>expect(trigger).toHaveFocus());
  });
  it('links invalid state without using a native date input',()=>{render(<DatePicker aria-label="Expiry" aria-invalid value="2026-10-14" onValueChange={()=>{}}/>);expect(screen.getByRole('button')).toHaveAttribute('aria-invalid','true');expect(document.querySelector('input[type=date]')).toBeNull();});
  it('offers month and year selects drawn with the shared Select, never a native select', async () => {
    render(<DatePicker aria-label="Date" value="2026-10-14" onValueChange={()=>{}} min="2024-01-01" max="2026-12-31" />);
    await userEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(screen.getByRole('combobox', { name: 'controls.month' })).toBeVisible();
    const year = screen.getByRole('combobox', { name: 'controls.year' });
    expect(year).toHaveTextContent('2026');
    expect(document.querySelector('select')).toBeNull();
  });
  it('accepts a typed YYYY-MM-DD date through the same bounds', async () => {
    const change = vi.fn();
    render(<DatePicker aria-label="Date" onValueChange={change} min="2026-10-10" max="2026-10-20" />);
    await userEvent.click(screen.getByRole('button', { name: 'Date' }));
    const field = screen.getByLabelText('controls.typeDate');
    await userEvent.type(field, '2026-10-25{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('controls.typedDateAfter');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(change).not.toHaveBeenCalled();
    await userEvent.clear(field);
    await userEvent.type(field, '2026-10-12');
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'controls.useDate' }));
    expect(change).toHaveBeenLastCalledWith('2026-10-12');
  });
  it('disables the days on both sides of min and max, and refuses a typed day before min', async () => {
    const change = vi.fn();
    render(<DatePicker aria-label="Date" value="2026-10-14" onValueChange={change} min="2026-10-10" max="2026-10-20" />);
    await userEvent.click(screen.getByRole('button', { name: 'Date' }));
    const dayButton = (date: number) => screen.getAllByRole('gridcell').map((cell) => cell.querySelector('button')).find((button) => button?.textContent === String(date) && !button.closest('[data-outside]'))!;
    expect(dayButton(9)).toBeDisabled();
    expect(dayButton(10)).toBeEnabled();
    expect(dayButton(20)).toBeEnabled();
    expect(dayButton(21)).toBeDisabled();
    const field = screen.getByLabelText('controls.typeDate');
    await userEvent.clear(field);
    await userEvent.type(field, '2026-10-09{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('controls.typedDateBefore');
    expect(change).not.toHaveBeenCalled();
  });
  it('lays the calendar out right to left in Arabic, with its month and year selects named', async () => {
    language.value = 'ar';
    render(<DatePicker aria-label="Date" value="2026-10-14" onValueChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Date' }));
    expect(document.querySelector('[data-date-picker] [dir="rtl"]')).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'controls.month' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'controls.year' })).toHaveTextContent('2026');
  });
  it('names why a typed date is refused', () => {
    expect(typedDateIssue('2026-02-30')).toBe('format');
    expect(typedDateIssue('14/10/2026')).toBe('format');
    expect(typedDateIssue(' 2026-10-14 ', '2026-10-15')).toBe('before');
    expect(typedDateIssue('2026-10-14', undefined, '2026-10-13')).toBe('after');
    expect(typedDateIssue('2026-10-14', '2026-10-14', '2026-10-14')).toBeNull();
  });
});
