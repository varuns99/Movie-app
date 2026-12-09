import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";

// Where a title can be watched, in the person's own country. A paid feature: the
// Worker answers only people on its allowed list, so for everyone else the app
// shows nothing (no section, no setting).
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
  const [allowed, setAllowed] = useState(false);
  const userId = user?.id;
  useEffect(() => {
    let live = true;
    setAllowed(false);
    if (!userId) return;
    call("check=1")
      .then((response) => {
        if (live) setAllowed(Boolean(response?.ok));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [userId]);
  return allowed;
};

export type StreamingOption = { name: string; kind: "stream" | "free" | "rent" | "buy"; price: string | null; link: string | null };
export type StreamingState = { status: "loading" } | { status: "failed" } | { status: "done"; options: StreamingOption[] };

const answers = new Map<string, StreamingOption[]>();

export const useStreaming = (imdbId: string | undefined, country: string, enabled: boolean): StreamingState | null => {
  const key = `${imdbId}|${country}`;
  const [state, setState] = useState<{ key: string; value: StreamingState } | null>(null);
  useEffect(() => {
    if (!enabled || !imdbId) return;
    const known = answers.get(key);
    if (known) {
      setState({ key, value: { status: "done", options: known } });
      return;
    }
    let live = true;
    setState({ key, value: { status: "loading" } });
    call(`imdb=${encodeURIComponent(imdbId)}&country=${country}`)
      .then(async (response) => {
        if (!response?.ok) throw new Error("failed");
        const body = (await response.json()) as { options: StreamingOption[] };
        answers.set(key, body.options);
        if (live) setState({ key, value: { status: "done", options: body.options } });
      })
      .catch(() => {
        if (live) setState({ key, value: { status: "failed" } });
      });
    return () => {
      live = false;
    };
  }, [key, enabled, imdbId, country]);
  return enabled && imdbId && state?.key === key ? state.value : null;
};
