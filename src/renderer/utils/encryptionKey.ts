/**
 * TagSpaces - universal file and folder organizer
 * Copyright (C) 2024-present TagSpaces GmbH
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License (version 3) as
 * published by the Free Software Foundation.
 */

/** S3 SSE-C uses AES-256, so the key must have exactly this many bytes in UTF-8 */
const ENCRYPTION_KEY_BYTES = 32;

/** An empty key is valid, it means that the customer key encryption is off. */
export function isValidEncryptionKey(key?: string): boolean {
  return !key || new TextEncoder().encode(key).length === ENCRYPTION_KEY_BYTES;
}
