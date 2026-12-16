import { formattingLocale } from "@/lib/formatting-locale";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { afterPress } from "./press-state";


/** Reveal mounted disclosure content before browser focus and scrolling. */
export function revealAndFocusField(field: HTMLElement | null) {
  if (!field) return;
  let ancestor = field.parentElement;
  let expanded = false;
  while (ancestor) {
    if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    if (ancestor.matches('[role="region"][data-state="closed"][hidden]')) {
      const triggerId = ancestor.getAttribute("aria-labelledby");
      const trigger = triggerId ? document.getElementById(triggerId) : null;
      if (trigger instanceof HTMLButtonElement && !trigger.disabled && trigger.getAttribute("aria-controls") === ancestor.id) {
        trigger.click();
        expanded = true;
      }
    }
    ancestor = ancestor.parentElement;
  }
  const focus = () => {
    if (!field.isConnected) return;
    field.focus();
    try { field.scrollIntoView({ block: "nearest" }); } catch { /* jsdom and older WebViews */ }
  };
  // Collapsible state updates commit after the current submit/click handler.
  if (expanded) requestAnimationFrame(focus);
  else focus();
}

/** Accessible field names omit required markers and never expose schema keys. */
export function readableFieldLabel(field: HTMLElement | null, root: ParentNode = document): string {
  if (!field) return "";
  const direct = field.getAttribute("aria-label");
  if (direct) return direct.replace(/\*/g, "").trim();
  const labelled = (field.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)).filter(Boolean);
  const label = Array.from(root.querySelectorAll("label")).find(value => value.htmlFor === field.id) ?? field.querySelector(":scope > legend");
  return (labelled.length ? labelled : label ? [label] : []).map(value => {
    const copy = value!.cloneNode(true) as HTMLElement;
    // Markers are not part of the field's name in a message: hidden parts and the "(optional)" mark.
    copy.querySelectorAll('[aria-hidden="true"],[data-optional]').forEach(child => child.remove());
    return copy.textContent ?? "";
  }).join(" ").replace(/\*/g, "").replace(/\s+/g, " ").trim();
}
export type FormIssue = { id: string; message: string; label?: string; custom?: boolean };
/** Validate every rendered field in one pass and keep a link to every error. */
/** Pause after typing before a live field shows its first error; corrections then clear on the next task. */
export const LIVE_VALIDATION_DELAY_MS = 600;
const LIVE_VALIDATE_EVENT = "sdkdue:live-validate";
export function useFormValidation(customIssues?: () => FormIssue[], options?: { nonEmptyBlurOnly?: boolean; liveIds?: readonly string[] }) {
  const custom = useRef(customIssues);
  custom.current = customIssues;
  const { t, i18n } = useTranslation("common");
  const formRef = useRef<HTMLFormElement>(null);
  const [issues, setIssues] = useState<FormIssue[]>([]);
  // What the last submit showed: the summary keeps these entries, in place, until the next submit or a reset.
  const [shown, setShown] = useState<FormIssue[]>([]);
  const touched = useRef(new Set<string>());
  const submitted = useRef(false);
  // The fields the last submit judged: a field revealed after it (a section switched on) waits for its own blur
  // or the next submit, so it never shows a problem on reveal.
  const judged = useRef(new Set<string>());
  const shouldJudge = (id: string) => touched.current.has(id) || (submitted.current && judged.current.has(id));
  const pendingFocus = useRef<string>();
  const liveTimers = useRef(new Map<string, number>());
  const fieldIssue = (field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): FormIssue | undefined => {
    if (!field.id || field.disabled || field.getAttribute("aria-hidden") === "true") return;
    const validity = field.validity;
    let message = "";
    if (field.required && !field.value.trim()) message = t("formValidation.required");
    else if (validity.typeMismatch) message = t(field instanceof HTMLInputElement && field.type === "email" ? "formValidation.email" : "formValidation.url");
    else if (field instanceof HTMLInputElement && (validity.rangeOverflow || validity.rangeUnderflow)) message = t("nav.fieldRange", { min: new Intl.NumberFormat(formattingLocale(i18n.language)).format(Number(field.min)), max: new Intl.NumberFormat(formattingLocale(i18n.language)).format(Number(field.max)) });
    else if (validity.customError) message = field.validationMessage;
    else if (!validity.valid) message = t("nav.invalidField");
    if (message) return { id: field.id, message, label: readableFieldLabel(field, formRef.current ?? document) };
  };
  const findField = (id: string) => Array.from(formRef.current?.querySelectorAll<HTMLElement>("[id]") ?? []).find(field => field.id === id) ?? document.getElementById(id);
  const customIssueWithLabel = (issue: FormIssue): FormIssue => ({
    ...issue, custom: true,
    label: (issue.label ?? readableFieldLabel(findField(issue.id), formRef.current ?? document)).replace(/\*/g, "").trim(),
  });
  // Listen on the form so callers keep their existing controlled onChange handlers.
  // Reattach after renders because dialog forms may mount after their owning hook.
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.dataset.sharedValidation = "true";
    const update = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLElement) || !field.id) return;
      if (options?.nonEmptyBlurOnly && !submitted.current) {
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || !field.value.trim()) return;
        if (event.type !== "blur") return;
      }
      if (event.type === "blur") {
        // A blur the person did not make leaves the field untouched: the live guide's card taking the
        // focus, or the window losing it (the field stays the document's active element). Leaving the field for any
        // other control, and submitting, validate as before.
        const to = event instanceof FocusEvent ? event.relatedTarget : null;
        if (to instanceof Element && to.closest("[data-guide-layer]")) return;
        if (to === null && document.activeElement === field) return;
        // Focus moving into the field's own pop-over (a date picker's calendar, a select's list) is not a blur.
        const controls = field.getAttribute("aria-controls");
        if (to instanceof Node && controls && document.getElementById(controls)?.contains(to)) return;
        touched.current.add(field.id);
      }
      // Live fields validate while typing: the first error waits for a short
      // pause (never mid-word); once shown, every edit re-validates.
      if (event.type === "input" && !submitted.current && !touched.current.has(field.id) && options?.liveIds?.includes(field.id)) {
        window.clearTimeout(liveTimers.current.get(field.id));
        liveTimers.current.set(field.id, window.setTimeout(() => {
          liveTimers.current.delete(field.id);
          // A submit inside the pause supersedes it: the submit judged the field, and a server error mapped to it
          // must not be dropped by a native-validity check of the same value (QA, egress-check race).
          if (submitted.current) return;
          if (!field.isConnected || !(field instanceof HTMLInputElement) || !field.value.trim()) return;
          touched.current.add(field.id);
          field.dispatchEvent(new Event(LIVE_VALIDATE_EVENT, { bubbles: true }));
        }, LIVE_VALIDATION_DELAY_MS));
        return;
      }
      // Inserting an error summary between pointerdown and pointerup can move
      // the submit button and swallow the click. Submit validates the entire
      // form, so let that handler render errors and choose focus instead.
      const next = event instanceof FocusEvent ? event.relatedTarget : null;
      if (event.type === "blur" && next instanceof HTMLButtonElement && next.form === form && next.type === "submit") return;
      if (!shouldJudge(field.id)) return;
      // Native form listeners precede React delegated onChange. For trusted
      // input events a microtask checkpoint can occur between those listeners;
      // wait a task before updating validation state so controlled values commit.
      const process = () => {
        if (!field.isConnected) return;
        const customIssue = custom.current?.().find(value => value.id === field.id);
        const issue = (customIssue ? customIssueWithLabel(customIssue) : undefined)
          ?? (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement ? fieldIssue(field) : undefined);
        setIssues(previous => {
          const index = previous.findIndex(value => value.id === field.id);
          // Native validity cannot re-check an API/operation error (for example
          // invalid imported JSON). Blurring to its summary link must not remove
          // that link before click. An actual edit or explicit validation clears it.
          if (!issue) return index < 0 || event.type === "blur" ? previous : previous.filter(value => value.id !== field.id);
          if (index < 0) return [...previous, issue];
          if (previous[index]?.message === issue.message) return previous;
          return previous.map((value, position) => position === index ? issue : value);
        });
      };
      // A blur made by pressing another control shows its message once the press ends (`press-state.ts`).
      if (event.type === "blur") afterPress(process); else if (!event.isTrusted) process(); else window.setTimeout(process, 0);
    };
    if (custom.current) {
      const next = custom.current().filter(issue => shouldJudge(issue.id)).map(customIssueWithLabel);
      const customIds = new Set([...next.map(issue => issue.id), ...issues.filter(issue => issue.custom).map(issue => issue.id)]);
      const updated = [...issues.filter(issue => !customIds.has(issue.id)), ...next];
      // A layout-effect setter on every commit can feed a portalled focus
      // scope's callback-ref updates. Do not schedule unchanged custom errors;
      // preserve their labels so submit and live validation produce one state.
      if (JSON.stringify(issues) !== JSON.stringify(updated)) setIssues(updated);
    }
    form.addEventListener("blur", update, true);
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    form.addEventListener(LIVE_VALIDATE_EVENT, update);
    return () => {
      form.removeEventListener(LIVE_VALIDATE_EVENT, update);
      form.removeEventListener("blur", update, true);
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
    };
  });
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = undefined;
    const field = findField(id);
    if (!(field instanceof HTMLElement)) return;
    const frame = requestAnimationFrame(() => revealAndFocusField(field));
    return () => cancelAnimationFrame(frame);
  }, [issues]);
  const show = (next: FormIssue[]) => {
    submitted.current = true;
    for (const timer of liveTimers.current.values()) window.clearTimeout(timer);
    liveTimers.current.clear();
    const all = next.filter((issue, index) => next.findIndex(other => other.id === issue.id && other.message === issue.message) === index).map(issue => ({ ...issue, label: (issue.label ?? readableFieldLabel(findField(issue.id), formRef.current ?? document)).replace(/\*/g, "").trim() })).sort((a, b) => {
      const first = document.getElementById(a.id), second = document.getElementById(b.id);
      if (!first || !second || first === second) return 0;
      return first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    pendingFocus.current = all[0]?.id;
    // Move focus in the same submit turn so callers and assistive technology
    // receive immediate feedback; the effect below repeats after the error
    // summary commits and any controlled disclosure opens.
    if (all[0]) {
      revealAndFocusField(findField(all[0].id));

    }
    for (const issue of all) judged.current.add(issue.id);
    setIssues(all);
    setShown(all);
    return all.length === 0;
  };
  const validate = (extra: FormIssue[] = []) => {
    // A portal can mount its form after the owning hook layout effect. Mark it
    // before emitting invalid events on an untouched first submit.
    if (formRef.current) formRef.current.dataset.sharedValidation = "true";
    extra = [...(custom.current?.() ?? []).map(customIssueWithLabel), ...extra];
    const next: FormIssue[] = [];
    judged.current = new Set([...Array.from(formRef.current?.querySelectorAll<HTMLElement>("[id]") ?? []).map(element => element.id), ...extra.map(issue => issue.id)]);
    for (const field of formRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input,textarea,select") ?? []) {
      const issue = fieldIssue(field);
      // Notify field primitives on first submit, including untouched controls.
      if (issue) field.dispatchEvent(new Event("invalid", { cancelable: true }));
      if (issue && !extra.some(extraIssue => extraIssue.id === field.id)) next.push(issue);
    }
    return show([...next, ...extra]);
  };
  // A field is described by its help and its own inline message, once; never by a summary entry.
  const field = (id: string, description?: string) => ({
    "aria-invalid": issues.some(issue => issue.id === id) || undefined,
    "aria-describedby": [description, issues.some(issue => issue.id === id) ? inlineIssueId(id) : undefined].filter(Boolean).join(" ") || undefined,
  });
  const server = (error: unknown, mapping: Record<string, string>) => {
    const value = error as { data?: { validationErrors?: { fieldErrors?: Record<string, unknown>; formErrors?: unknown[] } } };
    const next: FormIssue[] = [];
    for (const [path, messages] of Object.entries(value?.data?.validationErrors?.fieldErrors ?? {})) {
      const id = mapping[path] ?? mapping[path.split(".")[0]!] ?? formRef.current?.querySelector<HTMLElement>("input:not([disabled]),textarea:not([disabled])")?.id;
      if (!id) continue;
      for (const message of Array.isArray(messages) ? messages : []) if (typeof message === "string" && message.length <= 500 && !/^\s*[[{]/.test(message)) next.push({ id, message });
    }
    const firstId = formRef.current?.querySelector<HTMLElement>("input:not([disabled]),textarea:not([disabled]),[role=combobox]")?.id;
    if (firstId && !next.length) for (const message of value?.data?.validationErrors?.formErrors ?? []) if (typeof message === "string" && message.length <= 500 && !/^\s*[[{]/.test(message)) next.push({ id: firstId, message });
    if (next.length) show(next);
    return next.length > 0;
  };
  useEffect(() => () => { for (const timer of liveTimers.current.values()) window.clearTimeout(timer); }, []);
  const clear = (id?: string) => {
    if (!id) { touched.current.clear(); judged.current.clear(); submitted.current = false; setShown([]); }
    setIssues(previous => id ? previous.filter(issue => issue.id !== id) : []);
  };
  return { formRef, issues, shown, validate, field, server, show, clear };
}
/** Whether a field already shows its own visible error (an Input's message, a form's own line), apart from `except`. */
export function hasOwnFieldMessage(field: Element | null, except?: string): boolean {
  const ids = field?.getAttribute("aria-describedby")?.split(/\s+/).filter(id => id && id !== except) ?? [];
  return ids.some(id => {
    const element = document.getElementById(id);
    return !!element && !!element.textContent?.trim() && element.classList.contains("text-destructive") && !element.classList.contains("sr-only");
  });
}

/** The id of a field's inline message: the one element its `aria-describedby` names for a problem. */
export const inlineIssueId = (id: string) => `${id}-validation-message`;

/** The message stack of the `FormField` that holds a field, if any: the first ancestor with one as its own child. */
function messageHostOf(field: HTMLElement | null): HTMLElement | null {
  for (let node = field?.parentElement ?? null; node && node.tagName !== "FORM" && node !== document.body; node = node.parentElement) {
    const host = Array.from(node.children).find(child => child.hasAttribute("data-form-messages"));
    if (host instanceof HTMLElement) return host;
  }
  return null;
}

/**
 * One inline message under each invalid field, in its `FormField`'s message stack, unless the field already
 * shows its own message there (an `Input` with `validateOnBlur`, a form's own line).
 */
function InlineIssues({ issues }: { issues: FormIssue[] }) {
  const [placed, setPlaced] = useState<Array<{ id: string; messages: string[]; host: HTMLElement }>>([]);
  useLayoutEffect(() => {
    const next: Array<{ id: string; messages: string[]; host: HTMLElement }> = [];
    for (const issue of issues) {
      const known = next.find(entry => entry.id === issue.id);
      if (known) { if (!known.messages.includes(issue.message)) known.messages.push(issue.message); continue; }
      const field = document.getElementById(issue.id);
      const host = messageHostOf(field);
      if (host && !hasOwnFieldMessage(field, inlineIssueId(issue.id))) next.push({ id: issue.id, messages: [issue.message], host });
    }
    setPlaced(previous => JSON.stringify(previous.map(({ id, messages }) => [id, messages])) === JSON.stringify(next.map(({ id, messages }) => [id, messages])) && previous.every((entry, index) => entry.host === next[index]!.host) ? previous : next);
  }, [issues]);
  // All of one field's messages in one element, so the field names it once.
  return <>{placed.map(({ id, messages, host }) => createPortal(<p key={id} id={inlineIssueId(id)} className="grid text-sm text-destructive" data-inline-issue={id}>{messages.map(message => <span key={message}>{message}</span>)}</p>, host))}</>;
}

/**
 * The list of a form's problems, drawn only for two or more. A single problem is stated once,
 * inline: when its field shows its own message, only a hidden announcement here; otherwise one short line (no heading,
 * no list) that the field is described by. Focus moves to the field either way.
 *
 * Once a submit has shown it, it keeps its box until the next submit or a reset: an entry whose field was
 * repaired is marked fixed in place, never removed, and a problem that appears between two submits is stated only
 * under its field, so nothing in the form moves while the person types.
 */
export function FormErrorSummary({ issues, shown }: { issues: FormIssue[]; shown?: FormIssue[] }) {
  const { t } = useTranslation("common");
  const listed = shown ?? issues;
  const entries = listed.map(entry => {
    const current = issues.find(issue => issue.id === entry.id);
    return { ...entry, message: current?.message ?? entry.message, fixed: !current };
  });
  const single = entries.length === 1 ? entries[0]! : null;
  const singleId = single ? `${single.id}-validation-0` : "";
  const [ownMessage, setOwnMessage] = useState(false);
  const singleFixed = single?.fixed ?? false;
  useLayoutEffect(() => {
    // A repaired single problem keeps the look it had, so its line neither appears nor goes while typing.
    if (!single || singleFixed) return;
    const check = () => setOwnMessage(hasOwnFieldMessage(document.getElementById(single.id), inlineIssueId(single.id)) || !!messageHostOf(document.getElementById(single.id)));
    check();
    const frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [single?.id, singleFixed, singleId]);
  const inline = <InlineIssues issues={issues} />;
  if (!entries.length) return inline;
  if (single) {
    const label = single.label ? `${single.label}: ` : "";
    const text = single.fixed ? `${label}${t("formValidation.fixed")}` : `${label}${single.message}`;
    return <>{inline}<p id={ownMessage ? singleId : inlineIssueId(single.id)} role="alert" className={ownMessage ? "sr-only" : single.fixed ? "text-sm text-muted-foreground" : "text-sm text-destructive"} data-single-issue={ownMessage ? "announced" : "shown"} data-fixed={single.fixed || undefined}>{text}</p></>;
  }
  return <>{inline}<div role="alert" className="rounded-md border border-destructive/50 p-3 text-sm text-destructive" data-error-summary>
    <p className="font-medium">{t("formValidation.summary")}</p>
    <ul className="mt-2 grid gap-1">{entries.map((issue, index) => <li key={`${issue.id}-${index}`} data-fixed={issue.fixed || undefined}>{issue.fixed
      ? <span className="inline-flex items-center gap-1.5 py-1 text-muted-foreground"><Check aria-hidden="true" className="size-4 shrink-0" />{issue.label ? `${issue.label}: ` : ""}{t("formValidation.fixed")}</span>
      : <a id={`${issue.id}-summary-${index}`} href={`#${issue.id}`} className="inline-block py-1 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" onClick={event => { event.preventDefault(); const target = document.getElementById(issue.id); revealAndFocusField(target); queueMicrotask(() => revealAndFocusField(target)); window.setTimeout(() => revealAndFocusField(target), 0); }}>{issue.label ? `${issue.label}: ` : ""}{issue.message}</a>}</li>)}</ul>
  </div></>;
}
