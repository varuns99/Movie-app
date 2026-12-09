import { Avatar } from "./Avatar";
import { PRIVACY_URL } from "./brand";
import { SignInCard } from "./SignInCard";
import { STREAMING_COUNTRIES, countryName } from "./streaming";

// The Profile section: who is signed in, room settings and sign out, the
// install button, and TheTVDB's credit. Signed out, the same page is greyed out
// behind a card asking the person to sign in.
export function ProfilePage({
  name,
  email,
  roomName,
  region,
  onRegion,
  taste,
  onRoomSettings,
  onSignOut,
  onDeleteAccount,
  onSignIn,
  install,
}: {
  // Missing while signed out.
  name?: string;
  email?: string;
  roomName?: string;
  // Streaming country; only given to people who have the where-to-watch feature.
  region?: string;
  onRegion: (code: string) => void;
  // What the app has learned from ratings, as label and value pairs.
  taste: string[][];
  onRoomSettings: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  // Opens the sign-in window. Omit when accounts are not set up for this site.
  onSignIn?: () => void;
  install: { canInstall: boolean; install: () => void; iosHint: boolean };
}) {
  const signedIn = name !== undefined;

  return (
    <section className="profile-page">
      <div className="profile-body">
        <div className={signedIn ? "profile-card" : "profile-card greyed"} inert={!signedIn} aria-hidden={!signedIn || undefined}>
          <Avatar size={112} />
          <h2 className="profile-page-name">{signedIn ? name : "Guest"}</h2>
          <p className="profile-page-email">{signedIn ? email : "Not signed in"}</p>
          {signedIn && <p className="profile-page-room">{roomName ? `Room: ${roomName}` : "No room yet"}</p>}
          {signedIn && (
            <div className="profile-taste">
              <h3>Your taste</h3>
              {taste.length ? (
                taste.map(([label, value]) => (
                  <p key={label}>
                    <span>{label}</span> {value}
                  </p>
                ))
              ) : (
                <p>Rate something you've watched together and this will start learning your taste.</p>
              )}
            </div>
          )}
          {signedIn && region && (
            <label className="profile-region">
              <span>Streaming country</span>
              <select value={region} onChange={(event) => onRegion(event.target.value)}>
                {STREAMING_COUNTRIES.map((code) => ({ code, name: countryName(code) }))
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <div className="profile-actions">
            <button type="button" onClick={onRoomSettings}>
              Room settings
            </button>
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
          {signedIn && (
            <button type="button" className="remove-button" onClick={onDeleteAccount}>
              Delete account
            </button>
          )}
        </div>
        {!signedIn && <SignInCard body="Your shared watchlist, ratings and history, on any device." onSignIn={onSignIn} />}
      </div>

      <footer className="profile-footer">
        {install.canInstall && (
          <button type="button" onClick={install.install}>
            Install app
          </button>
        )}
        {!install.canInstall && install.iosHint && <p>To install: tap Share, then Add to Home Screen.</p>}
        <p>
          Movie data from{" "}
          <a href="https://thetvdb.com" target="_blank" rel="noreferrer">
            TheTVDB.com
          </a>
          . This product is not endorsed or certified by TheTVDB.
        </p>
        {region && (
          <p>
            Streaming data from{" "}
            <a href="https://www.movieofthenight.com" target="_blank" rel="noreferrer">
              Movie of the Night
            </a>
            .
          </p>
        )}
        <p>
          <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
            Privacy policy
          </a>
        </p>
        <p className="app-version">Version {__APP_VERSION__}</p>
      </footer>
    </section>
  );
}
