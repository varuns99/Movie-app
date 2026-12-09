import { useEffect, useState } from "react";
import { EmptyState } from "./EmptyState";
import { FilterCard, type FilterRow } from "./FilterCard";
import { placeholderPosterUrl } from "./movieSearch";
import { PaidDot, ServiceDot } from "./ServiceDot";
import { answerFor, summarise, useWhere } from "./streaming";
import { altTitle, cardMeta } from "./titles";
import type { Member, Movie } from "./types";

export type WatchTab = "towatch" | "watched";
type Layout = "wall" | "list";

const LAYOUT_KEY = "wumi:watchlist-layout";
const readLayout = (): Layout => {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "wall";
  } catch {
    return "wall";
  }
};

const UNDO_MS = 5000;

const shortDate = (value?: string) =>
  value ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value)) : "";

type Props = {
  tab: WatchTab;
  onTab: (tab: WatchTab) => void;
  counts: Record<WatchTab, number>;
  // The chosen tab's titles, filtered and sorted.
  movies: Movie[];
  filtered: boolean;
  filterRows: FilterRow[];
  canReset: boolean;
  onReset: () => void;
  members: Member[];
  myId: string;
  matchOf: (movie: Movie) => number;
  releaseText: (movie: Movie) => string | undefined;
  onView: (movie: Movie) => void;
  onSetWatched: (movie: Movie, watched: boolean) => void;
  // Where-to-watch icons on the posters; only for people who have the feature.
  streaming?: { country: string };
};

const averageOf = (movie: Movie) => {
  const scores = Object.values(movie.ratings)
    .map((rating) => rating?.score)
    .filter((score): score is number => Boolean(score));
  return scores.length ? scores.reduce((total, score) => total + score, 0) / scores.length : undefined;
};

// The shared list: a wall of posters or compact rows, split into what is still to
// watch and what has been watched.
export function WatchlistView({
  tab,
  onTab,
  counts,
  movies,
  filtered,
  filterRows,
  canReset,
  onReset,
  members,
  myId,
  matchOf,
  releaseText,
  onView,
  onSetWatched,
  streaming,
}: Props) {
  const [layout, setLayout] = useState<Layout>(readLayout);
  const switchLayout = () => {
    const next: Layout = layout === "wall" ? "list" : "wall";
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // Then it starts as the wall next time.
    }
  };

  // A title just marked in the list leaves the tab, so offer to bring it back.
  const [undo, setUndo] = useState<Movie | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [undo]);

  // The list turns over to show the filters on its back, like Tonight's poster.
  const [filtering, setFiltering] = useState(false);
  // Nothing turns on first showing, only once the button has been used.
  const [turned, setTurned] = useState(false);
  const flip = () => {
    setTurned(true);
    setFiltering((current) => !current);
  };

  const watched = tab === "watched";

  // Icons are for what is still to watch. Their answers are asked for as soon as the
  // list shows, in the order the posters appear, so the icons fill in from the top.
  const showWhere = Boolean(streaming) && !watched;
  const withImdb = movies.filter((movie) => movie.imdbId).map((movie) => movie.imdbId as string);
  useWhere(showWhere ? withImdb : [], streaming?.country ?? "us", showWhere);
  const whereBadge = (movie: Movie) => {
    const options = showWhere && movie.imdbId && streaming ? answerFor(movie.imdbId, streaming.country) : undefined;
    if (!options || !streaming) return null;
    const { services, paid } = summarise(options, streaming.country);
    if (services.length === 0) return paid ? <b className="watch-where"><PaidDot size={22} /></b> : null;
    return (
      <b className="watch-where" aria-label={services.map((service) => service.name).join(", ")}>
        <ServiceDot name={services[0].name} color={services[0].color} size={22} />
        {services.length > 1 && <small>+{services.length - 1}</small>}
      </b>
    );
  };
  const total = counts[tab];

  // The badge on a poster: how well it matches, or what you both gave it.
  const badge = (movie: Movie) => {
    if (!watched) return `${matchOf(movie)}%`;
    if (!movie.ratings[myId]) return "Rate";
    return `★ ${averageOf(movie)?.toFixed(1)}`;
  };

  const ratingText = (movie: Movie) => {
    const waiting = members.filter((member) => !movie.ratings[member.id]);
    const given = members
      .filter((member) => movie.ratings[member.id])
      .map((member) => `${member.id === myId ? "You" : member.displayName} ${movie.ratings[member.id]?.score}`);
    if (waiting.length) given.push(`waiting for ${waiting.map((member) => (member.id === myId ? "you" : member.displayName)).join(" and ")}`);
    const text = given.join(" · ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  return (
    <section className="watch">
      <div className="watch-head">
        <h2>Watchlist</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={layout === "wall" ? "Show as a list" : "Show as posters"}
          onClick={switchLayout}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            {layout === "wall" ? (
              <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />
            ) : (
              <path d="M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z" strokeLinejoin="round" />
            )}
          </svg>
        </button>
        <button
          type="button"
          className={filtered ? "icon-button active" : "icon-button"}
          aria-label={filtered ? "Filters and sorting (filtering)" : "Filters and sorting"}
          aria-expanded={filtering}
          onClick={flip}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 4h12M4.5 8h7M7 12h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="watch-tabs">
        {(["towatch", "watched"] as const).map((id) => (
          <button key={id} type="button" className={tab === id ? "on" : undefined} aria-pressed={tab === id} onClick={() => onTab(id)}>
            {id === "towatch" ? "To watch" : "Watched"} <span>{counts[id]}</span>
          </button>
        ))}
      </div>

      {filtered && (
        <p className="watch-filtered">
          Showing {movies.length} of {total}
          <button type="button" className="link-button" onClick={onReset}>
            Clear filters
          </button>
        </p>
      )}

      {filtering ? (
        <div className="watch-back">
          <button type="button" className="home-flip done" onClick={flip}>
            Done
          </button>
          <FilterCard open={filtering} rows={filterRows} canReset={canReset} onReset={onReset} />
        </div>
      ) : (
        <div className={turned ? "watch-front turned" : "watch-front"}>
          {!movies.length ? (
            total ? (
              <EmptyState title="No matches" body="Try loosening a filter." />
            ) : watched ? (
              <EmptyState title="Nothing watched yet" body="What you mark as watched shows up here, with your ratings." />
            ) : (
              <EmptyState title="Nothing waiting" body="Use Search to add a movie or series. Everyone in your room sees it." />
            )
          ) : layout === "wall" ? (
            <div className="watch-wall">
              {movies.map((movie) => {
                const upcoming = releaseText(movie);
                const bare = movie.posterUrl === placeholderPosterUrl || !movie.posterUrl;
                return (
                  <button
                    key={movie.id}
                    type="button"
                    className="watch-poster"
                    aria-label={`${movie.title}, ${badge(movie)}`}
                    onClick={() => onView(movie)}
                  >
                    <img src={movie.posterUrl || placeholderPosterUrl} alt="" loading="lazy" />
                    {bare && <strong>{movie.title}</strong>}
                    {upcoming ? <em>Not out yet</em> : movie.kind === "series" && <em>Series</em>}
                    <span>{badge(movie)}</span>
                    {whereBadge(movie)}
                  </button>
                );
              })}
            </div>
          ) : (
            <ul className="watch-list">
              {movies.map((movie) => {
                const alt = altTitle(movie.title, movie.englishTitle);
                const upcoming = releaseText(movie);
                return (
                  <li key={movie.id}>
                    <button type="button" className="watch-row" onClick={() => onView(movie)}>
                      <img src={movie.posterUrl || placeholderPosterUrl} alt="" loading="lazy" />
                      <span>
                        <strong>{movie.title}</strong>
                        {alt && <small>({alt})</small>}
                        {watched ? (
                          <>
                            <small>
                              {movie.kind === "series" ? "Finished " : ""}
                              {shortDate(movie.watchedAt)}
                            </small>
                            <small>{ratingText(movie)}</small>
                            {members
                              .filter((member) => movie.ratings[member.id]?.note)
                              .map((member) => (
                                <small key={member.id} className="watch-note">
                                  {member.displayName}: “{movie.ratings[member.id]?.note}”
                                </small>
                              ))}
                          </>
                        ) : (
                          <small>
                            {cardMeta(movie)} · {upcoming ? "Not out yet" : `${matchOf(movie)}% match`}
                          </small>
                        )}
                      </span>
                    </button>
                    {!watched && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`${movie.kind === "series" ? "Mark finished" : "Mark watched"}: ${movie.title}`}
                        onClick={() => {
                          setUndo(movie);
                          onSetWatched(movie, true);
                        }}
                      >
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="8" cy="8" r="6.2" />
                          <path d="M5.4 8.2l1.8 1.8 3.4-3.8" />
                        </svg>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {undo && (
        <div className="watch-undo" role="status">
          <span>
            {undo.title} moved to Watched
          </span>
          <button
            type="button"
            onClick={() => {
              onSetWatched(undo, false);
              setUndo(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
    </section>
  );
}
