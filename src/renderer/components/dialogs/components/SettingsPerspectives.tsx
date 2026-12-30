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

import PerspectiveSelector from '-/components/PerspectiveSelector';
import TsTooltip from '-/components/TsTooltip';
import PerspectiveSettingsRow from '-/components/dialogs/components/PerspectiveSettingsRow';
import { usePerspectiveOnboardingContext } from '-/components/dialogs/hooks/usePerspectiveOnboardingContext';
import { useProTeaserDialogContext } from '-/components/dialogs/hooks/useProTeaserDialogContext';
import { useNotificationContext } from '-/hooks/useNotificationContext';
import {
  AvailablePerspectives,
  getVisiblePerspectives,
  perspectiveHasOnboarding,
} from '-/perspectives';
import {
  checkTurnOff,
  getEffectiveDefault,
  isUsable,
  TurnOffTarget,
} from '-/perspectives/availability';
import { Pro } from '-/pro';
import {
  actions as SettingsActions,
  getDefaultPerspective,
  getEnabledPerspectives,
  getHiddenSwitcherPerspectives,
  isDefaultPerspectiveLocked,
  isEnabledPerspectivesLocked,
  isHideProFeatures,
} from '-/reducers/settings';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

function SettingsPerspectives() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { showNotification } = useNotificationContext();
  const { openPerspectiveOnboarding } = usePerspectiveOnboardingContext();
  const { openProTeaserDialog } = useProTeaserDialogContext();
  const enabledPerspectives: string[] = useSelector(getEnabledPerspectives);
  const hiddenIds: string[] = useSelector(getHiddenSwitcherPerspectives);
  const hideProFeatures: boolean = useSelector(isHideProFeatures);
  const enabledLocked = isEnabledPerspectivesLocked();
  const defaultLocked = isDefaultPerspectiveLocked();
  const hasPro = !!Pro;

  // Without Pro its perspectives are enabled too, but they only open the
  // teaser. So they do not count as remaining ones.
  const usable = getVisiblePerspectives(
    enabledPerspectives,
    hideProFeatures,
    Pro,
  ).filter((p) => isUsable(p, hasPro));
  const defaultId = getEffectiveDefault(
    useSelector(getDefaultPerspective),
    usable,
  );

  const canTurnOff = (id: string, target: TurnOffTarget): boolean => {
    const result = checkTurnOff(id, target, { usable, hiddenIds, defaultId });
    if (result === 'ok') {
      return true;
    }
    showNotification(
      result === 'isDefault'
        ? t('core:cannotDisableDefaultPerspective')
        : t('core:cannotHideLastPerspective'),
      'warning',
      true,
    );
    return false;
  };

  const setEnabled = (id: string, enabled: boolean) => {
    if (!enabledLocked && (enabled || canTurnOff(id, 'enabled'))) {
      dispatch(SettingsActions.setPerspectiveEnabled(id, enabled));
    }
  };

  const setInSwitcher = (id: string, shown: boolean) => {
    if (shown || canTurnOff(id, 'switch')) {
      dispatch(SettingsActions.setPerspectiveInSwitcher(id, shown));
    }
  };

  const showIntro = (id: string) => {
    dispatch(SettingsActions.resetPerspectiveOnboarding(id));
    openPerspectiveOnboarding(id);
  };

  return (
    <Box
      sx={{
        overflowX: 'hidden',
        overflowY: 'auto',
        // the padding would move the end of the list below the footer
        boxSizing: 'border-box',
        height: '100%',
        padding: '10px 10px 20px 10px',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          marginBottom: 1.5,
        }}
      >
        <Typography>{t('core:createLocationDefaultPerspective')}</Typography>
        <TsTooltip
          title={defaultLocked ? t('core:settingExternallyConfigured') : ''}
        >
          <Box>
            <PerspectiveSelector
              onlyUsable
              fullWidth={false}
              value={defaultId}
              disabled={defaultLocked}
              onChange={(event) =>
                dispatch(
                  SettingsActions.setDefaultPerspective(event.target.value),
                )
              }
              testId="changePerspectiveInSettingsTID"
            />
          </Box>
        </TsTooltip>
      </Box>
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', marginBottom: 1.5 }}
      >
        {enabledLocked
          ? t('core:perspectivesConfiguredByExtConfig')
          : t('core:perspectivesChoiceHelp')}{' '}
        {t('core:perspectiveInSwitchHelp')}
      </Typography>
      {AvailablePerspectives.filter(
        (p) => !hideProFeatures || isUsable(p, hasPro),
      ).map((perspective) => {
        const { id } = perspective;
        return (
          <PerspectiveSettingsRow
            key={id}
            perspective={perspective}
            usable={isUsable(perspective, hasPro)}
            enabled={enabledPerspectives.includes(id)}
            inSwitcher={!hiddenIds.includes(id)}
            enabledLocked={enabledLocked}
            onEnabledChange={(enabled) => setEnabled(id, enabled)}
            onInSwitcherChange={(shown) => setInSwitcher(id, shown)}
            onOpenTeaser={() => openProTeaserDialog(id)}
            onShowIntro={
              perspectiveHasOnboarding(id) ? () => showIntro(id) : undefined
            }
          />
        );
      })}
    </Box>
  );
}

export default SettingsPerspectives;
