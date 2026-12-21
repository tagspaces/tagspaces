/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 *
 */

import AppConfig from '-/AppConfig';

function normalizeHost(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '') // IPv6 brackets, as in URL.hostname
    .replace(/\.$/, '');
}

/** The device itself: traffic never leaves it. */
export function isLoopbackHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  return host === 'localhost' || host === '::1' || /^127(\.\d+){3}$/.test(host);
}

/**
 * Hosts that can only be in the user's own network: loopback, private IP
 * ranges (incl. link-local and 100.64.0.0/10, used by VPNs like Tailscale),
 * plain computer names and `.local`. Deliberately no other domain names, since
 * iOS (NSAllowsLocalNetworking) doesn't accept those over http:// either.
 *
 * Expects `URL.hostname`, which normalizes disguised IPs such as 0x7f.1.
 */
export function isLocalNetworkHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (!host) {
    return false;
  }
  if (isLoopbackHost(host)) {
    return true;
  }
  if (host.includes(':')) {
    return /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
  }
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (ip) {
    const a = Number(ip[1]);
    const b = Number(ip[2]);
    return (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return !host.includes('.') || host.endsWith('.local');
}

/** `blocked`: http:// that this platform or the app refuses. */
export type HttpIssue = 'notEncrypted' | 'blocked';

/**
 * Tells what is wrong with the address of a server, if it uses http://. Empty,
 * incomplete, https:// and loopback addresses have no issue.
 */
export function getHttpIssue(
  address: string | undefined,
  limit?: 'localOnly' | 'httpsOnly',
): HttpIssue | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch (e) {
    return undefined;
  }
  if (url.protocol !== 'http:' || isLoopbackHost(url.hostname)) {
    return undefined;
  }
  if (
    limit === 'httpsOnly' ||
    (limit === 'localOnly' && !isLocalNetworkHost(url.hostname))
  ) {
    return 'blocked';
  }
  return 'notEncrypted';
}

/**
 * S3 requests, unlike those to AI servers, run in the WebView: on Android it
 * blocks all http:// as mixed content. On iOS http:// would work with any
 * server, so it is limited to the local network here.
 */
export function getS3HttpIssue(endpointURL?: string): HttpIssue | undefined {
  if (AppConfig.isCapacitorAndroid) {
    return getHttpIssue(endpointURL, 'httpsOnly');
  }
  return getHttpIssue(
    endpointURL,
    AppConfig.isCapacitoriOS ? 'localOnly' : undefined,
  );
}

/** Translation key that explains a `blocked` S3 address. */
export const s3HttpBlockedKey = AppConfig.isCapacitorAndroid
  ? 'core:s3HttpsOnly'
  : 'core:engineUrlHttpNotLocal';
