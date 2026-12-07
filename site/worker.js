// Serves the wumi-app.com home page behind a password. The check happens here on
// Cloudflare, so the page is never sent to anyone who has not entered it.
import { homePage, lockPage, notFoundPage } from "./pages.js";

const COOKIE = "wumi_access";
const DAYS_REMEMBERED = 30;
const encoder = new TextEncoder();

const sign = async (secret, text) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

// Compares without stopping at the first difference.
const same = (a, b) => {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
};

// The cookie holds its own expiry time, signed with the password. Changing the
// password signs everyone out.
const hasAccess = async (request, password) => {
  const found = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]+)`));
  if (!found) return false;
  const [, expires, signature] = found;
  if (Number(expires) < Date.now()) return false;
  return same(signature, await sign(password, expires));
};

const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "x-frame-options": "DENY",
      "referrer-policy": "same-origin",
    },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname === "www.wumi-app.com") {
      url.hostname = "wumi-app.com";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname !== "/") return html(notFoundPage, 404);

    const password = env.SITE_PASSWORD;
    // With no password set, stay locked rather than showing the page.
    if (!password) return html(lockPage("The password has not been set up yet."), 503);

    if (request.method === "POST") {
      const form = await request.formData().catch(() => null);
      const typed = String(form?.get("password") ?? "");
      // Both sides are signed first, so the comparison gives nothing away about the length.
      if (same(await sign(password, `try:${typed}`), await sign(password, `try:${password}`))) {
        const expires = String(Date.now() + DAYS_REMEMBERED * 24 * 60 * 60 * 1000);
        return new Response(null, {
          status: 303,
          headers: {
            location: "/",
            "set-cookie": `${COOKIE}=${expires}.${await sign(password, expires)}; Path=/; Max-Age=${DAYS_REMEMBERED * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax`,
          },
        });
      }
      // A short pause makes guessing slower.
      await new Promise((resolve) => setTimeout(resolve, 800));
      return html(lockPage("That password isn't right."), 401);
    }

    return (await hasAccess(request, password)) ? html(homePage) : html(lockPage(), 401);
  },
};
