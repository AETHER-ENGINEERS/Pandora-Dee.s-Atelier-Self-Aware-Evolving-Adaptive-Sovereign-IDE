/** While toddler mode is on, every request this page makes of the desktop says so, and the desktop refuses what isn't a
 *  child's to do (server/kidGuard.mjs). */
export function markToddlerRequests(on: () => boolean) {
  const real = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (!on() || url.origin !== location.origin || !url.pathname.startsWith("/api/")) return real(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("x-seaside-kid", "1");
    return real(input, { ...init, headers });
  };
}
