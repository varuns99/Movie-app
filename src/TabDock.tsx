import type { CSSProperties, ReactNode } from "react";

export type DockItem = {
  id: string;
  label: string;
  icon: ReactNode;
};

// The section tabs, pinned to the bottom of the screen. A soft highlight slides
// behind the selected one (the sliding is a CSS transition, so a new tap part-way
// carries on from where the highlight is).
export function TabDock({
  items,
  active,
  onSelect,
}: {
  items: DockItem[];
  active: string;
  onSelect: (id: string) => void;
}) {
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === active),
  );

  return (
    <nav className="tab-dock" aria-label="Sections" style={{ "--tab": activeIndex } as CSSProperties}>
      <span className="dock-highlight" aria-hidden="true" />
      {items.map((item, index) => {
        const selected = index === activeIndex;
        return (
          <button
            key={item.id}
            type="button"
            className="dock-tab"
            aria-current={selected ? "page" : undefined}
            onClick={() => onSelect(item.id)}
          >
            <span className="dock-icon">{item.icon}</span>
            <span className="dock-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// Line icons for the three sections (24px grid, drawn with the text colour).
const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function TonightIcon() {
  return (
    <svg {...iconProps}>
      {/* A clapperboard: the board, and the striped arm opened up from its left hinge. */}
      <path d="M3.5 11h17v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
      <path d="M3.5 11 2.9 8.2a1 1 0 0 1 .77-1.19L18.4 3.9a1 1 0 0 1 1.19.77L20 6.6Z" />
      <path d="m8.6 6 1.6 3.2M14 4.9l1.6 2.9" />
    </svg>
  );
}

export function WatchlistIcon() {
  return (
    <svg {...iconProps}>
      <path d="M7 3.5h10a1 1 0 0 1 1 1V20l-6-3.8L6 20V4.5a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

export function ProfileIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="8.5" r="3.75" />
      <path d="M4.5 20c.9-3.7 3.9-5.75 7.5-5.75s6.6 2.05 7.5 5.75" />
    </svg>
  );
}

export function HistoryIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4v4h4" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
