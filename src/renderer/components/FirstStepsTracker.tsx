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

import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useDirectoryContentContext } from '-/hooks/useDirectoryContentContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import { usePanelsContext } from '-/hooks/usePanelsContext';
import { AppDispatch } from '-/reducers/app';
import { actions as SettingsActions } from '-/reducers/settings';
import { isTagSearch } from '-/utils/firstSteps';
import { useHighlightElement } from '-/utils/useHighlightElement';
import { TFunction } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';

export type GuidedStepId = 'tag' | 'find';

let requestedStep: GuidedStepId | undefined;

/**
 * Explains a step as soon as the next folder is loaded. Not earlier, because
 * the welcome screen is gone then and loading a folder hides notifications.
 */
export function requestStepHelp(step: GuidedStepId) {
  requestedStep = step;
}

export function getStepHelp(t: TFunction, step: GuidedStepId): string {
  return step === 'tag'
    ? t('peri:fsTagHelp', {
        menuItem: t('core:addRemoveTags'),
        interpolation: { escapeValue: false },
      })
    : t('peri:fsFindHelp');
}

/**
 * Records the first steps of the welcome screen as they happen and shows the
 * requested help for them. Renders
 * nothing, so changes of the contexts do not re-render the main page. Tagging
 * is recorded in TaggingActionsContextProvider, where its success is known.
 */
function FirstStepsTracker() {
  const dispatch: AppDispatch = useDispatch();
  const { currentLocationId } = useCurrentLocationContext();
  const { currentDirectory, searchQuery } = useDirectoryContentContext();
  const { t } = useTranslation();
  const { showPanel } = usePanelsContext();
  const { showNotification } = useNotificationContext();
  const highlight = useHighlightElement();
  const tagSearch = isTagSearch(searchQuery);

  useEffect(() => {
    if (currentLocationId) {
      dispatch(SettingsActions.completeFirstStep('open'));
    }
  }, [currentLocationId, dispatch]);

  useEffect(() => {
    if (tagSearch) {
      dispatch(SettingsActions.completeFirstStep('find'));
    }
  }, [tagSearch, dispatch]);

  useEffect(() => {
    if (!currentDirectory || !requestedStep) return;
    const step = requestedStep;
    requestedStep = undefined;
    if (step === 'tag') {
      showPanel('tagLibraryPanel');
      highlight('tagLibraryTagGroupList');
    } else {
      highlight('toggleSearch');
    }
    showNotification(
      getStepHelp(t, step),
      'default',
      false,
      'firstStepHelpTID',
    );
    // only a newly loaded folder may trigger the help
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDirectory]);

  return null;
}

export default FirstStepsTracker;
