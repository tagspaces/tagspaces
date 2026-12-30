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
import { ExpandIcon } from '-/components/CommonIcons';
import { BetaLabel, ProLabel } from '-/components/HelperComponents';
import TsButton from '-/components/TsButton';
import TsSwitch from '-/components/TsSwitch';
import TsTooltip from '-/components/TsTooltip';
import PerspectiveDefaultOptions from '-/components/dialogs/components/PerspectiveDefaultOptions';
import { PerspectiveMeta } from '-/perspectives';
import { getPerspectiveOptions } from '-/perspectives/defaultOptions';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  perspective: PerspectiveMeta;
  /** False for a Pro perspective without Pro */
  usable: boolean;
  enabled: boolean;
  inSwitcher: boolean;
  /** The enabled perspectives are set by the administrator */
  enabledLocked: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onInSwitcherChange: (inSwitcher: boolean) => void;
  onOpenTeaser: () => void;
  /** Not set if the perspective has no intro */
  onShowIntro?: () => void;
}

function PerspectiveSettingsRow(props: Props) {
  const {
    perspective,
    usable,
    enabled,
    inSwitcher,
    enabledLocked,
    onEnabledChange,
    onInSwitcherChange,
    onOpenTeaser,
    onShowIntro,
  } = props;
  const { t } = useTranslation();
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const { id, title } = perspective;
  const description = perspective.descriptionKey
    ? t(perspective.descriptionKey)
    : perspective.description;
  const hasOptions =
    usable && enabled && getPerspectiveOptions(perspective.id).length > 0;

  const renderSwitch = (
    label: string,
    testId: string,
    checked: boolean,
    disabled: boolean,
    onChange: (checked: boolean) => void,
    tooltip = '',
  ) => (
    <TsTooltip title={tooltip}>
      <Box
        component="label"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          minWidth: 64,
        }}
      >
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {label}
        </Typography>
        <TsSwitch
          data-tid={testId}
          size="small"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          slotProps={{ input: { 'aria-label': title + ': ' + label } }}
        />
      </Box>
    </TsTooltip>
  );

  return (
    <Paper
      variant="outlined"
      data-tid={'perspectiveRow_' + id}
      sx={{
        borderRadius: AppConfig.defaultCSSRadius,
        padding: '10px',
        marginBottom: '8px',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: { xs: 'wrap', sm: 'nowrap' },
          alignItems: 'center',
          justifyContent: 'flex-end',
          columnGap: 1.5,
          rowGap: 1,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            gap: 1.5,
            flexGrow: 1,
            flexBasis: { xs: '100%', sm: 0 },
            minWidth: 0,
          }}
        >
          <Box sx={{ display: 'flex', color: 'text.secondary' }}>
            {perspective.icon}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <Typography>{title}</Typography>
              {perspective.beta && <BetaLabel />}
              {perspective.pro && <ProLabel />}
            </Box>
            {description && (
              <Typography
                variant="body2"
                data-tid={'perspectiveDescription_' + id}
                sx={{ color: 'text.secondary' }}
              >
                {description}
              </Typography>
            )}
          </Box>
        </Box>
        {usable ? (
          <Box sx={{ display: 'flex', gap: 1 }}>
            {renderSwitch(
              t('core:perspectiveInSwitch'),
              'switcherPerspective_' + id,
              inSwitcher,
              !enabled,
              onInSwitcherChange,
            )}
            {renderSwitch(
              t('core:perspectiveEnabled'),
              'enablePerspective_' + id,
              enabled,
              enabledLocked,
              onEnabledChange,
              enabledLocked ? t('core:perspectivesConfiguredByExtConfig') : '',
            )}
          </Box>
        ) : (
          <TsButton
            data-tid={'perspectiveTeaser_' + id}
            onClick={onOpenTeaser}
            tooltip={t('core:thisFunctionalityIsAvailableInPro')}
          >
            {t('core:showMeMore')}
          </TsButton>
        )}
      </Box>
      {(hasOptions || onShowIntro) && (
        <Box sx={{ display: 'flex', gap: 1, marginLeft: '28px' }}>
          {hasOptions && (
            <TsButton
              variant="text"
              data-tid={'perspectiveOptions_' + id}
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen(!optionsOpen)}
              endIcon={
                <ExpandIcon
                  sx={{ transform: optionsOpen ? 'rotate(180deg)' : 'none' }}
                />
              }
            >
              {t('core:perspectiveSettingsTitle')}
            </TsButton>
          )}
          {onShowIntro && (
            <TsButton
              variant="text"
              data-tid={'showPerspectiveIntro_' + id}
              onClick={onShowIntro}
            >
              {t('core:showPerspectiveIntro')}
            </TsButton>
          )}
        </Box>
      )}
      {hasOptions && (
        <Collapse in={optionsOpen} unmountOnExit>
          <Box sx={{ marginLeft: '36px' }}>
            <PerspectiveDefaultOptions perspectiveId={id} />
          </Box>
        </Collapse>
      )}
    </Paper>
  );
}

export default PerspectiveSettingsRow;
