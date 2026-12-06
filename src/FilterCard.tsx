import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { LockIcon } from "./LockedFeature";

export type FilterRow = {
  id: string;
  label: string;
  // The current choice, in a few words.
  value: string;
  // True when it differs from the default, to light it up.
  changed: boolean;
  // A single choice from a list: picking one goes straight back to the rows.
  options?: { value: string; label: string }[];
  selected?: string;
  onPick?: (value: string) => void;
  // Anything else (several genres, a year range, a slider).
  detail?: ReactNode;
  // Signed out: the row is locked and asks to sign in instead of opening.
  onLocked?: () => void;
};

type Props = {
  // False while the card is turned away; it then goes back to the list of rows.
  open: boolean;
  rows: FilterRow[];
  canReset: boolean;
  onReset: () => void;
};

// The back of Tonight's poster: one row per filter, and one filter at a time.
export function FilterCard({ open, rows, canReset, onReset }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    if (open) setOpenId(null);
  }, [open]);
  const row = rows.find((item) => item.id === openId);

  return (
    <div className="filter-card">
      <div className="filter-card-head">
        {row ? (
          <button type="button" className="filter-card-back" onClick={() => setOpenId(null)}>
            <span aria-hidden="true">‹</span> {row.label}
          </button>
        ) : (
          <>
            <h3>Filters</h3>
            {canReset && (
              <button type="button" className="link-button" onClick={onReset}>
                Reset
              </button>
            )}
          </>
        )}
      </div>

      <div className="filter-card-body">
        {!row ? (
          rows.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.changed ? "filter-row changed" : "filter-row"}
              onClick={item.onLocked ?? (() => setOpenId(item.id))}
            >
              <span>{item.label}</span>
              <span className="filter-row-value">{item.value}</span>
              {item.onLocked ? <LockIcon /> : <span aria-hidden="true">›</span>}
            </button>
          ))
        ) : row.options ? (
          <div className="chip-toggles">
            {row.options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={option.value === row.selected ? "chip-toggle on" : "chip-toggle"}
                aria-pressed={option.value === row.selected}
                onClick={() => {
                  row.onPick?.(option.value);
                  setOpenId(null);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="filters">{row.detail}</div>
        )}
      </div>
    </div>
  );
}
