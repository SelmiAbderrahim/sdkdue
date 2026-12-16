import { useTranslation } from "react-i18next";
import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { mountToastPolicy, pauseToasts } from "@/lib/toast";
import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

/**
 * Toast container. Mount once near the app root. Theme follows the document
 * `.dark` class via CSS variables.
 */
function Toaster(props: ToasterProps) {
  const { t, i18n } = useTranslation("common");
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [modal, setModal] = useState(false);
  const [modalError, setModalError] = useState("");
  // The page stack moves to the top end while it would cover the row or control just acted on.
  const [flipped, setFlipped] = useState(false);
  useEffect(mountToastPolicy, []);
  useEffect(() => {
    const root = document.createElement("div");
    root.dataset.toastHost = "";
    root.setAttribute("aria-live", "polite");
    let previousModal: HTMLElement | undefined;
    let acted: Element | null = null;
    let flip = false;
    const remember = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || root.contains(target)) return;
      acted = target.closest('tr,[role="row"],li') ?? target;
    };
    document.addEventListener("pointerdown", remember, true);
    document.addEventListener("keydown", remember, true);
    const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const coversActed = () => {
      if (!acted?.isConnected) return false;
      const box = acted.getBoundingClientRect();
      return [...root.querySelectorAll("[data-sonner-toast]")].some(toast => overlaps(toast.getBoundingClientRect(), box));
    };
    const showError = (event: Event) => setModalError((event as CustomEvent<string>).detail);
    document.addEventListener("sdkdue:modal-error", showError, true);
    const relocate = () => {
      // A modal that writes nothing (`data-toast-exempt`: the guide picker) gets no empty notifications region.
      const openModal = [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]:not([data-toast-exempt]),[role="alertdialog"][data-state="open"]')].at(-1);
      if (previousModal !== openModal) { setModalError(""); previousModal = openModal; }
      // Outside a window the stack lives on <body> at every width: fixed in the bottom end corner, so a toast raised
      // after scrolling is in view.
      const target = openModal ?? document.body;
      if (root.parentElement !== target) target.prepend(root);
      root.dataset.modal = String(Boolean(openModal));
      setModal(Boolean(openModal));
      // One move per stack, never back and forth: the stack returns to the bottom once it is empty.
      if (!root.querySelector("[data-sonner-toast]")) { if (flip) { flip = false; setFlipped(false); } }
      else if (!openModal && !flip && coversActed()) { flip = true; setFlipped(true); }
      // The live role goes on the toast's content, never on the `<li>`: a list item with another role breaks the
      // toaster's list (axe `list`).
      for (const toast of root.querySelectorAll('[data-sonner-toast]')) {
        const error = toast.getAttribute("data-type") === "error";
        const content = toast.querySelector("[data-content]");
        if (!content) continue;
        if (toast.hasAttribute("role")) { toast.removeAttribute("role"); toast.removeAttribute("aria-live"); }
        if (content.getAttribute("role") !== (error ? "alert" : "status")) {
          content.setAttribute("role", error ? "alert" : "status");
          content.setAttribute("aria-live", error ? "assertive" : "polite");
        }
      }
    };
    relocate(); setHost(root);
    window.addEventListener("resize", relocate);
    const observer = new MutationObserver(relocate);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    const pause = () => pauseToasts(document.hidden || root.matches(":hover") || root.contains(document.activeElement));
    root.addEventListener("pointerenter", pause); root.addEventListener("pointerleave", pause);
    root.addEventListener("focusin", pause); root.addEventListener("focusout", () => queueMicrotask(pause));
    document.addEventListener("visibilitychange", pause);
    pause();
    return () => { document.removeEventListener("pointerdown", remember, true); document.removeEventListener("keydown", remember, true); observer.disconnect(); document.removeEventListener("sdkdue:modal-error", showError, true); window.removeEventListener("resize", relocate); document.removeEventListener("visibilitychange", pause); root.remove(); };
  }, []);
  if (!host) return null;
	return createPortal(
    <>{modal && modalError && <p role="alert" className="pointer-events-auto m-2 rounded-md border border-destructive p-3 text-sm text-destructive">{modalError}</p>}
		<SonnerToaster
			className="toaster group"
      position={modal ? "top-center" : `${flipped ? "top" : "bottom"}-${i18n.language.split("-")[0] === "ar" ? "left" : "right"}`}
      // Sonner's palette comes from our tokens (inline, so they win over its own light/dark selectors): popover surface and
      // text in either theme, the type shown by the start border. Its rich colours are not used: green on pale green
      // measured 4.3:1 and stayed light on a dark page.
      style={{ "--width": "420px", "--normal-bg": "hsl(var(--popover))", "--normal-text": "hsl(var(--popover-foreground))", "--normal-border": "hsl(var(--border))" } as CSSProperties}
      dir={i18n.language.split("-")[0] === "ar" ? "rtl" : "ltr"}
      offset={{ bottom: "var(--toast-bottom-offset, 96px)", left: "24px", right: "24px", top: modal ? "16px" : "calc(var(--header-height, 56px) + 16px)" }}
      // Below 600 px Sonner uses this instead of `offset`: a plain "16px" put phone toasts on the launcher and on the
      // empty state's buttons; the bottom keeps the same launcher-clearing offset.
      mobileOffset={{ bottom: "var(--toast-bottom-offset, 96px)", left: "16px", right: "16px", top: modal ? "16px" : "calc(var(--header-height, 56px) + 16px)" }}
      visibleToasts={3}
      closeButton
			containerAriaLabel={t("nav.notifications")}
			toastOptions={{
				closeButtonAriaLabel: t("actions.close"),
				classNames: {
					toast:
						"group toast !grid !grid-cols-[auto_1fr] !gap-x-3 !gap-y-2 max-w-[min(420px,calc(100vw-32px))] group-[.toaster]:bg-popover group-[.toaster]:text-popover-foreground group-[.toaster]:border-border group-[.toaster]:shadow-sm !border-s-4 data-[type=success]:!border-s-success data-[type=error]:!border-s-destructive data-[type=warning]:!border-s-warning",
          content: "!col-start-2 min-w-0 break-words",
					description: "group-[.toast]:text-muted-foreground",
					actionButton:
						"!col-start-2 !row-start-2 !ms-0 justify-self-start group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
					cancelButton:
						"group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
				},
			}}
			{...props}
		/></>, host
	);
}

export { Toaster };
