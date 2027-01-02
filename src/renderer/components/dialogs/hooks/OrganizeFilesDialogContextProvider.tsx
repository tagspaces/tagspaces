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

import { Pro } from '-/pro';
import React, { createContext, useMemo, useState } from 'react';
import { useProTeaserDialogContext } from '-/components/dialogs/hooks/useProTeaserDialogContext';

type OrganizeFilesDialogContextData = {
  openOrganizeFilesDialog: () => void;
};

export const OrganizeFilesDialogContext =
  createContext<OrganizeFilesDialogContextData>({
    openOrganizeFilesDialog: undefined,
  });

export type OrganizeFilesDialogContextProviderProps = {
  children: React.ReactNode;
};

export const OrganizeFilesDialogContextProvider = ({
  children,
}: OrganizeFilesDialogContextProviderProps) => {
  const { openProTeaserDialog } = useProTeaserDialogContext();
  const [open, setOpen] = useState<boolean>(false);
  // undefined also with an older Pro package
  const OrganizeFilesDialog = Pro?.UI?.OrganizeFilesDialog;

  function openDialog() {
    if (OrganizeFilesDialog) {
      setOpen(true);
    } else {
      openProTeaserDialog('ai');
    }
  }

  function closeDialog() {
    setOpen(false);
  }

  const context = useMemo(() => {
    return {
      openOrganizeFilesDialog: openDialog,
    };
  }, []);

  return (
    <OrganizeFilesDialogContext.Provider value={context}>
      {open && <OrganizeFilesDialog open={open} onClose={closeDialog} />}
      {children}
    </OrganizeFilesDialogContext.Provider>
  );
};
