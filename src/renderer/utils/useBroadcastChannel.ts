/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { TS } from '-/tagspaces.namespace';
import { useCallback, useEffect, useRef } from 'react';

/**
 * Exchanges messages with the other windows. The channel is opened once and
 * closed with the component; an open channel is never garbage collected.
 * @param onMessage can be a new function on every render
 * @returns function to send a message
 */
export default function useBroadcastChannel(
  name: string,
  onMessage: (message: TS.BroadcastMessage) => void,
): (message: TS.BroadcastMessage) => void {
  const channel = useRef<BroadcastChannel>(undefined);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    try {
      channel.current = new BroadcastChannel(name);
      channel.current.onmessage = (event: MessageEvent) =>
        handler.current(event.data as TS.BroadcastMessage);
    } catch (e) {
      console.error('BroadcastChannel initialization error:', e);
    }
    return () => {
      channel.current?.close();
      channel.current = undefined;
    };
  }, [name]);

  return useCallback((message) => {
    try {
      channel.current?.postMessage(message);
    } catch (e) {
      console.error('BroadcastChannel postMessage error:', e);
    }
  }, []);
}
