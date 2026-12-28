/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { DownloadContext } from '-/hooks/DownloadContextProvider';
import { useContext } from 'react';

export const useDownloadContext = () => useContext(DownloadContext);
