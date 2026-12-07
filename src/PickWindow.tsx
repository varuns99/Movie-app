import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { imdbUrl } from "./imdb";
import { Modal } from "./Modal";
import { normalizeTrailerUrl } from "./trailers";

// A title's details, in a sheet that slides up from the bottom: the spin's pick,
// a watchlist title and a search result all use it.
type Props = {
  // Name of the window, for screen readers.
  heading?: string;
  // Small line above the title, e.g. "Tonight's pick".
  eyebrow?: string;
  title: string;
  // English title, shown small and faded under the title when it differs.
  altTitle?: string;
  posterUrl: string;
  // Year and length, already joined for display.
  meta: string;
  // Genres and language, on a second line.
  subline?: string;
  // How well it fits the room's taste, as a percentage.
  match?: number;
  imdbId?: string;
  trailerUrl?: string;
  synopsis?: string;
  // True while the description is still being fetched.
  loadingSynopsis?: boolean;
  // Extra facts (ratings, notes, who added it) shown under the description.
  details?: ReactNode;
  // The main button.
  primary?: ReactNode;
  // Small buttons in the row under it, between Trailer and IMDb.
  tools?: SheetTool[];
  onClose: () => void;
  // CSS selector of the poster on the page this window opens from; the poster
  // flies from there to its place in the window.
  flyFrom?: string;
};

export type SheetTool = {
  label: string;
  icon: "star" | "undo" | "trash";
  onClick: () => void;
};

const icons: Record<SheetTool["icon"] | "play" | "external", ReactNode> = {
  play: <path d="M8 5.5v13l10-6.5z" />,
  star: <path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" />,
  undo: <path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-1" transform="translate(0 -2)" />,
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10 11v5M14 11v5" />,
  external: <path d="M14 5h5v5M19 5l-8 8M11 7H6v11h11v-5" />,
};

const ToolIcon = ({ name }: { name: keyof typeof icons }) => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {icons[name]}
  </svg>
);

const FLIGHT_MS = 520;

// Flies a copy of the poster from `selector` to the poster in the window. The
// copy lives on top of everything (the window would clip it), and the real
// poster appears when it lands. Without animation support, or when the user
// prefers reduced motion, the poster is simply there.
const useFlight = (selector: string | undefined) => {
  const posterRef = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const poster = posterRef.current;
    if (!selector || !poster || typeof poster.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const source = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.getBoundingClientRect().width > 0,
    );
    const from = source?.getBoundingClientRect();
    // The sheet is still below the screen at this point, so measure where the
    // poster will be once it has slid up.
    const panel = poster.closest<HTMLElement>(".modal");
    if (panel) panel.style.animation = "none";
    const to = poster.getBoundingClientRect();
    if (panel) panel.style.animation = "";
    if (!source || !from || !to.width) return;

    const ghost = document.createElement("img");
    ghost.src = poster.currentSrc || poster.src;
    ghost.alt = "";
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${to.left}px`,
      top: `${to.top}px`,
      width: `${to.width}px`,
      height: `${to.height}px`,
      transformOrigin: "0 0",
      objectFit: "cover",
      borderRadius: "10px",
      boxShadow: "0 18px 48px rgba(0, 0, 0, 0.5)",
      pointerEvents: "none",
      zIndex: "50",
    });
    document.body.appendChild(ghost);
    const sourceOpacity = source.style.opacity;
    poster.style.visibility = "hidden";
    source.style.opacity = "0";

    const animation = ghost.animate(
      [
        {
          transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
        },
        { transform: "none" },
      ],
      { duration: FLIGHT_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" },
    );
    const land = () => {
      window.clearTimeout(failsafe);
      poster.style.visibility = "";
      source.style.opacity = sourceOpacity;
      ghost.remove();
    };
    // If the animation never gets to run (a background tab), land anyway.
    const failsafe = window.setTimeout(land, FLIGHT_MS + 400);
    animation.onfinish = land;
    animation.oncancel = land;
    return () => {
      // A cancelled flight must not fire `land` later, over a newer one.
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
      land();
    };
    // Only when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return posterRef;
};

export function PickWindow({
  heading = "Tonight's pick",
  eyebrow,
  title,
  altTitle,
  posterUrl,
  meta,
  subline,
  match,
  imdbId,
  trailerUrl,
  synopsis,
  loadingSynopsis,
  details,
  primary,
  tools = [],
  onClose,
  flyFrom,
}: Props) {
  const posterRef = useFlight(flyFrom);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const synopsisRef = useRef<HTMLParagraphElement>(null);
  const trailer = normalizeTrailerUrl(trailerUrl);
  const imdb = imdbUrl(imdbId);

  // "More" is only offered when the description does not fit.
  useLayoutEffect(() => {
    const text = synopsisRef.current;
    if (text && !expanded) setClipped(text.scrollHeight > text.clientHeight + 1);
  }, [synopsis, expanded, playing]);

  const facts = (
    <div className="sheet-facts">
      {eyebrow && <p className="sheet-eyebrow">{eyebrow}</p>}
      <h3>{title}</h3>
      {altTitle && <p className="alt-title">({altTitle})</p>}
      <p className="sheet-meta">{meta}</p>
      {subline && <p className="sheet-meta">{subline}</p>}
      {match !== undefined && !playing && <span className="sheet-match">{match}% match</span>}
    </div>
  );

  return (
    <Modal title={heading} onClose={onClose} sheet>
      {playing && trailer ? (
        <>
          <div className="trailer-frame">
            <iframe
              src={`${trailer}?autoplay=1&playsinline=1`}
              title={`${title} trailer`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
          <div className="sheet-head" data-drag>
            {facts}
            <button type="button" className="sheet-stop" onClick={() => setPlaying(false)}>
              Close trailer
            </button>
          </div>
        </>
      ) : (
        <div className="sheet-head" data-drag>
          <img ref={posterRef} className="sheet-poster" src={posterUrl} alt="" draggable={false} />
          {facts}
        </div>
      )}
      <div className="sheet-content">
        {synopsis ? (
          <div>
            <p ref={synopsisRef} className={expanded ? "sheet-synopsis" : "sheet-synopsis clamped"}>
              {synopsis}
            </p>
            {(clipped || expanded) && (
              <button type="button" className="sheet-more" onClick={() => setExpanded((current) => !current)}>
                {expanded ? "Less" : "More"}
              </button>
            )}
          </div>
        ) : (
          loadingSynopsis && <p className="sheet-synopsis sheet-loading">Loading the description...</p>
        )}
        {details}
        {primary && <div className="sheet-primary">{primary}</div>}
        {!playing && (trailer || imdb || tools.length > 0) && (
          <div className="sheet-tools">
            {trailer && (
              <button type="button" onClick={() => setPlaying(true)}>
                <ToolIcon name="play" />
                Trailer
              </button>
            )}
            {tools
              .filter((tool) => tool.icon !== "trash")
              .map((tool) => (
                <button key={tool.label} type="button" onClick={tool.onClick}>
                  <ToolIcon name={tool.icon} />
                  {tool.label}
                </button>
              ))}
            {imdb && (
              <a href={imdb} target="_blank" rel="noopener noreferrer" aria-label="View on IMDb">
                <ToolIcon name="external" />
                IMDb
              </a>
            )}
            {tools
              .filter((tool) => tool.icon === "trash")
              .map((tool) => (
                <button key={tool.label} type="button" onClick={tool.onClick}>
                  <ToolIcon name={tool.icon} />
                  {tool.label}
                </button>
              ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
