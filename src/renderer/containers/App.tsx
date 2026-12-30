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

import AppConfig from '-/AppConfig';
import {
  getCurrentTheme,
  getCustomDarkTheme,
  getCustomLightTheme,
  getDefaultDarkTheme,
  getDefaultRegularTheme,
} from '-/reducers/settings';
import { createTSTheme } from '-/utils/Themes';
import GlobalStyles from '@mui/material/GlobalStyles';
import { StyledEngineProvider, ThemeProvider } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useMemo } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { shallowEqual, useSelector } from 'react-redux';

interface Props {
  children: React.ReactNode;
}

function App({ children }: Props) {
  const { i18n } = useTranslation();
  const currentTheme = useSelector(getCurrentTheme);
  const defaultDarkTheme = useSelector(getDefaultDarkTheme);
  const defaultRegularTheme = useSelector(getDefaultRegularTheme);
  // Compared by value: settings synced from another window are new objects and
  // must not create a new theme, which would reload the opened files
  const customLightTheme = useSelector(getCustomLightTheme, shallowEqual);
  const customDarkTheme = useSelector(getCustomDarkTheme, shallowEqual);
  const systemDarkMode = useMediaQuery('(prefers-color-scheme: dark)');

  // Memoize theme selection for performance and clarity
  const theme = useMemo(() => {
    let lightTheme = createTSTheme(
      defaultRegularTheme,
      false,
      customLightTheme,
    );
    let darkTheme = createTSTheme(defaultDarkTheme, true, customDarkTheme);

    switch (currentTheme) {
      case 'light':
        return lightTheme;
      case 'dark':
        return darkTheme;
      case 'system':
        return systemDarkMode ? darkTheme : lightTheme;
      default:
        return lightTheme;
    }
  }, [
    currentTheme,
    defaultDarkTheme,
    defaultRegularTheme,
    customLightTheme,
    customDarkTheme,
    systemDarkMode,
  ]);

  useEffect(() => {
    // Expose the active UI language to assistive technologies (WCAG 3.1.1)
    document.documentElement.lang = i18n.language.replace('_', '-');
  }, [i18n.language]);

  useEffect(() => {
    const darkMode = theme.palette.mode === 'dark';
    // For 3th party css like TailwindCSS
    document.documentElement.setAttribute(
      'data-theme',
      darkMode ? 'dark' : 'light',
    );
    document.documentElement.classList.toggle('dark', darkMode);
  }, [theme.palette.mode]);

  useEffect(() => {
    if (AppConfig.isElectron) {
      window.electronIO.ipcRenderer.sendMessage(
        'set-native-theme',
        ['light', 'dark'].includes(currentTheme) ? currentTheme : 'system',
      );
    }
  }, [currentTheme]);

  return (
    <StyledEngineProvider injectFirst>
      <ThemeProvider theme={theme}>
        {/* Theme text colour for everything that doesn't set its own (plain
            Box/div text), so it can't fall back to the browser's black in
            dark mode. Deliberately not CssBaseline: that would also change
            box-sizing, backgrounds and typography app-wide. */}
        <GlobalStyles
          styles={(t) => ({ body: { color: t.palette.text.primary } })}
        />
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </ThemeProvider>
    </StyledEngineProvider>
  );
}
export default App;
