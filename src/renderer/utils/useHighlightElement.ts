/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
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

import { useTheme } from '@mui/material/styles';
import { useCallback } from 'react';

const WAIT_FOR_ELEMENT = 5000;
const POLL_INTERVAL = 100;
const PULSE_DURATION = 1500;
const PULSES = 4;

/** Only the last requested element is highlighted */
let lastRequest = 0;
let lastAnimation: Animation | undefined;

export function stopHighlight(): void {
  lastRequest += 1;
  lastAnimation?.cancel();
  lastAnimation = undefined;
}

/**
 * Pulses the element with this data-tid, to show the user where it is. Waits
 * for elements which are not rendered yet, e.g. in a panel just being opened,
 * and gives up silently if they do not appear.
 */
export function highlightElement(tid: string, color: string): void {
  stopHighlight();
  const request = lastRequest;
  const giveUpAt = Date.now() + WAIT_FOR_ELEMENT;

  const tryHighlight = () => {
    if (request !== lastRequest) return;
    const element = document.querySelector<HTMLElement>(`[data-tid="${tid}"]`);
    if (!element) {
      if (Date.now() < giveUpAt) setTimeout(tryHighlight, POLL_INTERVAL);
      return;
    }
    const on = { boxShadow: `0 0 7px 6px ${color}` };
    const off = { boxShadow: '0 0 0 0 transparent' };
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    element.scrollIntoView({ block: 'nearest' });
    lastAnimation = element.animate(reducedMotion ? [on, on] : [on, off, on], {
      duration: PULSE_DURATION,
      iterations: PULSES,
    });
  };
  tryHighlight();
}

export function useHighlightElement(): (tid: string) => void {
  const color = useTheme().palette.secondary.main;
  return useCallback((tid: string) => highlightElement(tid, color), [color]);
}
