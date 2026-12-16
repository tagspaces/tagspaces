// Pure URL checks for the main process. Keep this file electron-free so it can
// be unit-tested without pulling in electron.

function getProtocol(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    return new URL(url).protocol;
  } catch (e) {
    return undefined;
  }
}

/**
 * Only allow http/https requests. Without this, net.fetch would also resolve
 * file:// (local file read) and other schemes — an SSRF / local-file-read risk,
 * especially since image URLs are taken from fetched (untrusted) page content.
 */
export function isHttpUrl(url: unknown): boolean {
  const protocol = getProtocol(url);
  return protocol === 'http:' || protocol === 'https:';
}

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * Scheme allowlist for shell.openExternal, which hands the URL to the OS: a
 * malicious file:// or custom scheme (ms-msdt:, search-ms:, etc.) could trigger
 * arbitrary code execution. file:// is easy to reach by accident — a link
 * without a scheme (`//host/share/x.exe`) in a description resolves to it,
 * because the app page itself is loaded from file://.
 */
export function isExternalUrlAllowed(url: unknown): boolean {
  const protocol = getProtocol(url);
  return protocol !== undefined && EXTERNAL_PROTOCOLS.has(protocol);
}

/**
 * URL for a new app window. The window carries the privileged preload, so it
 * must only ever load the app's own page: take the query and hash from the
 * requested URL and nothing else. Rebuilding beats comparing prefixes, since
 * the renderer's location.href is percent-encoded and appUrl is not.
 */
export function buildAppWindowUrl(appUrl: string, requested?: unknown): string {
  if (typeof requested !== 'string') return appUrl;
  try {
    const { search, hash } = new URL(requested);
    return appUrl + search + hash;
  } catch (e) {
    return appUrl;
  }
}
