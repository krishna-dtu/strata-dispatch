declare const __STRATA_CONFIG__: { mode: "demo" | "fullstack"; api: string; ws: string };

const config = __STRATA_CONFIG__;
export const demo = config.mode === "demo";
export const apiOrigin = config.api || location.origin;
export const websocketUrl = new URL(config.ws || apiOrigin.replace(/^http/, "ws") + "/live");
websocketUrl.searchParams.set("stream", "2");
export const split = apiOrigin !== location.origin ||
  websocketUrl.origin.replace(/^ws/, "http") !== location.origin;
export const apiUrl = (path: string) => apiOrigin + "/api/" + path;
const sessionKey = "strata-session:" + apiOrigin;
export const sessionToken = () => split ? sessionStorage.getItem(sessionKey) : null;
export function saveSession(token?: string) {
  if (!split) return;
  if (token) sessionStorage.setItem(sessionKey, token);
  else sessionStorage.removeItem(sessionKey);
}
