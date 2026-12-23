/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { useEffect, useRef } from 'react';

const isBlobUrl = (url: string | undefined) => !!url?.startsWith('blob:');

export type ImageUrlLoader = {
  /** Calls `show` with the URL, or with undefined if there is no image */
  load(
    loading: Promise<string | undefined>,
    show: (url: string | undefined) => void,
  ): Promise<void>;
  dispose(): void;
};

/**
 * Loads the URL of an image that is shown in one place: the last started load
 * wins. A blob: URL keeps the whole image in memory until it is revoked, which
 * is done here when it is not shown any more.
 */
export function createImageUrlLoader(
  revoke: (url: string) => void = (url) => URL.revokeObjectURL(url),
): ImageUrlLoader {
  let lastLoad = 0;
  let shown: string | undefined;

  function replaceShown(url: string | undefined) {
    if (isBlobUrl(shown) && shown !== url) {
      revoke(shown);
    }
    shown = url;
  }

  return {
    async load(loading, show) {
      lastLoad += 1;
      const ownLoad = lastLoad;
      let url: string | undefined;
      try {
        url = await loading;
      } catch (e) {
        console.warn('Error loading image url', e);
      }
      if (ownLoad !== lastLoad) {
        if (isBlobUrl(url)) {
          revoke(url);
        }
        return;
      }
      show(url);
      replaceShown(url);
    },
    dispose() {
      lastLoad += 1;
      replaceShown(undefined);
    },
  };
}

/** @returns the `load` function of an ImageUrlLoader for this component */
export default function useImageUrlLoader(): ImageUrlLoader['load'] {
  const loader = useRef<ImageUrlLoader>(undefined);
  loader.current ??= createImageUrlLoader();
  useEffect(() => () => loader.current.dispose(), []);
  return loader.current.load;
}
