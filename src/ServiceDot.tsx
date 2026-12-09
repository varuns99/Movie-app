import { SERVICE_ICONS } from "./serviceIcons";
import { normalise } from "./serviceRanking";

// A round icon for a streaming service: its brand colour with the service's logo
// shape when we have one (serviceIcons.ts), else a short letter mark. The data
// service supplies wide word-logos only, which are unreadable at this size.
const MARKS: Record<string, string> = {
  netflix: "N",
  primevideo: "P",
  disney: "D+",
  hbomax: "H",
  max: "M",
  appletv: "tv",
  appletvplus: "tv",
  paramount: "P+",
  hulu: "hu",
  peacock: "Pk",
  jiohotstar: "JH",
  hotstar: "H",
  sonyliv: "S",
  zee5: "Z5",
  crave: "C",
  stan: "St",
  binge: "B",
  skyshowtime: "SS",
  viaplay: "V",
  youtube: "Y",
  tubi: "T",
  plutotv: "Pl",
  roku: "R",
  canalplus: "C+",
  now: "N",
};

const hashColor = (name: string) => {
  let hash = 0;
  for (const letter of name) hash = (hash * 31 + letter.charCodeAt(0)) % 360;
  return `hsl(${hash} 45% 38%)`;
};

const isLight = (color: string) => {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return false;
  const value = parseInt(match[1], 16);
  const luminance = (0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
  return luminance > 0.65;
};

export function ServiceDot({ name, color, size = 24 }: { name: string; color?: string; size?: number }) {
  const background = color || hashColor(name);
  const key = normalise(name);
  const icon = SERVICE_ICONS[key];
  const mark = MARKS[key] ?? name.trim().charAt(0).toUpperCase();
  const foreground = isLight(background) ? "#111" : "#fff";
  return (
    <span
      className="service-dot"
      role="img"
      aria-label={name}
      title={name}
      style={{
        width: size,
        height: size,
        background,
        color: foreground,
        fontSize: size * (mark.length > 1 ? 0.38 : 0.5),
      }}
    >
      {icon ? (
        <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="currentColor" aria-hidden="true">
          <path d={icon} />
        </svg>
      ) : (
        mark
      )}
    </span>
  );
}

// The "$" circle for a title that can only be rented or bought.
export function PaidDot({ size = 24 }: { size?: number }) {
  return (
    <span className="service-dot paid-dot" role="img" aria-label="Rent or buy" title="Rent or buy" style={{ width: size, height: size, fontSize: size * 0.5 }}>
      $
    </span>
  );
}
