import { useContext } from 'react';

import { OrganizeFilesDialogContext } from '-/components/dialogs/hooks/OrganizeFilesDialogContextProvider';

export const useOrganizeFilesDialogContext = () =>
  useContext(OrganizeFilesDialogContext);
