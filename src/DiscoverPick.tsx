import { useEffect, useState } from "react";
import { languageName, loadMovieDetails } from "./discover";
import { LockedFeature } from "./LockedFeature";
import { PickWindow } from "./PickWindow";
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
  onClose,
}: {
  movie: DiscoverItem;
  signedIn: boolean;
  added: boolean;
  onSave: (movie: MovieCandidate) => Promise<ActionResult>;
  onAdded: () => void;
  onSignIn?: () => void;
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
      eyebrow="Tonight's pick"
      meta={titleMeta(details, " · ")}
      subline={[details.genres.slice(0, 2).join(", "), details.language ? languageName(details.language) : ""]
        .filter(Boolean)
        .join(" · ")}
      trailerUrl={details.trailerUrl}
      synopsis={details.synopsis}
      loadingSynopsis={detailsLoading}
      onClose={onClose}
      primary={
        <>
          {added ? (
            <button className="primary-button" disabled>On our list</button>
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
        </>
      }
    />
  );
}
