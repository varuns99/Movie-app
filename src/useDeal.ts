import { useCallback, useRef, useState } from "react";
import { preloadImages } from "./preloadImages";

export type SpinSource = "list" | "new";

type Dealable = { id: string; posterUrl: string };

export type Deal<T> = {
  source: SpinSource;
  winner: T;
  // The cards thrown out, the winner last so it lands on top.
  posters: string[];
};

// A pick from a list that is ordered best match first, so earlier ones come up more.
// "Spin again" never repeats the title already showing, if there is another.
const choose = <T extends Dealable>(items: T[], previousId?: string) => {
  const pool = items.length > 1 ? items.filter((item) => item.id !== previousId) : items;
  const weighted = pool.flatMap((item, position) => Array(pool.length - position).fill(item) as T[]);
  return weighted[Math.floor(Math.random() * weighted.length)];
};

// Tonight's spin: which list was chosen, the cards in the air, and where they landed.
export const useDeal = <T extends Dealable>() => {
  const [source, setSource] = useState<SpinSource | null>(null);
  const [dealing, setDealing] = useState<Deal<T> | null>(null);
  const [pick, setPick] = useState<Deal<T> | null>(null);

  // Only the newest tap counts: a second one, or a reset, drops a deal that is
  // still loading its posters.
  const latest = useRef(0);

  // Choosing a list with nothing to deal yet (still loading, or nothing matches)
  // just selects it.
  const deal = useCallback(
    async (next: SpinSource, items: T[]) => {
      const ticket = ++latest.current;
      setSource(next);
      setDealing(null);
      if (!items.length) {
        setPick(null);
        return;
      }
      const winner = choose(items, pick?.winner.id);
      const others = items
        .filter((item) => item.id !== winner.id)
        .sort(() => Math.random() - 0.5)
        .slice(0, 4)
        .map((item) => item.posterUrl);
      const posters = [...others, winner.posterUrl];
      await preloadImages(posters, 1200);
      if (ticket !== latest.current) return;
      setDealing({ source: next, winner, posters });
    },
    [pick],
  );

  const land = useCallback(() => {
    if (!dealing) return;
    setPick(dealing);
    setDealing(null);
  }, [dealing]);

  const reset = useCallback(() => {
    latest.current += 1;
    setSource(null);
    setDealing(null);
    setPick(null);
  }, []);

  return { source, dealing, pick, deal, land, reset };
};
