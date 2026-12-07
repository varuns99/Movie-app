import { SignInCard } from "./SignInCard";

// The Watchlist while signed out: an empty, greyed-out preview of the page with a
// card asking the person to sign in.
export function GuestWatchlist({ onSignIn }: { onSignIn?: () => void }) {
  return (
    <section className="guest-page">
      <div className="guest-watchlist greyed" inert aria-hidden="true">
        <div className="section-heading">
          <h2>Watchlist</h2>
          <span>Shared with your partner</span>
        </div>
        <div className="guest-grid">
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} className="guest-card">
              <div className="guest-poster" />
              <div className="guest-line" />
              <div className="guest-line short" />
            </div>
          ))}
        </div>
      </div>
      <SignInCard
        body="Save movies and series, rate them together and keep a history of what you've watched, on any device."
        onSignIn={onSignIn}
      />
    </section>
  );
}
