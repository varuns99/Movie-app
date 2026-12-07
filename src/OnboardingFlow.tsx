import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LoopLoader } from "./BrandArt";
import { createRoom, joinRoom, DEFAULT_ROOM_NAME, type ActionResult } from "./cloudData";
import {
  DISCOVER_GENRES,
  DISCOVER_LANGUAGES,
  MAX_GENRES,
  discoverMovies,
  findLanguageMismatches,
  loadMovieDetails,
  type DiscoverFilters,
} from "./discover";
import { placeholderPosterUrl } from "./movieSearch";
import {
  MAX_LANGUAGES,
  NO_PREFERENCES,
  finishOnboarding,
  markOnboardingStarted,
  preferredFilters,
  type Preferences,
} from "./onboarding";
import { preloadImages } from "./preloadImages";
import { identityKey } from "./titles";
import type { MovieCandidate } from "./types";

type Kind = "movie" | "series";
type Step = "invite" | "type" | "language" | "years" | "genres" | "picks" | "done";
const QUESTIONS: Step[] = ["type", "language", "years", "genres"];

const SET_SIZE = 9;
const MAX_SETS = 3;

const keyOf = (candidate: MovieCandidate) => identityKey(candidate) ?? `${candidate.title}|${candidate.year}`;

const SPANS = [
  { span: 3, label: "Newest, last 3 years" },
  { span: 10, label: "Last 10 years" },
  { span: 25, label: "Last 25 years" },
  { span: 0, label: "Any age" },
];

// Titles to choose from: the most popular matches in each chosen language, taken
// in turn. If the answers match too few, the genres are left out to fill up.
const loadChoices = async (
  kind: Kind,
  preferences: Preferences,
  signal: AbortSignal,
  exclude: (candidate: MovieCandidate) => boolean,
) => {
  const base: DiscoverFilters = { ...preferredFilters(preferences), kind, maxRuntime: 240 };
  const languages = preferences.languages.length ? preferences.languages : [base.language];
  const found = new Map<string, MovieCandidate>();

  const add = async (genres: string[]) => {
    const lists = await Promise.all(
      languages.map(async (language) => {
        const { movies } = await discoverMovies({ ...base, language, genres }, signal, exclude, true);
        const top = movies.filter((movie) => movie.posterUrl !== placeholderPosterUrl).slice(0, SET_SIZE * MAX_SETS);
        const wrong = await findLanguageMismatches(top, language, signal);
        return top.filter((movie) => !wrong.has(String(movie.tvdbId)));
      }),
    );
    for (let index = 0; index < SET_SIZE * MAX_SETS; index += 1) {
      lists.forEach((list) => {
        const movie = list[index];
        if (movie && !found.has(keyOf(movie))) found.set(keyOf(movie), movie);
      });
    }
  };

  await add(base.genres);
  if (found.size < SET_SIZE && base.genres.length) await add([]);
  return [...found.values()].slice(0, SET_SIZE * MAX_SETS);
};

type Props = {
  memberName: string;
  hasRoom: boolean;
  // Looks the room up again after creating or joining one.
  refreshRoom: () => Promise<unknown>;
  // Whether a title is already on the room's watchlist.
  isSaved: (candidate: MovieCandidate) => boolean;
  add: (candidate: MovieCandidate) => Promise<ActionResult>;
  // Titles are on the list, so there is something to spin.
  canSpin: boolean;
  onFinish: (next: "spin" | "invite" | "home") => void;
};

// Getting started after the first sign-in. Every question can be skipped.
export function Onboarding({ memberName, hasRoom, refreshRoom, isSaved, add, canSpin, onFinish }: Props) {
  const [step, setStep] = useState<Step>(hasRoom ? "type" : "invite");
  const [preferences, setPreferences] = useState<Preferences>(NO_PREFERENCES);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [kindIndex, setKindIndex] = useState(0);
  const [set, setSet] = useState(0);
  const [choices, setChoices] = useState<MovieCandidate[] | null>(null);
  const [chosen, setChosen] = useState<MovieCandidate[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(0);

  const kinds: Kind[] = preferences.kind === "movie" ? ["movie"] : preferences.kind === "series" ? ["series"] : ["movie", "series"];
  const kind = kinds[kindIndex];
  const word = kind === "series" ? "series" : "movies";

  // The newest versions, for saving that carries on while the next set is chosen.
  const latest = useRef({ add, isSaved });
  latest.current = { add, isSaved };
  const saving = useRef<Promise<void>>(Promise.resolve());

  const startRoom = async (invite?: string) => {
    setBusy(true);
    setError("");
    const name = memberName || "Me";
    const result = invite ? await joinRoom(invite, name) : await createRoom(DEFAULT_ROOM_NAME, name);
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    await refreshRoom();
    void markOnboardingStarted();
    setBusy(false);
    setStep("type");
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) {
      setError("Enter the code you were sent.");
      return;
    }
    void startRoom(code);
  };

  // Titles are fetched before they are needed, and kept by the answers they were
  // fetched for. Resolves once the first set's posters are in too.
  const fetched = useRef(new Map<string, Promise<MovieCandidate[]>>());
  const stopFetching = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    const cache = fetched.current;
    stopFetching.current = controller;
    return () => {
      controller.abort();
      cache.clear();
    };
  }, []);
  const getChoices = useCallback((of: Kind, answers: Preferences) => {
    const key = JSON.stringify([of, answers.languages, answers.span, answers.genres]);
    let request = fetched.current.get(key);
    if (!request) {
      request = loadChoices(of, answers, stopFetching.current.signal, (candidate) => latest.current.isSaved(candidate)).then(
        async (found) => {
          await preloadImages(found.slice(0, SET_SIZE).map((candidate) => candidate.posterUrl));
          return found;
        },
      );
      request.catch(() => fetched.current.delete(key));
      fetched.current.set(key, request);
    }
    return request;
  }, []);

  // While the last question is being answered: at once for "no genre" (Skip), and
  // after a pause once genres are being tapped, to avoid a search for each one.
  useEffect(() => {
    if (step !== "genres") return;
    const timer = window.setTimeout(() => {
      const wanted: Kind[] = preferences.kind === "movie" ? ["movie"] : preferences.kind === "series" ? ["series"] : ["movie", "series"];
      wanted.forEach((of) => void getChoices(of, preferences).catch(() => {}));
    }, preferences.genres.length ? 900 : 0);
    return () => window.clearTimeout(timer);
  }, [step, preferences, getChoices]);

  useEffect(() => {
    if (step !== "picks") return;
    let current = true;
    setError("");
    getChoices(kind, preferences)
      .then((found) => {
        if (current) setChoices(found);
      })
      .catch(() => {
        if (current) setError(`Couldn't load ${word}. Check your connection.`);
      });
    // Series are got ready while movies are being chosen.
    if (kind === "movie" && preferences.kind !== "movie") void getChoices("series", preferences).catch(() => {});
    return () => {
      current = false;
    };
  }, [step, kind, attempt, preferences, word, getChoices]);

  // The next set's posters, while this one is being looked at.
  useEffect(() => {
    if (choices) void preloadImages(choices.slice((set + 1) * SET_SIZE, (set + 2) * SET_SIZE).map((candidate) => candidate.posterUrl));
  }, [choices, set]);

  const shown = choices?.slice(set * SET_SIZE, (set + 1) * SET_SIZE) ?? [];
  const sets = choices ? Math.max(1, Math.ceil(choices.length / SET_SIZE)) : 1;
  const picked = new Set(chosen.map(keyOf));

  // A title's details are fetched as soon as it is tapped, so saving is quick.
  const details = useRef(new Map<string, Promise<MovieCandidate>>());
  const detailsOf = (candidate: MovieCandidate) => {
    let request = details.current.get(keyOf(candidate));
    if (!request) {
      request = loadMovieDetails(candidate).catch(() => candidate);
      details.current.set(keyOf(candidate), request);
    }
    return request;
  };

  const toggle = (candidate: MovieCandidate) => {
    void detailsOf(candidate);
    setChosen((current) =>
      current.some((item) => keyOf(item) === keyOf(candidate))
        ? current.filter((item) => keyOf(item) !== keyOf(candidate))
        : [...current, candidate],
    );
  };

  // One at a time, in the background.
  const saveChosen = () => {
    const batch = chosen;
    setChosen([]);
    batch.forEach((candidate) => {
      saving.current = saving.current.then(async () => {
        const full = await detailsOf(candidate);
        const result = await latest.current.add(full);
        if (!result.ok) setFailed((count) => count + 1);
      });
    });
  };

  const nextKind = () => {
    saveChosen();
    setChoices(null);
    setSet(0);
    if (kindIndex + 1 < kinds.length) {
      setKindIndex(kindIndex + 1);
    } else {
      setStep("done");
    }
  };

  const nextSet = () => {
    if (set + 1 >= sets) {
      nextKind();
      return;
    }
    saveChosen();
    setSet(set + 1);
  };

  const finish = async (next: "spin" | "invite" | "home") => {
    setBusy(true);
    await saving.current;
    await finishOnboarding(preferences);
    onFinish(next);
  };

  const question = QUESTIONS.indexOf(step);
  const forward = () => {
    if (question < QUESTIONS.length - 1) setStep(QUESTIONS[question + 1]);
    else setStep("picks");
  };
  const answer = (patch: Partial<Preferences>) => setPreferences((current) => ({ ...current, ...patch }));

  const chips = (options: { value: string; label: string }[], selected: string[], max: number, onChange: (next: string[]) => void) => (
    <div className="onboard-chips">
      {options.map((option) => {
        const on = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            className={on ? "on" : undefined}
            aria-pressed={on}
            disabled={!on && selected.length >= max}
            onClick={() => onChange(on ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );

  const screen = (title: string, hint: string | undefined, body: ReactNode, footer: ReactNode) => (
    <div className="onboard" role="dialog" aria-modal="true" aria-label={title}>
      <div className="onboard-top">
        {question > 0 && (
          <button type="button" className="onboard-link" onClick={() => setStep(QUESTIONS[question - 1])}>
            Back
          </button>
        )}
        {question >= 0 && (
          <span>
            {question + 1} of {QUESTIONS.length}
          </span>
        )}
      </div>
      <div className="onboard-body" key={`${step}-${kindIndex}-${set}`}>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
        {body}
      </div>
      <div className="onboard-footer">
        {error && (
          <p className="auth-message error" role="alert">
            {error}
          </p>
        )}
        {footer}
      </div>
    </div>
  );

  const skip = (clear: Partial<Preferences>) => (
    <button
      type="button"
      className="onboard-link"
      onClick={() => {
        answer(clear);
        forward();
      }}
    >
      Skip
    </button>
  );

  if (step === "invite") {
    return screen(
      "Joining someone?",
      "Enter their invite code to share one watchlist.",
      <form id="onboard-join" onSubmit={join}>
        <input
          className="onboard-code"
          aria-label="Invite code"
          placeholder="Invite code"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={12}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
            setError("");
          }}
        />
      </form>,
      <>
        <button type="submit" form="onboard-join" className="primary-button" disabled={busy}>
          {busy ? "One moment..." : "Join"}
        </button>
        <button type="button" className="onboard-link" disabled={busy} onClick={() => void startRoom()}>
          No, start my own
        </button>
      </>,
    );
  }

  if (step === "type") {
    const options = [
      { value: "movie", label: "Movies" },
      { value: "series", label: "Series" },
      { value: "both", label: "Both" },
    ] as const;
    return screen(
      "What are you here to find?",
      undefined,
      <div className="onboard-list">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={preferences.kind === option.value ? "on" : undefined}
            onClick={() => {
              answer({ kind: option.value });
              forward();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>,
      skip({ kind: undefined }),
    );
  }

  if (step === "language") {
    return screen(
      "Which languages?",
      `Pick up to ${MAX_LANGUAGES}.`,
      chips(
        DISCOVER_LANGUAGES.filter((language) => language.code !== "any").map((language) => ({
          value: language.code,
          label: language.label,
        })),
        preferences.languages,
        MAX_LANGUAGES,
        (languages) => answer({ languages }),
      ),
      <>
        <button type="button" className="primary-button" disabled={!preferences.languages.length} onClick={forward}>
          Next
        </button>
        {skip({ languages: [] })}
      </>,
    );
  }

  if (step === "years") {
    return screen(
      "How far back do you go?",
      undefined,
      <div className="onboard-list">
        {SPANS.map((option) => (
          <button
            key={option.span}
            type="button"
            className={preferences.span === option.span ? "on" : undefined}
            onClick={() => {
              answer({ span: option.span });
              forward();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>,
      skip({ span: undefined }),
    );
  }

  if (step === "genres") {
    return screen(
      "What do you like?",
      `Pick up to ${MAX_GENRES}.`,
      chips(
        DISCOVER_GENRES.map((genre) => ({ value: genre, label: genre })),
        preferences.genres,
        MAX_GENRES,
        (genres) => answer({ genres }),
      ),
      <>
        <button type="button" className="primary-button" disabled={!preferences.genres.length} onClick={forward}>
          Next
        </button>
        {skip({ genres: [] })}
      </>,
    );
  }

  if (step === "picks") {
    const last = set + 1 >= sets;
    return screen(
      "Want to watch any of these?",
      choices ? `${kind === "series" ? "Series" : "Movies"}, set ${set + 1} of ${sets}` : undefined,
      !choices ? (
        !error && <LoopLoader label={`Finding ${word}...`} />
      ) : !shown.length ? (
        <p>No {word} matched your answers. You can add some later from Search.</p>
      ) : (
        <div className="onboard-grid">
          {shown.map((candidate) => {
            const on = picked.has(keyOf(candidate));
            return (
              <button key={keyOf(candidate)} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={() => toggle(candidate)}>
                <img src={candidate.posterUrl} alt="" />
                <strong>{candidate.title}</strong>
                <span>{candidate.year}</span>
              </button>
            );
          })}
        </div>
      ),
      <>
        {error ? (
          <button type="button" className="primary-button" onClick={() => setAttempt((current) => current + 1)}>
            Try again
          </button>
        ) : (
          <button type="button" className="primary-button" disabled={!choices} onClick={nextSet}>
            {chosen.length ? `Add ${chosen.length}, ${last ? "continue" : "show more"}` : last ? "Continue" : "Show more"}
          </button>
        )}
        <button type="button" className="onboard-link" onClick={nextKind}>
          Done with {word}
        </button>
      </>,
    );
  }

  return screen(
    "You're all set",
    "Enjoy your first movie night.",
    failed > 0 && <p className="auth-message error">Some titles couldn't be added. You can add them from Search.</p>,
    <>
      <button type="button" className="primary-button" disabled={busy} onClick={() => void finish(canSpin ? "spin" : "home")}>
        {busy ? "One moment..." : canSpin ? "Spin our list" : "Start exploring"}
      </button>
      <button type="button" disabled={busy} onClick={() => void finish("invite")}>
        Invite someone
      </button>
    </>,
  );
}
