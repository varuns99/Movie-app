import { useState } from "react";
import { answerFor, countryName, isAsking, summarise, useWhere, type StreamingOption } from "./streaming";
import { ServiceDot } from "./ServiceDot";

const lowestPrice = (options: StreamingOption[], name: string) =>
  options
    .filter((option) => option.name === name && option.price && (option.kind === "rent" || option.kind === "buy"))
    .map((option) => option.price as string)
    .sort((a, b) => (parseFloat(a.replace(/[^\d.]/g, "")) || 0) - (parseFloat(b.replace(/[^\d.]/g, "")) || 0))[0];

// "Where to watch" in the details sheet: one line with round icons for the services
// that have it in the person's country (most popular first); tap it to open the full
// list with rent and buy prices and links.
export function WhereToWatch({ imdbId, country, enabled }: { imdbId?: string; country: string; enabled: boolean }) {
  const [open, setOpen] = useState(false);
  useWhere(imdbId ? [imdbId] : [], country, enabled);
  if (!enabled || !imdbId) return null;
  const options = answerFor(imdbId, country);
  if (!options) {
    return isAsking(imdbId, country) ? <p className="where where-loading">Checking where to watch...</p> : null;
  }

  const { services, paid } = summarise(options, country);
  const place = countryName(country);
  const names = services.length > 2 ? `${services[0].name}, ${services[1].name} +${services.length - 2}` : services.map((service) => service.name).join(", ");
  const rentOrBuy = options.filter((option) => option.kind === "rent" || option.kind === "buy");
  const paidNames = rentOrBuy.map((option) => option.name).filter((name, index, all) => all.indexOf(name) === index);

  const chip = (name: string, note?: string) => {
    const link = options.find((option) => option.name === name && option.link)?.link;
    const color = options.find((option) => option.name === name)?.color;
    const content = (
      <>
        <ServiceDot name={name} color={color} size={20} />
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
    <section className="where" aria-label={`Where to watch in ${place}`}>
      <button type="button" className="where-strip" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span className="where-dots">
          {services.slice(0, 3).map((service) => (
            <ServiceDot key={service.name} name={service.name} color={service.color} size={26} />
          ))}
        </span>
        <span className="where-names">{names || (paid ? "Rent or buy" : `Not on a service in ${place}`)}</span>
        <span className="where-more">{services.length > 0 && paid ? "Rent or buy" : ""} ›</span>
      </button>
      {open && (
        <div className="where-list">
          <h4>Where to watch · {place}</h4>
          {services.length > 0 && (
            <div className="where-row">
              <span>Stream</span>
              <div>{services.map((service) => chip(service.name))}</div>
            </div>
          )}
          {paidNames.length > 0 && (
            <div className="where-row">
              <span>Rent or buy</span>
              <div>{paidNames.map((name) => chip(name, lowestPrice(options, name)))}</div>
            </div>
          )}
          {services.length === 0 && paidNames.length === 0 && <p className="where-none">Not on any service in {place} right now.</p>}
        </div>
      )}
    </section>
  );
}
