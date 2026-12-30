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

import AppConfig from '-/AppConfig';
import TsButton from '-/components/TsButton';
import TsSelect from '-/components/TsSelect';
import ColorPickerDialog from '-/components/dialogs/ColorPickerDialog';
import { AppDispatch } from '-/reducers/app';
import {
  actions as SettingsActions,
  getCustomDarkTheme,
  getCustomLightTheme,
  getDefaultDarkTheme,
  getDefaultRegularTheme,
} from '-/reducers/settings';
import {
  CUSTOM_THEME,
  CustomThemeColors,
  isTextReadable,
  sanitizeCustomColors,
  toOpaqueHex,
} from '-/utils/customTheme';
import {
  getDarkThemes,
  getDefaultThemeName,
  getLightThemes,
  getThemeColors,
} from '-/utils/Themes';
import { Box, ListItemIcon } from '@mui/material';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

type ColorKey = keyof CustomThemeColors;

const COLOR_ROWS: Array<{ key: ColorKey; label: string; tid: string }> = [
  { key: 'primary', label: 'core:themeAccentColor', tid: 'Primary' },
  { key: 'background', label: 'core:themeBackgroundColor', tid: 'Background' },
  { key: 'secondary', label: 'core:themeHighlightColor', tid: 'Secondary' },
];

/** Labels of the color rows, makes them findable with the settings filter */
export const customThemeLabels = [
  'core:customTheme',
  ...COLOR_ROWS.map((row) => row.label),
];

function ThemeItem({
  name,
  colors,
}: {
  name: string;
  colors: CustomThemeColors;
}) {
  const radius = AppConfig.defaultCSSRadius;
  return (
    <div style={{ display: 'flex' }}>
      <ListItemIcon>
        <Box
          sx={{
            backgroundColor: colors.background,
            width: '30px',
            height: '30px',
            borderTopLeftRadius: radius,
            borderBottomLeftRadius: radius,
          }}
        />
        <Box
          sx={{
            backgroundColor: colors.primary,
            width: '30px',
            height: '30px',
            borderTopRightRadius: radius,
            borderBottomRightRadius: radius,
            marginRight: '10px',
          }}
        />
      </ListItemIcon>
      <ListItemText>{name}</ListItemText>
    </div>
  );
}

interface Props {
  isDark: boolean;
}

/** Selection of the light or dark theme and the colors of the custom one */
function ThemeSettings({ isDark }: Props) {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const currentTheme = useSelector(
    isDark ? getDefaultDarkTheme : getDefaultRegularTheme,
  );
  const storedColors = useSelector(
    isDark ? getCustomDarkTheme : getCustomLightTheme,
  );
  const [editedColor, setEditedColor] = useState<ColorKey | undefined>();

  const defaultColors = getThemeColors(getDefaultThemeName(isDark), isDark);
  const isCustom = currentTheme === CUSTOM_THEME;
  // Without own colors the custom theme starts with those of the current one
  const colors = storedColors
    ? sanitizeCustomColors(storedColors, defaultColors)
    : getThemeColors(currentTheme, isDark);
  const themeNames = Object.keys(isDark ? getDarkThemes() : getLightThemes());
  const baseTheme = themeNames.find((name) => {
    const themeColors = getThemeColors(name, isDark);
    return COLOR_ROWS.every(({ key }) => themeColors[key] === colors[key]);
  });
  const tidPrefix = 'customTheme' + (isDark ? 'Dark' : 'Light');

  const setColors = (newColors: CustomThemeColors) =>
    dispatch(SettingsActions.setCustomTheme(isDark, newColors));

  const selectTheme = (name: string) => {
    if (name === CUSTOM_THEME && !storedColors) {
      setColors(colors);
    }
    dispatch(
      isDark
        ? SettingsActions.setCurrentDarkTheme(name)
        : SettingsActions.setCurrentRegularTheme(name),
    );
  };

  const themeItems = themeNames.map((name) => (
    <MenuItem key={name} value={name}>
      <ThemeItem
        name={name.charAt(0).toUpperCase() + name.slice(1)}
        colors={getThemeColors(name, isDark)}
      />
    </MenuItem>
  ));

  return (
    <>
      <ListItem>
        <ListItemText
          primary={t(
            isDark ? 'core:themeDarkSelector' : 'core:themeRegularSelector',
          )}
        />
        <TsSelect
          data-tid={
            isDark
              ? 'settingsCurrentDarkThemeTID'
              : 'settingsCurrentRegularThemeTID'
          }
          fullWidth={false}
          value={currentTheme}
          onChange={(event: any) => selectTheme(event.target.value)}
        >
          {themeItems}
          <MenuItem value={CUSTOM_THEME}>
            <ThemeItem name={t('core:customTheme')} colors={colors} />
          </MenuItem>
        </TsSelect>
      </ListItem>
      {isCustom && (
        <Box sx={{ paddingLeft: '20px' }}>
          {COLOR_ROWS.map(({ key, label, tid }) => (
            <ListItem key={key}>
              <ListItemText
                primary={t(label as any)}
                secondary={
                  key === 'background' &&
                  !isTextReadable(colors.background, isDark) && (
                    <Typography
                      component="span"
                      variant="body2"
                      color="warning.main"
                      data-tid={tidPrefix + 'ContrastTID'}
                    >
                      {t('core:themeLowContrast')}
                    </Typography>
                  )
                }
              />
              <TsButton
                aria-label={t(label as any)}
                data-tid={tidPrefix + tid + 'TID'}
                sx={{
                  backgroundColor: colors[key],
                  border: '1px solid lightgray',
                  '&:hover': { backgroundColor: colors[key] },
                }}
                onClick={() => setEditedColor(key)}
              >
                &nbsp;
              </TsButton>
            </ListItem>
          ))}
          <ListItem sx={{ gap: '10px' }}>
            <ListItemText primary={t('core:themeStartFrom')} />
            <TsSelect
              data-tid={tidPrefix + 'StartFromTID'}
              fullWidth={false}
              value={baseTheme ?? ''}
              onChange={(event: any) =>
                setColors(getThemeColors(event.target.value, isDark))
              }
            >
              {themeItems}
            </TsSelect>
            <TsButton
              data-tid={tidPrefix + 'ResetTID'}
              onClick={() => setColors(defaultColors)}
            >
              {t('core:resetBtn')}
            </TsButton>
          </ListItem>
        </Box>
      )}
      {editedColor && (
        <ColorPickerDialog
          open
          color={colors[editedColor]}
          setColor={(color) => {
            // undefined if the dialog was confirmed without choosing a color
            const hex = toOpaqueHex(color);
            if (hex) {
              setColors({ ...colors, [editedColor]: hex });
            }
          }}
          onClose={() => setEditedColor(undefined)}
        />
      )}
    </>
  );
}

export default ThemeSettings;
