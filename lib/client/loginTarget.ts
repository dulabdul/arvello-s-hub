/** Where to go after login: the page that was asked for, as long as it is on this site. */
export function loginTarget(search: string, origin: string): string {
  const next = new URLSearchParams(search).get("next") ?? "/";
  const url = URL.canParse(next, origin) ? new URL(next, origin) : null;
  return url?.origin === origin ? url.href : `${origin}/`;
}
