import { episodeText } from "./discover";

type Range = {
  value: number;
  min: number;
  max: number;
  // The far end of the slider filters nothing.
  anyAtMax?: boolean;
  onChange: (value: number) => void;
};

type Props = {
  // Leave one out when the list is filtered to the other kind.
  film?: Range;
  // Average minutes per episode; the far end of the slider means any length.
  episode?: Range;
};

const slider = (label: string, { value, min, max, onChange }: Range, shown: string) => (
  <label>
    {label}
    <input type="range" min={min} max={max} step="5" value={value} onChange={(event) => onChange(Number(event.target.value))} />
    <strong>{shown}</strong>
  </label>
);

// The Length filter: how long a film may be, and how long an episode of a series.
export function LengthFilter({ film, episode }: Props) {
  return (
    <>
      {film && slider("Movie length", film, film.anyAtMax && film.value >= film.max ? "Any" : `Up to ${film.value} min`)}
      {episode && slider("Average episode length", episode, episodeText(episode.value))}
    </>
  );
}
