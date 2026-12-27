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

import type { TS } from '-/tagspaces.namespace';

/** The steps leading a new user to a first useful result */
export const FIRST_STEPS = ['connect', 'open', 'tag', 'find'] as const;

export type FirstStepId = (typeof FIRST_STEPS)[number];

export type FirstStep = { id: FirstStepId; done: boolean };

/**
 * @param hasLocations `connect` is not stored, it follows from the locations
 * @param completed the stored steps, missing in settings of older versions
 */
export function getFirstSteps(
  hasLocations: boolean,
  completed: FirstStepId[] | undefined,
): FirstStep[] {
  return FIRST_STEPS.map((id) => ({
    id,
    done: id === 'connect' ? hasLocations : !!completed?.includes(id),
  }));
}

/** Returns the same reference if the step is already completed */
export function addCompletedStep(
  completed: FirstStepId[] | undefined,
  step: FirstStepId,
): FirstStepId[] {
  return completed?.includes(step) ? completed : [...(completed ?? []), step];
}

/** True for an executed search which finds entries by their tags */
export function isTagSearch(query: TS.SearchQuery | undefined): boolean {
  return (
    !!query?.executeSearch &&
    (!!query.tagsAND?.length || !!query.tagsOR?.length)
  );
}
