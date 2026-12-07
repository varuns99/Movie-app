import { useState } from "react";
import { rememberAgeTick, signInWithGoogle } from "./auth";
import { LoopMark, Wordmark } from "./BrandArt";
import { AGE_REQUIRED, APP_NAME, APP_TAGLINE, PRIVACY_URL } from "./brand";

// The first thing a signed-out visitor sees: sign in, or look around without.
export function Welcome({ posters, onSkip }: { posters: string[]; onSkip: () => void }) {
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A button was pressed with the box not ticked: both ways in need it.
  const [missingTick, setMissingTick] = useState(false);

  const oldEnough = () => {
    setMissingTick(!adult);
    return adult;
  };

  const google = async () => {
    if (!oldEnough()) return;
    setBusy(true);
    setError("");
    rememberAgeTick();
    const result = await signInWithGoogle();
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
    }
  };

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-label={`Welcome to ${APP_NAME}`}>
      {/* Two slow zooms at different speeds, the wall and each poster in it, give depth. */}
      <div className="welcome-wall" aria-hidden="true">
        <div className="welcome-grid">
          {posters.map((url) => (
            <span key={url}>
              <img src={url} alt="" />
            </span>
          ))}
        </div>
      </div>
      <div className="welcome-content">
        <div className="welcome-brand">
          <LoopMark className="welcome-mark" />
          <h2>
            <Wordmark className="welcome-wordmark" />
          </h2>
          <p>{APP_TAGLINE}</p>
        </div>

        <label className={missingTick ? "welcome-age missing" : "welcome-age"}>
          <input
            type="checkbox"
            checked={adult}
            aria-invalid={missingTick}
            onChange={(event) => {
              setAdult(event.target.checked);
              setMissingTick(false);
            }}
          />
          I'm 18 or older
        </label>
        {(missingTick || error) && (
          <p className="auth-message error" role="alert">
            {missingTick ? AGE_REQUIRED : error}
          </p>
        )}
        <button type="button" className="primary-button" disabled={busy} onClick={() => void google()}>
          {busy ? "Opening Google..." : "Continue with Google"}
        </button>
        <button type="button" disabled={busy} onClick={() => oldEnough() && onSkip()}>
          Use without sign-in
        </button>
        <a className="welcome-privacy" href={PRIVACY_URL} target="_blank" rel="noreferrer">
          Privacy policy
        </a>
      </div>
    </div>
  );
}
