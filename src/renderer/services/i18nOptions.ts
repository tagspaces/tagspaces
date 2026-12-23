/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2017-present TagSpaces GmbH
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
import { BackendModule, InitOptions } from 'i18next';
import enCore from '../locales/en/core.json';
import enPeri from '../locales/en/peri.json';

const defaults: Record<string, any> = { core: enCore, peri: enPeri };

// Loads the locale files bundled as lazy webpack chunks, no HTTP involved.
// A missing locale falls back to English instead of failing the init.
export const localesBackend: BackendModule = {
  type: 'backend',
  init: () => {},
  // Two parameters, no callback: i18next then expects a promise.
  read: async (lng: string, ns: string) => {
    try {
      return await import(`../locales/${lng}/${ns}.json`);
    } catch (e) {
      console.log(`Unable to load locale at ${lng}/${ns}\n`, e);
      return defaults[ns] ?? defaults.core;
    }
  },
};

// @ts-ignore
const options: InitOptions = {
  debug: false,
  returnNull: false,
  fallbackLng: 'en',
  // load: 'all', // ['en', 'de'], // we only provide en, de -> no region specific locals like en-US, de-DE
  ns: ['core', 'peri'],
  defaultNS: 'core',
  // attributes: ['t', 'i18n'],
  keySeparator: false,
  // getAsync: true,
  // debug: true,
  /* interpolation: {
    escapeValue: false, // not needed for react!!
    formatSeparator: ',',
    format: (value, format) => {
      if (format === 'uppercase') return value.toUpperCase();
      return value;
    }
  } */
};

export default options;
