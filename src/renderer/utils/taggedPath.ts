import {
  extractContainingDirectoryPath,
  extractFileName,
  extractTags,
  generateFileName,
} from '@tagspaces/tagspaces-common/paths';

export interface FileNameTagOptions {
  dirSeparator: string;
  tagDelimiter: string;
  prefixTagContainer: string;
  filenameTagPlacedAtEnd: boolean;
}

/** The path of a file after the tags are added to its name */
export function getTaggedPath(
  path: string,
  tags: string[],
  options: FileNameTagOptions,
): string {
  if (!tags || tags.length === 0) {
    return path;
  }
  const { dirSeparator, tagDelimiter } = options;
  const extractedTags: string[] = extractTags(path, tagDelimiter, dirSeparator);
  const uniqueTags = tags.filter((tag) => !extractedTags.includes(tag));
  const directoryPath = extractContainingDirectoryPath(path, dirSeparator);
  return (
    (directoryPath && directoryPath !== dirSeparator
      ? directoryPath + dirSeparator
      : '') +
    generateFileName(
      extractFileName(path, dirSeparator),
      [...extractedTags, ...uniqueTags],
      tagDelimiter,
      dirSeparator,
      options.prefixTagContainer,
      options.filenameTagPlacedAtEnd,
    )
  );
}
