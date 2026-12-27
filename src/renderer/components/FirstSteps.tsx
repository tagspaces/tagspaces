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
import { CheckIcon } from '-/components/CommonIcons';
import {
  getStepHelp,
  GuidedStepId,
  requestStepHelp,
} from '-/components/FirstStepsTracker';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { AppDispatch } from '-/reducers/app';
import { actions as SettingsActions } from '-/reducers/settings';
import { CommonLocation } from '-/utils/CommonLocation';
import { FirstStep, FirstStepId } from '-/utils/firstSteps';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';

interface Props {
  steps: FirstStep[];
  /** The location in which the steps are shown, undefined if there is none */
  location: CommonLocation | undefined;
}

function StepMark({ done, number }: { done: boolean; number: number }) {
  return (
    <Box
      aria-hidden
      sx={{
        flexShrink: 0,
        width: 24,
        height: 24,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 13,
        border: '1px solid',
        borderColor: done ? 'primary.main' : 'text.secondary',
        backgroundColor: done ? 'primary.main' : 'transparent',
        color: done ? 'primary.contrastText' : 'text.secondary',
      }}
    >
      {done ? <CheckIcon sx={{ fontSize: 16 }} /> : number}
    </Box>
  );
}

function FirstSteps({ steps, location }: Props) {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const { openLocation } = useCurrentLocationContext();

  const texts: Record<FirstStepId, { title: string; help: string }> = {
    connect: {
      title: t('peri:fsConnectTitle'),
      help: t('peri:fsConnectHelp'),
    },
    open: {
      title: t('peri:fsOpenTitle'),
      help: t('peri:fsOpenHelp'),
    },
    tag: {
      title: t('peri:fsTagTitle'),
      help: getStepHelp(t, 'tag'),
    },
    find: {
      title: t('peri:fsFindTitle'),
      help: getStepHelp(t, 'find'),
    },
  };

  function showStep(id: GuidedStepId) {
    if (!location) return;
    requestStepHelp(id);
    openLocation(location);
  }

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-labelledby="firstStepsTitle"
      data-tid="firstStepsTID"
      sx={{
        borderRadius: AppConfig.defaultCSSRadius,
        backgroundColor: 'transparent',
        padding: 2,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography
          id="firstStepsTitle"
          variant="subtitle1"
          component="h2"
          sx={{ flex: 1, fontWeight: 'bold' }}
        >
          {t('peri:fsTitle')}
        </Typography>
        <Typography
          variant="body2"
          data-tid="firstStepsProgressTID"
          sx={{ color: 'text.secondary' }}
        >
          {t('peri:fsProgress', {
            done: steps.filter((step) => step.done).length,
            total: steps.length,
          })}
        </Typography>
        <TsIconButton
          size="small"
          tooltip={t('peri:htsHideGuide')}
          aria-label={t('peri:htsHideGuide')}
          data-tid="hideFirstStepsTID"
          onClick={() => dispatch(SettingsActions.setHideHowToStart(true))}
        >
          <VisibilityOffIcon fontSize="small" />
        </TsIconButton>
      </Box>
      <Box component="ol" sx={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {steps.map(({ id, done }, index) => (
          <Box
            component="li"
            key={id}
            data-tid={`firstStep_${id}`}
            data-done={done}
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1.5,
              marginTop: 1.5,
            }}
          >
            <StepMark done={done} number={index + 1} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="body1"
                sx={{ color: done ? 'text.secondary' : 'text.primary' }}
              >
                {texts[id].title}
              </Typography>
              {!done && (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {texts[id].help}
                </Typography>
              )}
            </Box>
            {!done && (id === 'tag' || id === 'find') && (
              <TsButton
                data-tid={`showStep_${id}`}
                disabled={!location}
                onClick={() => showStep(id)}
                sx={{ flexShrink: 0 }}
              >
                {t('peri:fsShowMe')}
              </TsButton>
            )}
          </Box>
        ))}
      </Box>
    </Paper>
  );
}

export default FirstSteps;
