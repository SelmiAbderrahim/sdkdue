import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { reactI18nextMock } from "@/test/i18n-mock";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "./collapsible";
import { FormErrorSummary, LIVE_VALIDATION_DELAY_MS, useFormValidation } from "./form-validation";
import { FormField } from "./form-field";
import { Input } from "./input";
import { Label } from "./label";
import { DatePicker } from "./date-picker";
import { useState } from "react";
vi.mock("react-i18next", () => reactI18nextMock());
it("keeps a submit target stable during blur and then focuses the first invalid field", () => {
  function Form() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="submit-email">Email</label><input id="submit-email" type="email" required {...validation.field("submit-email")} />
      <button type="submit">Save</button>
    </form>;
  }
  render(<Form />);
  const email = screen.getByLabelText("Email"), save = screen.getByRole("button", { name: "Save" });
  fireEvent.change(email, { target: { value: "invalid" } });
  fireEvent.blur(email, { relatedTarget: save });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.click(save);
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(email).toHaveFocus();
});
it("shows a blur message only after the press that moved the focus ends, so the pressed control does not move", () => {
  vi.useFakeTimers();
  try {
    function Pressed() {
      const validation = useFormValidation();
      return <form ref={validation.formRef} noValidate>
        <label htmlFor="press-name">Name</label><input id="press-name" required {...validation.field("press-name")} />
        <button type="button">Choose a date</button>
      </form>;
    }
    render(<Pressed />);
    const name = screen.getByLabelText("Name"), date = screen.getByRole("button", { name: "Choose a date" });
    name.focus();
    fireEvent.pointerDown(date);
    fireEvent.blur(name, { relatedTarget: date });
    expect(name).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.pointerUp(date);
    expect(name).not.toHaveAttribute("aria-invalid", "true");
    act(() => { vi.runOnlyPendingTimers(); });
    expect(name).toHaveAttribute("aria-invalid", "true");
    // Leaving by keyboard (no press) still validates at once.
    name.focus();
    fireEvent.change(name, { target: { value: "x" } });
    fireEvent.change(name, { target: { value: "" } });
    act(() => { vi.runOnlyPendingTimers(); });
    fireEvent.blur(name, { relatedTarget: date });
    expect(name).toHaveAttribute("aria-invalid", "true");
  } finally { vi.useRealTimers(); }
});
it("validates on blur and on each subsequent change, including after a submit attempt", () => {
  function TimedForm() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="timed-email">Email</label><input id="timed-email" type="email" required {...validation.field("timed-email")} />
      <label htmlFor="timed-name">Name</label><input id="timed-name" required {...validation.field("timed-name")} />
      <button>Save</button>
    </form>;
  }
  render(<TimedForm />);
  const email = screen.getByLabelText("Email");
  fireEvent.change(email, { target: { value: "bad" } });
  expect(email).not.toHaveAttribute("aria-invalid", "true");
  fireEvent.blur(email);
  expect(email).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(email, { target: { value: "still-bad" } });
  expect(email).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(email, { target: { value: "qa@example.test" } });
  expect(email).not.toHaveAttribute("aria-invalid", "true");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const name = screen.getByLabelText("Name");
  expect(name).toHaveFocus();
  fireEvent.change(name, { target: { value: "QA" } });
  expect(name).not.toHaveAttribute("aria-invalid", "true");
});
function Example() {
  const validation = useFormValidation();
  return <form ref={validation.formRef}><label htmlFor="url">Webhook URL</label><input id="url" {...validation.field("url")} /><label htmlFor="headers">JSON headers</label><textarea id="headers" {...validation.field("headers")} /><FormErrorSummary issues={validation.issues} shown={validation.shown} /><button type="button" onClick={() => validation.server({data:{validationErrors:{fieldErrors:{"webhookHeaders.nested":["First header error","Second header error"],webhookUrl:["Invalid target"]},formErrors:["Review configuration"]}}}, {webhookHeaders:"headers",webhookUrl:"url"})}>Validate</button></form>;
}
it("keeps specific nested errors without a redundant generic summary, associates their messages and focuses each linked field", () => {
  render(<Example />);
  fireEvent.click(screen.getByRole("button",{name:"Validate"}));
  expect(screen.getByLabelText("Webhook URL")).toHaveFocus();
  expect(screen.getAllByRole("link")).toHaveLength(3);
  // The field names one inline message, never the summary's entries.
  expect(screen.getByLabelText("JSON headers").getAttribute("aria-describedby")).toBe("headers-validation-message");
  fireEvent.click(screen.getByRole("link",{name:"Webhook URL: Invalid target"}));
  expect(screen.getByLabelText("Webhook URL")).toHaveFocus();
  expect(screen.getByLabelText("Webhook URL")).toHaveAttribute("aria-invalid","true");
});

it("reveals every collapsed ancestor before focusing invalid fields and summary links", async () => {
  function CollapsedForm() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <Collapsible><CollapsibleTrigger>Advanced</CollapsibleTrigger><CollapsibleContent>
        <Collapsible><CollapsibleTrigger>Rule</CollapsibleTrigger><CollapsibleContent>
          <label htmlFor="advanced-url">Endpoint</label><input id="advanced-url" type="url" required {...validation.field("advanced-url")} />
        </CollapsibleContent></Collapsible>
      </CollapsibleContent></Collapsible>
      {/* A second problem, so the summary lists links (one problem is only its inline message). */}
      <label htmlFor="advanced-name">Name</label><input id="advanced-name" required {...validation.field("advanced-name")} />
      <button type="submit">Save</button>
    </form>;
  }
  render(<CollapsedForm />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByLabelText("Endpoint")).toHaveFocus());
  expect(screen.getByLabelText("Endpoint")).toBeVisible();
  expect(screen.getByRole("button", { name: "Advanced" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Rule" })).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
  fireEvent.click(screen.getByRole("link", { name: "Endpoint: formValidation.required" }));
  await waitFor(() => expect(screen.getByLabelText("Endpoint")).toBeVisible());
  expect(screen.getByLabelText("Endpoint")).toHaveFocus();
});

it("uses clean accessible labels and legends instead of required markers or internal keys", () => {
  function Form() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate([{ id: "internal-componentIds", message: "Choose a component" }]); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="internal-title">Title <span aria-hidden="true">*</span></label><input id="internal-title" required />
      <fieldset id="internal-componentIds" tabIndex={-1}><legend>Affected components</legend></fieldset><button>Save</button>
    </form>;
  }
  render(<Form />); fireEvent.click(screen.getByText("Save"));
  expect(screen.getByRole("alert")).not.toHaveTextContent("internal-"); expect(screen.getByRole("alert")).not.toHaveTextContent("*");
  expect(screen.getByRole("link", { name: "Affected components: Choose a component" })).toBeInTheDocument();
  expect(screen.getByLabelText(/Title/)).toHaveFocus();
});


it.each(["server", "operation"])("preserves a %s error while its summary link receives pointer focus, then clears it after editing", async kind => {
  function Form() {
    const validation = useFormValidation();
    // Two problems, so the summary lists links (one problem is only its inline message).
    const reject = () => kind === "server"
      ? validation.server({ data: { validationErrors: { fieldErrors: { text: ["Invalid JSON"], note: ["Too long"] } } } }, { text: "manifest", note: "note" })
      : validation.show([{ id: "manifest", message: "Invalid JSON" }, { id: "note", message: "Too long" }]);
    return <form ref={validation.formRef}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="manifest">Manifest</label><textarea id="manifest" {...validation.field("manifest")} />
      <label htmlFor="note">Note</label><textarea id="note" {...validation.field("note")} />
      <button type="button" onClick={reject}>Preview</button>
    </form>;
  }
  const user = userEvent.setup();
  render(<Form />);
  const field = screen.getByLabelText("Manifest");
  await user.type(field, "broken JSON");
  await user.click(screen.getByRole("button", { name: "Preview" }));
  await waitFor(() => expect(field).toHaveFocus());
  const link = screen.getByRole("link", { name: "Manifest: Invalid JSON" });
  await user.click(link);
  expect(link).toBeInTheDocument();
  expect(field).toHaveFocus();
  expect(field).toHaveAttribute("aria-invalid", "true");
  await user.clear(field);
  expect(field).not.toHaveAttribute("aria-invalid", "true");
  // The summary keeps its box until the next submit: the repaired entry is marked fixed in place, the other
  // problem keeps its link.
  expect(screen.getAllByRole("link").map((entry) => entry.textContent)).toEqual(["Note: Too long"]);
  expect(screen.getByRole("alert")).toHaveTextContent("Manifest: formValidation.fixed");
  expect(screen.getByRole("alert").querySelectorAll("li")).toHaveLength(2);
  expect(field).not.toHaveAttribute("aria-invalid", "true");
});
it("leaves an untouched field quiet when the guide's card or the window takes the focus, never a real leave (A1)", () => {
  function Opened() {
    const validation = useFormValidation();
    return <><form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="a1-url">URL</label><input id="a1-url" type="url" required autoFocus {...validation.field("a1-url")} />
      <label htmlFor="a1-name">Name</label><input id="a1-name" required {...validation.field("a1-name")} />
      <button type="submit">Create</button>
    </form><div data-guide-layer=""><button type="button">Next</button></div></>;
  }
  render(<Opened />);
  const url = screen.getByLabelText("URL");
  url.focus();
  // The guide's card takes the focus: the person has not left the field.
  fireEvent.blur(url, { relatedTarget: screen.getByRole("button", { name: "Next" }) });
  expect(url).not.toHaveAttribute("aria-invalid", "true");
  // The window loses the focus: the field stays the active element.
  url.focus();
  fireEvent.blur(url, { relatedTarget: null });
  expect(url).not.toHaveAttribute("aria-invalid", "true");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  // Leaving for another field still validates, and so does the submit (A3: inline error and summary).
  screen.getByLabelText("Name").focus();
  fireEvent.blur(url, { relatedTarget: screen.getByLabelText("Name") });
  expect(url).toHaveAttribute("aria-invalid", "true");
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByRole("alert")).toBeInTheDocument();
});
it("keeps a server field error when a live field's pending check fires after the submit", () => {
  // Type a URL and submit within the live pause (Enter right after typing): the server's refusal arrives, then the
  // pause ends. The pending live check must not re-judge the field by native validity and drop the server's message.
  vi.useFakeTimers();
  try {
    let api: ReturnType<typeof useFormValidation> | undefined;
    function LiveForm() {
      const validation = useFormValidation(undefined, { liveIds: ["live-url"] });
      api = validation;
      return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
        <FormErrorSummary issues={validation.issues} shown={validation.shown} />
        <label htmlFor="live-url">URL</label><input id="live-url" {...validation.field("live-url")} />
        <button type="submit">Create</button>
      </form>;
    }
    render(<LiveForm />);
    const url = screen.getByLabelText("URL");
    fireEvent.input(url, { target: { value: "http://10.0.0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    act(() => { api!.server({ data: { validationErrors: { fieldErrors: { url: ["Blocked target"] }, formErrors: [] } } }, { url: "live-url" }); });
    expect(url).toHaveAttribute("aria-invalid", "true");
    act(() => { vi.advanceTimersByTime(LIVE_VALIDATION_DELAY_MS * 2); });
    expect(url).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("URL: Blocked target");
    // An actual edit still clears it.
    fireEvent.input(url, { target: { value: "https://example.com" } });
    act(() => { vi.runOnlyPendingTimers(); });
    expect(url).not.toHaveAttribute("aria-invalid", "true");
  } finally { vi.useRealTimers(); }
});

it("lists two or more problems, and states a single one only inline, announced once", async () => {
  function Form({ both }: { both: boolean }) {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="one-name">Name</label><input id="one-name" required {...validation.field("one-name")} />
      {both && <><label htmlFor="one-url">URL</label><input id="one-url" type="url" required {...validation.field("one-url")} /></>}
      <button type="submit">Save</button>
    </form>;
  }
  const { unmount } = render(<Form both={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
  // A plain field with no message of its own: one short visible line it is described by, no heading, no list.
  const single = screen.getByRole("alert");
  expect(single).toHaveClass("text-destructive");
  expect(single).toHaveTextContent("Name: formValidation.required");
  expect(screen.getByLabelText("Name").getAttribute("aria-describedby")).toContain(single.id);
  expect(screen.queryByText("formValidation.summary")).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  unmount();
  render(<Form both />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("formValidation.summary")).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(2);
});

it("only announces a single problem when its field already shows its own message", async () => {
  function Form() {
    const validation = useFormValidation();
    const invalid = validation.issues.some(issue => issue.id === "own-name");
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate([{ id: "own-name", message: "Taken" }]); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <label htmlFor="own-name">Name</label><input id="own-name" {...validation.field("own-name", invalid ? "own-name-error" : undefined)} />
      {invalid && <p id="own-name-error" className="text-sm text-destructive">Taken</p>}
      <button type="submit">Save</button>
    </form>;
  }
  render(<Form />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveClass("sr-only"));
  expect(screen.getByRole("alert")).toHaveTextContent("Name: Taken");
});

it("names an optional field without its mark in a message", async () => {
  const { Label } = await import("./label");
  function Form() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate([{ id: "opt-note", message: "Too long" }]); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <Label htmlFor="opt-note" optional>Note</Label><input id="opt-note" {...validation.field("opt-note")} />
      <button type="submit">Save</button>
    </form>;
  }
  render(<Form />);
  expect(screen.getByLabelText("Note formValidation.optional")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/^Note: Too long$/);
});

describe("the summary between two submits and one inline message per field", () => {
  function Form() {
    const validation = useFormValidation();
    return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
      <FormErrorSummary issues={validation.issues} shown={validation.shown} />
      <FormField><Label htmlFor="p-name">Name</Label><Input id="p-name" required {...validation.field("p-name", "p-name-help")} /><p id="p-name-help" className="text-sm text-muted-foreground">Help</p></FormField>
      <FormField><Label htmlFor="p-url">URL</Label><Input id="p-url" type="url" {...validation.field("p-url")} /></FormField>
      <FormField><Label htmlFor="p-note">Note</Label><Input id="p-note" required {...validation.field("p-note")} /></FormField>
      <button type="submit">Save</button>
    </form>;
  }

  it("keeps the summary's entries in place while the person types, and refreshes them on the next submit", async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    const summary = await screen.findByRole("alert");
    expect(summary.querySelectorAll("li")).toHaveLength(2);
    // Each invalid field has one inline message in its own field, named once with its help.
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-describedby", "p-name-help p-name-validation-message");
    expect(document.getElementById("p-name-validation-message")).toHaveTextContent("formValidation.required");
    expect(document.getElementById("p-name-validation-message")!.closest("[data-form-messages]")).not.toBeNull();

    await user.type(screen.getByLabelText("Name"), "Acme");
    await waitFor(() => expect(document.getElementById("p-name-validation-message")).toBeNull());
    expect(summary.querySelectorAll("li")).toHaveLength(2);
    expect(summary.querySelector("li[data-fixed]")).toHaveTextContent("Name: formValidation.fixed");

    // A problem that appears between two submits is stated under its field only: the summary does not grow.
    await user.type(screen.getByLabelText("URL"), "not a url");
    await user.tab();
    await waitFor(() => expect(document.getElementById("p-url-validation-message")).not.toBeNull());
    expect(summary.querySelectorAll("li")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("alert").querySelectorAll("li[data-fixed]")).toHaveLength(0));
    expect([...screen.getByRole("alert").querySelectorAll("li")].map((entry) => entry.textContent)).toEqual(["URL: formValidation.url", "Note: formValidation.required"]);
  });

  it("keeps a single repaired problem's announcement without drawing a line in the form", async () => {
    function One() {
      const validation = useFormValidation();
      return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
        <FormErrorSummary issues={validation.issues} shown={validation.shown} />
        <FormField><Label htmlFor="o-name">Name</Label><Input id="o-name" required {...validation.field("o-name")} /></FormField>
        <button type="submit">Save</button>
      </form>;
    }
    const user = userEvent.setup();
    render(<One />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveClass("sr-only"));
    expect(document.getElementById("o-name-validation-message")).toHaveTextContent("formValidation.required");
    await user.type(screen.getByLabelText("Name"), "A");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Name: formValidation.fixed"));
    expect(screen.getByRole("alert")).toHaveClass("sr-only");
  });
});

describe("no premature problems", () => {
  it("never judges a field revealed after a submit until it is left or the form is submitted again", async () => {
    function Form() {
      const [on, setOn] = useState(false);
      const [reason, setReason] = useState("");
      const validation = useFormValidation(() => (on && !reason.trim() ? [{ id: "r-reason", message: "Give a reason" }] : []));
      return <form ref={validation.formRef} noValidate onSubmit={event => { event.preventDefault(); validation.validate(); }}>
        <FormErrorSummary issues={validation.issues} shown={validation.shown} />
        <FormField><Label htmlFor="r-name">Name</Label><Input id="r-name" required {...validation.field("r-name")} /></FormField>
        <button type="button" onClick={() => setOn(true)}>Claim</button>
        {on && <FormField><Label htmlFor="r-reason">Reason</Label><textarea id="r-reason" value={reason} onChange={event => setReason(event.target.value)} {...validation.field("r-reason")} /></FormField>}
        <button type="submit">Save</button>
      </form>;
    }
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true"));
    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(screen.getByLabelText("Reason")).not.toHaveAttribute("aria-invalid");
    expect(document.getElementById("r-reason-validation-message")).toBeNull();
    await user.click(screen.getByLabelText("Reason"));
    await user.click(screen.getByLabelText("Name"));
    await waitFor(() => expect(screen.getByLabelText("Reason")).toHaveAttribute("aria-invalid", "true"));
  });

  it("does not judge a date field while its calendar has the focus, only when it is left", async () => {
    function Form() {
      const [until, setUntil] = useState<string | undefined>();
      const validation = useFormValidation(() => (until ? [] : [{ id: "d-until", message: "Pick a day" }]));
      return <form ref={validation.formRef} noValidate>
        <FormField><Label htmlFor="d-until">Until</Label><DatePicker id="d-until" value={until} onValueChange={setUntil} {...validation.field("d-until")} /></FormField>
        <button type="button">Next</button>
      </form>;
    }
    const user = userEvent.setup();
    render(<Form />);
    const trigger = screen.getByLabelText("Until");
    await user.click(trigger);
    await waitFor(() => expect(document.querySelector("[data-date-picker]")).not.toBeNull());
    await waitFor(() => expect(document.activeElement?.closest("[data-date-picker]")).not.toBeNull());
    expect(trigger).not.toHaveAttribute("aria-invalid");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(trigger).not.toHaveAttribute("aria-invalid");
    await user.tab();
    await waitFor(() => expect(trigger).toHaveAttribute("aria-invalid", "true"));
  });
});
