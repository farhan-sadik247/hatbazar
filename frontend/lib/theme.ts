// Light / dark mode. The choice lives in localStorage ("hb-theme": "light" | "dark"); with no
// choice the system setting decides. THEME_SCRIPT runs in <head> before the page paints, so a
// dark page never flashes white. The `dark` class on <html> switches the tokens (app/globals.css).

export type Theme = "light" | "dark";

const KEY = "hb-theme";
const EVENT = "hb-theme-change";

export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode without storage: the switch still works for this page.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: re-read when the switch (in any component) changes the theme. */
export function subscribeTheme(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
