/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2025-present TagSpaces GmbH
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

import {
  darken,
  decomposeColor,
  getContrastRatio,
  hslToRgb,
  lighten,
  PaletteOptions,
} from '@mui/material/styles';

/** Name of the user defined theme, available for the light and the dark mode */
export const CUSTOM_THEME = 'custom';

/** The colors of a custom theme, all stored as opaque #rrggbb */
export type CustomThemeColors = {
  primary: string;
  secondary: string;
  background: string;
};

/** WCAG AA for normal text */
const MIN_TEXT_CONTRAST = 4.5;

/** Opacity of the black text in the light mode of MUI, white is opaque */
const LIGHT_MODE_TEXT_OPACITY = 0.87;

const HSL_COLOR =
  /^hsla?\(\s*[\d.]+(deg)?\s*,\s*[\d.]+%\s*,\s*[\d.]+%\s*(,\s*[\d.]+%?\s*)?\)$/;

/**
 * Converts hex, rgb(a) and hsl(a) colors to an opaque #rrggbb. Returns undefined for
 * everything else (gradients, color names, damaged values): MUI throws on
 * unsupported colors, which would prevent the app from starting.
 */
export function toOpaqueHex(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const color = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(color)?.[1];
  if (hex) {
    return hex.length < 6
      ? `#${[...hex.slice(0, 3)].map((digit) => digit + digit).join('')}`
      : `#${hex.slice(0, 6)}`;
  }
  const rgb =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(,\s*[\d.]+%?\s*)?\)$/.exec(
      HSL_COLOR.test(color) ? hslToRgb(color) : color,
    );
  if (!rgb) {
    return undefined;
  }
  const channels = rgb.slice(1, 4).map((channel) => Math.round(+channel));
  if (!channels.every((channel) => channel >= 0 && channel <= 255)) {
    return undefined;
  }
  return `#${channels
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Can MUI calculate with this color? It throws on e.g. color names. */
export function isSupportedColor(value: unknown): boolean {
  try {
    decomposeColor(value as string);
    return true;
  } catch {
    return false;
  }
}

/** Replaces every missing or unusable color with the one from the fallback */
export function sanitizeCustomColors(
  value: unknown,
  fallback: CustomThemeColors,
): CustomThemeColors {
  const colors = (value ?? {}) as Partial<Record<string, unknown>>;
  return {
    primary: toOpaqueHex(colors.primary) ?? fallback.primary,
    secondary: toOpaqueHex(colors.secondary) ?? fallback.secondary,
    background: toOpaqueHex(colors.background) ?? fallback.background,
  };
}

export function createCustomPalette(
  colors: CustomThemeColors,
  isDark: boolean,
): PaletteOptions {
  const { primary, secondary, background } = colors;
  return {
    mode: isDark ? 'dark' : 'light',
    primary: {
      light: isDark ? darken(primary, 0.6) : lighten(primary, 0.8),
      main: primary,
      dark: darken(primary, 0.2),
    },
    secondary: { main: secondary },
    background: { default: background },
    divider: isDark ? '#555' : '#ddd',
  };
}

/** Is the automatic text color of the mode readable on this background? */
export function isTextReadable(background: string, isDark: boolean): boolean {
  // Darkening is the same as putting transparent black above the background
  const text = isDark ? '#fff' : darken(background, LIGHT_MODE_TEXT_OPACITY);
  return getContrastRatio(text, background) >= MIN_TEXT_CONTRAST;
}
