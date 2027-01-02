/* Copyright (c) 2026-present - TagSpaces GmbH. All rights reserved. */
const { test, expect } = require('@playwright/test');
const { getMoveResults } = require('-/utils/moveResults');
const { runConcurrent } = require('-/utils/runConcurrent');

const jobs = ['a', 'b', 'c'].map((name) => ['src/' + name, 'dst/' + name]);
const done = (value) => ({ status: 'fulfilled', value });
const failed = (message) => done(new Error(message));

test.describe('results of a batch move', () => {
  test('all moved', () => {
    expect(getMoveResults(jobs, jobs.map(done))).toEqual({ moved: jobs });
  });

  test('one failed in the middle', () => {
    const results = [done(jobs[0]), failed('b exists'), done(jobs[2])];

    const { moved, error } = getMoveResults(jobs, results);

    expect(moved).toEqual([jobs[0], jobs[2]]);
    expect(error.message).toBe('b exists');
  });

  test('all failed', () => {
    const results = ['a', 'b', 'c'].map(failed);

    const { moved, error } = getMoveResults(jobs, results);

    expect(moved).toEqual([]);
    expect(error.message).toBe('a');
  });

  test('a rejected job has not moved', () => {
    const results = [{ status: 'rejected', reason: 'offline' }];

    const { moved, error } = getMoveResults(jobs.slice(0, 1), results);

    expect(moved).toEqual([]);
    expect(error.message).toBe('offline');
  });

  test('cancelled halfway', async () => {
    const controller = new AbortController();
    const results = await runConcurrent(
      jobs,
      async (job) => job,
      1,
      (job, index) => index === 1 && controller.abort(),
      controller.signal,
    );

    expect(getMoveResults(jobs, results)).toEqual({ moved: jobs.slice(0, 2) });
  });

  test('a job without a result does not shift the others', () => {
    const results = new Array(3);
    results[2] = done(jobs[2]);

    expect(getMoveResults(jobs, results)).toEqual({ moved: [jobs[2]] });
  });

  test('a successful rename without a value', () => {
    const results = jobs.map(() => done(undefined));

    expect(getMoveResults(jobs, results)).toEqual({ moved: jobs });
  });
});
