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

export type AiRequestInit = {
  method: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
};

/**
 * `fetch` for AI servers. On Android/iOS the request goes over the native HTTP
 * stack, because the WebView cannot reach servers in the local network (see
 * `httpStream` in io-capacitor); everywhere else this is the plain `fetch`.
 */
export function aiFetch(url: string, init: AiRequestInit): Promise<Response> {
  if (AppConfig.isCapacitor) {
    // eslint-disable-next-line global-require
    const ioAPI = require('-/services/io-capacitor');
    return ioAPI.httpStream(url, init);
  }
  return fetch(url, init);
}
