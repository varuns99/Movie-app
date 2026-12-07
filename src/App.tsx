import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoCandidates, moods } from "./demoData";
import { getCachedMovieSuggestions, hasMovieProxy, searchMovies, type SearchKind } from "./movieSearch";
import {
  displayNameFor,
  EMAIL_SIGN_IN,
  isAdultConfirmed,
  rememberAgeTick,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOut,
  signUpWithEmail,
  updatePassword,
  useAuth,
  verifyResetCode,
  type SignInProblem,
} from "./auth";
import { AgeGate } from "./AgeGate";
import { Welcome } from "./Welcome";
import { Wordmark } from "./BrandArt";
import { useWelcomePosters } from "./useWelcomePosters";
import { Onboarding } from "./OnboardingFlow";
import { hasStartedOnboarding, isOnboarded, preferencesOf, preferredFilters, rememberWelcomed, wasWelcomed } from "./onboarding";
import { DeleteAccountModal } from "./DeleteAccountModal";
import { CloudRoomModal } from "./CloudRoomModal";
import { useCloudMovies, useCloudRoom } from "./cloudData";
import { hasSupabase } from "./supabaseClient";
import { Modal } from "./Modal";
import { AGE_REQUIRED, PRIVACY_URL } from "./brand";
import { ALL_YEARS, CURRENT_YEAR, DISCOVER_LANGUAGES, FIRST_YEAR, MAX_GENRES, fetchMovieInfo, languageName, MAX_EPISODE_MINUTES, MIN_EPISODE_MINUTES, episodeFits, episodeText } from "./discover";
import { LengthFilter } from "./LengthFilter";
import { ChipSelect } from "./ChipSelect";
import { EmptyState } from "./EmptyState";
import { FiltersSheet } from "./FiltersSheet";
import { listSummary, yearSummary } from "./filterText";
import { altTitle, cardMeta, isSameItem, lengthText, titleKey, titleMeta } from "./titles";
import { normalizeTrailerUrl } from "./trailers";
import { Avatar } from "./Avatar";
import { GuestWatchlist } from "./GuestWatchlist";
import { SignInCard } from "./SignInCard";
import { ProfilePage } from "./ProfilePage";
import { SearchPreview } from "./SearchPreview";
import { TonightHome, type HeroCard, type HeroNote } from "./TonightHome";
import { FilterCard, type FilterRow } from "./FilterCard";
import { DiscoverPick } from "./DiscoverPick";
import { useDiscover, type DiscoverItem } from "./useDiscover";
import { useDeal, type SpinSource } from "./useDeal";
import { HistoryIcon, SearchIcon, TabDock, TonightIcon, WatchlistIcon } from "./TabDock";
import { TrailerButton } from "./TrailerButton";
import { PickWindow } from "./PickWindow";
import { SplashScreen } from "./SplashScreen";
import { YearRange } from "./YearRange";
import { rememberRelease, useReleaseStatus } from "./release";
import { isUpcomingCandidate, releaseLabel } from "./releaseDates";
import { useInstallPrompt } from "./useInstallPrompt";
import { useSwipeNavigation } from "./useSwipeNavigation";
import { postersInView, preloadImages } from "./preloadImages";
import type { Member, MemberId, Mood, Movie, MovieCandidate, RouletteFilters, TasteProfile } from "./types";

const moodLabels: Record<Mood, string> = {
  cozy: "Cozy",
  funny: "Funny",
  romantic: "Romantic",
  tense: "Tense",
  scary: "Scary",
  weird: "Weird",
  "low-effort": "Low-effort",
};

const todayIso = () => new Date().toISOString();

// The splash screen stays up (at least its own minimum) until the first screen has
// something to show, but never longer than this: on a slow connection the app
// opens and carries on loading.
const SPLASH_MAX_WAIT_MS = 8000;

// v3: saved films are looked at once more so a trailer in the wrong language can be replaced.
// v4: everything is looked at once more so series get repaired: before 0.1.39 the app
// looked every saved title up as a film, and a film can share a series' TVDB id (the
// series "Down the Road" got the Hindi film "Bhool Bhulaiyaa 3"'s English title,
// language and IMDb link).
const LANGUAGE_CHECK_KEY = "movie-night-roulette:movie-info-checked-v4";

const readCheckedLanguages = () => {
  try {
    return new Set<string>(JSON.parse(window.localStorage.getItem(LANGUAGE_CHECK_KEY) ?? "[]") as string[]);
  } catch {
    return new Set<string>();
  }
};


const writeCheckedLanguages = (ids: Set<string>) => {
  try {
    window.localStorage.setItem(LANGUAGE_CHECK_KEY, JSON.stringify([...ids]));
  } catch {
    // Not critical: the check simply repeats on the next visit.
  }
};

const formatDate = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value))
    : "Not watched yet";

const memberNameOf = (members: Member[], id: MemberId) =>
  members.find((member) => member.id === id)?.displayName ?? "Someone";

const averageRating = (movie: Movie) => {
  const scores = Object.values(movie.ratings).map((rating) => rating?.score).filter((score): score is number => Boolean(score));
  if (!scores.length) return undefined;
  return scores.reduce((total, score) => total + score, 0) / scores.length;
};

// A rating average is only "final" once everyone in the room has rated.
const ratingProgress = (movie: Movie, members: Member[]) => {
  const waiting = members.filter((member) => !movie.ratings[member.id]);
  return { complete: waiting.length === 0, waitingFor: waiting.map((member) => member.displayName) };
};

const ratingLine = (movie: Movie, members: Member[]) => {
  const scores = members.map((member) => `${member.displayName}: ${movie.ratings[member.id]?.score ?? "-"}`).join(" / ");
  const avg = averageRating(movie);
  if (!avg) return scores;
  return `${scores} • Avg ${avg.toFixed(1)}${ratingProgress(movie, members).complete ? "" : "*"}`;
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const calculateTasteProfile = (movies: Movie[]): TasteProfile => {
  const watched = movies.filter((movie) => movie.status === "watched");
  if (!watched.length) {
    return { favoriteGenres: [], topMoods: [], preferredRuntime: 110, watchedCount: 0 };
  }

  const genreScores = new Map<string, number>();
  const moodScores = new Map<Mood, number>();
  // Film length and episode length are kept apart: averaging them would describe neither.
  let weightedRuntime = 0;
  let filmWeight = 0;
  let weightedEpisode = 0;
  let episodeWeight = 0;

  watched.forEach((movie) => {
    const weight = averageRating(movie) ?? 6;
    if (movie.kind === "series") {
      if (movie.runtime > 0) {
        episodeWeight += weight;
        weightedEpisode += movie.runtime * weight;
      }
    } else {
      filmWeight += weight;
      weightedRuntime += movie.runtime * weight;
    }
    movie.genres.forEach((genre) => genreScores.set(genre, (genreScores.get(genre) ?? 0) + weight));
    movie.moods.forEach((mood) => moodScores.set(mood, (moodScores.get(mood) ?? 0) + weight));
  });

  return {
    favoriteGenres: [...genreScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([genre]) => genre),
    topMoods: [...moodScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([mood]) => mood),
    preferredRuntime: filmWeight ? Math.round(weightedRuntime / filmWeight) : 110,
    preferredEpisodeRuntime: episodeWeight ? Math.round(weightedEpisode / episodeWeight) : undefined,
    watchedCount: watched.length,
  };
};

const matchScore = (movie: Movie, profile: TasteProfile) => {
  if (movie.status === "watched") {
    return Math.round((averageRating(movie) ?? 7) * 9);
  }

  if (!profile.watchedCount) {
    // Only a film's length counts against it; an episode length says nothing about the effort.
    const lengthPenalty = movie.kind === "series" ? 0 : Math.max(0, movie.runtime - 130) / 8;
    return clamp(70 + (movie.moods.includes("low-effort") ? 8 : 0) - lengthPenalty, 52, 91);
  }

  const genreHits = movie.genres.filter((genre) => profile.favoriteGenres.includes(genre)).length;
  const moodHits = movie.moods.filter((mood) => profile.topMoods.includes(mood)).length;
  // A film is compared with the lengths of films you liked, a series with the episode lengths of
  // series you liked (a neutral middle value until a series has been finished).
  const preferred = movie.kind === "series" ? profile.preferredEpisodeRuntime : profile.preferredRuntime;
  const runtimeFit = preferred && movie.runtime > 0 ? Math.max(0, 16 - Math.abs(movie.runtime - preferred) / 4) : 8;
  const freshness = movie.addedAt ? Math.max(0, 5 - (Date.now() - new Date(movie.addedAt).getTime()) / 86400000 / 6) : 0;

  return Math.round(clamp(58 + genreHits * 8 + moodHits * 6 + runtimeFit + freshness, 45, 98));
};

// The full span of years means "any year", so movies with no usable year still match.
const inYearRange = (year: string, from: number, to: number) => {
  if (from <= FIRST_YEAR && to >= CURRENT_YEAR) return true;
  const value = Number(year);
  return Number.isFinite(value) && value >= from && value <= to;
};

const DEFAULT_ROULETTE_FILTERS: RouletteFilters = {
  type: "all",
  maxRuntime: 150,
  maxEpisode: MAX_EPISODE_MINUTES,
  genres: [],
  language: "any",
  moods: [],
  yearFrom: FIRST_YEAR,
  yearTo: CURRENT_YEAR,
  onlyUnwatched: true,
};

// Films that are not out yet are never picked, whatever the filters say.
const filterMovies = (movies: Movie[], filters: RouletteFilters, isUnreleased: (movie: Movie) => boolean) =>
  movies.filter((movie) => {
    if (isUnreleased(movie)) return false;
    if (filters.onlyUnwatched && movie.status !== "unwatched") return false;
    if (filters.type !== "all" && movie.kind !== filters.type) return false;
    // Films are held to the movie length, series to the episode length.
    if (movie.kind !== "series" && movie.runtime > filters.maxRuntime) return false;
    if (!episodeFits(movie, filters.maxEpisode)) return false;
    if (filters.genres.length && !movie.genres.some((genre) => filters.genres.includes(genre))) return false;
    if (filters.language !== "any" && movie.language !== filters.language) return false;
    if (filters.moods.length && !movie.moods.some((mood) => filters.moods.includes(mood))) return false;
    if (!inYearRange(movie.year, filters.yearFrom, filters.yearTo)) return false;
    return true;
  });

type WatchStatusFilter = "any" | "watched" | "unwatched" | "unreleased";
type WatchlistSort =
  | "added-desc"
  | "added-asc"
  | "title-asc"
  | "match-desc"
  | "runtime-asc"
  | "runtime-desc"
  | "year-desc"
  | "year-asc";

const watchlistSortOptions: WatchlistSort[] = [
  "added-desc",
  "added-asc",
  "title-asc",
  "match-desc",
  "runtime-asc",
  "runtime-desc",
  "year-desc",
  "year-asc",
];

const sortLabels: Record<WatchlistSort, string> = {
  "added-desc": "Date added (newest)",
  "added-asc": "Date added (oldest)",
  "title-asc": "Title (A–Z)",
  "match-desc": "Match %",
  "runtime-asc": "Runtime (shortest)",
  "runtime-desc": "Runtime (longest)",
  "year-desc": "Year (newest)",
  "year-asc": "Year (oldest)",
};

const sortWatchlist = (movies: Movie[], sort: WatchlistSort, profile: TasteProfile) => {
  const sorted = [...movies];
  switch (sort) {
    case "added-asc":
      return sorted.sort((a, b) => new Date(a.addedAt).getTime() - new Date(b.addedAt).getTime());
    case "title-asc":
      return sorted.sort((a, b) => a.title.localeCompare(b.title));
    case "match-desc":
      return sorted.sort((a, b) => matchScore(b, profile) - matchScore(a, profile));
    // Runtime means a film's length; a series (episode length) goes after the films either way.
    case "runtime-asc":
      return sorted.sort((a, b) => Number(a.kind === "series") - Number(b.kind === "series") || a.runtime - b.runtime);
    case "runtime-desc":
      return sorted.sort((a, b) => Number(a.kind === "series") - Number(b.kind === "series") || b.runtime - a.runtime);
    case "year-desc":
      return sorted.sort((a, b) => Number(b.year) - Number(a.year));
    case "year-asc":
      return sorted.sort((a, b) => Number(a.year) - Number(b.year));
    case "added-desc":
    default:
      return sorted.sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
  }
};

const DEFAULT_WATCHLIST_MAX_RUNTIME = 300;

type WatchTypeFilter = "all" | "movie" | "series";

type WatchlistFilters = {
  type: WatchTypeFilter;
  genres: string[];
  language: string;
  yearFrom: number;
  yearTo: number;
  status: WatchStatusFilter;
  maxRuntime: number;
  maxEpisode: number;
  sort: WatchlistSort;
};

const DEFAULT_WATCHLIST_FILTERS: WatchlistFilters = {
  type: "all",
  genres: [],
  language: "any",
  yearFrom: FIRST_YEAR,
  yearTo: CURRENT_YEAR,
  status: "any",
  maxRuntime: DEFAULT_WATCHLIST_MAX_RUNTIME,
  maxEpisode: MAX_EPISODE_MINUTES,
  sort: "added-desc",
};

type View = "tonight" | "watchlist" | "history" | "search" | "profile";
// In page order: a section slides in from the side it is on. History is a page
// inside Watchlist (opened from the clock at the top right).
const views: View[] = ["tonight", "watchlist", "history", "search", "profile"];
// The sections in the bottom bar.
type DockView = "tonight" | "watchlist" | "search";
const dockViews: DockView[] = ["tonight", "watchlist", "search"];
const dockViewFor = (view: View): DockView | null => (view === "history" ? "watchlist" : view === "profile" ? null : view);
const viewLabels: Record<View, string> = {
  tonight: "Tonight",
  watchlist: "Watchlist",
  history: "History",
  search: "Search",
  profile: "Profile",
};
const dockIcons: Record<DockView, ReactNode> = {
  tonight: <TonightIcon />,
  watchlist: <WatchlistIcon />,
  search: <SearchIcon />,
};


const viewFromHash = (): View => {
  const hash = window.location.hash.replace("#", "");
  return (views as string[]).includes(hash) ? (hash as View) : "tonight";
};

function App() {
  const [view, setView] = useState<View>(() => viewFromHash());
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MovieCandidate[]>([]);
  const [searchKind, setSearchKind] = useState<SearchKind>("any");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { user, loading: authLoading, signInProblem, clearSignInProblem, passwordRecovery, clearPasswordRecovery } =
    useAuth();
  const cloud = useCloudRoom(user?.id);
  const cloudActive = Boolean(user && cloud.room);
  const cloudMovies = useCloudMovies(user && cloud.room ? cloud.room.id : null);
  const [actionError, setActionError] = useState("");
  // The splash is skipped for people who ask their device to reduce motion.
  const [splashDone, setSplashDone] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const finishSplash = useCallback(() => setSplashDone(true), []);
  const [splashTimedOut, setSplashTimedOut] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSplashTimedOut(true), SPLASH_MAX_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // The Discover list (signed out, or the Discover mode) and its posters are in.
  // The watchlist roulette's first posters (or the best pick's poster) are in.
  const [postersReady, setPostersReady] = useState(false);
  const installApp = useInstallPrompt();
  const showSetup = Boolean(user) && !cloud.room;
  const [welcomed, setWelcomed] = useState(wasWelcomed);
  const welcomePosters = useWelcomePosters(hasSupabase && !welcomed && !user);
  const myName = user ? (cloud.members.find((member) => member.userId === user.id)?.displayName ?? displayNameFor(user)) : "";
  const movies = cloudMovies.movies;
  const release = useReleaseStatus(movies, cloudActive);
  const members = useMemo<Member[]>(
    () => cloud.members.map((member) => ({ id: member.userId, displayName: member.displayName })),
    [cloud.members],
  );

  useEffect(() => {
    if (signInProblem || passwordRecovery) setAccountOpen(true);
  }, [signInProblem, passwordRecovery]);
  const [trailerMovie, setTrailerMovie] = useState<{ title: string; trailerUrl?: string } | null>(null);
  const [ratingMovie, setRatingMovie] = useState<Movie | null>(null);
  const [viewMovieId, setViewMovieId] = useState<string | null>(null);
  // A search result opened in a preview window.
  const [previewCandidate, setPreviewCandidate] = useState<MovieCandidate | null>(null);
  const [filters, setFilters] = useState<RouletteFilters>(DEFAULT_ROULETTE_FILTERS);
  const [watchlistFilters, setWatchlistFilters] = useState<WatchlistFilters>(DEFAULT_WATCHLIST_FILTERS);

  // Signed out, Watchlist and Profile open greyed-out previews; History is not
  // reachable. Wait for the session check first so a signed-in person opening
  // #history is not bounced to Tonight.
  const activeView: View = user || authLoading || view !== "history" ? view : "tonight";

  // The section slides in from the side it is on (not for reduced motion, nor the first load).
  const mainRef = useRef<HTMLElement>(null);
  const shownView = useRef<View>(activeView);
  useEffect(() => {
    const previous = shownView.current;
    shownView.current = activeView;
    const main = mainRef.current;
    if (previous === activeView || !main || typeof main.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = views.indexOf(activeView) > views.indexOf(previous) ? 28 : -28;
    main.animate(
      [
        { opacity: 0, transform: `translateX(${from}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [activeView]);


  // Swiping sideways moves between the sections in the bottom bar (only when signed in).
  const swipe = useSwipeNavigation((direction) => {
    if (!user) return;
    const current = dockViewFor(activeView);
    if (!current) return;
    const next = dockViews[dockViews.indexOf(current) + direction];
    if (next) setView(next);
  });

  useEffect(() => {
    if (window.location.hash.replace("#", "") !== activeView) {
      window.location.hash = activeView;
    }
  }, [activeView]);

  useEffect(() => {
    const onHashChange = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!user || !trimmed) {
      setSearchResults([]);
      setSearchError("");
      setSearchLoading(false);
      return;
    }

    const instantSuggestions = hasMovieProxy
      ? getCachedMovieSuggestions(trimmed, searchKind)
      : demoCandidates.filter((movie) => movie.title.toLowerCase().includes(trimmed.toLowerCase()));
    setSearchResults(instantSuggestions);
    setSearchError("");

    let active = true;
    const timeout = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError("");
      try {
        if (hasMovieProxy) {
          const proxyResults = await searchMovies(trimmed, searchKind);
          if (active) {
            const mergedResults = [...proxyResults, ...getCachedMovieSuggestions(trimmed, searchKind)].filter(
              (movie, index, all) =>
                all.findIndex((item) => item.tvdbId === movie.tvdbId && item.kind === movie.kind && item.title === movie.title) === index,
            );
            setSearchResults(mergedResults.slice(0, 8));
          }
        } else {
          const demoResults = demoCandidates.filter((movie) => movie.title.toLowerCase().includes(trimmed.toLowerCase()));
          if (active) setSearchResults(demoResults);
        }
      } catch {
        const fallback = demoCandidates.filter((movie) => movie.title.toLowerCase().includes(trimmed.toLowerCase()));
        if (active) {
          setSearchResults(fallback);
          setSearchError("Search stumbled, so demo picks are showing instead.");
        }
      } finally {
        if (active) setSearchLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [query, movies, searchKind, user]);

  const genres = useMemo(
    () => [...new Set(movies.flatMap((movie) => movie.genres))].sort((a, b) => a.localeCompare(b)),
    [movies],
  );
  const languages = useMemo(
    () =>
      [...new Set(movies.map((movie) => movie.language).filter((code): code is string => Boolean(code)))].sort((a, b) =>
        languageName(a).localeCompare(languageName(b)),
      ),
    [movies],
  );
  const profile = useMemo(() => calculateTasteProfile(movies), [movies]);
  // Sorting is not a filter, so it does not count as "filtering" the list.
  const watchlistFiltersActive =
    watchlistFilters.type !== "all" ||
    watchlistFilters.genres.length > 0 ||
    watchlistFilters.language !== "any" ||
    watchlistFilters.yearFrom > FIRST_YEAR ||
    watchlistFilters.yearTo < CURRENT_YEAR ||
    watchlistFilters.status !== "any" ||
    watchlistFilters.maxRuntime !== DEFAULT_WATCHLIST_MAX_RUNTIME ||
    watchlistFilters.maxEpisode !== MAX_EPISODE_MINUTES;
  const filteredWatchlist = useMemo(() => {
    const f = watchlistFilters;
    const filtered = movies.filter((movie) => {
      if (f.type !== "all" && movie.kind !== f.type) return false;
      if (f.genres.length && !movie.genres.some((genre) => f.genres.includes(genre))) return false;
      if (f.language !== "any" && movie.language !== f.language) return false;
      if (!inYearRange(movie.year, f.yearFrom, f.yearTo)) return false;
      if (f.status === "unreleased") {
        if (!release.isUnreleased(movie)) return false;
      } else if (f.status !== "any" && movie.status !== f.status) return false;
      // Films are held to the movie length, series to the episode length.
      if (movie.kind !== "series" && movie.runtime > f.maxRuntime) return false;
      if (!episodeFits(movie, f.maxEpisode)) return false;
      return true;
    });
    return sortWatchlist(filtered, f.sort, profile);
  }, [movies, watchlistFilters, profile, release]);
  const watchlistSummary = [
    watchlistFilters.type === "all" ? "Movies and series" : watchlistFilters.type === "movie" ? "Movies only" : "Series only",
    watchlistFilters.language === "any" ? "Any language" : languageName(watchlistFilters.language),
    yearSummary(watchlistFilters.yearFrom, watchlistFilters.yearTo, FIRST_YEAR, CURRENT_YEAR),
    listSummary(watchlistFilters.genres, "Any genre"),
    watchlistFilters.status === "any"
      ? "Any status"
      : watchlistFilters.status === "watched"
        ? "Watched"
        : watchlistFilters.status === "unreleased"
          ? "Not out yet"
          : "Unwatched",
    watchlistFilters.maxRuntime >= DEFAULT_WATCHLIST_MAX_RUNTIME ? "Any length" : `Up to ${watchlistFilters.maxRuntime} min`,
    ...(watchlistFilters.maxEpisode < MAX_EPISODE_MINUTES ? [`Episodes up to ${watchlistFilters.maxEpisode} min`] : []),
    `Sort: ${sortLabels[watchlistFilters.sort]}`,
  ].join(" · ");
  const moviesByMatch = useMemo(
    () =>
      movies
        .filter((movie) => movie.status === "unwatched" && !release.isUnreleased(movie))
        .sort((a, b) => matchScore(b, profile) - matchScore(a, profile)),
    [movies, profile, release],
  );
  const bestTonight = moviesByMatch[0];
  const rouletteMovies = useMemo(
    () => filterMovies(movies, filters, release.isUnreleased).sort((a, b) => matchScore(b, profile) - matchScore(a, profile)),
    [movies, filters, profile, release],
  );

  // What the first screen needs before the splash screen goes away: signed in, the
  // room and its watchlist, plus on Tonight the best match's poster and the roulette's.
  const firstScreenReady = (() => {
    if (authLoading) return false;
    // A first visit also waits for the welcome screen's posters.
    if (!user) return !hasSupabase || welcomed || welcomePosters.ready;
    if (!cloud.checked || (cloud.room && !cloudMovies.loaded)) return false;
    if (activeView !== "tonight" || !cloud.room) return true;
    return postersReady;
  })();

  const preloadStarted = useRef(false);
  useEffect(() => {
    if (splashDone || preloadStarted.current || !cloud.room || !cloudMovies.loaded) return;
    preloadStarted.current = true;
    preloadImages([bestTonight?.posterUrl, ...postersInView(rouletteMovies)]).then(() => setPostersReady(true));
  }, [splashDone, cloud.room, cloudMovies.loaded, bestTonight, rouletteMovies]);
  const viewMovie = viewMovieId ? movies.find((movie) => movie.id === viewMovieId) : undefined;
  const watchedMovies = useMemo(
    () =>
      movies
        .filter((movie) => movie.status === "watched")
        .sort((a, b) => new Date(b.watchedAt ?? b.addedAt).getTime() - new Date(a.watchedAt ?? a.addedAt).getTime()),
    [movies],
  );


  // ---------- Tonight: spinning in place ----------
  const { source, dealing, pick, deal, land, reset: resetDeal } = useDeal<Movie | DiscoverItem>();
  const [pickOpen, setPickOpen] = useState(false);
  // A "Something new" pick that has since been added to the watchlist.
  const [addedId, setAddedId] = useState("");
  const openSignIn = hasSupabase ? () => setAccountOpen(true) : undefined;
  const discover = useDiscover({
    preferred: preferredFilters(preferencesOf(user)),
    enabled: !authLoading,
    signedIn: Boolean(user),
    saved: user ? movies : undefined,
    onSignIn: openSignIn,
  });
  // Whether the poster is turned over to show the filters.
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    if (!source) setFlipped(false);
  }, [source]);

  const awaiting = useRef(false);
  const spinFrom = (next: SpinSource) => {
    setPickOpen(false);
    setFlipped(false);
    // "Something new" tapped before its films arrived: deal as soon as they do.
    awaiting.current = next === "new" && discover.loading;
    deal(next, next === "list" ? rouletteMovies : discover.loading ? [] : discover.items);
  };
  useEffect(() => {
    if (!awaiting.current || source !== "new" || discover.loading) return;
    awaiting.current = false;
    deal("new", discover.items);
  }, [source, discover.loading, discover.items, deal]);

  // The pick belongs to the list that is chosen; choosing the other starts afresh.
  const shownPick = pick && pick.source === source ? pick : null;
  const listPick = shownPick?.source === "list" ? movies.find((movie) => movie.id === shownPick.winner.id) : undefined;
  const newPick = shownPick?.source === "new" ? (shownPick.winner as DiscoverItem) : undefined;
  const picked = listPick ?? newPick;
  const lengthAndGenres = (movie: { genres: string[] } & Parameters<typeof lengthText>[0]) =>
    [lengthText(movie), movie.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ");

  const heroCard: HeroCard | undefined = picked
    ? {
        title: picked.title,
        posterUrl: picked.posterUrl,
        label: listPick ? "From our list" : addedId === picked.id ? "Added to our list" : "Something new",
        meta: listPick ? lengthAndGenres(listPick) : [picked.year, picked.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · "),
      }
    : !source && user && bestTonight
      ? {
          title: bestTonight.title,
          posterUrl: bestTonight.posterUrl,
          label: `Best for us tonight · ${matchScore(bestTonight, profile)}% match`,
          meta: lengthAndGenres(bestTonight),
        }
      : undefined;

  const heroNote: HeroNote =
    source === "list"
      ? rouletteMovies.length
        ? { title: "Ready to spin" }
        : { title: "No titles match", body: "Loosen a filter and try again." }
      : source === "new"
        ? discover.loading
          ? { title: `Finding ${discover.word}...` }
          : discover.failed
            ? { title: `Couldn't load ${discover.word}`, body: "Check your connection and try again.", action: "Try again", onAction: discover.retry }
            : discover.items.length
              ? { title: "Ready to spin" }
              : { title: `No ${discover.word} match`, body: "Widen the years or loosen a filter and try again." }
        : !user
          ? { title: "Best for us tonight", body: "Sign in to see your top match from the watchlist you share.", locked: true }
          : { title: "Your watchlist is empty", body: "Use Search to add your first movie or series. Your partner will see it too." };

  const changeFilters = (patch: Partial<RouletteFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const listRows: FilterRow[] = [
    {
      id: "type",
      label: "Type",
      value: filters.type === "all" ? "Any" : filters.type === "movie" ? "Movies" : "Series",
      changed: filters.type !== DEFAULT_ROULETTE_FILTERS.type,
      options: [
        { value: "all", label: "Movies and series" },
        { value: "movie", label: "Movies only" },
        { value: "series", label: "Series only" },
      ],
      selected: filters.type,
      onPick: (type) => changeFilters({ type: type as RouletteFilters["type"] }),
    },
    {
      id: "language",
      label: "Language",
      value: filters.language === "any" ? "Any" : languageName(filters.language),
      changed: filters.language !== DEFAULT_ROULETTE_FILTERS.language,
      options: [{ value: "any", label: "Any language" }, ...languages.map((code) => ({ value: code, label: languageName(code) }))],
      selected: filters.language,
      onPick: (language) => changeFilters({ language }),
    },
    {
      id: "years",
      label: "Years",
      value: yearSummary(filters.yearFrom, filters.yearTo, FIRST_YEAR, CURRENT_YEAR),
      changed: filters.yearFrom !== DEFAULT_ROULETTE_FILTERS.yearFrom || filters.yearTo !== DEFAULT_ROULETTE_FILTERS.yearTo,
      detail: (
        <YearRange from={filters.yearFrom} to={filters.yearTo} years={ALL_YEARS} onChange={(yearFrom, yearTo) => changeFilters({ yearFrom, yearTo })} />
      ),
    },
    {
      id: "length",
      label: filters.type === "series" ? "Episode length" : "Length",
      value:
        filters.type === "series"
          ? episodeText(filters.maxEpisode)
          : filters.type === "movie" || filters.maxEpisode >= MAX_EPISODE_MINUTES
            ? `Up to ${filters.maxRuntime} min`
            : `${filters.maxRuntime} min · ${filters.maxEpisode}/ep`,
      changed:
        (filters.type !== "series" && filters.maxRuntime !== DEFAULT_ROULETTE_FILTERS.maxRuntime) ||
        (filters.type !== "movie" && filters.maxEpisode !== DEFAULT_ROULETTE_FILTERS.maxEpisode),
      detail: (
        <LengthFilter
          film={
            filters.type === "series"
              ? undefined
              : { value: filters.maxRuntime, min: 80, max: 190, onChange: (maxRuntime) => changeFilters({ maxRuntime }) }
          }
          episode={
            filters.type === "movie"
              ? undefined
              : {
                  value: filters.maxEpisode,
                  min: MIN_EPISODE_MINUTES,
                  max: MAX_EPISODE_MINUTES,
                  onChange: (maxEpisode) => changeFilters({ maxEpisode }),
                }
          }
        />
      ),
    },
    {
      id: "genre",
      label: "Genre",
      value: listSummary(filters.genres, "Any"),
      changed: filters.genres.length > 0,
      detail: (
        <ChipSelect
          label="Genre"
          options={genres.map((genre) => ({ value: genre, label: genre }))}
          selected={filters.genres}
          max={MAX_GENRES}
          onChange={(selectedGenres) => changeFilters({ genres: selectedGenres })}
        />
      ),
    },
    {
      id: "mood",
      label: "Mood",
      value: listSummary(filters.moods.map((mood) => moodLabels[mood]), "Any"),
      changed: filters.moods.length > 0,
      detail: (
        <ChipSelect
          label="Mood"
          options={moods.map((mood) => ({ value: mood, label: moodLabels[mood] }))}
          selected={filters.moods}
          onChange={(selectedMoods) => changeFilters({ moods: selectedMoods as Mood[] })}
        />
      ),
    },
    {
      id: "seen",
      label: "Watched",
      value: filters.onlyUnwatched ? "Unwatched only" : "Include watched",
      changed: filters.onlyUnwatched !== DEFAULT_ROULETTE_FILTERS.onlyUnwatched,
      options: [
        { value: "unwatched", label: "Unwatched only" },
        { value: "all", label: "Include watched" },
      ],
      selected: filters.onlyUnwatched ? "unwatched" : "all",
      onPick: (choice) => changeFilters({ onlyUnwatched: choice === "unwatched" }),
    },
  ];

  // Each saved TVDB movie is checked once per device: the movie service fills in
  // a missing original language, corrects a wrong one, and supplies the English
  // title to show small under a foreign film's own title.
  const checkedLanguages = useRef(readCheckedLanguages());
  const triedLanguages = useRef(new Set<string>());
  const { movies: savedMovies, updateInfo } = cloudMovies;
  useEffect(() => {
    if (!cloudActive) return;
    const pending = savedMovies.filter(
      (movie) => movie.tvdbId && !checkedLanguages.current.has(movie.id) && !triedLanguages.current.has(movie.id),
    );
    if (!pending.length) return;
    pending.forEach((movie) => triedLanguages.current.add(movie.id));
    (async () => {
      for (const movie of pending) {
        if (!movie.tvdbId) continue;
        const info = await fetchMovieInfo(movie.tvdbId, movie.kind);
        if (!info.language && !info.englishTitle && !info.imdbId && !info.checked) continue; // Try again on a later visit.

        const patch: {
          language?: string;
          englishTitle?: string | null;
          title?: string;
          imdbId?: string | null;
          trailerUrl?: string | null;
          seasons?: number;
          seriesStatus?: string;
        } = {};
        // An unconfirmed (TVDB-only) language may fill a gap but never overwrites a stored one.
        if (info.language && info.language !== movie.language && (info.checked || !movie.language)) {
          patch.language = info.language;
        }
        if (info.englishTitle && info.englishTitle !== movie.englishTitle) patch.englishTitle = info.englishTitle;
        if (info.imdbId && info.imdbId !== movie.imdbId) patch.imdbId = info.imdbId;
        if (movie.kind === "series") {
          if (info.seasons && info.seasons !== movie.seasons) patch.seasons = info.seasons;
          if (info.seriesStatus && info.seriesStatus !== movie.seriesStatus) patch.seriesStatus = info.seriesStatus;
          // A full answer about the series is the final word: anything it does not have
          // (an English title, an IMDb link, a trailer) was picked up from a film with the
          // same id, so it is cleared.
          if (info.checked && info.title) {
            if ((info.englishTitle ?? null) !== (movie.englishTitle ?? null)) patch.englishTitle = info.englishTitle ?? null;
            if ((info.imdbId ?? null) !== (movie.imdbId ?? null)) patch.imdbId = info.imdbId ?? null;
            if ((info.trailerUrl ?? null) !== (movie.trailerUrl ?? null)) patch.trailerUrl = info.trailerUrl ?? null;
          }
        }
        // Swap in an English trailer when the saved one is something else (e.g. French).
        if (info.trailerUrl && /^en/i.test(info.trailerLanguage ?? "") && info.trailerUrl !== movie.trailerUrl) {
          patch.trailerUrl = info.trailerUrl;
        }
        // Saved under its English name but the film has its own: use the film's own.
        if (info.title && info.englishTitle && titleKey(movie.title) === titleKey(info.englishTitle) && titleKey(info.title) !== titleKey(movie.title)) {
          patch.title = info.title;
        }
        if (Object.keys(patch).length) await updateInfo(movie.id, patch);

        if (!info.checked) continue; // Language not confirmed yet: look again on a later visit.
        checkedLanguages.current.add(movie.id);
        writeCheckedLanguages(checkedLanguages.current);
      }
    })();
  }, [cloudActive, savedMovies, updateInfo]);

  // ---------- Getting started ----------
  // Signed out and just past the welcome screen: point out "Something new".
  const [coach, setCoach] = useState(false);
  const showWelcome = hasSupabase && !authLoading && !user && !welcomed && !signInProblem && !accountOpen;
  useEffect(() => {
    if (!user) return;
    rememberWelcomed();
    setWelcomed(true);
    setCoach(false);
  }, [user]);

  // Who is being walked through setup. Held here because creating their room,
  // part of the way through, would otherwise look like they were already set up.
  const [onboardingFor, setOnboardingFor] = useState<string | null>(null);
  useEffect(() => {
    if (!user || !cloud.checked || cloud.loading || cloud.error || isOnboarded(user)) return;
    if (cloud.room && !hasStartedOnboarding(user)) return;
    setOnboardingFor(user.id);
  }, [user, cloud.checked, cloud.loading, cloud.error, cloud.room]);
  const onboarding = Boolean(user && onboardingFor === user.id && isAdultConfirmed(user));

  // Behind the welcome screen, get the first "Something new" posters ready.
  useEffect(() => {
    if (showWelcome) void preloadImages(discover.items.slice(0, 8).map((item) => item.posterUrl));
  }, [showWelcome, discover.items]);

  const reportFailure = (result: { ok: true } | { ok: false; message: string }) => {
    if (!result.ok) setActionError(result.message);
  };

  const updateMovie = (movieId: string, updater: (movie: Movie) => Movie) => {
    const current = movies.find((movie) => movie.id === movieId);
    if (!current) return;
    const next = updater(current);
    if (next.status !== current.status || next.watchedAt !== current.watchedAt) {
      setActionError("");
      cloudMovies.setStatus(movieId, next.status, next.watchedAt).then(reportFailure);
    }
  };

  // Resolves to true when the title was added.
  const addMovie = (candidate: MovieCandidate): Promise<boolean> => {
    const exists = movies.some((movie) => isSameItem(movie, candidate));
    if (exists) {
      setSearchError("That one is already on your couch list.");
      return Promise.resolve(false);
    }
    if (!user) return Promise.resolve(false);

    setActionError("");
    rememberRelease(candidate);
    return cloudMovies.add(candidate, user.id).then((result) => {
      reportFailure(result);
      if (result.ok) {
        setQuery("");
        setSearchResults([]);
      }
      return result.ok;
    });
  };

  const removeMovie = (movieId: string, onRemoved?: () => void) => {
    const movie = movies.find((item) => item.id === movieId);
    if (!movie) return;
    if (!window.confirm(`Remove "${movie.title}" from the watchlist? This also deletes its ratings and history.`)) {
      return;
    }
    setActionError("");
    onRemoved?.();
    cloudMovies.remove(movieId).then(reportFailure);
  };

  return (
    <>
    <div
      className={activeView === "tonight" ? "app-shell fit-screen" : "app-shell"}
      inert={!splashDone || Boolean(user && !isAdultConfirmed(user)) || showWelcome || onboarding}
      {...swipe}
    >
      <header className="topbar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 256 256" aria-hidden="true">
            <path d="M120 122C94 62 34 57 30 105C24 153 78 169 120 122C168 69 224 80 226 140C228 203 161 210 120 122Z" fill="none" stroke="var(--accent)" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h1 className="wordmark">
            <Wordmark className="wordmark-art" />
          </h1>
        </div>
        <div className="topbar-actions">
          {hasSupabase && !user && activeView === "tonight" && (
            <button className="signin-button" onClick={() => setAccountOpen(true)}>
              Sign in
            </button>
          )}
          {user && (activeView === "watchlist" || activeView === "history") && (
            <button
              type="button"
              className={activeView === "history" ? "history-button active" : "history-button"}
              aria-label={activeView === "history" ? "Back to the watchlist" : "History"}
              aria-pressed={activeView === "history"}
              onClick={() => setView(activeView === "history" ? "watchlist" : "history")}
            >
              <HistoryIcon />
            </button>
          )}
          {activeView !== "profile" && (
            <button type="button" className="profile-button" aria-label="Open profile" onClick={() => setView("profile")}>
              <Avatar size={32} />
            </button>
          )}
        </div>
      </header>

      <main
        ref={mainRef}
        className={activeView === "profile" ? "view profile-view" : "view"}
        aria-label={`${viewLabels[activeView]} view`}
      >
        {actionError && (
          <p className="auth-message error" role="alert">
            {actionError}
          </p>
        )}
        {showSetup && activeView !== "profile" && (
          <section className="panel setup-panel">
            <h2>{cloud.loading ? "Loading your room..." : "Set up your room"}</h2>
            {!cloud.loading && (
              <>
                <p>Create a room, or join your partner's with an invite code, to start your shared watchlist.</p>
                {cloud.error && <p className="auth-message error">{cloud.error}</p>}
                <button className="primary-button" onClick={() => setRoomOpen(true)}>
                  Set up room
                </button>
              </>
            )}
          </section>
        )}
        {cloudActive && cloudMovies.error && <p className="auth-message error">{cloudMovies.error}</p>}
        {!authLoading && !showSetup && (
          // Kept in place while on other tabs, so a spin's pick is still there on return.
          <div className="tonight-screen" hidden={activeView !== "tonight"}>
            <TonightBar onReset={source && !dealing ? resetDeal : undefined} />
            <TonightHome
              card={heroCard}
              note={heroNote}
              onOpenCard={() => {
                if (shownPick) setPickOpen(true);
                else if (bestTonight) setViewMovieId(bestTonight.id);
              }}
              filters={
                source && (
                  <FilterCard
                    key={source}
                    open={flipped}
                    rows={source === "list" ? listRows : discover.filterRows}
                    canReset={source === "list" ? JSON.stringify(filters) !== JSON.stringify(DEFAULT_ROULETTE_FILTERS) : discover.canReset}
                    onReset={source === "list" ? () => setFilters(DEFAULT_ROULETTE_FILTERS) : discover.resetFilters}
                  />
                )
              }
              flipped={flipped}
              onFlip={() => setFlipped((current) => !current)}
              source={source}
              dealing={dealing?.posters ?? null}
              onDealt={land}
              onSpin={(next) => {
                setCoach(false);
                spinFrom(next);
              }}
              coach={coach && !user && !source}
              onCoachDone={() => setCoach(false)}
              waiting={rouletteMovies.length}
              locked={!user}
              onSignIn={openSignIn}
            />
            {source === "new" && discover.sample && (
              <p className="home-sample">Showing sample picks. Live movie search isn&apos;t set up here.</p>
            )}

            {pickOpen && listPick && (
              <PickWindow
                flyFrom=".home-hero img"
                title={listPick.title}
                altTitle={altTitle(listPick.title, listPick.englishTitle)}
                posterUrl={listPick.posterUrl}
                imdbId={listPick.imdbId}
                meta={[titleMeta(listPick, " · "), listPick.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
                synopsis={listPick.synopsis}
                onClose={() => setPickOpen(false)}
              >
                {listPick.trailerUrl && <TrailerButton onClick={() => setTrailerMovie(listPick)} />}
                <button
                  onClick={() => {
                    setPickOpen(false);
                    updateMovie(listPick.id, (movie) => ({
                      ...movie,
                      status: "watched",
                      watchedAt: movie.watchedAt ?? todayIso(),
                    }));
                  }}
                >
                  {listPick.kind === "series" ? "Mark finished" : "Mark watched"}
                </button>
              </PickWindow>
            )}
            {pickOpen && newPick && (
              <DiscoverPick
                movie={newPick}
                signedIn={Boolean(user)}
                added={addedId === newPick.id}
                onSave={(candidate) => cloudMovies.add(candidate, user?.id ?? "")}
                onAdded={() => setAddedId(newPick.id)}
                onSignIn={openSignIn}
                onTrailer={setTrailerMovie}
                onClose={() => setPickOpen(false)}
              />
            )}
          </div>
        )}

        {user && !authLoading && !showSetup && activeView === "search" && (
          <section className="search-page">
            <h2>Search</h2>
            <AddMovieBar
              movies={movies}
              onPreview={setPreviewCandidate}
              query={query}
              setQuery={setQuery}
              searchLoading={searchLoading}
              searchError={searchError}
              searchResults={searchResults}
              onManual={() => setManualOpen(true)}
              onAdd={addMovie}
              searchKind={searchKind}
              onSearchKind={setSearchKind}
            />
            {!query && <p className="search-hint">Find a movie or series for your watchlist.</p>}
          </section>
        )}

        {!user && !authLoading && activeView === "search" && (
          <section className="search-page guest-search-page">
            <div className="greyed" inert aria-hidden="true">
              <h2>Search</h2>
              <div className="search-field guest-search-field">
                <SearchIcon />
                <span>Search a movie or series to add</span>
              </div>
            </div>
            <SignInCard body="Sign in to search for movies and series to add to your shared watchlist." onSignIn={openSignIn} />
          </section>
        )}

        {user && !showSetup && activeView === "watchlist" && (
          <>
            <section className="taste-strip">
              {profile.watchedCount ? (
                <>
                  <span>
                    <strong>Favorite genres</strong> {profile.favoriteGenres.join(", ")}
                  </span>
                  <span>
                    <strong>Preferred runtime</strong> {profile.preferredRuntime} min
                  </span>
                  {profile.preferredEpisodeRuntime && (
                    <span>
                      <strong>Preferred episode length</strong> {profile.preferredEpisodeRuntime} min
                    </span>
                  )}
                  <span>
                    <strong>Top moods</strong> {profile.topMoods.map((mood) => moodLabels[mood]).join(", ")}
                  </span>
                </>
              ) : (
                <span>Rate something you've watched together and this will start learning your taste.</span>
              )}
            </section>

            <FiltersSheet
              applied={watchlistFilters}
              defaults={DEFAULT_WATCHLIST_FILTERS}
              resetTo={(draft) => ({ ...DEFAULT_WATCHLIST_FILTERS, sort: draft.sort })}
              onApply={setWatchlistFilters}
              summary={watchlistSummary}
            >
              {(draft, change) => (
                <div className="filters">
                  <label>
                    Sort by
                    <select value={draft.sort} onChange={(event) => change({ sort: event.target.value as WatchlistSort })}>
                      {watchlistSortOptions.map((option) => (
                        <option key={option} value={option}>
                          {sortLabels[option]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Type
                    <select value={draft.type} onChange={(event) => change({ type: event.target.value as WatchTypeFilter })}>
                      <option value="all">Movies and series</option>
                      <option value="movie">Movies only</option>
                      <option value="series">Series only</option>
                    </select>
                  </label>
                  <label>
                    Language
                    <select value={draft.language} onChange={(event) => change({ language: event.target.value })}>
                      <option value="any">Any language</option>
                      {languages.map((code) => (
                        <option key={code} value={code}>
                          {languageName(code)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status
                    <select
                      value={draft.status}
                      onChange={(event) => change({ status: event.target.value as WatchStatusFilter })}
                    >
                      <option value="any">Any status</option>
                      <option value="unwatched">Unwatched</option>
                      <option value="watched">Watched</option>
                      <option value="unreleased">Not out yet</option>
                    </select>
                  </label>
                  <YearRange
                    from={draft.yearFrom}
                    to={draft.yearTo}
                    years={ALL_YEARS}
                    onChange={(yearFrom, yearTo) => change({ yearFrom, yearTo })}
                  />
                  {/* The slider for the kind that is filtered out is left off. */}
                  <LengthFilter
                    film={
                      draft.type === "series"
                        ? undefined
                        : {
                            value: draft.maxRuntime,
                            min: 10,
                            max: DEFAULT_WATCHLIST_MAX_RUNTIME,
                            anyAtMax: true,
                            onChange: (maxRuntime) => change({ maxRuntime }),
                          }
                    }
                    episode={
                      draft.type === "movie"
                        ? undefined
                        : {
                            value: draft.maxEpisode,
                            min: MIN_EPISODE_MINUTES,
                            max: MAX_EPISODE_MINUTES,
                            onChange: (maxEpisode) => change({ maxEpisode }),
                          }
                    }
                  />
                  <ChipSelect
                    label="Genre"
                    options={genres.map((genre) => ({ value: genre, label: genre }))}
                    selected={draft.genres}
                    max={MAX_GENRES}
                    onChange={(selectedGenres) => change({ genres: selectedGenres })}
                  />
                </div>
              )}
            </FiltersSheet>

            <section className="watchlist">
              <div className="section-heading">
                <h2>Watchlist</h2>
                <span>
                  {watchlistFiltersActive
                    ? `${filteredWatchlist.length} of ${movies.length} titles`
                    : `${movies.length} ${movies.length === 1 ? "title" : "titles"}`}
                </span>
              </div>
              {movies.length ? (
                filteredWatchlist.length ? (
                  <div className="movie-grid">
                    {filteredWatchlist.map((movie) => (
                      <MovieCard
                        key={movie.id}
                        releaseText={release.releaseText(movie)}
                        movie={movie}
                        score={matchScore(movie, profile)}
                        members={members}
                        onView={() => setViewMovieId(movie.id)}
                        onToggleWatched={() =>
                          updateMovie(movie.id, (current) => ({
                            ...current,
                            status: current.status === "watched" ? "unwatched" : "watched",
                            watchedAt: current.status === "watched" ? undefined : todayIso(),
                          }))
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="No matches" body="Try loosening a filter to see more of your watchlist." />
                )
              ) : (
                <EmptyState
                  title={cloudActive ? "Your watchlist is empty" : "No maybes yet"}
                  body={
                    cloudActive
                      ? "Use Search to add your first movie or series. Your partner will see it too."
                      : "Start with one comfort pick and one wild card. That is usually enough to get moving."
                  }
                />
              )}
            </section>
          </>
        )}

        {user && !showSetup && activeView === "history" && (
          <section className="panel history-panel">
            <div className="section-heading">
              <h2>History</h2>
              <span>
                {watchedMovies.length} {watchedMovies.length === 1 ? "title" : "titles"}
              </span>
            </div>
            {watchedMovies.length ? (
              <div className="history-list">
                {watchedMovies.map((movie) => (
                  <article key={movie.id}>
                    <img src={movie.posterUrl} alt="" />
                    <div>
                      <h3>{movie.title}</h3>
                      {altTitle(movie.title, movie.englishTitle) && (
                        <small className="alt-title">({altTitle(movie.title, movie.englishTitle)})</small>
                      )}
                      <p>
                        <span className={movie.kind === "series" ? "kind-pill" : "kind-pill movie"}>
                          {movie.kind === "series" ? "Series" : "Movie"}
                        </span>
                        {movie.kind === "series" ? "Finished " : ""}
                        {formatDate(movie.watchedAt)} • Added by {memberNameOf(members, movie.addedBy)}
                      </p>
                      {movie.kind === "series" && <small>{titleMeta(movie)}</small>}
                      <small>{ratingLine(movie, members)}</small>
                      {members
                        .filter((member) => movie.ratings[member.id]?.note)
                        .map((member) => (
                          <small key={member.id} className="history-note">
                            {member.displayName}: “{movie.ratings[member.id]?.note}”
                          </small>
                        ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState title="No history yet" body="Once a pick survives the couch vote, it will live here." />
            )}
          </section>
        )}

        {!user && !authLoading && activeView === "watchlist" && (
          <GuestWatchlist onSignIn={hasSupabase ? () => setAccountOpen(true) : undefined} />
        )}

        {activeView === "profile" && !authLoading && (
          <ProfilePage
            name={user ? myName : undefined}
            email={user?.email ?? ""}
            roomName={cloud.room?.name}
            onRoomSettings={() => setRoomOpen(true)}
            onSignOut={() => void signOut()}
            onDeleteAccount={() => setDeleteOpen(true)}
            onSignIn={hasSupabase ? () => setAccountOpen(true) : undefined}
            install={installApp}
          />
        )}
      </main>

      <TabDock
        items={dockViews.map((item) => ({ id: item, label: viewLabels[item], icon: dockIcons[item] }))}
        active={dockViewFor(activeView)}
        onSelect={(item) => {
          if (item === "tonight" && activeView === "tonight" && !dealing) resetDeal();
          setView(item as View);
        }}
      />

      {manualOpen && <ManualMovieModal onClose={() => setManualOpen(false)} onAdd={addMovie} />}
      {accountOpen && (
        <AccountModal
          recovering={passwordRecovery}
          problem={signInProblem}
          onClose={() => {
            setAccountOpen(false);
            clearSignInProblem();
            clearPasswordRecovery();
          }}
        />
      )}
      {deleteOpen && <DeleteAccountModal onClose={() => setDeleteOpen(false)} />}
      {roomOpen && user && (
        <CloudRoomModal
          userId={user.id}
          defaultName={displayNameFor(user)}
          room={cloud.room}
          members={cloud.members}
          loading={cloud.loading}
          error={cloud.error}
          refresh={cloud.refresh}
          onClose={() => setRoomOpen(false)}
        />
      )}
      {!splashDone && <SplashScreen ready={firstScreenReady || splashTimedOut} onDone={finishSplash} />}
      {user && previewCandidate && (
        <SearchPreview
          candidate={previewCandidate}
          added={movies.some((movie) => isSameItem(movie, previewCandidate))}
          onAdd={addMovie}
          onTrailer={setTrailerMovie}
          onClose={() => setPreviewCandidate(null)}
          flyFrom={`.candidate[data-key="${CSS.escape(candidateKey(previewCandidate))}"] img`}
        />
      )}
      {viewMovie && (
        <PickWindow
          heading={viewMovie.kind === "series" ? "Series details" : "Movie details"}
          title={viewMovie.title}
          altTitle={altTitle(viewMovie.title, viewMovie.englishTitle)}
          posterUrl={viewMovie.posterUrl}
          imdbId={viewMovie.imdbId}
          meta={titleMeta(viewMovie, " · ")}
          details={
            <div className="view-details">
              {release.releaseText(viewMovie) && (
                <p className="upcoming-note">
                  Not out yet ({release.releaseText(viewMovie)}). It stays off the roulette and recommendations until it is released.
                </p>
              )}
              {viewMovie.genres.length > 0 && <p className="chip-row">{viewMovie.genres.join(" · ")}</p>}
              <RatingSummary movie={viewMovie} members={members} />
              <p className="meta-row">
                <span>Added by {memberNameOf(members, viewMovie.addedBy)}</span>
                {viewMovie.language && <span>{languageName(viewMovie.language)}</span>}
                {viewMovie.moods.length > 0 && <span>{viewMovie.moods.map((mood) => moodLabels[mood]).join(", ")}</span>}
              </p>
            </div>
          }
          synopsis={viewMovie.synopsis}
          onClose={() => setViewMovieId(null)}
        >
          <button className="primary-button" onClick={() => setRatingMovie(viewMovie)}>
            Rate
          </button>
          {normalizeTrailerUrl(viewMovie.trailerUrl) && <TrailerButton onClick={() => setTrailerMovie(viewMovie)} />}
          <button
            className="remove-button"
            onClick={() => {
              const id = viewMovie.id;
              removeMovie(id, () => setViewMovieId(null));
            }}
          >
            Remove
          </button>
        </PickWindow>
      )}
      {trailerMovie && <TrailerModal movie={trailerMovie} onClose={() => setTrailerMovie(null)} />}
      {ratingMovie && (
        <RatingModal
          members={members}
          currentMemberId={user?.id}
          movie={movies.find((movie) => movie.id === ratingMovie.id) ?? ratingMovie}
          onClose={() => setRatingMovie(null)}
          onSave={(movieId, _partner, score, note) => {
            if (!user) return;
            const existing = movies.find((movie) => movie.id === movieId);
            setActionError("");
            cloudMovies.saveRating(movieId, user.id, score, note).then(async (result) => {
              reportFailure(result);
              if (result.ok && existing && existing.status !== "watched") {
                reportFailure(await cloudMovies.setStatus(movieId, "watched", existing.watchedAt ?? todayIso()));
              }
            });
          }}
        />
      )}
    </div>
    {showWelcome && (
      <Welcome
        posters={welcomePosters.posters}
        onSkip={() => {
          rememberWelcomed();
          setWelcomed(true);
          setView("tonight");
          setCoach(true);
        }}
      />
    )}
    {onboarding && user && (
      <Onboarding
        memberName={displayNameFor(user)}
        hasRoom={Boolean(cloud.room)}
        refreshRoom={cloud.refresh}
        isSaved={(candidate) => movies.some((movie) => isSameItem(movie, candidate))}
        add={(candidate) => {
          rememberRelease(candidate);
          return cloudMovies.add(candidate, user.id);
        }}
        canSpin={rouletteMovies.length > 0}
        onFinish={(next) => {
          setOnboardingFor(null);
          setView("tonight");
          if (next === "spin") spinFrom("list");
          if (next === "invite") setRoomOpen(true);
        }}
      />
    )}
    {splashDone && <AgeGate user={user} />}
    </>
  );
}

type AddMovieBarProps = {
  movies: Movie[];
  // Opens a search result in a preview window.
  onPreview: (candidate: MovieCandidate) => void;
  query: string;
  setQuery: (value: string) => void;
  searchLoading: boolean;
  searchError: string;
  searchResults: MovieCandidate[];
  onManual: () => void;
  onAdd: (candidate: MovieCandidate) => void;
  searchKind: SearchKind;
  onSearchKind: (kind: SearchKind) => void;
};

const searchKinds: { value: SearchKind; label: string }[] = [
  { value: "any", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "series", label: "Series" },
];

function TonightBar({ onReset }: { onReset?: () => void }) {
  return (
    <div className="tonight-bar">
      <div className="tonight-title">
        <h2>Tonight</h2>
        {onReset && (
          <button type="button" className="reset-button" aria-label="Back to the best match" onClick={onReset}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
              <path d="M3.5 4v4h4" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

// A stable key for a search result (also marks its poster for the preview's flight).
const candidateKey = (movie: MovieCandidate) => `${movie.kind ?? "movie"}-${movie.source}-${movie.tvdbId ?? movie.title}`;

function AddMovieBar({
  movies,
  onPreview,
  query,
  setQuery,
  searchLoading,
  searchError,
  searchResults,
  onManual,
  onAdd,
  searchKind,
  onSearchKind,
}: AddMovieBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <section className="search-shell" aria-label="Add a movie or series">
      <div className="search-field">
        <svg className="search-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="6.25" stroke="currentColor" strokeWidth="1.6" />
          <line x1="13.6" y1="13.6" x2="17.5" y2="17.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          aria-label="Search movies and series"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search a movie or series to add"
        />
        {query && (
          <button
            type="button"
            className="clear-search"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      {query && (
        <div className="search-dropdown">
          <div className="dropdown-head">
            {hasMovieProxy && (
              <div className="kind-tabs" role="group" aria-label="Look for">
                {searchKinds.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={searchKind === option.value}
                    className={searchKind === option.value ? "active" : ""}
                    onClick={() => onSearchKind(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <span className={hasMovieProxy ? "live-status" : "live-status demo"}>
              <span className="live-dot" aria-hidden="true" />
              {hasMovieProxy ? "Live search" : "Demo search"}
            </span>
          </div>
          <div className="dropdown-list">
            {searchLoading && <p className="dropdown-state">Checking the shelves...</p>}
            {searchError && <p className="dropdown-state error">{searchError}</p>}
            {!searchLoading && !searchResults.length && (
              <p className="dropdown-state">Nothing surfaced. Try another spelling, or add it manually below.</p>
            )}
            {searchResults.map((movie) => {
              const alreadyAdded = movies.some((item) => isSameItem(item, movie));
              return (
                // Tapping the result (anywhere but Add) opens its preview. Keyboard users have Add.
                <article
                  key={candidateKey(movie)}
                  data-key={candidateKey(movie)}
                  className="candidate"
                  onClick={(event) => {
                    if (!(event.target as HTMLElement).closest("button, a")) onPreview(movie);
                  }}
                >
                  <img src={movie.posterUrl} alt="" />
                  <div>
                    <h3>{movie.title}</h3>
                    <p className={movie.kind === "series" ? "wrap" : undefined}>
                      <span className={movie.kind === "series" ? "kind-pill" : "kind-pill movie"}>
                        {movie.kind === "series" ? "Series" : "Movie"}
                      </span>
                      {titleMeta(movie)}
                    </p>
                    {isUpcomingCandidate(movie) && (
                      <small className="upcoming-tag">Not out yet · {releaseLabel(movie.releaseDate, movie.year)}</small>
                    )}
                    <small>{movie.genres.join(" / ")}</small>
                  </div>
                  <button disabled={alreadyAdded} onClick={() => onAdd(movie)}>
                    {alreadyAdded ? "Added" : "Add"}
                  </button>
                </article>
              );
            })}
          </div>
          <button type="button" className="add-manual-strip" onClick={onManual}>
            + Add manually
          </button>
        </div>
      )}
    </section>
  );
}

// Who rated what, the average, and a note while someone's rating is still missing.
function RatingSummary({ movie, members }: { movie: Movie; members: Member[] }) {
  if (movie.status !== "watched") return null;
  const avg = averageRating(movie);
  const progress = ratingProgress(movie, members);
  const pending = !progress.complete;
  return (
    <>
      <div className="rating-summary">
        {members.map((member) => (
          <span key={member.id}>
            {member.displayName} {movie.ratings[member.id]?.score ?? "-"}
          </span>
        ))}
        <strong className={pending ? "pending" : undefined}>
          Avg {avg ? avg.toFixed(1) : "-"}
          {pending ? "*" : ""}
        </strong>
      </div>
      {pending && <small className="rating-pending">* Waiting for {progress.waitingFor.join(" and ")} to rate</small>}
    </>
  );
}

type MovieCardProps = {
  movie: Movie;
  score: number;
  members: Member[];
  // "Nov 2027" while the film is not out yet.
  releaseText?: string;
  onView: () => void;
  onToggleWatched: () => void;
};

// Every part of the card sits in its own row so that, across a row of cards, the
// titles, years, ratings and buttons line up exactly (see .movie-card in the styles).
function MovieCard({ movie, score, members, releaseText, onView, onToggleWatched }: MovieCardProps) {
  const isSeries = movie.kind === "series";
  const airing = isSeries && movie.seriesStatus === "Continuing";
  // Ratings show on the card only once everyone has rated; until then the
  // View window has them, with who is still to rate.
  const fullyRated = movie.status === "watched" && ratingProgress(movie, members).complete;
  const alt = altTitle(movie.title, movie.englishTitle);
  return (
    // Tapping anywhere on the card opens the same window as View, except on the buttons.
    // (Keyboard users have the View button.)
    <article
      className="movie-card"
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest("button, a")) onView();
      }}
    >
      <div className="poster-wrap">
        <img src={movie.posterUrl} alt="" loading="lazy" />
        {releaseText ? (
          <em className="upcoming-badge">Not out yet</em>
        ) : (
          airing && <em className="airing-badge">Airing</em>
        )}
        <em className={isSeries ? "kind-badge" : "kind-badge movie"}>{isSeries ? "Series" : "Movie"}</em>
        <span>{score}%</span>
      </div>
      <h3 className="card-title">{movie.title}</h3>
      {alt && <p className="alt-title card-alt">({alt})</p>}
      <p className="card-meta">{cardMeta(movie)}</p>
      {fullyRated && (
        <div className="card-rating">
          <RatingSummary movie={movie} members={members} />
        </div>
      )}
      <div className="card-actions">
        <div className="card-buttons">
          <button onClick={onView}>View</button>
          <button className={movie.status === "watched" ? "status watched" : "status"} onClick={onToggleWatched}>
            {movie.status === "watched" ? (isSeries ? "Finished" : "Watched") : isSeries ? "Mark finished" : "Mark watched"}
          </button>
        </div>
      </div>
    </article>
  );
}

function ManualMovieModal({ onClose, onAdd }: { onClose: () => void; onAdd: (movie: MovieCandidate) => void }) {
  const [selectedMoods, setSelectedMoods] = useState<Mood[]>(["cozy"]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const movie: MovieCandidate = {
      source: "manual",
      title: String(form.get("title") || "Untitled pick"),
      year: String(form.get("year") || "TBA"),
      runtime: Number(form.get("runtime") || 100),
      genres: String(form.get("genres") || "Drama")
        .split(",")
        .map((genre) => genre.trim())
        .filter(Boolean)
        .slice(0, 4),
      moods: selectedMoods.length ? selectedMoods : ["low-effort"],
      synopsis: String(form.get("synopsis") || "A private pick added by the room."),
      posterUrl: String(form.get("posterUrl") || "/poster-placeholder.svg"),
      trailerUrl: normalizeTrailerUrl(String(form.get("trailerUrl") || "")),
      language: String(form.get("language") || "") || undefined,
    };
    onAdd(movie);
    onClose();
  };

  return (
    <Modal title="Add a private pick" onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        <label>
          Title
          <input name="title" required placeholder="Before Sunrise" />
        </label>
        <div className="form-split">
          <label>
            Year
            <input name="year" placeholder="1995" />
          </label>
          <label>
            Runtime
            <input name="runtime" type="number" min="1" placeholder="101" />
          </label>
        </div>
        <label>
          Genres
          <input name="genres" placeholder="Romance, Drama" />
        </label>
        <label>
          Language
          <select name="language" defaultValue="">
            <option value="">Not sure</option>
            {DISCOVER_LANGUAGES.filter((language) => language.code !== "any").map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Synopsis
          <textarea name="synopsis" rows={4} placeholder="Why this belongs in the maybe pile." />
        </label>
        <label>
          Poster URL
          <input name="posterUrl" placeholder="Leave blank for a cozy placeholder" />
        </label>
        <label>
          YouTube embed URL
          <input name="trailerUrl" placeholder="https://www.youtube.com/embed/..." />
        </label>
        <div className="mood-checks">
          {moods.map((mood) => (
            <label key={mood}>
              <input
                type="checkbox"
                checked={selectedMoods.includes(mood)}
                onChange={(event) =>
                  setSelectedMoods((current) =>
                    event.target.checked ? [...current, mood] : current.filter((item) => item !== mood),
                  )
                }
              />
              {moodLabels[mood]}
            </label>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="submit">
            Add movie
          </button>
        </div>
      </form>
    </Modal>
  );
}

const RATING_MAX = 10;

function ScorePicker({ value, onChange, label }: { value: number | null; onChange: (score: number) => void; label: string }) {
  return (
    <div className="score-picker" role="radiogroup" aria-label={label}>
      {Array.from({ length: RATING_MAX }, (_, index) => index + 1).map((score) => (
        <button
          key={score}
          type="button"
          role="radio"
          aria-checked={value === score}
          className={value === score ? "active" : ""}
          onClick={() => onChange(score)}
        >
          {score}
        </button>
      ))}
    </div>
  );
}

function RatingModal({
  members,
  currentMemberId,
  movie,
  onClose,
  onSave,
}: {
  members: Member[];
  currentMemberId?: MemberId;
  movie: Movie;
  onClose: () => void;
  onSave: (movieId: string, partner: MemberId, score: number, note: string) => void;
}) {
  // You can only rate for yourself; everyone else's rating is read-only.
  const editable = (member: Member) => !currentMemberId || member.id === currentMemberId;
  const editableMembers = members.filter(editable);

  const [drafts, setDrafts] = useState<Record<MemberId, { score: number | null; note: string }>>(() =>
    Object.fromEntries(
      editableMembers.map((member) => [
        member.id,
        { score: movie.ratings[member.id]?.score ?? null, note: movie.ratings[member.id]?.note ?? "" },
      ]),
    ),
  );

  const changed = (member: Member) => {
    const draft = drafts[member.id];
    const existing = movie.ratings[member.id];
    return draft.score !== null && (draft.score !== existing?.score || draft.note.trim() !== (existing?.note ?? ""));
  };
  const canSave = editableMembers.some(changed);

  const updateDraft = (id: MemberId, patch: Partial<{ score: number | null; note: string }>) =>
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }));

  const save = () => {
    editableMembers.filter(changed).forEach((member) => {
      onSave(movie.id, member.id, drafts[member.id].score as number, drafts[member.id].note);
    });
    onClose();
  };

  return (
    <Modal title={`Rate ${movie.title}`} onClose={onClose}>
      <div className="rating-modal">
        {members.map((member) => {
          const isYou = member.id === currentMemberId;
          if (!editable(member)) {
            const theirs = movie.ratings[member.id];
            return (
              <div key={member.id} className="partner-rating">
                <div>
                  <h3>{member.displayName}</h3>
                  <span>{theirs ? `${theirs.score}/${RATING_MAX}` : "Not rated yet"}</span>
                </div>
                {theirs?.note && <p className="rating-note">“{theirs.note}”</p>}
              </div>
            );
          }

          const draft = drafts[member.id];
          return (
            <div key={member.id} className="partner-rating">
              <div>
                <h3>{isYou ? `${member.displayName} (you)` : member.displayName}</h3>
                <span>{draft.score ? `${draft.score}/${RATING_MAX}` : "Pick a score"}</span>
              </div>
              <ScorePicker
                value={draft.score}
                label={`${member.displayName}'s score out of ${RATING_MAX}`}
                onChange={(score) => updateDraft(member.id, { score })}
              />
              <textarea
                value={draft.note}
                rows={3}
                onChange={(event) => updateDraft(member.id, { note: event.target.value })}
                placeholder="Add a note (everyone in the room can read it)"
              />
            </div>
          );
        })}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="button" disabled={!canSave} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

function TrailerModal({ movie, onClose }: { movie: { title: string; trailerUrl?: string }; onClose: () => void }) {
  const src = normalizeTrailerUrl(movie.trailerUrl);
  return (
    <Modal title={`${movie.title} trailer`} onClose={onClose} wide centered>
      {src ? (
        <div className="trailer-frame">
          <iframe
            src={src}
            title={`${movie.title} trailer`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      ) : (
        <EmptyState title="No trailer yet" body="This pick is still perfectly allowed on the couch." />
      )}
    </Modal>
  );
}

function AccountModal({
  recovering,
  problem,
  onClose,
}: {
  recovering: boolean;
  problem: SignInProblem;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot" | "code">(problem?.mode ?? "signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem?.message ?? "");
  const [notice, setNotice] = useState("");
  // The email a reset was sent to (the code step needs it).
  const [resetEmail, setResetEmail] = useState("");
  const [adult, setAdult] = useState(false);
  // "Continue with Google" was pressed with the age box not ticked.
  const [missingTick, setMissingTick] = useState(false);

  const switchMode = (next: "signin" | "signup" | "forgot" | "code") => {
    setMode(next);
    setError("");
    setNotice("");
  };

  if (recovering) {
    const submitNewPassword = async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const password = String(new FormData(event.currentTarget).get("password") || "");

      setBusy(true);
      setError("");
      const result = await updatePassword(password);
      setBusy(false);

      if (!result.ok) {
        setError(result.message);
        return;
      }
      onClose();
    };

    return (
      <Modal title="Choose a new password" onClose={onClose}>
        <form className="modal-form" onSubmit={submitNewPassword}>
          <label>
            New password
            <input
              name="password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="At least 6 characters"
            />
          </label>
          {error && <p className="auth-message error">{error}</p>}
          <div className="modal-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "One moment..." : "Save new password"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  const continueWithGoogle = async () => {
    rememberAgeTick();
    setBusy(true);
    setError("");
    setNotice("");
    const result = await signInWithGoogle();
    // On success the browser is already on its way to Google.
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const emailValue = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");

    setBusy(true);
    setError("");
    setNotice("");

    if (mode === "forgot") {
      const result = await requestPasswordReset(emailValue);
      setBusy(false);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setResetEmail(emailValue);
      setMode("code");
      setNotice(
        `If ${emailValue} has an account, an email is on its way. Type its code below. If it only has a link, open the link in this same browser.`,
      );
      return;
    }

    if (mode === "code") {
      // A good code fires the recovery event, which swaps this window for "Choose a new password".
      const result = await verifyResetCode(resetEmail, String(form.get("code") || ""));
      setBusy(false);
      if (!result.ok) setError(result.message);
      return;
    }

    const result =
      mode === "signup"
        ? await signUpWithEmail(emailValue, password, String(form.get("displayName") || ""))
        : await signInWithEmail(emailValue, password);
    setBusy(false);

    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.needsEmailConfirmation) {
      setNotice("Check your email for a confirmation link, then come back and sign in.");
      return;
    }
    onClose();
  };

  const resendReset = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    const result = await requestPasswordReset(resetEmail);
    setBusy(false);
    if (result.ok) setNotice("Sent another email. Use the newest one.");
    else setError(result.message);
  };

  const googleButton = (
    <>
    <label className={missingTick ? "toggle-row age-check missing" : "toggle-row age-check"}>
      <input
        type="checkbox"
        checked={adult}
        aria-invalid={missingTick}
        onChange={(event) => {
          setAdult(event.target.checked);
          setMissingTick(false);
        }}
      />
      I'm 18 or older
    </label>
    {missingTick && (
      <p className="auth-message error" role="alert">
        {AGE_REQUIRED}
      </p>
    )}
    <button
      className="google-button"
      type="button"
      disabled={busy}
      onClick={() => {
        if (adult) void continueWithGoogle();
        else setMissingTick(true);
      }}
    >
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      Continue with Google
    </button>
    </>
  );

  if (!EMAIL_SIGN_IN) {
    return (
      <Modal title="Sign in" onClose={onClose}>
        <div className="modal-form">
          {googleButton}
          {error && <p className="auth-message error">{error}</p>}
          <a className="policy-link" href={PRIVACY_URL} target="_blank" rel="noreferrer">
            Privacy policy
          </a>
        </div>
      </Modal>
    );
  }

  const title = { signin: "Sign in", signup: "Create your account", forgot: "Reset your password", code: "Check your email" }[mode];
  const submitLabel = { signin: "Sign in", signup: "Sign up", forgot: "Send reset email", code: "Check code" }[mode];

  return (
    <Modal title={title} onClose={onClose}>
      <form className="modal-form" onSubmit={submit}>
        {(mode === "signin" || mode === "signup") && (
          <>
            {googleButton}
            <p className="auth-divider">or use your email</p>
          </>
        )}
        {mode === "signup" && (
          <label>
            Your name
            <input name="displayName" required maxLength={40} autoComplete="given-name" placeholder="What should your partner see?" />
          </label>
        )}
        {mode === "code" ? (
          <label>
            Code from the email
            <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={12} />
          </label>
        ) : (
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
          </label>
        )}
        {(mode === "signin" || mode === "signup") && (
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder="At least 6 characters"
            />
          </label>
        )}
        {error && <p className="auth-message error">{error}</p>}
        {notice && <p className="auth-message">{notice}</p>}
        <div className="modal-actions">
          <button type="button" onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}>
            {mode === "signin" ? "Create account" : "Back to sign in"}
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? "One moment..." : submitLabel}
          </button>
        </div>
        {mode === "code" && (
          <button type="button" className="link-button" disabled={busy} onClick={resendReset}>
            Send the email again
          </button>
        )}
        {mode === "signin" && (
          <button type="button" className="link-button" onClick={() => switchMode("forgot")}>
            Forgot your password?
          </button>
        )}
      </form>
    </Modal>
  );
}

export default App;
