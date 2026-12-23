/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2026-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */
import { TS } from '-/tagspaces.namespace';

/**
 * Changes of the tag groups stored in a location. `stored` is undefined if the
 * location has none yet.
 */
type StoredGroups = TS.TagGroup[] | undefined;

/** Adds the group or replaces the stored one with the same uuid */
export function addTagGroup(
  stored: StoredGroups,
  tagGroup: TS.TagGroup,
): TS.TagGroup[] {
  return [
    ...(stored ?? []).filter((group) => group.uuid !== tagGroup.uuid),
    tagGroup,
  ];
}

/** @param replaceTags false: the tags are added to the stored ones */
export function editTagGroup(
  stored: StoredGroups,
  tagGroup: TS.TagGroup,
  replaceTags = false,
): TS.TagGroup[] {
  const oldTags = stored?.find(
    (group) => group.uuid === tagGroup.uuid,
  )?.children;
  if (!oldTags || replaceTags) {
    return addTagGroup(stored, tagGroup);
  }
  const newTags = tagGroup.children.filter(
    (tag) => !oldTags.some((oldTag) => oldTag.title === tag.title),
  );
  return addTagGroup(stored, {
    ...tagGroup,
    children: [...oldTags, ...newTags],
  });
}

/** Updates the properties of the group, its stored tags stay the same */
export function mergeTagGroup(
  stored: StoredGroups,
  tagGroup: TS.TagGroup,
): TS.TagGroup[] {
  const old = stored?.find((group) => group.uuid === tagGroup.uuid);
  return addTagGroup(
    stored,
    old ? { ...tagGroup, children: old.children } : tagGroup,
  );
}

export function removeTagGroup(
  stored: StoredGroups,
  uuid: string,
): StoredGroups {
  return stored?.filter((group) => group.uuid !== uuid);
}
