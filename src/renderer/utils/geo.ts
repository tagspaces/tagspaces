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
import { forward as encodeMgrs, toPoint as decodeMgrs } from 'mgrs';
import OpenLocationCode from 'open-location-code-typescript';

// Regex patterns for coordinate validation
const PLUS_CODE_REGEX =
  /(^|\s)([23456789C][23456789CFGHJMPQRV][23456789CFGHJMPQRVWX]{6}\+[23456789CFGHJMPQRVWX]{2,3})(\s|$)/;
// zone 1-60, then the same number of digits for easting and northing
const MGRS_REGEX =
  /^(0?[1-9]|[1-5]\d|60)([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d\d){1,5}$/i;
// MGRS does not cover the polar regions
const MGRS_MIN_LAT = -80;
const MGRS_MAX_LAT = 84;
const LAT_LON_REGEX =
  /^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?),\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$/;
const WHITESPACE_REGEX = /\s+/g;

// Type definitions
interface Coordinates {
  lat: number;
  lng?: number;
  lon?: number;
}

/**
 * Parses geographic location from Plus Code or MGRS format
 * @param code - A Plus Code (e.g., 8FWH4HVG+3V) or MGRS code (e.g., 18SUJ7082315291)
 * @returns Coordinates object with lat/lng, or undefined if parsing fails
 */
export function parseGeoLocation(code: string): Coordinates | undefined {
  if (!code) {
    return undefined;
  }

  if (isPlusCode(code)) {
    try {
      // the code may be surrounded by other text
      const [, , plusCode] = code.toUpperCase().match(PLUS_CODE_REGEX);
      const coord = OpenLocationCode.decode(plusCode);
      const lat = Number(coord.latitudeLo.toFixed(7));
      const lng = Number(coord.longitudeLo.toFixed(7));
      return { lat, lng };
    } catch (error) {
      console.warn('Failed to parse Plus Code:', code, error);
      return undefined;
    }
  }

  if (isMgrsString(code)) {
    try {
      const [lng, lat] = decodeMgrs(code);
      return { lat, lng };
    } catch (error) {
      console.warn('Failed to parse MGRS code:', code, error);
      return undefined;
    }
  }

  return undefined;
}

/**
 * Creates the title of a geo tag for a position, readable by parseGeoLocation
 * @param lat - latitude in degrees
 * @param lng - longitude in degrees, may be beyond 180 on a map scrolled past
 * the date line
 * @param format - the geoTaggingFormat setting, 'mgrs' or 'pluscodes'
 * @returns an MGRS code, or a Plus Code for any other format and in the polar
 * regions, where MGRS is not defined
 */
export function formatGeoLocation(
  lat: number,
  lng: number,
  format?: string,
): string {
  if (
    format?.toLowerCase() === 'mgrs' &&
    lat >= MGRS_MIN_LAT &&
    lat <= MGRS_MAX_LAT
  ) {
    const isOnMap = lng >= -180 && lng <= 180;
    return encodeMgrs([
      isOnMap ? lng : ((((lng + 180) % 360) + 360) % 360) - 180,
      lat,
    ]);
  }
  return OpenLocationCode.encode(lat, lng);
}

export interface GeoBounds {
  southWest: { lat: number; lng: number };
  northEast: { lat: number; lng: number };
}

// Greenwich, used when ExtDefaultMapBounds is missing or malformed
const FALLBACK_GEO_CENTER = { lat: 51.48, lng: 0 };

/**
 * Returns AppConfig.ExtDefaultMapBounds with its corners normalized, so that
 * a config with swapped south/north values still describes the same area
 * @returns the normalized bounds, or undefined if the config is incomplete
 */
export function getDefaultMapBounds(): GeoBounds | undefined {
  const { southWest, northEast } = AppConfig.ExtDefaultMapBounds ?? {};
  const values = [
    southWest?.lat,
    southWest?.lng,
    northEast?.lat,
    northEast?.lng,
  ];
  if (!values.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return undefined;
  }
  return {
    southWest: {
      lat: Math.min(southWest.lat, northEast.lat),
      lng: Math.min(southWest.lng, northEast.lng),
    },
    northEast: {
      lat: Math.max(southWest.lat, northEast.lat),
      lng: Math.max(southWest.lng, northEast.lng),
    },
  };
}

/**
 * Returns the center of AppConfig.ExtDefaultMapBounds, the initial position
 * of newly added geo tags
 */
export function getDefaultGeoCenter(): { lat: number; lng: number } {
  const bounds = getDefaultMapBounds();
  if (!bounds) {
    return FALLBACK_GEO_CENTER;
  }
  return {
    lat: (bounds.southWest.lat + bounds.northEast.lat) / 2,
    lng: (bounds.southWest.lng + bounds.northEast.lng) / 2,
  };
}

/**
 * Checks if a string is a valid geographic tag (Plus Code or MGRS format)
 * @param code - String to validate
 * @returns true if the code is a valid Plus Code or MGRS code, false otherwise
 */
export function isGeoTag(code: string): boolean {
  return isPlusCode(code) || isMgrsString(code);
}

/**
 * Validates if a string is a valid Plus Code
 * Plus Codes are hierarchical geocodes with format: 8FWH4HVG+3V (10 chars) or shorter versions
 * @param plusCode - String to validate
 * @returns true if the string is a valid Plus Code format, false otherwise
 */
export function isPlusCode(plusCode: string): boolean {
  if (!plusCode || typeof plusCode !== 'string') {
    return false;
  }
  const upperCasedPlusCode = plusCode.toUpperCase();
  return PLUS_CODE_REGEX.test(upperCasedPlusCode);
}

/**
 * Validates if a string is a valid MGRS (Military Grid Reference System) code
 * MGRS codes are used for military grid coordinates: 18SUJ7082315291
 * @param code - String to validate
 * @returns true if the string is a valid MGRS code format, false otherwise
 */
export function isMgrsString(code: string): boolean {
  if (!code || typeof code !== 'string') {
    return false;
  }
  const cleanedCoord = code.replace(WHITESPACE_REGEX, '');
  return MGRS_REGEX.test(cleanedCoord);
}

/**
 * Parses latitude and longitude from a comma-separated string
 * Format: "40.7128,-74.0060" or "40.7128 , -74.0060"
 * Latitude range: -90 to 90 | Longitude range: -180 to 180
 * @deprecated Use coordinate-parser library instead
 * @param latLongInput - String in format "latitude,longitude"
 * @returns Object with lat/lon properties, or false if invalid format
 */
export function parseLatLon(
  latLongInput: string,
): { lat: number; lon: number } | false {
  if (!latLongInput || typeof latLongInput !== 'string') {
    return false;
  }

  const cleanedInput = latLongInput.replace(WHITESPACE_REGEX, '');

  if (!LAT_LON_REGEX.test(cleanedInput)) {
    return false;
  }

  const [latStr, lonStr] = cleanedInput.split(',');
  const lat = parseFloat(latStr);
  const lon = parseFloat(lonStr);

  if (isNaN(lat) || isNaN(lon)) {
    return false;
  }

  return { lat, lon };
}

const EARTH_RADIUS_METERS = 6378137;

export type LatLngPoint = { lat: number; lng: number };

/**
 * Center (plain average) and bounding box of a list of points, with the box
 * widened by a margin on every side.
 * @returns undefined for an empty list
 */
export function getGeoBounds(
  points: LatLngPoint[],
  marginMeters = 0,
):
  | { center: LatLngPoint; topLeft: LatLngPoint; bottomRight: LatLngPoint }
  | undefined {
  if (!points.length) {
    return undefined;
  }
  let north = -Infinity;
  let south = Infinity;
  let west = Infinity;
  let east = -Infinity;
  let latSum = 0;
  let lngSum = 0;
  points.forEach(({ lat, lng }) => {
    north = Math.max(north, lat);
    south = Math.min(south, lat);
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    latSum += lat;
    lngSum += lng;
  });
  const toDegrees = 180 / Math.PI;
  const latMargin = (marginMeters / EARTH_RADIUS_METERS) * toDegrees;
  // A degree of longitude gets shorter towards the poles.
  const lngMargin = (lat: number) => latMargin / Math.cos(lat / toDegrees);
  return {
    center: { lat: latSum / points.length, lng: lngSum / points.length },
    topLeft: { lat: north + latMargin, lng: west - lngMargin(north) },
    bottomRight: { lat: south - latMargin, lng: east + lngMargin(south) },
  };
}
