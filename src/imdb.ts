// A film's page on IMDb. IMDb cannot be shown inside our own windows (it refuses
// to load framed), so it is opened in a new tab. Text only: IMDb's logo and
// ratings are not ours to use.
const IMDB_ID = /^tt\d{6,10}$/;

export const imdbUrl = (imdbId?: string) =>
  imdbId && IMDB_ID.test(imdbId) ? `https://www.imdb.com/title/${imdbId}/` : undefined;
