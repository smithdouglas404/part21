export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Opens the application's own sign-in page, returning to the current page after.
export const startLogin = () => {
  const next = `${window.location.pathname}${window.location.search}`;
  window.location.href = `/login.html?next=${encodeURIComponent(next)}`;
};
