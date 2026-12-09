import { countryName, useStreaming, type StreamingOption } from "./streaming";

const names = (options: StreamingOption[]) => options.map((option) => option.name);

// "Where to watch" in the details sheet: the services that have the title in the
// person's country. Streaming (in a subscription or free) first, then rent or buy.
export function WhereToWatch({ imdbId, country, enabled }: { imdbId?: string; country: string; enabled: boolean }) {
  const state = useStreaming(imdbId, country, enabled);
  if (!state || state.status === "failed") return null;
  if (state.status === "loading") return <p className="where where-loading">Checking where to watch...</p>;

  const stream = state.options.filter((option) => option.kind === "stream" || option.kind === "free");
  const paid = state.options.filter((option) => option.kind === "rent" || option.kind === "buy");
  // One chip per service; rent and buy of the same service are one chip with its lowest price shown on it.
  const paidServices = names(paid).filter((name, index, all) => all.indexOf(name) === index);
  const cheapest = (name: string) =>
    paid
      .filter((option) => option.name === name && option.price)
      .map((option) => option.price as string)
      .sort((a, b) => (parseFloat(a.replace(/[^\d.]/g, "")) || 0) - (parseFloat(b.replace(/[^\d.]/g, "")) || 0))[0];
  const linkOf = (name: string) => state.options.find((option) => option.name === name && option.link)?.link;

  const chip = (name: string, note?: string) => {
    const link = linkOf(name);
    const content = (
      <>
        {name}
        {note && <small>{note}</small>}
      </>
    );
    return link ? (
      <a key={name} className="where-chip" href={link} target="_blank" rel="noopener noreferrer">
        {content}
      </a>
    ) : (
      <span key={name} className="where-chip">
        {content}
      </span>
    );
  };

  return (
    <section className="where" aria-label={`Where to watch in ${countryName(country)}`}>
      <h4>Where to watch · {countryName(country)}</h4>
      {stream.length === 0 && paid.length === 0 && <p className="where-none">Not on any service in {countryName(country)} right now.</p>}
      {stream.length > 0 && (
        <div className="where-row">
          <span>Stream</span>
          <div>{names(stream).filter((name, index, all) => all.indexOf(name) === index).map((name) => chip(name))}</div>
        </div>
      )}
      {paid.length > 0 && (
        <div className="where-row">
          <span>Rent or buy</span>
          <div>{paidServices.map((name) => chip(name, cheapest(name)))}</div>
        </div>
      )}
      <p className="where-credit">
        Streaming data from{" "}
        <a href="https://www.movieofthenight.com" target="_blank" rel="noopener noreferrer">
          Movie of the Night
        </a>
      </p>
    </section>
  );
}
