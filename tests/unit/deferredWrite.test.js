const { test, expect } = require('@playwright/test');
const { createDeferredWrite } = require('-/utils/deferredWrite');

const DELAY = 30;
const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** A write function that records what it wrote and can be held back */
function recorder() {
  const written = [];
  const releases = [];
  let active = 0;
  const result = {
    written,
    held: false,
    maxActive: 0,
    release: () => releases.splice(0).forEach((resolve) => resolve()),
    write: async (key, value) => {
      active += 1;
      result.maxActive = Math.max(result.maxActive, active);
      written.push([key, value]);
      if (result.held) {
        await new Promise((resolve) => {
          releases.push(resolve);
        });
      }
      active -= 1;
    },
  };
  return result;
}

test.describe('createDeferredWrite', () => {
  test('many changes give one write with the last value', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    for (let i = 1; i <= 10; i += 1) {
      deferred.schedule('a', i);
    }
    expect(written).toEqual([]);
    await wait(DELAY * 3);
    expect(written).toEqual([['a', 10]]);
  });

  test('ongoing changes do not postpone the write forever', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    for (let i = 0; i < 12; i += 1) {
      deferred.schedule('a', i);
      await wait(DELAY / 3);
    }
    expect(written.length).toBeGreaterThan(1);
  });

  test('flush writes at once and only once', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    deferred.schedule('a', 1);
    await deferred.flush();
    expect(written).toEqual([['a', 1]]);
    await wait(DELAY * 3);
    expect(written).toHaveLength(1);
  });

  test('keys are separate', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    deferred.schedule('a', 1);
    deferred.schedule('b', 2);
    await deferred.flush();
    expect(written.sort()).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  test('a value scheduled during a write is written after it', async () => {
    const target = recorder();
    target.held = true;
    const deferred = createDeferredWrite(target.write, DELAY);
    deferred.schedule('a', 1);
    const first = deferred.flush();
    deferred.schedule('a', 2);
    deferred.schedule('a', 3);
    await wait(DELAY * 3);
    expect(target.written).toEqual([['a', 1]]);

    target.held = false;
    target.release();
    await first;
    await deferred.flush();

    expect(target.written).toEqual([
      ['a', 1],
      ['a', 3],
    ]);
    expect(target.maxActive).toBe(1);
  });

  test('flush waits for a running write', async () => {
    const target = recorder();
    target.held = true;
    const deferred = createDeferredWrite(target.write, DELAY);
    deferred.schedule('a', 1);
    deferred.flush();
    let flushed = false;
    const second = deferred.flush().then(() => {
      flushed = true;
    });
    await wait(DELAY);
    expect(flushed).toBe(false);
    target.release();
    await second;
  });

  test('a discarded value is not written', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    deferred.schedule('a', 1);
    deferred.schedule('b', 2);
    deferred.discard('a');
    await deferred.flush();
    expect(written).toEqual([['b', 2]]);
  });

  test('a failed write does not stop later ones', async () => {
    let fail = true;
    const written = [];
    const deferred = createDeferredWrite(async (key, value) => {
      if (fail) throw new Error('offline');
      written.push(value);
    }, DELAY);
    deferred.schedule('a', 1);
    await deferred.flush();
    fail = false;
    deferred.schedule('a', 2);
    await deferred.flush();
    expect(written).toEqual([2]);
  });

  test('while held, nothing is written, not even by flush', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    deferred.schedule('a', 'before');
    await deferred.hold('a');
    expect(written).toEqual([['a', 'before']]);
    deferred.schedule('a', 'meanwhile');
    deferred.schedule('b', 'other');
    await deferred.flush();
    await wait(DELAY * 3);
    expect(written).toEqual([
      ['a', 'before'],
      ['b', 'other'],
    ]);
    await deferred.release('a');
    expect(written.slice(2)).toEqual([['a', 'meanwhile']]);
  });

  test('a value discarded while held is never written', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    await deferred.hold('a');
    deferred.schedule('a', 'outdated');
    await wait(DELAY * 2);
    deferred.discard('a');
    await deferred.release('a');
    await wait(DELAY * 2);
    expect(written).toEqual([]);
  });

  test('hold waits for a write that is already running', async () => {
    const target = recorder();
    target.held = true;
    const deferred = createDeferredWrite(target.write, DELAY);
    deferred.schedule('a', 1);
    let holding = false;
    const hold = deferred.hold('a').then(() => {
      holding = true;
    });
    await wait(DELAY);
    expect(holding).toBe(false);
    target.release();
    await hold;
    expect(holding).toBe(true);
  });

  test('held twice, it is written after the second release', async () => {
    const { written, write } = recorder();
    const deferred = createDeferredWrite(write, DELAY);
    await deferred.hold('a');
    await deferred.hold('a');
    deferred.schedule('a', 1);
    await deferred.release('a');
    expect(written).toEqual([]);
    await deferred.release('a');
    expect(written).toEqual([['a', 1]]);
  });
});
