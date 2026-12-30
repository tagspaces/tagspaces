import { expect, test } from '@playwright/test';
import AppConfig from '-/AppConfig';
import { readPersistedThemeSettings } from '-/services/credentialsBootstrap';
import {
  isTextReadable,
  sanitizeCustomColors,
  toOpaqueHex,
} from '-/utils/customTheme';
import { createTSTheme, getThemeColors } from '-/utils/Themes';
import { alpha } from '@mui/material/styles';

const fallback = {
  primary: '#1dd19f',
  secondary: '#e22e60',
  background: '#ffffff',
};

test.describe('Custom theme colors', () => {
  test('toOpaqueHex returns an opaque hex color or undefined', () => {
    expect(toOpaqueHex('rgba(16, 32, 48, 0.5)')).toBe('#102030');
    expect(toOpaqueHex('rgb(16,32,48)')).toBe('#102030');
    expect(toOpaqueHex('#ABC')).toBe('#aabbcc');
    expect(toOpaqueHex('#10203080')).toBe('#102030');
    expect(toOpaqueHex('hsl(210, 80%, 45%)')).toBe('#1773cf');
    expect(toOpaqueHex('hsla(210,80%,45%,0.5)')).toBe('#1773cf');
    for (const bad of [
      'linear-gradient(90deg, #fff 0%, #000 100%)',
      'transparent',
      'rgb(300,0,0)',
      'hsl(210, 80, 45)',
      'hsl(210, 80%, 145%)',
      '#12',
      '',
      null,
      undefined,
      5,
      {},
    ]) {
      expect(toOpaqueHex(bad)).toBeUndefined();
    }
  });

  test('invalid colors are replaced one by one', () => {
    expect(
      sanitizeCustomColors(
        { primary: '#102030', secondary: 'nonsense' },
        fallback,
      ),
    ).toEqual({ ...fallback, primary: '#102030' });
    for (const bad of [undefined, null, 'x', []]) {
      expect(sanitizeCustomColors(bad, fallback)).toEqual(fallback);
    }
  });

  test('the custom theme uses the colors', () => {
    const { palette } = createTSTheme('custom', true, {
      primary: '#102030',
      secondary: '#405060',
      background: '#708090',
    });
    expect(palette.mode).toBe('dark');
    expect(palette.primary.main).toBe('#102030');
    expect(palette.secondary.main).toBe('#405060');
    expect(palette.background.default).toBe('#708090');
  });

  test('the custom theme never throws', () => {
    for (const isDark of [false, true]) {
      const expected = getThemeColors(isDark ? 'darklegacy' : 'legacy', isDark);
      for (const bad of [
        undefined,
        null,
        {},
        { primary: 'linear-gradient(90deg, red 0%, blue 100%)' },
      ]) {
        const { palette } = createTSTheme('custom', isDark, bad);
        expect(palette.primary.main).toBe(expected.primary);
        expect(palette.background.default).toBe(expected.background);
      }
    }
  });

  test('built-in themes ignore the custom colors', () => {
    expect(
      createTSTheme('orange', false, { primary: '#102030' }).palette.primary
        .main,
    ).toBe('#ed7a13');
  });

  test('isTextReadable checks the automatic text color', () => {
    expect(isTextReadable('#ffffff', false)).toBe(true);
    expect(isTextReadable('#202020', false)).toBe(false);
    // The text of the light mode is not pure black
    expect(isTextReadable('#757575', false)).toBe(false);
    expect(isTextReadable('#7a7a7a', false)).toBe(false);
    expect(isTextReadable('#858585', false)).toBe(true);
    expect(isTextReadable('#202020', true)).toBe(true);
    expect(isTextReadable('#ffffff', true)).toBe(false);
  });

  test('the unlock screen reads the custom colors', () => {
    const colors = {
      primary: '#102030',
      secondary: '#405060',
      background: '#708090',
    };
    const settings = JSON.stringify({
      currentRegularTheme: 'custom',
      customLightTheme: colors,
    });
    const originalWindow = global.window;
    global.window = {
      ...originalWindow,
      localStorage: { getItem: () => JSON.stringify({ settings }) },
    };
    try {
      expect(readPersistedThemeSettings()).toMatchObject({
        currentRegularTheme: 'custom',
        customLightTheme: colors,
      });
    } finally {
      global.window = originalWindow;
    }
  });

  test('unsupported colors from an extconfig are replaced', () => {
    const { ExtLightThemeLightColor, ExtLightThemeMainColor } = AppConfig;
    try {
      // MUI components calculate with these colors and throw on color names
      AppConfig.ExtLightThemeLightColor = 'lightgreen';
      AppConfig.ExtLightThemeMainColor = 'hsl(210, 80%, 45%)';
      const { primary } = createTSTheme('legacy', false).palette;
      expect(primary.main).toBe('hsl(210, 80%, 45%)');
      expect(primary.light).toBe(primary.main);
      expect(getThemeColors('legacy', false).primary).toBe('#1773cf');
      expect(() => alpha(primary.light, 0.5)).not.toThrow();

      AppConfig.ExtLightThemeMainColor = 'green';
      expect(createTSTheme('legacy', false).palette.primary.main).toBe(
        '#1dd19f',
      );
    } finally {
      Object.assign(AppConfig, {
        ExtLightThemeLightColor,
        ExtLightThemeMainColor,
      });
    }
  });
});
