/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/** A link is replaced this long before it expires, so it still loads when used */
const EXPIRY_MARGIN = 5 * 60 * 1000;

type CachedUrl = {
  url: string;
  expirationTime: number;
  validSeconds: number;
  version?: number;
};

export type UrlCache = {
  /**
   * @param validSeconds how long the link was asked to be valid
   * @param version modification date of the file, if known. A link signed for
   * another version is not returned: the same link would show the old content
   * from the browser cache
   */
  get(path: string, validSeconds: number, version?: number): string | undefined;
  set(path: string, url: string, validSeconds: number, version?: number): void;
  delete(path: string): void;
};

/** Signed links of the files of one location */
export function createUrlCache(now: () => number = Date.now): UrlCache {
  const cache = new Map<string, CachedUrl>();
  const getKey = (path: string) => path.replace(/^\/+/, '');

  return {
    get(path, validSeconds, version) {
      const cached = cache.get(getKey(path));
      return cached &&
        cached.expirationTime - EXPIRY_MARGIN > now() &&
        cached.validSeconds >= validSeconds &&
        (version === undefined || cached.version === version)
        ? cached.url
        : undefined;
    },
    set(path, url, validSeconds, version) {
      cache.set(getKey(path), {
        url,
        expirationTime: now() + validSeconds * 1000,
        validSeconds,
        version,
      });
    },
    delete(path) {
      cache.delete(getKey(path));
    },
  };
}
