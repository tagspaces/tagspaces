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
import { CloseIcon } from '-/components/CommonIcons';
import TsButton from '-/components/TsButton';
import TsIconButton from '-/components/TsIconButton';
import { useCurrentLocationContext } from '-/hooks/useCurrentLocationContext';
import { usePanelsContext } from '-/hooks/usePanelsContext';
import { AppDispatch } from '-/reducers/app';
import { actions as SettingsActions } from '-/reducers/settings';
import { PanelType } from '-/services/defaultPanel';
import {
  getTourStops,
  START_TOUR_EVENT,
  TourStop,
  TourStopId,
} from '-/utils/guidedTour';
import useEventListener from '-/utils/useEventListener';
import {
  stopHighlight,
  useHighlightElement,
} from '-/utils/useHighlightElement';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Popper, { PopperProps } from '@mui/material/Popper';
import Typography from '@mui/material/Typography';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch } from 'react-redux';

const CHECK_INTERVAL = 50;
/** For elements which are rendered later, e.g. in a sidebar being opened */
const WAIT_FOR_ELEMENT = 1500;
/** Elements can be missing for a moment while they are rendered again */
const GONE_AFTER = 300;
const ARROW_SIZE = 12;

const arrowSides = { top: 'bottom', bottom: 'top', right: 'left' };

function findVisibleElement(tids: string[]): HTMLElement | undefined {
  return tids
    .map((tid) => document.querySelector<HTMLElement>(`[data-tid="${tid}"]`))
    .find(
      (element) =>
        element &&
        element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility !== 'hidden',
    );
}

interface Props {
  /** false if the sidebar is an overlay over the folder */
  sidebarDocked: boolean;
  setSidebarOpened: (opened: boolean) => void;
}

/**
 * Explains the main areas of the app in bubbles next to them. Does not block
 * the app. Started with startGuidedTour().
 */
function GuidedTour({ sidebarDocked, setSidebarOpened }: Props) {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const { currentLocationId, locations, openLocation } =
    useCurrentLocationContext();
  const { currentOpenedPanel, showPanel } = usePanelsContext();
  const highlight = useHighlightElement();
  /** Empty if the tour is not running */
  const [stops, setStops] = useState<TourStop[]>([]);
  const [index, setIndex] = useState(0);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [arrow, setArrow] = useState<HTMLElement | null>(null);
  const popperRef: PopperProps['popperRef'] = useRef(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const panelBefore = useRef<PanelType>(undefined);

  const stop = stops[index];
  const isShown = !!stop && !!anchor;

  const texts: Record<TourStopId, { title: string; text: string }> = {
    locations: {
      title: t('core:locationManager'),
      text: t('peri:tourLocations'),
    },
    new: { title: t('core:new'), text: t('peri:tourNew') },
    tagLibrary: {
      title: t('core:tagLibrary'),
      text: t('peri:tourTagLibrary'),
    },
    quickAccess: {
      title: t('core:quickAccess'),
      text: t('peri:tourQuickAccess'),
    },
    perspectives: {
      title: t('core:perspectiveSwitch'),
      text: t('peri:tourPerspectives'),
    },
    search: { title: t('core:searchTitle'), text: t('peri:tourSearch') },
    settings: { title: t('core:settings'), text: t('peri:tourSettings') },
  };

  function start(event: CustomEvent<boolean>) {
    dispatch(SettingsActions.setGuidedTourSeen(true));
    if (stops.length === 0) {
      panelBefore.current = currentOpenedPanel;
    }
    const firstLocation = locations?.[0];
    if (!currentLocationId && firstLocation) {
      openLocation(firstLocation);
    }
    setSidebarOpened(sidebarDocked);
    setAnchor(null);
    setIndex(0);
    setStops(
      getTourStops(
        sidebarDocked,
        !!currentLocationId || !!firstLocation,
        event.detail,
      ),
    );
  }

  function end() {
    stopHighlight();
    setStops([]);
    setAnchor(null);
    if (panelBefore.current) {
      showPanel(panelBefore.current);
    }
  }

  /** Leaves out an element which is not available in the current layout */
  function skip(missing: TourStop) {
    const remaining = stops.filter((s) => s !== missing);
    if (remaining.length === 0) {
      end();
      return;
    }
    setStops(remaining);
    setIndex(Math.min(index, remaining.length - 1));
  }

  useEventListener(START_TOUR_EVENT, start);

  // Follows the element: it can move, be rendered again or disappear
  useEffect(() => {
    if (!stop) return undefined;
    if (stop.panel) {
      showPanel(stop.panel);
    }
    let shown: HTMLElement | undefined;
    let position = '';
    let missingSince = Date.now();
    const check = () => {
      const element = findVisibleElement(stop.targets);
      if (!element) {
        const missingFor = Date.now() - missingSince;
        if (shown && missingFor > GONE_AFTER) {
          end();
        } else if (!shown && missingFor > WAIT_FOR_ELEMENT) {
          skip(stop);
        }
        return;
      }
      missingSince = Date.now();
      if (!shown) {
        highlight(stop.highlight ?? element.dataset.tid);
      }
      if (element !== shown) {
        shown = element;
        setAnchor(element);
      }
      const { x, y, width, height } = element.getBoundingClientRect();
      const newPosition = [x, y, width, height].join();
      if (newPosition !== position) {
        position = newPosition;
        popperRef.current?.update();
      }
    };
    check();
    const timer = setInterval(check, CHECK_INTERVAL);
    return () => clearInterval(timer);
    // the functions are from the render in which this stop was reached
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop]);

  useEffect(() => {
    if (isShown) {
      nextButton.current?.focus({ preventScroll: true });
    }
  }, [isShown]);

  if (!isShown) return null;

  const isLast = index === stops.length - 1;

  function handleKeyDown(event: React.KeyboardEvent) {
    // no shortcuts of the app, e.g. Enter would open the selected file
    event.stopPropagation();
    if (event.key === 'Escape') {
      end();
    }
  }

  return (
    <Popper
      open
      anchorEl={anchor}
      placement={stop.placement}
      popperRef={popperRef}
      modifiers={[
        { name: 'offset', options: { offset: [0, ARROW_SIZE] } },
        { name: 'preventOverflow', options: { padding: 10 } },
        {
          name: 'arrow',
          enabled: !!arrow,
          options: { element: arrow, padding: 15 },
        },
      ]}
      sx={{
        // over the sidebar, below dialogs and menus
        zIndex: (theme) => theme.zIndex.drawer + 50,
        // the top bar is a drag area of the window
        WebkitAppRegion: 'no-drag',
        ...Object.fromEntries(
          Object.entries(arrowSides).map(([placement, side]) => [
            `&[data-popper-placement^="${placement}"] .tourArrow`,
            { [side]: -ARROW_SIZE / 2 },
          ]),
        ),
        '&[data-popper-placement^="left"] .tourArrow': {
          right: -ARROW_SIZE / 2,
        },
      }}
    >
      <Paper
        elevation={8}
        role="dialog"
        aria-labelledby="guidedTourTitle"
        aria-describedby="guidedTourText"
        data-tid="guidedTourTID"
        data-stop={stop.id}
        onKeyDown={(event) => handleKeyDown(event)}
        sx={{
          width: 320,
          maxWidth: 'calc(100vw - 20px)',
          boxSizing: 'border-box',
          padding: 2,
          borderRadius: AppConfig.defaultCSSRadius,
        }}
      >
        <Box
          ref={setArrow}
          className="tourArrow"
          sx={{
            position: 'absolute',
            width: ARROW_SIZE,
            height: ARROW_SIZE,
            '&::before': {
              content: '""',
              display: 'block',
              width: '100%',
              height: '100%',
              backgroundColor: 'background.paper',
              transform: 'rotate(45deg)',
            },
          }}
        />
        <Box aria-live="polite" sx={{ position: 'relative' }}>
          <Typography
            id="guidedTourTitle"
            variant="subtitle1"
            component="h2"
            sx={{ fontWeight: 'bold', paddingRight: 4 }}
          >
            {texts[stop.id].title}
          </Typography>
          <Typography id="guidedTourText" variant="body2">
            {texts[stop.id].text}
          </Typography>
        </Box>
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, marginTop: 2 }}
        >
          <Typography
            variant="body2"
            data-tid="guidedTourProgressTID"
            sx={{ color: 'text.secondary', flex: 1 }}
          >
            {t('peri:fsProgress', { done: index + 1, total: stops.length })}
          </Typography>
          {index > 0 && (
            <TsButton
              data-tid="guidedTourBackTID"
              onClick={() => setIndex(index - 1)}
            >
              {t('core:goback')}
            </TsButton>
          )}
          <TsButton
            ref={nextButton}
            variant="contained"
            data-tid="guidedTourNextTID"
            onClick={() => (isLast ? end() : setIndex(index + 1))}
          >
            {isLast ? t('core:finish') : t('core:next')}
          </TsButton>
        </Box>
        <TsIconButton
          size="small"
          tooltip={t('core:closeButton')}
          aria-label={t('core:closeButton')}
          data-tid="guidedTourCloseTID"
          onClick={() => end()}
          sx={{ position: 'absolute', top: 8, right: 8 }}
        >
          <CloseIcon fontSize="small" />
        </TsIconButton>
      </Paper>
    </Popper>
  );
}

export default GuidedTour;
