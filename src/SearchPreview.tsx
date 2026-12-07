import { useEffect, useState } from "react";
import { languageName, loadMovieDetails } from "./discover";
import { PickWindow } from "./PickWindow";
import { isUpcomingCandidate, releaseLabel } from "./releaseDates";
import { altTitle, titleMeta } from "./titles";
import type { MovieCandidate } from "./types";

type Props = {
  candidate: MovieCandidate;
  // Already on the watchlist (also true right after it has been added).
  added: boolean;
  // Resolves to true when it was added.
  onAdd: (movie: MovieCandidate) => Promise<boolean>;
  onClose: () => void;
  // CSS selector of the result's poster, so the poster flies from there.
  flyFrom?: string;
};

// A search result opened in a window before adding it: the full description,
// trailer and IMDb link (fetched as a movie or a series, whichever it is), and an
// "Add to watchlist" button.
export function SearchPreview({ candidate, added, onAdd, onClose, flyFrom }: Props) {
  const [details, setDetails] = useState<MovieCandidate | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    loadMovieDetails(candidate)
      .then((loaded) => {
        if (live) setDetails(loaded);
      })
      .catch(() => {
        // The search result's own facts are shown instead.
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [candidate]);

  const movie = details ?? candidate;
  const upcoming = isUpcomingCandidate(movie);

  return (
    <PickWindow
      heading={movie.kind === "series" ? "Series details" : "Movie details"}
      title={movie.title}
      altTitle={altTitle(movie.title, movie.englishTitle)}
      posterUrl={candidate.posterUrl}
      imdbId={movie.imdbId}
      meta={titleMeta(movie, " · ")}
      trailerUrl={movie.trailerUrl}
      subline={[movie.genres.slice(0, 2).join(", "), movie.language ? languageName(movie.language) : ""]
        .filter(Boolean)
        .join(" · ")}
      details={upcoming && <p className="upcoming-note">Not out yet ({releaseLabel(movie.releaseDate, movie.year)}).</p>}
      synopsis={movie.synopsis}
      loadingSynopsis={loading}
      onClose={onClose}
      flyFrom={flyFrom}
      primary={
        <button
          type="button"
          className="primary-button"
          disabled={added || adding}
          onClick={async () => {
            setAdding(true);
            await onAdd(movie);
            setAdding(false);
          }}
        >
          {added ? "On your watchlist" : adding ? "Adding..." : "Add to watchlist"}
        </button>
      }
    />
  );
}
