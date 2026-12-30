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

import type { PerspectiveMeta } from '-/perspectives';

export type TurnOffTarget = 'enabled' | 'switch';

export type TurnOffResult = 'ok' | 'isDefault' | 'isLast';

type AvailabilityState = {
  /** Enabled perspectives which the user can open */
  usable: PerspectiveMeta[];
  hiddenIds: string[];
  defaultId: string;
};

const GRID = 'grid';

/**
 * The perspectives which existed before the known ones were saved. A later one
 * missing in the saved enabled perspectives was not necessarily disabled.
 */
const FIRST_CONFIGURABLE = [
  GRID,
  'list',
  'gallery',
  'mapique',
  'kanban',
  'folderviz',
  'calendar',
];

export function isUsable(meta: PerspectiveMeta, hasPro: boolean): boolean {
  return !meta.pro || hasPro;
}

/**
 * The perspectives having a button in the perspective switch.
 * @param visible the enabled perspectives
 * @param usedInFolder perspectives opened in the current folder. They keep
 * their button, otherwise there is no way back to a hidden one.
 * @param hasPro without it, the Pro perspectives are only advertised
 */
export function getSwitcherPerspectives(
  visible: PerspectiveMeta[],
  hiddenIds: string[],
  usedInFolder: string[],
  hasPro: boolean,
): PerspectiveMeta[] {
  const usable = visible.filter((p) => isUsable(p, hasPro));
  // possible if the enabled perspectives are set by the administrator or if
  // settings from Pro are imported
  const allHidden = usable.every((p) => hiddenIds.includes(p.id));
  return visible.filter(
    (p) =>
      !hiddenIds.includes(p.id) ||
      usedInFolder.includes(p.id) ||
      (allHidden && usable.includes(p)),
  );
}

/** The perspective which opens for folders without an own one */
export function getEffectiveDefault(
  defaultId: string,
  usable: PerspectiveMeta[],
): string {
  const isAvailable = (id: string) => usable.some((p) => p.id === id);
  if (isAvailable(defaultId)) {
    return defaultId;
  }
  return isAvailable(GRID) ? GRID : (usable[0]?.id ?? GRID);
}

/**
 * The perspective which really opens for a folder: the wanted one, or the
 * default one if the wanted one is not set or cannot be used.
 */
export function resolvePerspective(
  wantedId: string | undefined,
  defaultId: string,
  usable: PerspectiveMeta[],
): string {
  return usable.some((p) => p.id === wantedId)
    ? wantedId
    : getEffectiveDefault(defaultId, usable);
}

export function checkTurnOff(
  id: string,
  target: TurnOffTarget,
  { usable, hiddenIds, defaultId }: AvailabilityState,
): TurnOffResult {
  const inSwitch = usable.filter(
    (p) => p.id !== id && !hiddenIds.includes(p.id),
  );
  if (inSwitch.length === 0) {
    return 'isLast';
  }
  if (target === 'enabled' && getEffectiveDefault(defaultId, usable) === id) {
    return 'isDefault';
  }
  return 'ok';
}

/** Enables the perspectives which did not exist when the settings were saved */
export function addNewPerspectives(
  enabled: string[],
  known: string[] | undefined,
  available: string[],
): { enabled: string[]; known: string[] } {
  const knownIds = known ?? FIRST_CONFIGURABLE;
  const newIds = available.filter((id) => !knownIds.includes(id));
  const toEnable = newIds.filter((id) => !enabled.includes(id));
  return {
    enabled: toEnable.length > 0 ? [...enabled, ...toEnable] : enabled,
    known: newIds.length > 0 ? [...knownIds, ...newIds] : knownIds,
  };
}

type PerspectiveSettingsState = {
  enabledPerspectives?: string[];
  hiddenSwitcherPerspectives?: string[];
  knownPerspectives?: string[];
};

/** Shows or hides the button of a perspective in the perspective switch */
export function setPerspectiveInSwitcher<S extends PerspectiveSettingsState>(
  settings: S,
  id: string,
  shown: boolean,
): S {
  const hidden = settings.hiddenSwitcherPerspectives ?? [];
  if (hidden.includes(id) !== shown) {
    return settings;
  }
  return {
    ...settings,
    hiddenSwitcherPerspectives: shown
      ? hidden.filter((hiddenId) => hiddenId !== id)
      : [...hidden, id],
  };
}

/**
 * The perspective settings after an import. A perspective which did not exist
 * when the file was written stays as it is.
 */
export function mergeImportedPerspectives(
  current: PerspectiveSettingsState,
  imported: PerspectiveSettingsState,
): Pick<PerspectiveSettingsState, 'enabledPerspectives' | 'knownPerspectives'> {
  const { enabledPerspectives, knownPerspectives } = current;
  if (!Array.isArray(imported.enabledPerspectives)) {
    return { enabledPerspectives, knownPerspectives };
  }
  const { enabled, known } = addNewPerspectives(
    imported.enabledPerspectives,
    Array.isArray(imported.knownPerspectives)
      ? imported.knownPerspectives
      : undefined,
    knownPerspectives ?? [],
  );
  return {
    enabledPerspectives: enabled.filter(
      (id) =>
        imported.enabledPerspectives.includes(id) ||
        enabledPerspectives?.includes(id),
    ),
    knownPerspectives: known,
  };
}

/** Takes over the perspectives of this build in the settings of the user */
export function registerPerspectives<S extends PerspectiveSettingsState>(
  settings: S,
  available: string[],
): S {
  const saved = settings.enabledPerspectives;
  const { enabled, known } = addNewPerspectives(
    Array.isArray(saved) ? saved : [],
    settings.knownPerspectives,
    available,
  );
  if (known === settings.knownPerspectives) {
    return settings;
  }
  return {
    ...settings,
    enabledPerspectives: enabled,
    knownPerspectives: known,
  };
}
