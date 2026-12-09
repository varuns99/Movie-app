import { useEffect, useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { rankOf, normalise } from "./serviceRanking";
import { supabase } from "./supabaseClient";

// Where a title can be watched, in the person's own country. A paid feature: the
// Worker answers only people on its allowed list, so for everyone else the app
// shows nothing (no section, no setting, no icons).
const proxyUrl = import.meta.env.VITE_MOVIE_PROXY_URL as string | undefined;

// The countries Movie of the Night covers.
export const STREAMING_COUNTRIES = (
  "ae ar at au az be bg br ca ch cl co cy cz de dk ec ee eg es fi fr gb gr hk hr hu id ie il in is it jp kr lt lv ma md mk mx my nl no nz pa pe ph pl pt qa ro rs sa se sg si sk th tr ua us vn za"
).split(" ");

export const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
};

// The saved choice, else the country in the phone's language setting ("en-IN"), else the US.
export const regionOf = (user: User | null) => {
  const saved = user?.user_metadata?.region;
  if (typeof saved === "string" && STREAMING_COUNTRIES.includes(saved)) return saved;
  const guess = navigator.language.split("-")[1]?.toLowerCase();
  return guess && STREAMING_COUNTRIES.includes(guess) ? guess : "us";
};

export const saveRegion = async (region: string) => {
  try {
    await supabase?.auth.updateUser({ data: { region } });
  } catch {
    // The choice still applies on this screen; it is saved next time.
  }
};

const call = async (query: string) => {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!proxyUrl || !token) return null;
  return fetch(`${proxyUrl}/where?${query}`, { headers: { Authorization: `Bearer ${token}` } });
};

// Whether this person has the feature.
export const useStreamingAccess = (user: User | null) => {
  const userId = user?.id;
  const allowed = useSyncExternalStore(subscribe, () => accessFor === userId && Boolean(userId));
  useEffect(() => {
    if (!userId) return;
    let live = true;
    call("check=1")
      .then((response) => {
        if (live && response?.ok) {
          accessFor = userId;
          emit();
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [userId]);
  return allowed;
};
let accessFor: string | undefined;

export type StreamingOption = {
  id: string;
  name: string;
  kind: "stream" | "free" | "rent" | "buy";
  price: string | null;
  link: string | null;
  color: string;
};

// ---------- Answers kept on the phone ----------
// An answer is used straight away if it is under 12 hours old; up to a week old it
// is shown at once and asked again in the background. So a title opened a second
// time, even another day, shows at once.
const STORE_KEY = "wumi:where:v1";
const FRESH_MS = 12 * 60 * 60 * 1000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const MAX_KEPT = 400;
const BATCH = 6;

type Entry = { at: number; options: StreamingOption[] };
const entries = new Map<string, Entry>();
try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, Entry>;
  Object.entries(saved).forEach(([key, entry]) => {
    if (Date.now() - entry.at < KEEP_MS) entries.set(key, entry);
  });
} catch {
  // Starts empty.
}

const listeners = new Set<() => void>();
let version = 0;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};

let saving = 0;
const persist = () => {
  window.clearTimeout(saving);
  saving = window.setTimeout(() => {
    const newest = [...entries].sort((a, b) => b[1].at - a[1].at).slice(0, MAX_KEPT);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(newest)));
    } catch {
      // Full or private mode: answers are only kept until the app closes.
    }
  }, 500);
};

const keyOf = (imdbId: string, country: string) => `${imdbId}|${country}`;
export const answerFor = (imdbId: string, country: string) => entries.get(keyOf(imdbId, country))?.options;

const asking = new Set<string>();
const coolDown = new Map<string, number>();
export const isAsking = (imdbId: string, country: string) => asking.has(keyOf(imdbId, country));

let queue: Promise<void> = Promise.resolve();

const fetchBatch = async (ids: string[], country: string) => {
  ids.forEach((id) => asking.add(keyOf(id, country)));
  emit();
  try {
    const response = await call(`imdbs=${ids.join(",")}&country=${country}`);
    if (!response?.ok) throw new Error("failed");
    const body = (await response.json()) as { results: Record<string, StreamingOption[] | null> };
    ids.forEach((id) => {
      const options = body.results[id];
      if (options) entries.set(keyOf(id, country), { at: Date.now(), options });
      else coolDown.set(keyOf(id, country), Date.now() + RETRY_MS);
    });
    persist();
  } catch {
    ids.forEach((id) => coolDown.set(keyOf(id, country), Date.now() + RETRY_MS));
  } finally {
    ids.forEach((id) => asking.delete(keyOf(id, country)));
    emit();
  }
};

// Asks for the titles that are not known yet (or are getting old), six at a time,
// one group after another, in the order given.
export const requestWhere = (imdbIds: string[], country: string) => {
  const now = Date.now();
  const need = [...new Set(imdbIds)].filter((id) => {
    const key = keyOf(id, country);
    const entry = entries.get(key);
    return !asking.has(key) && (coolDown.get(key) ?? 0) < now && (!entry || now - entry.at > FRESH_MS);
  });
  for (let start = 0; start < need.length; start += BATCH) {
    const group = need.slice(start, start + BATCH);
    group.forEach((id) => asking.add(keyOf(id, country)));
    queue = queue.then(() => fetchBatch(group, country));
  }
};

// Makes the component draw again whenever an answer arrives, and asks for the titles.
export const useWhere = (imdbIds: string[], country: string, enabled: boolean) => {
  useSyncExternalStore(subscribe, () => version);
  const wanted = imdbIds.join(",");
  useEffect(() => {
    if (enabled && wanted) requestWhere(wanted.split(","), country);
  }, [wanted, country, enabled]);
};

// ---------- What to show ----------
export type Summary = {
  // Services you can watch it on (subscription, free), most popular first.
  services: StreamingOption[];
  // Whether it can also be rented or bought.
  paid: boolean;
};

export const summarise = (options: StreamingOption[], country: string): Summary => {
  const seen = new Set<string>();
  const services = options
    .filter((option) => option.kind === "stream" || option.kind === "free")
    .filter((option) => {
      const key = normalise(option.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => rankOf(country, a) - rankOf(country, b) || a.name.localeCompare(b.name));
  return { services, paid: options.some((option) => option.kind === "rent" || option.kind === "buy") };
};
