import { useId } from "react";
import { APP_NAME } from "./brand";

const LOOP = "M120 122C94 62 34 57 30 105C24 153 78 169 120 122C168 69 224 80 226 140C228 203 161 210 120 122Z";
export const WORDMARK_URL = `${import.meta.env.BASE_URL}wumi-wordmark-concept.png`;

const stroke = { stroke: "var(--accent)", strokeWidth: 30, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function LoopMark({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 256 256" fill="none" aria-hidden="true">
      <path d={LOOP} {...stroke} />
    </svg>
  );
}

// The "wumi" lettering, in the accent colour.
export function Wordmark({ className }: { className: string }) {
  const filter = useId();
  return (
    <svg className={className} viewBox="0 0 870 265" role="img" aria-label={APP_NAME}>
      <defs>
        <filter id={filter} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 0.847  0 0 0 0 0.769  0 0 0 0 1  2.5 0 0 0 -1" />
        </filter>
      </defs>
      <image href={WORDMARK_URL} width="870" height="265" filter={`url(#${filter})`} />
    </svg>
  );
}

// The splash screen's loop, drawing itself over and over, for any other wait.
export function LoopLoader({ label }: { label: string }) {
  return (
    <div className="loop-loader" role="status">
      <svg viewBox="0 0 256 256" fill="none" aria-hidden="true">
        <path d={LOOP} {...stroke} opacity="0.2" />
        <path className="loop-fill" d={LOOP} {...stroke} pathLength={1} />
      </svg>
      <span>{label}</span>
    </div>
  );
}
