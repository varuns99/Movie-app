import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { LockIcon } from "./LockedFeature";
import type { SpinSource } from "./useDeal";

export type HeroCard = { title: string; posterUrl: string; label: string; meta: string };
export type HeroNote = { title: string; body?: string; locked?: boolean; action?: string; onAction?: () => void };

type Props = {
  // The poster area shows a film (the best match, or a spin's pick) or a few words.
  card?: HeroCard;
  note?: HeroNote;
  onOpenCard: () => void;
  // The back of the poster: the chosen list's filters, and whether it is turned over.
  filters?: ReactNode;
  flipped: boolean;
  onFlip: () => void;
  // Which list is chosen; none until someone spins.
  source: SpinSource | null;
  // The posters to throw out of the chosen button, the winner last.
  dealing: string[] | null;
  onDealt: () => void;
  onSpin: (source: SpinSource) => void;
  waiting: number;
  // Signed out: the watchlist choice is locked and asks to sign in.
  locked?: boolean;
  onSignIn?: () => void;
  // A first-time, signed-out visitor: point out "Something new".
  coach?: boolean;
  onCoachDone?: () => void;
};

const icon = (path: ReactNode) => (
  <svg
    className="home-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);

const spinIcon = icon(
  <>
    <path d="M20 11.5a8 8 0 0 0-14.3-4.3M4 12.5a8 8 0 0 0 14.3 4.3" />
    <path d="M5.5 3.5v4h4M18.5 20.5v-4h-4" />
  </>,
);

const compassIcon = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m15.5 8.5-2 5-5 2 2-5Z" />
  </>,
);

// The dealing: cards leave the button one after another, fan out over the poster
// area, then the last one grows to fill it.
const CARD_GAP_MS = 90;
const THROW_MS = 420;
const HOLD_MS = 280;
const SETTLE_MS = 480;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

const useDealing = (posters: string[] | null, source: SpinSource | null, onDealt: () => void) => {
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(onDealt);
  done.current = onDealt;

  useLayoutEffect(() => {
    if (!posters) return;
    const home = root.current;
    // The frame, not the poster in it, which may still be turning back round.
    const hero = home?.querySelector<HTMLElement>(".home-stage");
    const button = home?.querySelector<HTMLElement>(`.home-tile[data-source="${source}"]`);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!home || !hero || !button || still || typeof hero.animate !== "function" || !hero.offsetWidth) {
      done.current();
      return;
    }

    // Each card is the size of the poster area and is shrunk and moved from there.
    const area = home.getBoundingClientRect();
    const poster = hero.getBoundingClientRect();
    const from = button.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (poster.left + poster.width / 2);
    const dy = from.top + from.height / 2 - (poster.top + poster.height / 2);
    const start = `translate(${dx}px, ${dy}px) scale(0.16) rotate(0deg)`;
    const fannedAt = (posters.length - 1) * CARD_GAP_MS + THROW_MS + HOLD_MS;
    const total = fannedAt + SETTLE_MS;

    const cards = posters.map((url, index) => {
      const card = document.createElement("img");
      card.src = url;
      card.alt = "";
      card.className = "deal-card";
      Object.assign(card.style, {
        left: `${poster.left - area.left}px`,
        top: `${poster.top - area.top}px`,
        width: `${poster.width}px`,
        height: `${poster.height}px`,
      });
      home.appendChild(card);

      const winner = index === posters.length - 1;
      const fan = `translate(0px, 0px) scale(0.6) rotate(${(index - (posters.length - 1) / 2) * 8}deg)`;
      const leaves = index * CARD_GAP_MS;
      card.animate(
        [
          { transform: start, opacity: 0, offset: 0 },
          { transform: start, opacity: 0, offset: leaves / total, easing: EASE },
          { transform: fan, opacity: 1, offset: (leaves + THROW_MS) / total },
          { transform: fan, opacity: 1, offset: fannedAt / total, easing: EASE },
          winner
            ? { transform: "translate(0px, 0px) scale(1) rotate(0deg)", opacity: 1, offset: 1 }
            : { transform: `translate(0px, 24px) scale(0.52) rotate(0deg)`, opacity: 0, offset: 1 },
        ],
        { duration: total, fill: "both" },
      );
      return card;
    });

    // A timer rather than the animation's end, so a background tab still lands.
    const timer = window.setTimeout(() => done.current(), total);
    return () => {
      window.clearTimeout(timer);
      cards.forEach((card) => card.remove());
    };
  }, [posters, source]);

  return root;
};

// Tonight: a large poster over the two ways to spin. Spinning happens right here.
export function TonightHome({
  card,
  note,
  onOpenCard,
  filters,
  flipped,
  onFlip,
  source,
  dealing,
  onDealt,
  onSpin,
  waiting,
  locked,
  onSignIn,
  coach,
  onCoachDone,
}: Props) {
  const root = useDealing(dealing, source, onDealt);
  const busy = Boolean(dealing);

  const tile = (own: SpinSource, name: string, short: string, hint: string, mark: ReactNode) => {
    const lockedTile = locked && own === "list";
    const chosen = source === own;
    const other = Boolean(source) && !chosen;
    return (
      <button
        type="button"
        data-source={own}
        className={`home-tile${chosen ? " chosen" : other ? " other" : ""}${lockedTile ? " locked" : ""}`}
        aria-label={other ? name : undefined}
        disabled={busy || (lockedTile && !onSignIn)}
        onClick={lockedTile ? onSignIn : () => onSpin(own)}
      >
        {lockedTile ? <LockIcon /> : mark}
        <strong>{chosen ? (busy ? "Dealing..." : card ? "Spin again" : "Spin") : other ? short : name}</strong>
        {!source && <span>{lockedTile ? "Sign in to use" : hint}</span>}
      </button>
    );
  };

  return (
    <div ref={root} className="tonight-home" aria-live="polite">
      <div className={flipped ? "home-stage flipped" : "home-stage"}>
        {card ? (
          <button type="button" className="home-hero" disabled={busy} inert={flipped} onClick={onOpenCard}>
            <img src={card.posterUrl} alt="" />
            <span className="home-hero-text">
              <span className="home-match">{card.label}</span>
              <strong>{card.title}</strong>
              <span className="home-meta">{card.meta}</span>
            </span>
          </button>
        ) : (
          <div className="home-hero home-hero-note" inert={flipped}>
            {note?.locked && <LockIcon />}
            <strong>{note?.title}</strong>
            {note?.body && <span>{note.body}</span>}
            {note?.onAction && (
              <button type="button" onClick={note.onAction}>
                {note.action}
              </button>
            )}
          </div>
        )}
        {filters && (
          <>
            <div className="home-back" inert={!flipped}>
              {filters}
            </div>
            <button
              type="button"
              className={flipped ? "home-flip done" : "home-flip"}
              aria-label={flipped ? undefined : "Filters"}
              aria-expanded={flipped}
              disabled={busy}
              onClick={onFlip}
            >
              {flipped ? (
                "Done"
              ) : (
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 4h12M4.5 8h7M7 12h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </>
        )}
      </div>

      {coach && (
        <div className="coach" role="status">
          <span>Tap Something new to get a pick. No account needed.</span>
          <button type="button" onClick={onCoachDone}>
            Got it
          </button>
        </div>
      )}
      <div className={`home-tiles${source ? ` on-${source}` : ""}${coach ? " coaching" : ""}`}>
        {tile("list", "Spin our list", "List", `${waiting} to spin`, spinIcon)}
        {tile("new", "Something new", "New", "Outside our list", compassIcon)}
      </div>
    </div>
  );
}
