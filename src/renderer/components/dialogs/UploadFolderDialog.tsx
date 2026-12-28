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

import DraggablePaper from '-/components/DraggablePaper';
import TsButton from '-/components/TsButton';
import TsSwitch from '-/components/TsSwitch';
import TsDialogActions from '-/components/dialogs/components/TsDialogActions';
import TsDialogTitle from '-/components/dialogs/components/TsDialogTitle';
import type { FolderUploadOptions } from '-/utils/folderListing';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  /** the folders to upload, in a browser only their names are known */
  folderPaths: string[];
  onClose: () => void;
  onConfirm: (options: FolderUploadOptions) => void;
}

function UploadFolderDialog(props: Props) {
  const { folderPaths, onClose, onConfirm } = props;
  const { t } = useTranslation();
  const [includeMeta, setIncludeMeta] = useState<boolean>(true);
  // chats can be private, so nobody should share them by accident
  const [includeAiChat, setIncludeAiChat] = useState<boolean>(false);

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      scroll="paper"
      aria-labelledby="draggable-dialog-title"
      PaperComponent={DraggablePaper}
    >
      <TsDialogTitle
        dialogTitle={t('core:uploadFolderTitle')}
        closeButtonTestId="closeUploadFolderTID"
        onClose={onClose}
      />
      <DialogContent>
        {folderPaths.map((folderPath) => (
          <Typography
            key={folderPath}
            variant="body2"
            sx={{ wordBreak: 'break-word' }}
          >
            {folderPath}
          </Typography>
        ))}
        <FormControlLabel
          labelPlacement="start"
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            marginLeft: 0,
            marginTop: 1,
          }}
          control={
            <TsSwitch
              data-tid="uploadFolderIncludeMetaTID"
              name="includeMeta"
              checked={includeMeta}
              onChange={(event) => setIncludeMeta(event.target.checked)}
            />
          }
          label={t('core:uploadFolderIncludeMeta')}
        />
        <FormHelperText>{t('core:uploadFolderIncludeMetaHelp')}</FormHelperText>
        <FormControlLabel
          labelPlacement="start"
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            marginLeft: 0,
            marginTop: 1,
          }}
          control={
            <TsSwitch
              data-tid="uploadFolderIncludeAiChatTID"
              name="includeAiChat"
              checked={includeAiChat}
              onChange={(event) => setIncludeAiChat(event.target.checked)}
            />
          }
          label={t('core:uploadFolderIncludeAiChat')}
        />
        <FormHelperText>
          {t('core:uploadFolderIncludeAiChatHelp')}
        </FormHelperText>
        <FormHelperText sx={{ marginTop: 2 }}>
          {t('core:uploadFolderExistingFiles')}
        </FormHelperText>
      </DialogContent>
      <TsDialogActions>
        <TsButton data-tid="cancelUploadFolderTID" onClick={onClose}>
          {t('core:cancel')}
        </TsButton>
        <TsButton
          data-tid="confirmUploadFolderTID"
          variant="contained"
          onClick={() => {
            onClose();
            onConfirm({ includeMeta, includeAiChat });
          }}
        >
          {t('core:uploadFolderConfirm')}
        </TsButton>
      </TsDialogActions>
    </Dialog>
  );
}

export default UploadFolderDialog;
