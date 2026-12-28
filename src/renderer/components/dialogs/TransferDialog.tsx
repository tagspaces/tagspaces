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

const MODES = {
  upload: {
    tid: 'UploadFolder',
    optionTid: 'uploadFolder',
    title: 'core:uploadFolderTitle',
    confirm: 'core:uploadFolderConfirm',
    metaHelp: 'core:uploadFolderIncludeMetaHelp',
  },
  download: {
    tid: 'Download',
    optionTid: 'download',
    title: 'core:downloadTitle',
    confirm: 'core:downloadTitle',
    metaHelp: 'core:downloadIncludeMetaHelp',
  },
};

/** More of them would only push the options out of the dialog */
const MAX_PATHS = 10;

interface Props {
  /** upload to S3 or download from it */
  mode: keyof typeof MODES;
  /** what is transferred, in a browser only the names are known */
  paths: string[];
  /** only folders have AI chats */
  hasFolders: boolean;
  onClose: () => void;
  onConfirm: (options: FolderUploadOptions) => void;
}

/** Asks what to transfer together with the files */
function TransferDialog(props: Props) {
  const { mode, paths, hasFolders, onClose, onConfirm } = props;
  const { tid, optionTid, title, confirm, metaHelp } = MODES[mode];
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
        dialogTitle={t(title)}
        closeButtonTestId={'close' + tid + 'TID'}
        onClose={onClose}
      />
      <DialogContent>
        {paths.slice(0, MAX_PATHS).map((path) => (
          <Typography
            key={path}
            variant="body2"
            sx={{ wordBreak: 'break-word' }}
          >
            {path}
          </Typography>
        ))}
        {paths.length > MAX_PATHS && (
          <Typography variant="body2">
            {'… +' + (paths.length - MAX_PATHS)}
          </Typography>
        )}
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
              data-tid={optionTid + 'IncludeMetaTID'}
              name="includeMeta"
              checked={includeMeta}
              onChange={(event) => setIncludeMeta(event.target.checked)}
            />
          }
          label={t('core:uploadFolderIncludeMeta')}
        />
        <FormHelperText>{t(metaHelp)}</FormHelperText>
        {hasFolders && (
          <>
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
                  data-tid={optionTid + 'IncludeAiChatTID'}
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
          </>
        )}
        <FormHelperText sx={{ marginTop: 2 }}>
          {t('core:uploadFolderExistingFiles')}
        </FormHelperText>
      </DialogContent>
      <TsDialogActions>
        <TsButton data-tid={'cancel' + tid + 'TID'} onClick={onClose}>
          {t('core:cancel')}
        </TsButton>
        <TsButton
          data-tid={'confirm' + tid + 'TID'}
          variant="contained"
          onClick={() => {
            onClose();
            onConfirm({ includeMeta, includeAiChat });
          }}
        >
          {t(confirm)}
        </TsButton>
      </TsDialogActions>
    </Dialog>
  );
}

export default TransferDialog;
