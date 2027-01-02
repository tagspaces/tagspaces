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
import { ProLabel } from '-/components/HelperComponents';
import {
  ExtensionInfo,
  getExtensionFolder,
  hasProLabel,
} from '-/services/extensionsInfo';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  extension: ExtensionInfo;
  /** Actions at the end of the row */
  children?: ReactNode;
}

function ExtensionSettingsRow({ extension, children }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<boolean>(false);
  const detailsId = useId();
  const { extensionId, extensionName, version, description } = extension;
  const fileTypes = extension.fileTypes || [];
  const hasDetails = !!description || fileTypes.length > 0;
  const folder = getExtensionFolder(extensionId);

  return (
    <Paper
      variant="outlined"
      data-tid={'extensionRow_' + folder}
      sx={{
        borderRadius: AppConfig.defaultCSSRadius,
        padding: '4px 10px',
        marginBottom: '8px',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ButtonBase
          data-tid={'expandExtension_' + folder}
          disabled={!hasDetails}
          aria-expanded={hasDetails ? expanded : undefined}
          aria-controls={hasDetails ? detailsId : undefined}
          onClick={() => setExpanded(!expanded)}
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 38,
            justifyContent: 'flex-start',
            textAlign: 'left',
            borderRadius: AppConfig.defaultCSSRadius,
          }}
        >
          <ExpandIcon
            sx={{
              color: 'text.secondary',
              marginRight: 1,
              visibility: hasDetails ? 'visible' : 'hidden',
              transform: expanded ? 'none' : 'rotate(-90deg)',
              transition: 'transform 0.2s',
            }}
          />
          <Typography>{extensionName}</Typography>
          {hasProLabel(extension) && <ProLabel showInPro />}
          {version && (
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', marginLeft: 1 }}
            >
              v{version}
            </Typography>
          )}
        </ButtonBase>
        {children}
      </Box>
      <Collapse in={expanded} id={detailsId} unmountOnExit>
        <Box sx={{ padding: '4px 0 8px 32px' }}>
          {description && (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {description}
            </Typography>
          )}
          {fileTypes.length > 0 && (
            <Box
              role="group"
              aria-label={t('core:extensionFileTypes')}
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 0.5,
                marginTop: 1,
              }}
            >
              {fileTypes.map((fileType) => (
                <Chip
                  key={fileType}
                  label={fileType}
                  size="small"
                  variant="outlined"
                />
              ))}
            </Box>
          )}
        </Box>
      </Collapse>
    </Paper>
  );
}

export default ExtensionSettingsRow;
