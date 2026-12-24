/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * @param last the list sent last
 * @param delivered the list the receivers have seen last
 * @returns the list to send: what still waits, followed by the added actions
 */
export function collectActions<T>(
  last: T[] | undefined,
  delivered: T[] | undefined,
  added: T[],
): T[] | undefined {
  const waiting = last && last !== delivered ? last : [];
  const actions = [...waiting, ...added];
  return actions.length > 0 ? actions : undefined;
}

/**
 * State for actions which receivers handle in an effect. React renders once
 * for several state changes in a row, so with a plain state the receivers
 * would see only the last actions, and e.g. a renamed file would keep its old
 * name because a thumbnail was saved at the same moment.
 */
export function useActionQueue<T>(): [
  T[] | undefined,
  (...added: T[]) => void,
] {
  const [actions, setActions] = useState<T[] | undefined>(undefined);
  const delivered = useRef<T[] | undefined>(undefined);

  // once a list is committed, the effects of all receivers run with it
  useLayoutEffect(() => {
    delivered.current = actions;
  }, [actions]);

  const addActions = useCallback((...added: T[]) => {
    setActions((last) => collectActions(last, delivered.current, added));
  }, []);

  return [actions, addActions];
}
