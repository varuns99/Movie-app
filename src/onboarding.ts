import type { User } from "@supabase/supabase-js";
import { CURRENT_YEAR, FIRST_YEAR, defaultDiscoverFilters, type DiscoverFilters } from "./discover";
import { supabase } from "./supabaseClient";

// What someone said they like while getting started. A question they skipped is
// left empty, and the app's usual starting point is used for it.
export type Preferences = {
  kind?: "movie" | "series" | "both";
  languages: string[];
  // How many years back; 0 means any age.
  span?: number;
  genres: string[];
};

export const NO_PREFERENCES: Preferences = { languages: [], genres: [] };

export const MAX_LANGUAGES = 3;

// "Something new" starts from the answers. It browses one language at a time, so
// the first one chosen is used there.
export const preferredFilters = (preferences?: Preferences): DiscoverFilters => ({
  ...defaultDiscoverFilters,
  kind: preferences?.kind === "series" ? "series" : "movie",
  language: preferences?.languages?.[0] ?? defaultDiscoverFilters.language,
  yearFrom:
    preferences?.span === undefined
      ? defaultDiscoverFilters.yearFrom
      : preferences.span
        ? CURRENT_YEAR - preferences.span + 1
        : FIRST_YEAR,
  genres: preferences?.genres ?? [],
});

export const preferencesOf = (user: User | null) => user?.user_metadata?.preferences as Preferences | undefined;

export const isOnboarded = (user: User | null) => Boolean(user?.user_metadata?.onboarded_at);
export const hasStartedOnboarding = (user: User | null) => Boolean(user?.user_metadata?.onboarding_started_at);

// Kept on the account, so it follows the person to another device. If saving
// fails the worst case is being asked again, so it is not reported.
const saveToAccount = async (data: Record<string, unknown>) => {
  try {
    await supabase?.auth.updateUser({ data });
  } catch {
    // Asked again next time.
  }
};
export const markOnboardingStarted = () => saveToAccount({ onboarding_started_at: new Date().toISOString() });
export const finishOnboarding = (preferences: Preferences) =>
  saveToAccount({ onboarded_at: new Date().toISOString(), preferences });

// The welcome screen is for a first visit: once on each device.
const WELCOMED = "wumi:welcomed";
export const wasWelcomed = () => {
  try {
    return localStorage.getItem(WELCOMED) === "yes";
  } catch {
    return false;
  }
};
export const rememberWelcomed = () => {
  try {
    localStorage.setItem(WELCOMED, "yes");
  } catch {
    // Then the welcome screen simply shows again.
  }
};
