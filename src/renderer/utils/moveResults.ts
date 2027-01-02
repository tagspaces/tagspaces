import { toError } from '-/utils/toError';

/**
 * Which jobs of a batch move were done, and the error of the first failed one.
 * A result has the index of its job, a job which never started has none.
 */
export function getMoveResults<T>(
  jobs: T[],
  results: PromiseSettledResult<unknown>[],
): { moved: T[]; error?: Error } {
  const moved: T[] = [];
  let error: Error | undefined;
  jobs.forEach((job, i) => {
    const result = results[i];
    if (!result) {
      return;
    }
    if (result.status === 'fulfilled' && !(result.value instanceof Error)) {
      moved.push(job);
    } else {
      error ??= toError(
        result.status === 'fulfilled' ? result.value : result.reason,
      );
    }
  });
  return error ? { moved, error } : { moved };
}
