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

import AppConfig from '-/AppConfig';
import {
  createCustomPalette,
  CUSTOM_THEME,
  CustomThemeColors,
  isSupportedColor,
  sanitizeCustomColors,
  toOpaqueHex,
} from '-/utils/customTheme';
import { alpha, createTheme } from '@mui/material';

/** The theme used when nothing else is selected */
export const getDefaultThemeName = (isDark: boolean): string =>
  isDark ? 'darklegacy' : 'legacy';

/**
 * The customizable colors of a built-in theme, those of the default theme for
 * an unknown name.
 */
export const getThemeColors = (
  themeName: string,
  isDark: boolean,
): CustomThemeColors => {
  const themes = isDark ? getDarkThemes() : getLightThemes();
  const theme = themes[themeName] ?? themes[getDefaultThemeName(isDark)];
  // The default themes can be changed with an extconfig, which may contain
  // color formats unsupported here
  return {
    primary:
      toOpaqueHex(theme.primary.main) ?? (isDark ? '#ff9abe' : '#1dd19f'),
    secondary: toOpaqueHex(theme.secondary.main) ?? '#777777',
    background:
      toOpaqueHex(theme.background.default) ?? (isDark ? '#282a36' : '#ffffff'),
  };
};

export const createTSTheme = (
  themeName: string,
  isDark: boolean = false,
  customColors?: unknown,
) => {
  let palette = isDark
    ? getDarkThemes()[themeName]
    : getLightThemes()[themeName];
  if (themeName === CUSTOM_THEME) {
    palette = createCustomPalette(
      sanitizeCustomColors(
        customColors,
        getThemeColors(getDefaultThemeName(isDark), isDark),
      ),
      isDark,
    );
  }
  if (!palette) {
    const primaryLightColor = isDark
      ? AppConfig.ExtDarkThemeLightColor
      : AppConfig.ExtLightThemeLightColor;
    const primaryMainColor = isDark
      ? AppConfig.ExtDarkThemeMainColor
      : AppConfig.ExtLightThemeMainColor;
    palette = {
      mode: isDark ? 'dark' : 'light',
      primary: {
        light: primaryLightColor,
        main: primaryMainColor,
        dark: primaryMainColor,
      },
      secondary: { main: isDark ? '#bbb' : '#777' },
      divider: isDark ? '#555' : '#ddd',
    };
  }

  // The colors of the default themes can come from an extconfig. An unsupported
  // one would crash the app: here or in the first component calculating with it.
  const { light, main, dark } = palette.primary;
  const safeMain = isSupportedColor(main)
    ? main
    : getThemeColors(getDefaultThemeName(isDark), isDark).primary;
  palette.primary = {
    light: isSupportedColor(light) ? light : safeMain,
    main: safeMain,
    dark: isSupportedColor(dark) ? dark : safeMain,
  };

  return createTheme({
    palette,
    components: {
      MuiDialog: {
        styleOverrides: {
          paper: ({ theme }) => ({
            borderRadius: AppConfig.defaultCSSRadius,
            // On small screens dialogs render fullScreen (edge-to-edge); keep
            // the corners rounded against the backdrop instead of squaring them.
            [theme.breakpoints.down('md')]: {
              borderRadius: 0,
            },
            // FullScreen dialogs (mobile) cover the whole viewport including the
            // notch, but never inset their top. Push the content below the notch
            // using the --sat variable (kept correct by io-capacitor's recovery
            // on iOS, so it survives the WKWebView env() collapse after the
            // in-app browser). On web/desktop --sat resolves to 0 — no-op.
            '&.MuiDialog-paperFullScreen': {
              paddingTop: 'var(--sat, env(safe-area-inset-top, 0px))',
            },
          }),
        },
      },
      // Round the corners of every context menu / dropdown menu surface and
      // give it the macOS/iOS frosted-glass look: a translucent paper color
      // with a backdrop blur, so the content behind shines through.
      MuiMenu: {
        styleOverrides: {
          paper: ({ theme }) => ({
            borderRadius: AppConfig.defaultCSSRadius,
            backgroundColor: alpha(theme.palette.background.paper, 0.7),
            // Remove the semi-opaque elevation overlay MUI paints on dark
            // paper — it would dull the translucency.
            backgroundImage: 'none',
            backdropFilter: 'blur(18px) saturate(180%)',
            WebkitBackdropFilter: 'blur(18px) saturate(180%)',
            border: `1px solid ${alpha(theme.palette.divider, 0.4)}`,
          }),
        },
      },
    },
  });
};

export const getDarkThemes = (): Record<string, any> => {
  const darkThemes: Record<string, any> = {};
  darkThemes['darklegacy'] = {
    mode: 'dark',
    primary: {
      light: AppConfig.ExtDarkThemeLightColor,
      main: AppConfig.ExtDarkThemeMainColor, // #ff9abe
      dark: AppConfig.ExtDarkThemeMainColor,
    },
    secondary: { main: '#006541' },
    background: { default: '#282A36' },
    divider: '#555',
  };
  darkThemes['dracula'] = {
    mode: 'dark',
    primary: {
      light: '#503d50',
      main: '#BD93F9',
      dark: '#BD93F9',
    },
    secondary: { main: '#426c06' },
    divider: '#555',
    background: { default: '#282A36' },
    text: { primary: '#f8f8f2' },
  };
  darkThemes['darkblue'] = {
    mode: 'dark',
    primary: {
      light: '#a6def4',
      main: '#3bc8ff',
      dark: '#3bc8ff',
    },
    secondary: { main: '#c43700' },
    background: { default: '#001E3C' },
    text: { primary: '#f8f8f2' },
    divider: '#555',
  };
  darkThemes['oilgreen'] = {
    mode: 'dark',
    primary: {
      light: '#138086',
      main: '#138086',
      dark: '#04484cff',
    },
    secondary: { main: '#ec7f79' },
    background: { default: '#000' },
    text: { primary: '#f8f8f2' },
    divider: '#555',
  };
  darkThemes['orangegreen'] = {
    mode: 'dark',
    primary: {
      light: '#f3b759',
      main: '#f3b759',
      dark: '#fd8f52',
    },
    secondary: { main: '#0c48a6' },
    background: { default: '#0d4a3a' },
    text: { primary: '#f8f8f2' },
    divider: '#555',
  };
  darkThemes['limecoal'] = {
    mode: 'dark',
    primary: {
      light: '#a8b735ff', // fe7f2d
      main: '#a8b735ff',
      dark: '#a8b735ff',
    },
    secondary: { main: '#5748ca' },
    background: { default: '#233d4d' },
    text: { primary: '#f8f8f2' },
    divider: '#555',
  };
  return darkThemes;
};

export const getLightThemes = (): Record<string, any> => {
  const lightThemes: Record<string, any> = {};
  lightThemes['legacy'] = {
    mode: 'light',
    primary: {
      light: AppConfig.ExtLightThemeLightColor,
      main: AppConfig.ExtLightThemeMainColor, // #1dd19f
      dark: AppConfig.ExtLightThemeMainColor,
    },
    secondary: { main: '#e22e60' },
    background: { default: '#fff' },
    divider: '#ddd',
  };
  lightThemes['newlight'] = {
    mode: 'light',
    primary: {
      light: '#a6def4',
      main: '#3bc8ff',
      dark: '#3bc8ff',
    },
    secondary: { main: '#c43700' },
    background: { default: '#f4f4f4ff' },
    divider: '#ddd',
  };
  lightThemes['orange'] = {
    mode: 'light',
    primary: {
      light: '#fcb272ff',
      main: '#ed7a13',
      dark: '#b45808ff',
    },
    secondary: { main: '#1285ec' },
    background: { default: '#f4f4f4ff' },
    divider: '#ddd',
  };
  lightThemes['herbal'] = {
    mode: 'light',
    primary: {
      light: '#b9d08fff',
      main: '#6a8042',
      dark: '#1e3006',
    },
    secondary: { main: '#957fbd' },
    background: { default: '#f4f4f4ff' },
    divider: '#ddd',
  };
  lightThemes['lemonblue'] = {
    mode: 'light',
    primary: {
      light: '#6a92baff',
      main: '#486989ff',
      dark: '#486989ff',
    },
    secondary: { main: '#b79676' },
    background: { default: '#f6f1dfff' },
    divider: '#ddd',
  };
  lightThemes['vanilablue'] = {
    mode: 'light',
    primary: {
      light: '#4c9db0',
      main: '#4c9db0',
      dark: '#4c9db0',
    },
    secondary: { main: '#b3624f' },
    background: { default: '#fbf0cdff' },
    divider: '#ddd',
  };
  return lightThemes;
};
