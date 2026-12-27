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
import TsTooltip from '-/components/TsTooltip';
import { AppDispatch } from '-/reducers/app';
import {
  actions as SettingsActions,
  getFileNameTagPlace,
  getPersistTagsInSidecarFile,
  getPrefixTagContainer,
  getTagDelimiter,
} from '-/reducers/settings';
import Box from '@mui/material/Box';
import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';
import { generateFileName } from '@tagspaces/tagspaces-common/paths';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

const EXAMPLE_FILE = 'report.pdf';
const EXAMPLE_TAG = 'invoice';

/**
 * Lets new users decide whether tagging renames their files, before they tag
 * the first one. Changes the same setting as "File tagging method".
 */
function TaggingMethodChoice() {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const useSidecar: boolean = useSelector(getPersistTagsInSidecarFile);
  const tagDelimiter: string = useSelector(getTagDelimiter);
  const prefixTagContainer = useSelector(getPrefixTagContainer);
  const tagPlacedAtEnd: boolean = useSelector(getFileNameTagPlace);
  const externallyConfigured =
    AppConfig.ExtUseSidecarsForFileTagging !== undefined;

  const options = [
    {
      sidecar: false,
      tid: 'onboardingTagsInFileNameTID',
      title: t('peri:obTagsInFileName'),
      help: t('peri:obTagsInFileNameHelp'),
      // the same code renames the files, so the example follows the settings
      newName: generateFileName(
        EXAMPLE_FILE,
        [EXAMPLE_TAG],
        tagDelimiter,
        AppConfig.dirSeparator,
        prefixTagContainer,
        tagPlacedAtEnd,
      ),
    },
    {
      sidecar: true,
      tid: 'onboardingTagsInSidecarTID',
      title: t('peri:obTagsInSidecar'),
      help: t('peri:obTagsInSidecarHelp'),
      newName: EXAMPLE_FILE,
    },
  ];

  return (
    <Box sx={{ textAlign: 'left', marginTop: 2 }}>
      <Typography id="taggingMethodTitle" variant="subtitle2">
        {t('peri:obTaggingMethodTitle')}
      </Typography>
      <TsTooltip
        title={
          externallyConfigured ? t('core:settingExternallyConfigured') : ''
        }
      >
        <RadioGroup
          aria-labelledby="taggingMethodTitle"
          value={String(!!useSidecar)}
          onChange={(event) =>
            dispatch(
              SettingsActions.setPersistTagsInSidecarFile(
                event.target.value === 'true',
              ),
            )
          }
        >
          {options.map(({ sidecar, tid, title, help, newName }) => (
            <FormControlLabel
              key={tid}
              data-tid={tid}
              value={String(sidecar)}
              disabled={externallyConfigured}
              control={<Radio size="small" />}
              label={
                <>
                  <Typography variant="body2">{title}</Typography>
                  <Typography
                    variant="body2"
                    component="div"
                    sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                  >
                    {`${EXAMPLE_FILE} → ${newName}`}
                  </Typography>
                  <Typography
                    variant="caption"
                    component="div"
                    sx={{ color: 'text.secondary' }}
                  >
                    {help}
                  </Typography>
                </>
              }
              sx={{
                alignItems: 'flex-start',
                margin: '6px 0 0 0',
                padding: '6px 10px 6px 2px',
                border: '1px solid',
                borderColor:
                  sidecar === !!useSidecar ? 'primary.main' : 'divider',
                borderRadius: AppConfig.defaultCSSRadius,
              }}
            />
          ))}
        </RadioGroup>
      </TsTooltip>
    </Box>
  );
}

export default TaggingMethodChoice;
