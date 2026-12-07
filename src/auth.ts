import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";

export type AuthResult = { ok: true; needsEmailConfirmation?: boolean } | { ok: false; message: string };

// Email and password sign-in (sign-up and reset codes included) is on hold until
// there is a domain name and an address on it to send the emails from. The code is
// all still here: set this to true to bring it back.
export const EMAIL_SIGN_IN: boolean = false;

// What the page was opened with, read once before the app rewrites the address.
// Coming back from Google or from a reset link, a problem arrives as `?error=...`,
// and a `?code=` that signs nobody in means it was not finished in this browser.
const landedWith = (() => {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const read = (name: string) => query.get(name) ?? hash.get(name);
  return {
    hasCode: query.has("code"),
    error: read("error"),
    errorCode: read("error_code"),
    description: read("error_description"),
  };
})();

// Why signing in did not work, and which step of the sign-in window to open on.
export type SignInProblem = { message: string; mode: "signin" | "forgot" } | null;

const NOT_FINISHED: SignInProblem = {
  message: "That didn't finish. Sign-in only works in the same browser where you started. Please try again.",
  mode: "signin",
};

const initialSignInProblem = (): SignInProblem => {
  if (EMAIL_SIGN_IN && landedWith.errorCode === "otp_expired") {
    return { message: "That link has expired or was already used. Ask for a new one below.", mode: "forgot" };
  }
  if (landedWith.error === "access_denied") return { message: "Sign-in was cancelled. Please try again.", mode: "signin" };
  if (!landedWith.error && !landedWith.description) return null;
  return { message: landedWith.description ?? "Sign-in didn't work. Please try again.", mode: "signin" };
};

export const useAuth = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [signInProblem, setSignInProblem] = useState(initialSignInProblem);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
      if (landedWith.hasCode && !data.session) setSignInProblem((current) => current ?? NOT_FINISHED);
      // Drop a leftover `?error=` or unusable `?code=` so a reload doesn't repeat the message.
      if (!data.session && window.location.search) {
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const user: User | null = session?.user ?? null;
  return {
    session,
    user,
    loading,
    signInProblem,
    clearSignInProblem: () => setSignInProblem(null),
    passwordRecovery,
    clearPasswordRecovery: () => setPasswordRecovery(false),
  };
};

const messageFrom = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Something went wrong. Please try again.";

// The name chosen at sign-up or on their Google account (cut to the 40 letters a
// room allows), falling back to the part of the email before the @.
export const displayNameFor = (user: User | null) => {
  const meta = user?.user_metadata ?? {};
  for (const key of ["display_name", "full_name", "name"]) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 40);
  }
  return (user?.email?.split("@")[0] ?? "").slice(0, 40);
};

// Wumi is for adults only. People say so themselves (there is no ID check). The
// answer is saved on the account, so it is asked once.
export const isAdultConfirmed = (user: User | null) => Boolean(user?.user_metadata?.adult_confirmed_at);

// Ticked in the sign-in window: remembered across the trip to Google, then saved.
const AGE_TICKED = "wumi:age-ticked";
export const rememberAgeTick = () => sessionStorage.setItem(AGE_TICKED, "yes");
export const hasAgeTick = () => sessionStorage.getItem(AGE_TICKED) === "yes";
export const forgetAgeTick = () => sessionStorage.removeItem(AGE_TICKED);

export const confirmAdult = async (): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const { error } = await supabase.auth.updateUser({ data: { adult_confirmed_at: new Date().toISOString() } });
    if (error) return { ok: false, message: error.message };
    forgetAgeTick();
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

// Hands the person to Google; the page reloads when they come back signed in.
export const signInWithGoogle = async (): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

const USE_GOOGLE = "If you used Google before, tap Continue with Google instead.";

export const signUpWithEmail = async (email: string, password: string, displayName: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName.trim() } },
    });
    if (error) {
      const taken = /already registered/i.test(error.message);
      return { ok: false, message: taken ? `That email already has an account. ${USE_GOOGLE}` : error.message };
    }

    // With "Confirm email" turned on in Supabase, no session comes back until the
    // person clicks the link in their inbox.
    return { ok: true, needsEmailConfirmation: !data.session };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

export const signInWithEmail = async (email: string, password: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const wrong = /invalid login credentials/i.test(error.message);
      return { ok: false, message: wrong ? `Wrong email or password. ${USE_GOOGLE}` : error.message };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

export const requestPasswordReset = async (email: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

// A reset email that carries a code works in any browser or device, and email
// scanners cannot use it up. A good code signs the person in and fires
// PASSWORD_RECOVERY, which opens "Choose a new password".
export const verifyResetCode = async (email: string, code: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const { error } = await supabase.auth.verifyOtp({ email, token: code.replace(/\s/g, ""), type: "recovery" });
    if (error) return { ok: false, message: "That code didn't work. It may have expired or been mistyped. Ask for a new one." };
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

export const updatePassword = async (password: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: "Accounts are not set up for this site yet." };

  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { ok: false, message: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
};

// Removes the account and its data for good (see delete_my_account in schema.sql).
export const deleteAccount = async (): Promise<AuthResult> => {
  const failed = "Couldn't delete your account. Please try again, or write to admin@wumi-app.com.";
  if (!supabase) return { ok: false, message: failed };

  try {
    const { error } = await supabase.rpc("delete_my_account");
    if (error) return { ok: false, message: failed };
  } catch {
    return { ok: false, message: failed };
  }

  // The account is gone, so only this device's sign-in is left to clear.
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  return { ok: true };
};

export const signOut = async () => {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Fall back to clearing just this device's session if the server call fails.
    await supabase.auth.signOut({ scope: "local" });
  }
};
