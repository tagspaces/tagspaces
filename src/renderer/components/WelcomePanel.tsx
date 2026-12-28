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

import AppConfig from '-/AppConfig';
import {
  ChangeLogIcon,
  CloseIcon,
  CreateFileIcon,
  HelpIcon,
  InfoIcon,
  KeyShortcutsIcon,
  LocalLocationIcon,
  OpenLinkIcon,
  TourIcon,
} from '-/components/CommonIcons';
import FirstSteps from '-/components/FirstSteps';
import RenderHistory from '-/components/RenderHistory';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import { useCreateEditLocationDialogContext } from '-/components/dialogs/hooks/useCreateEditLocationDialogContext';
import { useKeyboardDialogContext } from '-/components/dialogs/hooks/useKeyboardDialogContext';
import { useLinkDialogContext } from '-/components/dialogs/hooks/useLinkDialogContext';
import { useNewFileDialogContext } from '-/components/dialogs/hooks/useNewFileDialogContext';
import { historyKeys } from '-/hooks/HistoryContextProvider';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { useHistoryContext } from '-/hooks/useHistoryContext';
import { usePanelsContext } from '-/hooks/usePanelsContext';
import { AppDispatch } from '-/reducers/app';
import {
  actions as SettingsActions,
  getCompletedFirstSteps,
  isGuidedTourSeen,
  isHowToStartHidden,
} from '-/reducers/settings';
import { openURLExternally } from '-/services/utils-io';
import { getFirstSteps } from '-/utils/firstSteps';
import { startGuidedTour } from '-/utils/guidedTour';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import Links from 'assets/links';
import { useReducer } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

const MAX_RECENT_ITEMS = 5;

const rowSx = { display: 'flex', flexWrap: 'wrap', gap: 1 };

function WelcomePanel() {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const { locations, openLocation } = useCurrentLocationContext();
  const { openCreateEditLocationDialog } = useCreateEditLocationDialogContext();
  const { openNewFileDialog } = useNewFileDialogContext();
  const { openKeyboardDialog } = useKeyboardDialogContext();
  const { openLinkDialog } = useLinkDialogContext();
  const { showPanel } = usePanelsContext();
  const { fileOpenHistory, fileEditHistory, folderOpenHistory } =
    useHistoryContext();
  const firstStepsHidden = useSelector(isHowToStartHidden);
  const completedSteps = useSelector(getCompletedFirstSteps);
  const tourSeen = useSelector(isGuidedTourSeen);
  const [, forceUpdate] = useReducer((x: number) => x + 1, 0, undefined);

  const firstLocation = locations?.[0];
  const steps = getFirstSteps(!!firstLocation, completedSteps);
  const allStepsDone = steps.every((step) => step.done);
  const showFirstSteps = !firstStepsHidden && !allStepsDone;
  // takes the place of the completed first steps
  const showTourOffer = !firstStepsHidden && allStepsDone && !tourSeen;

  const recentLists = [
    {
      key: historyKeys.fileOpenKey,
      title: t('core:fileOpenHistory'),
      items: fileOpenHistory,
    },
    {
      key: historyKeys.fileEditKey,
      title: t('core:fileEditHistory'),
      items: fileEditHistory,
    },
    {
      key: historyKeys.folderOpenKey,
      title: t('core:folderOpenHistory'),
      items: folderOpenHistory,
    },
  ].filter(({ items }) => items?.length > 0);

  function renderIntro() {
    return (
      <Box component="section" data-tid="welcomeIntroTID">
        <Typography variant="h5" component="h1" sx={{ marginBottom: 1 }}>
          {t('peri:welcomeHeadline')}
        </Typography>
        <Typography variant="body1" sx={{ marginBottom: 2 }}>
          {t('peri:obWelcomeBody')}
        </Typography>
        <Box sx={rowSx}>
          {firstLocation && (
            <TsButton
              variant="contained"
              data-tid="welcomeOpenLocationTID"
              onClick={() => openLocation(firstLocation)}
            >
              {t('peri:obOpenDocuments', {
                folderName: firstLocation.name,
                interpolation: { escapeValue: false },
              })}
            </TsButton>
          )}
          <TsButton
            variant={firstLocation ? 'outlined' : 'contained'}
            data-tid="welcomeChooseFolderTID"
            onClick={() => openCreateEditLocationDialog()}
          >
            {firstLocation
              ? t('peri:obChooseDifferent')
              : t('peri:obChooseFolderToStart')}
          </TsButton>
        </Box>
      </Box>
    );
  }

  function renderRecentItems() {
    return (
      <Box component="section" data-tid="welcomeRecentTID">
        <Typography variant="subtitle1" component="h1" sx={{ marginBottom: 2 }}>
          {t('peri:welcomeBack')}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(min(100%, 230px), 1fr))',
            gap: 2,
            marginBottom: 2,
          }}
        >
          {recentLists.map(({ key, title, items }) => (
            <Box key={key} sx={{ minWidth: 0 }}>
              <Typography
                variant="subtitle2"
                component="h2"
                sx={{ color: 'text.secondary', paddingLeft: 1 }}
              >
                {title}
              </Typography>
              <List dense disablePadding>
                <RenderHistory
                  historyKey={key}
                  items={items}
                  update={forceUpdate}
                  maxItems={MAX_RECENT_ITEMS}
                  showMenu={false}
                />
              </List>
            </Box>
          ))}
        </Box>
        <Box sx={rowSx}>
          <TsButton
            startIcon={<CreateFileIcon />}
            data-tid="welcomeNewFileTID"
            onClick={() => openNewFileDialog()}
          >
            {t('core:newFileNote')}
          </TsButton>
          <TsButton
            startIcon={<LocalLocationIcon />}
            data-tid="welcomeConnectLocationTID"
            onClick={() => openCreateEditLocationDialog()}
          >
            {t('core:createLocationTitle')}
          </TsButton>
          <TsButton
            startIcon={<OpenLinkIcon />}
            data-tid="welcomeOpenLinkTID"
            onClick={() => openLinkDialog()}
          >
            {t('core:openLink')}
          </TsButton>
        </Box>
      </Box>
    );
  }

  function renderTourOffer() {
    return (
      <Paper
        variant="outlined"
        component="section"
        data-tid="tourOfferTID"
        sx={{
          borderRadius: AppConfig.defaultCSSRadius,
          backgroundColor: 'transparent',
          padding: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <Typography variant="body1" sx={{ flex: 1 }}>
          {t('peri:tourOffer')}
        </Typography>
        <TsButton
          variant="contained"
          startIcon={<TourIcon />}
          data-tid="startOfferedTourTID"
          onClick={() => startGuidedTour(true)}
          sx={{ flexShrink: 0 }}
        >
          {t('peri:tourTitle')}
        </TsButton>
        <TsIconButton
          size="small"
          tooltip={t('core:closeButton')}
          aria-label={t('core:closeButton')}
          data-tid="closeTourOfferTID"
          onClick={() => dispatch(SettingsActions.setGuidedTourSeen(true))}
        >
          <CloseIcon fontSize="small" />
        </TsIconButton>
      </Paper>
    );
  }

  return (
    <Box
      data-tid="WelcomePanelTID"
      sx={{ height: '100%', overflowY: 'auto', color: 'text.primary' }}
    >
      <Box
        sx={{
          maxWidth: 780,
          margin: '0 auto',
          // the perspective switcher floats over the bottom of the panel
          padding: '32px 20px 48px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        {recentLists.length > 0 ? renderRecentItems() : renderIntro()}
        {showFirstSteps && (
          <FirstSteps steps={steps} location={firstLocation} />
        )}
        {showTourOffer && renderTourOffer()}
        <Box sx={rowSx}>
          {!showTourOffer && (
            <TsButton
              variant="text"
              startIcon={<TourIcon />}
              data-tid="welcomeTourTID"
              onClick={() => startGuidedTour(false)}
            >
              {t('peri:tourTitle')}
            </TsButton>
          )}
          <TsButton
            variant="text"
            startIcon={<InfoIcon />}
            onClick={() =>
              openURLExternally(Links.documentationLinks.general, true)
            }
          >
            {t('core:documentation')}
          </TsButton>
          <TsButton
            variant="text"
            startIcon={<KeyShortcutsIcon />}
            onClick={() => openKeyboardDialog()}
          >
            {t('core:shortcutKeys')}
          </TsButton>
          <TsButton
            variant="text"
            startIcon={<ChangeLogIcon />}
            onClick={() => openURLExternally(Links.links.changelogURL, true)}
          >
            {t('core:whatsNew')}
          </TsButton>
          <TsButton
            variant="text"
            data-tid="welcomeHelpTID"
            startIcon={<HelpIcon />}
            onClick={() => showPanel('helpFeedbackPanel')}
          >
            {t('core:helpFeedback')}
          </TsButton>
        </Box>
      </Box>
    </Box>
  );
}

export default WelcomePanel;
