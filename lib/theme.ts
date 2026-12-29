export const THEME_STORAGE_KEY = "arvello-theme";
export const SIDEBAR_STORAGE_KEY = "arvello-sidebar";
export const THEME_COLORS = { light: "#F8FAFC", dark: "#121822" } as const;

export type Theme = keyof typeof THEME_COLORS;

// Runs before first paint so a saved theme or collapsed sidebar never flashes the default.
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.classList.toggle("dark",t==="dark");if(localStorage.getItem("${SIDEBAR_STORAGE_KEY}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}})()`;

export function readTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function paintTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", THEME_COLORS[theme]));
}

export function saveTheme(theme: Theme) {
  paintTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private browsing can block storage; the theme still applies to this page.
  }
}

export function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  const system = matchMedia("(prefers-color-scheme: dark)");
  const followSystem = () => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {}
    if (!saved) paintTheme(system.matches ? "dark" : "light");
  };
  system.addEventListener("change", followSystem);

  return () => {
    observer.disconnect();
    system.removeEventListener("change", followSystem);
  };
}

export function readSidebarCollapsed(): boolean {
  return document.documentElement.dataset.sidebar === "collapsed";
}

export function saveSidebarCollapsed(collapsed: boolean) {
  const value = collapsed ? "collapsed" : "expanded";
  document.documentElement.dataset.sidebar = value;
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, value);
  } catch {}
}

export function subscribeSidebar(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => observer.disconnect();
}
