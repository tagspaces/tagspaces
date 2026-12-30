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

import TsSelect from '-/components/TsSelect';
import TsSwitch from '-/components/TsSwitch';
import {
  getChoices,
  getPerspectiveOptions,
  loadDefaultOptions,
  PerspectiveOption,
  saveDefaultOptions,
} from '-/perspectives/defaultOptions';
import { getBuiltInPerspectiveSettings } from '-/perspectives/defaultSettings';
import { TS } from '-/tagspaces.namespace';
import Box from '@mui/material/Box';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  perspectiveId: string;
}

/** The options of a perspective for all folders without custom settings */
function PerspectiveDefaultOptions({ perspectiveId }: Props) {
  const { t } = useTranslation();
  const builtIn = getBuiltInPerspectiveSettings(perspectiveId);
  const [values, setValues] = useState<TS.FolderSettings>(() => ({
    ...builtIn,
    ...loadDefaultOptions(builtIn.settingsKey),
  }));

  const change = (changes: Partial<TS.FolderSettings>) => {
    saveDefaultOptions(builtIn.settingsKey, changes);
    setValues((current) => ({ ...current, ...changes }));
  };

  const renderControl = (option: PerspectiveOption) => {
    const { key, type, labelKey } = option;
    const testId = 'perspectiveOption_' + perspectiveId + '_' + key;
    const label = t(labelKey);
    if (type === 'switch') {
      return (
        <TsSwitch
          data-tid={testId}
          size="small"
          checked={values[key] === true}
          onChange={(event) => change({ [key]: event.target.checked })}
          slotProps={{ input: { 'aria-label': label } }}
        />
      );
    }
    // the choices can be booleans or numbers, a menu item needs a text
    const choices = getChoices(option, values[key]);
    const current = choices.find((choice) => choice.value === values[key]);
    return (
      <TsSelect
        data-tid={testId}
        fullWidth={false}
        value={current ? String(current.value) : ''}
        onChange={(event) => {
          const chosen = choices.find(
            (choice) => String(choice.value) === event.target.value,
          );
          change({ [key]: chosen.value });
        }}
        slotProps={{ htmlInput: { 'aria-label': label } }}
      >
        {choices.map((choice) => (
          <MenuItem key={String(choice.value)} value={String(choice.value)}>
            {choice.label ?? t(choice.labelKey)}
          </MenuItem>
        ))}
      </TsSelect>
    );
  };

  return (
    <Box sx={{ paddingTop: 0.5 }}>
      {getPerspectiveOptions(perspectiveId).map((option) => (
        <Box
          key={option.key}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            minHeight: 40,
          }}
        >
          <Typography variant="body2">{t(option.labelKey)}</Typography>
          {renderControl(option)}
        </Box>
      ))}
      <FormHelperText>{t('core:perspectiveDefaultOptionsHelp')}</FormHelperText>
    </Box>
  );
}

export default PerspectiveDefaultOptions;
