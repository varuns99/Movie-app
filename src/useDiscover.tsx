import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_YEARS,
  DISCOVER_GENRES,
  DISCOVER_LANGUAGES,
  MAX_DISCOVER_RUNTIME,
  MAX_EPISODE_MINUTES,
  MAX_GENRES,
  MIN_EPISODE_MINUTES,
  defaultDiscoverFilters,
  discoverMovies,
  episodeText,
  findLanguageMismatches,
} from "./discover";
import type { DiscoverFilters } from "./discover";
import { ChipSelect } from "./ChipSelect";
import type { FilterRow } from "./FilterCard";
import { LengthFilter } from "./LengthFilter";
import { listSummary, yearSummary } from "./filterText";
import { identityKey, titleKey } from "./titles";
import { YearRange } from "./YearRange";
import type { Movie, MovieCandidate } from "./types";

export type DiscoverItem = MovieCandidate & { id: string };

type Options = {
  // False until we know whether someone is signed in.
  enabled: boolean;
  // Signed in: the room's watchlist, so films already on it are left out.
  signedIn: boolean;
  saved?: Movie[];
  // Signed out: how to open sign-in.
  onSignIn?: () => void;
  // Where the filters start, and what Reset goes back to (their own answers).
  preferred?: DiscoverFilters;
};

type LoadState = "loading" | "ready" | "error";

// "Something new": films (or series) from the whole catalogue, never ones already
// on the watchlist, with their own filters.
export function useDiscover({ enabled, signedIn, saved, onSignIn, preferred = defaultDiscoverFilters }: Options) {
  const [filters, setFilters] = useState<DiscoverFilters>(preferred);
  // Arrives with the sign-in, and changes after getting started.
  const preferredKey = JSON.stringify(preferred);
  const appliedKey = useRef(preferredKey);
  useEffect(() => {
    if (appliedKey.current === preferredKey) return;
    appliedKey.current = preferredKey;
    setFilters(preferred);
  }, [preferredKey, preferred]);
  const [movies, setMovies] = useState<MovieCandidate[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [sample, setSample] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [verifying, setVerifying] = useState(false);

  // Films already on the watchlist, matched by TVDB id, or by title and year for ones added by hand.
  const savedKeys = useMemo(() => {
    const list = saved ?? [];
    const keys = new Set<string>();
    list.forEach((movie) => {
      const id = identityKey(movie);
      if (id) keys.add(`id:${id}`);
      keys.add(`t:${movie.kind}:${titleKey(movie.title)}|${movie.year}`);
      if (movie.englishTitle) keys.add(`t:${movie.kind}:${titleKey(movie.englishTitle)}|${movie.year}`);
    });
    return keys;
  }, [saved]);
  const isSaved = useMemo(
    () => (movie: MovieCandidate) =>
      Boolean(identityKey(movie) && savedKeys.has(`id:${identityKey(movie)}`)) ||
      savedKeys.has(`t:${movie.kind ?? "movie"}:${titleKey(movie.title)}|${movie.year}`),
    [savedKeys],
  );
  const isSavedRef = useRef(isSaved);
  isSavedRef.current = isSaved;

  // The first list loads at once; later filter changes wait a moment in case more follow.
  const firstLoad = useRef(true);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoadState("loading");
    setVerifying(false);
    const delay = firstLoad.current ? 0 : 350;
    firstLoad.current = false;
    const timeout = window.setTimeout(async () => {
      try {
        const result = await discoverMovies(filters, controller.signal, signedIn ? isSavedRef.current : undefined);
        setMovies(result.movies);
        setSample(result.sample);
        setLoadState("ready");

        // The list shows right away; Spin waits a moment while Wikidata
        // double-checks the language, then films in other languages drop out.
        if (!result.sample && filters.language !== "any" && filters.kind === "movie") {
          setVerifying(true);
          const wrong = await findLanguageMismatches(result.movies, filters.language, controller.signal);
          if (controller.signal.aborted) return;
          if (wrong.size) setMovies((current) => current.filter((movie) => !wrong.has(String(movie.tvdbId))));
          setVerifying(false);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setMovies([]);
        setLoadState("error");
      }
    }, delay);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [filters, attempt, signedIn, enabled]);

  // Anything added to the watchlist since the list loaded drops out at once.
  const items = useMemo(
    () => movies.filter((movie) => !signedIn || !isSaved(movie)).map((movie) => ({ ...movie, id: identityKey(movie) ?? movie.title })),
    [movies, signedIn, isSaved],
  );
  const languageLabel = DISCOVER_LANGUAGES.find((language) => language.code === filters.language)?.label ?? "Any language";
  const word = filters.kind === "series" ? "series" : "movies";

  const change = (patch: Partial<DiscoverFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const defaults = preferred;
  const filterRows: FilterRow[] = [];
  // Signed in, Discover can look for series too.
  if (signedIn) {
    filterRows.push({
      id: "kind",
      label: "Type",
      value: filters.kind === "series" ? "Series" : "Movies",
      changed: filters.kind !== defaults.kind,
      options: [
        { value: "movie", label: "Movies" },
        { value: "series", label: "Series" },
      ],
      selected: filters.kind,
      onPick: (kind) => change({ kind: kind as DiscoverFilters["kind"] }),
    });
  }
  filterRows.push(
    {
      id: "language",
      label: "Language",
      value: languageLabel,
      changed: filters.language !== defaults.language,
      options: DISCOVER_LANGUAGES.map((language) => ({ value: language.code, label: language.label })),
      selected: filters.language,
      onPick: (language) => change({ language }),
    },
    {
      id: "years",
      label: "Years",
      value: yearSummary(filters.yearFrom, filters.yearTo, ALL_YEARS[ALL_YEARS.length - 1], ALL_YEARS[0]),
      changed: filters.yearFrom !== defaults.yearFrom || filters.yearTo !== defaults.yearTo,
      detail: (
        <YearRange from={filters.yearFrom} to={filters.yearTo} years={ALL_YEARS} onChange={(yearFrom, yearTo) => change({ yearFrom, yearTo })} />
      ),
    },
  );
  // Films are filtered by their length, series by their average episode.
  const series = filters.kind === "series";
  const longest = filters.maxRuntime >= MAX_DISCOVER_RUNTIME;
  filterRows.push({
    id: "length",
    label: series ? "Episode length" : "Length",
    value: series ? episodeText(filters.maxEpisode) : longest ? "Any" : `Up to ${filters.maxRuntime} min`,
    changed: series ? filters.maxEpisode !== defaults.maxEpisode : filters.maxRuntime !== defaults.maxRuntime,
    detail: (
      <LengthFilter
        film={
          series
            ? undefined
            : { value: filters.maxRuntime, min: 80, max: MAX_DISCOVER_RUNTIME, anyAtMax: true, onChange: (maxRuntime) => change({ maxRuntime }) }
        }
        episode={
          series
            ? { value: filters.maxEpisode, min: MIN_EPISODE_MINUTES, max: MAX_EPISODE_MINUTES, onChange: (maxEpisode) => change({ maxEpisode }) }
            : undefined
        }
      />
    ),
  });
  filterRows.push({
    id: "genre",
    label: "Genre",
    value: listSummary(filters.genres, "Any"),
    changed: filters.genres.length > 0,
    detail: (
      <ChipSelect
        label="Genre"
        options={DISCOVER_GENRES.map((genre) => ({ value: genre, label: genre }))}
        selected={filters.genres}
        max={MAX_GENRES}
        onChange={(genres) => change({ genres })}
      />
    ),
  });
  if (!signedIn) {
    filterRows.push({ id: "unwatched", label: "Only unwatched", value: "Sign in", changed: false, onLocked: () => onSignIn?.() });
  }

  return {
    items,
    // Spinning waits while the language of each film is double-checked.
    loading: loadState === "loading" || verifying,
    failed: loadState === "error",
    sample,
    word,
    filterRows,
    canReset: JSON.stringify(filters) !== preferredKey,
    resetFilters: () => setFilters(preferred),
    retry: () => setAttempt((current) => current + 1),
  };
}
