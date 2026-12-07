import { useEffect, useRef } from "react";
import type { PointerEvent, ReactNode } from "react";

// Windows can open on top of each other (the trailer over the pick). Escape
// closes only the one on top.
const openWindows: object[] = [];

export function Modal({
  title,
  children,
  onClose,
  wide = false,
  centered = false,
  actions,
  sheet = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  // Sits in the middle of the screen on phones too, instead of rising from the bottom.
  centered?: boolean;
  // Extra controls shown in the header, left of the close button.
  actions?: ReactNode;
  // Rises from the bottom without a header, and can be swiped down to close by
  // anything inside it marked `data-drag`.
  sheet?: boolean;
}) {
  const token = useRef({}).current;
  const close = useRef(onClose);
  close.current = onClose;
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; time: number } | null>(null);
  const leaving = useRef(0);

  // A sheet slides back down before it goes.
  const dismiss = () => {
    const panel = panelRef.current;
    if (!sheet || !panel || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close.current();
      return;
    }
    if (leaving.current) return;
    panel.style.transition = "transform 220ms cubic-bezier(0.4, 0, 1, 1)";
    panel.style.transform = "translateY(105%)";
    leaving.current = window.setTimeout(() => close.current(), 220);
  };
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => () => window.clearTimeout(leaving.current), []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (!sheet || !target.closest("[data-drag]") || target.closest("button, a")) return;
    drag.current = { y: event.clientY, time: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.transition = "none";
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    event.currentTarget.style.transform = `translateY(${Math.max(0, event.clientY - drag.current.y)}px)`;
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    const distance = event.clientY - start.y;
    const flicked = distance > 30 && distance / Math.max(1, event.timeStamp - start.time) > 0.5;
    if (event.type === "pointerup" && (distance > 110 || flicked)) {
      dismiss();
      return;
    }
    event.currentTarget.style.transition = "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)";
    event.currentTarget.style.transform = "";
  };

  useEffect(() => {
    openWindows.push(token);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && openWindows[openWindows.length - 1] === token) dismissRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      openWindows.splice(openWindows.indexOf(token), 1);
    };
  }, [token]);

  return (
    <div
      className={sheet ? "modal-backdrop sheet" : centered ? "modal-backdrop centered" : "modal-backdrop"}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div
        ref={panelRef}
        className={sheet ? "modal sheet" : wide ? "modal wide" : "modal"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {sheet ? (
          <div className="sheet-grip" data-drag>
            <button className="modal-close" onClick={dismiss} aria-label="Close">
              ×
            </button>
          </div>
        ) : (
          <div className="modal-heading">
            <h2>{title}</h2>
            <div className="modal-heading-end">
              {actions}
              <button className="modal-close" onClick={onClose} aria-label="Close">
                ×
              </button>
            </div>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
