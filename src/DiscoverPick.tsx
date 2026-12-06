import { useEffect, useState } from "react";
import { loadMovieDetails } from "./discover";
import { LockedFeature } from "./LockedFeature";
import { PickWindow } from "./PickWindow";
import { TrailerButton } from "./TrailerButton";
import { altTitle, titleMeta } from "./titles";
import type { ActionResult } from "./cloudData";
import type { MovieCandidate } from "./types";
import type { DiscoverItem } from "./useDiscover";

// The window for a "Something new" pick, with the way to add it to the watchlist.
export function DiscoverPick({
  movie,
  signedIn,
  added,
  onSave,
  onAdded,
  onSignIn,
  onTrailer,
  onClose,
}: {
  movie: DiscoverItem;
  signedIn: boolean;
  added: boolean;
  onSave: (movie: MovieCandidate) => Promise<ActionResult>;
  onAdded: () => void;
  onSignIn?: () => void;
  onTrailer: (movie: { title: string; trailerUrl?: string }) => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<MovieCandidate>(movie);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    let active = true;
    loadMovieDetails(movie)
      .then((full) => {
        if (active) setDetails(full);
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [movie]);

  return (
    <PickWindow
      flyFrom=".home-hero img"
      title={details.title}
      altTitle={altTitle(details.title, details.englishTitle)}
      posterUrl={details.posterUrl}
      imdbId={details.imdbId}
      meta={[titleMeta(details, " · "), details.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
      synopsis={details.synopsis}
      loadingSynopsis={detailsLoading}
      onClose={onClose}
    >
      {details.trailerUrl && (
        <TrailerButton onClick={() => onTrailer({ title: details.title, trailerUrl: details.trailerUrl })} />
      )}
      {added ? (
        <button disabled>On our list</button>
      ) : signedIn ? (
        <button
          className="primary-button"
          disabled={saving}
          onClick={async () => {
            if (!onSave) return;
            setSaving(true);
            setSaveError("");
            const result = await onSave(details);
            setSaving(false);
            if (result.ok) {
              onAdded();
              onClose();
            } else {
              setSaveError(result.message);
            }
          }}
        >
          {saving ? "Adding..." : "Add to watchlist"}
        </button>
      ) : (
        <LockedFeature
          title="Sign in to save movies"
          body="Add this to your shared watchlist, rate it together and keep a history."
          onSignIn={
            onSignIn
              ? () => {
                  onClose();
                  onSignIn();
                }
              : undefined
          }
        >
          Save to watchlist
        </LockedFeature>
      )}
      {saveError && (
        <p className="auth-message error" role="alert">
          {saveError}
        </p>
      )}
    </PickWindow>
  );
}
