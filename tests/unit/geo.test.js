import {
  formatGeoLocation,
  getGeoBounds,
  isGeoTag,
  isMgrsString,
  isPlusCode,
  parseGeoLocation,
  parseLatLon,
} from '-/utils/geo';
import { describe, expect, test } from '@playwright/test';

describe('Geo Utilities', () => {
  describe('isPlusCode', () => {
    test('should return true for valid plus code 8FWH4HVG+3V', () => {
      expect(isPlusCode('8FWH4HVG+3V')).toBe(true);
    });

    test('should return true for valid plus code 8FWH4HVG+2X', () => {
      expect(isPlusCode('8FWH4HVG+2X')).toBe(true);
    });

    test('should return true for valid plus code with 3 suffix chars 8FWH4HVG+2XQ', () => {
      expect(isPlusCode('8FWH4HVG+2XQ')).toBe(true);
    });

    test('should return true for plus code with surrounding spaces', () => {
      expect(isPlusCode(' 8FWH4HVG+3V ')).toBe(true);
    });

    test('should return false for empty string', () => {
      expect(isPlusCode('')).toBe(false);
    });

    test('should return false for null or undefined', () => {
      expect(isPlusCode(null)).toBe(false);
      expect(isPlusCode(undefined)).toBe(false);
    });

    test('should return false for invalid plus code without +', () => {
      expect(isPlusCode('8FWH4HVG3V')).toBe(false);
    });

    test('should return false for invalid characters', () => {
      expect(isPlusCode('INVALID+CODE')).toBe(false);
    });

    test('should handle lowercase plus codes', () => {
      expect(isPlusCode('8fwh4hvg+3v')).toBe(true);
    });
  });

  describe('isMgrsString', () => {
    test('should return true for valid MGRS code 18SUJ7082315291', () => {
      expect(isMgrsString('18SUJ7082315291')).toBe(true);
    });

    test('should return true for valid MGRS code 18SUJ70821529', () => {
      expect(isMgrsString('18SUJ70821529')).toBe(true);
    });

    test('should return true for valid MGRS code 18SUJ708152', () => {
      expect(isMgrsString('18SUJ708152')).toBe(true);
    });

    test('should return true for MGRS code with spaces', () => {
      expect(isMgrsString('18 SUJ 708 152')).toBe(true);
    });

    test('should return true for lowercase MGRS code', () => {
      expect(isMgrsString('18suj7082315291')).toBe(true);
    });

    test('should return false for empty string', () => {
      expect(isMgrsString('')).toBe(false);
    });

    test('should return false for null or undefined', () => {
      expect(isMgrsString(null)).toBe(false);
      expect(isMgrsString(undefined)).toBe(false);
    });

    test('should return false for invalid MGRS format', () => {
      expect(isMgrsString('INVALID')).toBe(false);
      expect(isMgrsString('ABC')).toBe(false);
    });

    test('should return false for wrong zone letter', () => {
      // 'B' is not valid for zone letter
      expect(isMgrsString('18BUJ7082315291')).toBe(false);
    });

    test('should return false for an odd number of digits', () => {
      // easting and northing need the same number of digits
      expect(isMgrsString('18SUJ70815')).toBe(false);
    });

    test('should return false for a zone outside of 1 to 60', () => {
      expect(isMgrsString('0NAA6602100000')).toBe(false);
      expect(isMgrsString('61SUJ708152')).toBe(false);
      expect(isMgrsString('60SUJ708152')).toBe(true);
      expect(isMgrsString('4QFJ12345678')).toBe(true);
    });
  });

  describe('parseLatLon', () => {
    test('should parse valid latitude and longitude', () => {
      const result = parseLatLon('40.7128,-74.0060');
      expect(result).not.toBe(false);
      expect(result.lat).toBe(40.7128);
      expect(result.lon).toBe(-74.006);
    });

    test('should parse coordinates with spaces', () => {
      const result = parseLatLon('40.7128 , -74.0060');
      expect(result).not.toBe(false);
      expect(result.lat).toBe(40.7128);
      expect(result.lon).toBe(-74.006);
    });

    test('should handle positive coordinates', () => {
      const result = parseLatLon('35.6895,139.6917');
      expect(result).not.toBe(false);
      expect(result.lat).toBe(35.6895);
      expect(result.lon).toBe(139.6917);
    });

    test('should handle maximum valid latitude (90)', () => {
      const result = parseLatLon('90,0');
      expect(result).not.toBe(false);
      expect(result.lat).toBe(90);
    });

    test('should handle maximum valid longitude (180)', () => {
      const result = parseLatLon('0,180');
      expect(result).not.toBe(false);
      expect(result.lon).toBe(180);
    });

    test('should return false for empty string', () => {
      expect(parseLatLon('')).toBe(false);
    });

    test('should return false for invalid format (no comma)', () => {
      expect(parseLatLon('40.7128 -74.0060')).toBe(false);
    });

    test('should return false for out of range latitude', () => {
      expect(parseLatLon('91,0')).toBe(false);
      expect(parseLatLon('-91,0')).toBe(false);
    });

    test('should return false for out of range longitude', () => {
      expect(parseLatLon('0,181')).toBe(false);
      expect(parseLatLon('0,-181')).toBe(false);
    });

    test('should return false for non-numeric input', () => {
      expect(parseLatLon('abc,def')).toBe(false);
    });
  });

  describe('isGeoTag', () => {
    test('should return true for valid plus code', () => {
      expect(isGeoTag('8FWH4HVG+3V')).toBe(true);
    });

    test('should return true for valid MGRS code', () => {
      expect(isGeoTag('18SUJ7082315291')).toBe(true);
    });

    test('should return false for non-geo strings', () => {
      expect(isGeoTag('random text')).toBe(false);
      expect(isGeoTag('12345')).toBe(false);
    });

    test('should return false for empty string', () => {
      expect(isGeoTag('')).toBe(false);
    });
  });

  describe('parseGeoLocation', () => {
    test('locates an MGRS code', () => {
      const { lat, lng } = parseGeoLocation('18SUJ7082315291');
      expect(lat).toBeCloseTo(38.977087, 5);
      expect(lng).toBeCloseTo(-76.491271, 5);
    });

    test('locates MGRS codes in lower case and with spaces', () => {
      const expected = parseGeoLocation('18SUJ7082315291');
      expect(expected).toBeDefined();
      expect(parseGeoLocation('18suj7082315291')).toEqual(expected);
      expect(parseGeoLocation('18S UJ 70823 15291')).toEqual(expected);
    });

    test('locates a less precise MGRS code', () => {
      const { lat, lng } = parseGeoLocation('18SUJ708152');
      expect(lat).toBeCloseTo(38.977, 2);
      expect(lng).toBeCloseTo(-76.491, 2);
    });

    test('locates a plus code', () => {
      // example from the Open Location Code project: 8FWH4HVG+3V in Munich
      expect(parseGeoLocation('8FWH4HVG+3V')).toEqual({
        lat: 48.142625,
        lng: 11.577125,
      });
    });

    test('locates plus codes in lower case and with a longer suffix', () => {
      expect(parseGeoLocation('8fwh4hvg+3v')).toEqual(
        parseGeoLocation('8FWH4HVG+3V'),
      );
      const { lat, lng } = parseGeoLocation('8FWH4HVG+2XQ');
      expect(lat).toBeCloseTo(48.142575, 6);
      expect(lng).toBeCloseTo(11.577469, 6);
    });

    test('locates every plus code which counts as a geo tag', () => {
      const expected = parseGeoLocation('8FWH4HVG+3V');
      for (const code of [' 8FWH4HVG+3V ', 'office 8fwh4hvg+3v']) {
        expect(isGeoTag(code)).toBe(true);
        expect(parseGeoLocation(code)).toEqual(expected);
      }
    });

    test('returns undefined for anything else', () => {
      for (const code of ['', undefined, null, 'holiday', '18SUJ70815']) {
        expect(parseGeoLocation(code)).toBeUndefined();
      }
    });
  });

  describe('formatGeoLocation', () => {
    test('creates plus codes', () => {
      expect(formatGeoLocation(52.52, 13.405, 'pluscodes')).toBe('9F4MGCC4+22');
      expect(formatGeoLocation(-33.8688, 151.2093, 'pluscodes')).toBe(
        '4RRH46J5+FP',
      );
    });

    test('creates MGRS codes, with latitude and longitude in order', () => {
      expect(formatGeoLocation(52.52, 13.405, 'mgrs')).toBe('33UUU9177920072');
      expect(formatGeoLocation(-33.8688, 151.2093, 'mgrs')).toBe(
        '56HLH3436850948',
      );
      expect(formatGeoLocation(40.7128, -74.006, 'MGRS')).toBe(
        '18TWL8395907350',
      );
    });

    test('uses plus codes without a known format', () => {
      expect(formatGeoLocation(52.52, 13.405, undefined)).toBe('9F4MGCC4+22');
      expect(formatGeoLocation(52.52, 13.405, 'other')).toBe('9F4MGCC4+22');
    });

    test('uses plus codes near the poles, where MGRS has no zones', () => {
      expect(isPlusCode(formatGeoLocation(84.5, 10, 'mgrs'))).toBe(true);
      expect(isPlusCode(formatGeoLocation(-80.5, 10, 'mgrs'))).toBe(true);
    });

    test('accepts longitudes of a map scrolled past the date line', () => {
      for (const format of ['mgrs', 'pluscodes']) {
        const expected = formatGeoLocation(35.5, -170, format);
        expect(formatGeoLocation(35.5, 190, format)).toBe(expected);
        expect(formatGeoLocation(35.5, -530, format)).toBe(expected);
      }
    });

    // [format, largest accepted distance in degrees of latitude]
    for (const [format, tolerance] of [
      ['mgrs', 0.00002],
      ['pluscodes', 0.000126],
    ]) {
      test(`${format} lead back to the same place all over the world`, () => {
        for (let lat = -79.3; lat < 84; lat += 6.1) {
          for (let lng = -179.7; lng < 180; lng += 7.3) {
            const code = formatGeoLocation(lat, lng, format);
            expect(isGeoTag(code), code).toBe(true);
            const location = parseGeoLocation(code);
            // Saving an unchanged tag again must not move it. The code itself
            // may change on the border of two MGRS zones.
            const savedAgain = parseGeoLocation(
              formatGeoLocation(location.lat, location.lng, format),
            );
            const lngTolerance = tolerance / Math.cos((lat * Math.PI) / 180);
            for (const point of [location, savedAgain]) {
              expect(Math.abs(point.lat - lat), code).toBeLessThan(tolerance);
              expect(Math.abs(point.lng - lng), code).toBeLessThan(
                lngTolerance,
              );
            }
          }
        }
      });
    }
  });

  describe('getGeoBounds', () => {
    // Expected values were produced by geolocation-utils, which this replaced.
    test('averages the points and widens the box by the margin', () => {
      const { center, topLeft, bottomRight } = getGeoBounds(
        [
          { lat: 52.52, lng: 13.405 },
          { lat: 48.8566, lng: 2.3522 },
          { lat: 40.7128, lng: -74.006 },
        ],
        12000,
      );
      expect(center.lat).toBeCloseTo(47.36313333333334, 9);
      expect(center.lng).toBeCloseTo(-19.41626666666667, 9);
      expect(topLeft.lat).toBeCloseTo(52.627797834094345, 9);
      expect(topLeft.lng).toBeCloseTo(-74.18315790836515, 9);
      expect(bottomRight.lat).toBeCloseTo(40.60500216590566, 9);
      expect(bottomRight.lng).toBeCloseTo(13.547215633346406, 9);
    });

    test('widens a single southern point in all directions', () => {
      const { center, topLeft, bottomRight } = getGeoBounds(
        [{ lat: -33.8688, lng: 151.2093 }],
        12000,
      );
      expect(center).toEqual({ lat: -33.8688, lng: 151.2093 });
      expect(topLeft.lat).toBeCloseTo(-33.76100216590566, 9);
      expect(topLeft.lng).toBeCloseTo(151.07947250068023, 9);
      expect(bottomRight.lat).toBeCloseTo(-33.97659783409434, 9);
      expect(bottomRight.lng).toBeCloseTo(151.3391274993198, 9);
    });

    test('returns undefined without points', () => {
      expect(getGeoBounds([], 12000)).toBeUndefined();
    });
  });
});
