import { describe, expect, test } from '@playwright/test';
import { checkNativeHttpUrl } from '-/services/capacitor-io-utils';
import { getHttpIssue, isLoopbackHost } from '-/utils/localNetwork';

describe('checkNativeHttpUrl', () => {
  for (const url of [
    'https://example.com/file.pdf',
    'http://localhost:11434',
    'http://127.0.0.1:11434',
    'http://10.0.2.2:11434',
    'http://172.16.0.5',
    'http://172.31.255.255',
    'http://192.168.1.10:11434/api/tags',
    'http://169.254.10.1',
    'http://100.64.0.1:11434', // Tailscale
    'http://my-computer:11434',
    'HTTP://My-Computer.LOCAL:1234/v1',
    'http://[::1]:11434',
    'http://[fd12:3456::1]:11434',
    'http://[fe80::1]:11434',
  ]) {
    test(`allows ${url}`, () => {
      expect(() => checkNativeHttpUrl(url)).not.toThrow();
    });
  }

  for (const url of [
    'http://example.com',
    'http://8.8.8.8:11434',
    'http://172.15.0.1',
    'http://172.32.0.1',
    'http://192.169.1.1',
    'http://100.128.0.1',
    'http://[2001:db8::1]:11434',
    'http://[::ffff:8.8.8.8]',
    // look local, but are not
    'http://192.168.1.10.example.com',
    'http://localhost.example.com',
    'http://mylocal.example',
    'http://192.168.1.10@example.com',
    'http://134744072', // 8.8.8.8 as a number
  ]) {
    test(`refuses ${url}`, () => {
      expect(() => checkNativeHttpUrl(url)).toThrow('local network');
    });
  }

  for (const url of ['file:///etc/passwd', 'ftp://192.168.1.10', 'nonsense']) {
    test(`refuses the scheme of ${url}`, () => {
      expect(() => checkNativeHttpUrl(url)).toThrow('Unsupported URL scheme');
    });
  }
});

test('returns the URL as it was checked', () => {
  // java.net.URL would take example.com as the host of the raw string
  expect(checkNativeHttpUrl('http://192.168.1.10\\@example.com')).toEqual({
    url: 'http://192.168.1.10/@example.com',
    http: true,
  });
  expect(checkNativeHttpUrl('https://example.com/a?b=c%20d#e')).toEqual({
    url: 'https://example.com/a?b=c%20d#e',
    http: false,
  });
});

test('isLoopbackHost', () => {
  expect(
    ['localhost', '127.0.0.1', '127.1.2.3', '[::1]'].every(isLoopbackHost),
  ).toBe(true);
  expect(
    ['192.168.1.10', 'localhost.example.com', '127.0.0.1.example.com'].some(
      isLoopbackHost,
    ),
  ).toBe(false);
});

describe('getHttpIssue', () => {
  const lan = 'http://192.168.1.10:9000';
  const internet = 'http://s3.example.com';

  test('no issue: https, loopback, empty and incomplete addresses', () => {
    for (const address of [
      'https://s3.example.com',
      'http://localhost:9000',
      'http://127.0.0.1:9000',
      '',
      undefined,
      'http://',
      '192.168.1.10:9000',
    ]) {
      for (const limit of [undefined, 'localOnly', 'httpsOnly']) {
        expect(getHttpIssue(address, limit)).toBeUndefined();
      }
    }
  });

  test('without a limit http:// is only not encrypted', () => {
    expect(getHttpIssue(lan)).toBe('notEncrypted');
    expect(getHttpIssue(internet)).toBe('notEncrypted');
  });

  test('localOnly blocks http:// outside the local network', () => {
    expect(getHttpIssue(lan, 'localOnly')).toBe('notEncrypted');
    expect(getHttpIssue(internet, 'localOnly')).toBe('blocked');
    expect(getHttpIssue('HTTP://S3.Example.com', 'localOnly')).toBe('blocked');
  });

  test('httpsOnly blocks all http://', () => {
    expect(getHttpIssue(lan, 'httpsOnly')).toBe('blocked');
    expect(getHttpIssue(internet, 'httpsOnly')).toBe('blocked');
  });
});
