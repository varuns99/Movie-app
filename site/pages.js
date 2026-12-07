// The pages of wumi-app.com. Edit the words here, then run: pnpm site:deploy
const LOOP = "M120 122C94 62 34 57 30 105C24 153 78 169 120 122C168 69 224 80 226 140C228 203 161 210 120 122Z";

const page = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="Wumi helps you find something to watch, together. Coming soon.">
<meta name="theme-color" content="#000000">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/site.css">
</head>
<body>
${body}
</body>
</html>`;

const mark = (className) =>
  `<svg class="${className}" viewBox="0 0 256 256" aria-hidden="true"><path d="${LOOP}" pathLength="1"/></svg>`;

// The wordmark is still a picture; the filter paints it lilac, as the app does.
const wordmark = `<svg class="wordmark" viewBox="0 0 870 265" role="img" aria-label="Wumi">
<defs><filter id="lilac" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0.847  0 0 0 0 0.769  0 0 0 0 1  2.5 0 0 0 -1"/></filter></defs>
<image href="/wordmark.png" width="870" height="265" filter="url(#lilac)"/></svg>`;

export const homePage = page(
  "Wumi: coming soon",
  `<main class="home">
  <header>
    <p class="soon">Coming soon</p>
    ${mark("mark draw")}
    ${wordmark}
    <h1>Find something to watch, together.</h1>
    <p class="lead">Less scrolling, more watching. Wumi helps you and your people settle on tonight's movie or series.</p>
  </header>
  <ul class="points">
    <li><h2>One shared list</h2><p>Everyone adds the movies and series they want to see.</p></li>
    <li><h2>A spin when you're stuck</h2><p>Let Wumi pick from your list, or turn up something new.</p></li>
    <li><h2>Your own taste</h2><p>Rate what you watch, and see what suits you next.</p></li>
  </ul>
  <footer>&copy; 2026 Wumi &middot; <a href="/privacy">Privacy policy</a></footer>
</main>`,
);

export const lockPage = (message = "") =>
  page(
    "Wumi",
    `<main class="lock">
  ${mark("mark")}
  <h1>Wumi</h1>
  <p class="lead">This page is private for now.</p>
  <form method="post" action="/">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
    <button type="submit">Enter</button>
  </form>
  <p class="message" role="alert">${message}</p>
  <footer><a href="/privacy">Privacy policy</a></footer>
</main>`,
  );

export const notFoundPage = page(
  "Page not found",
  `<main class="lock">
  ${mark("mark")}
  <h1>Page not found</h1>
  <p class="lead"><a href="/">Go to the home page</a></p>
</main>`,
);
