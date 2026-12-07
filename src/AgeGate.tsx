import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { confirmAdult, forgetAgeTick, hasAgeTick, isAdultConfirmed, signOut } from "./auth";

// Covers the app for a signed-in person who has not yet said they are 18 or
// older (accounts made before the rule, or any way in that skipped the tick box).
export function AgeGate({ user }: { user: User | null }) {
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needed = Boolean(user && !isAdultConfirmed(user));

  const confirm = async () => {
    setBusy(true);
    setError("");
    const result = await confirmAdult();
    setBusy(false);
    if (!result.ok) setError(result.message);
  };

  // Already ticked in the sign-in window: save it without asking again.
  useEffect(() => {
    if (needed && hasAgeTick()) void confirm();
  }, [needed]);

  if (declined) {
    return (
      <div className="age-gate" role="dialog" aria-modal="true" aria-label="Adults only">
        <h2>Sorry, not yet</h2>
        <p>Wumi is only for people aged 18 or older. You've been signed out.</p>
        <button type="button" onClick={() => setDeclined(false)}>
          OK
        </button>
      </div>
    );
  }

  if (!needed) return null;

  return (
    <div className="age-gate" role="dialog" aria-modal="true" aria-label="Confirm your age">
      <h2>Are you 18 or older?</h2>
      <p>Wumi is only for adults.</p>
      {error && <p className="auth-message error">{error}</p>}
      <button type="button" className="primary-button" disabled={busy} onClick={() => void confirm()}>
        {busy ? "One moment..." : "Yes, I'm 18 or older"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          forgetAgeTick();
          setDeclined(true);
          void signOut();
        }}
      >
        No, I'm under 18
      </button>
    </div>
  );
}
