// Pure helpers for the tsfile:// media protocol URLs used for local files in
// Electron. Keep this file free of AppConfig / electron imports so it can be
// unit-tested directly.

const MEDIA_PROTOCOL_PREFIX = 'tsfile://';

/**
 * Escape the characters of a local path that would change the meaning of the
 * URL it is embedded in:
 *  - `%` starts a percent-escape. Left raw, a name like `50%off.jpg` becomes a
 *    malformed escape (the protocol handler's fileURLToPath throws) and a name
 *    like `100%25.jpg` silently resolves to a different file (`100%.jpg`).
 *  - `#` starts the fragment, so the rest of the path is dropped.
 * `%` must be replaced first, otherwise the `%23` produced for `#` would be
 * escaped again.
 * Everything else (spaces, brackets, unicode) is left as is: Chromium and
 * fileURLToPath already round-trip those.
 */
export function encodeLocalPathForUrl(path: string): string {
  if (!path) return path;
  return path.replace(/%/g, '%25').replace(/#/g, '%23');
}

/**
 * Reverse of CommonLocation.normalizeUrl for local Electron paths: turns a
 * tsfile:// URL back into the filesystem path it was built from. Anything that
 * is not a tsfile:// URL is returned unchanged, so it is safe to call on raw
 * paths, S3 keys and signed URLs.
 *
 *   tsfile:///Users/me/.ts/50%25off.jpg.jpg -> /Users/me/.ts/50%off.jpg.jpg
 *   tsfile:///C:/Users/me/.ts/a.jpg         -> C:/Users/me/.ts/a.jpg
 *   tsfile://server/share/.ts/a.jpg         -> //server/share/.ts/a.jpg (UNC)
 */
export function mediaUrlToPath(url: string): string {
  if (!url || !url.startsWith(MEDIA_PROTOCOL_PREFIX)) {
    return url;
  }
  let rest = url.slice(MEDIA_PROTOCOL_PREFIX.length);
  if (/^\/[A-Za-z]:\//.test(rest)) {
    // Windows drive path: drop the slash in front of the drive letter
    rest = rest.slice(1);
  } else if (!rest.startsWith('/')) {
    // UNC: the server was encoded as the URL authority
    rest = '//' + rest;
  }
  try {
    return decodeURIComponent(rest);
  } catch (e) {
    // not produced by normalizeUrl (stray raw %) - use it as it is
    return rest;
  }
}
