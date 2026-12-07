import { useEffect, useState } from "react";
import { WORDMARK_URL } from "./BrandArt";
import { CURRENT_YEAR, defaultDiscoverFilters, discoverMovies } from "./discover";
import { placeholderPosterUrl } from "./movieSearch";
import { preloadImages } from "./preloadImages";

const WALL_SIZE = 12;

// The popular English films of the last few years behind the welcome screen.
// Fetched while the splash screen is up; `ready` once their pictures are in (or
// there are none to be had, and the screen is simply dark).
export function useWelcomePosters(wanted: boolean) {
  const [posters, setPosters] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    discoverMovies(
      { ...defaultDiscoverFilters, yearFrom: CURRENT_YEAR - 4, maxRuntime: 240 },
      controller.signal,
      undefined,
      true,
    )
      .then(async ({ movies }) => {
        const found = movies
          .map((movie) => movie.posterUrl)
          .filter((url) => url && url !== placeholderPosterUrl)
          .slice(0, WALL_SIZE);
        await preloadImages([WORDMARK_URL, ...found], 7000);
        if (controller.signal.aborted) return;
        setPosters(found);
        setReady(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, [wanted]);

  return { posters, ready };
}
