const http = require('http');

const PAGE_SIZE = 1000;
const LAST_MODIFIED = '2026-01-01T00:00:00.000Z';

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function listObjects(store, searchParams) {
  const prefix = searchParams.get('prefix') || '';
  const delimiter = searchParams.get('delimiter');
  const start = Number(searchParams.get('continuation-token') || 0);
  const pageSize = Math.min(
    Number(searchParams.get('max-keys') || PAGE_SIZE),
    PAGE_SIZE,
  );
  const items = new Map();
  [...store.keys()]
    .filter((key) => key.startsWith(prefix))
    .sort()
    .forEach((key) => {
      const end = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
      if (end >= 0) {
        const common = escapeXml(key.slice(0, end + delimiter.length));
        items.set(
          `prefix:${common}`,
          `<CommonPrefixes><Prefix>${common}</Prefix></CommonPrefixes>`,
        );
      } else {
        items.set(
          `key:${key}`,
          `<Contents><Key>${escapeXml(key)}</Key><Size>${Buffer.byteLength(
            store.get(key),
          )}</Size><LastModified>${LAST_MODIFIED}</LastModified></Contents>`,
        );
      }
    });
  const page = [...items.values()].slice(start, start + pageSize);
  const isTruncated = start + pageSize < items.size;
  return (
    '<?xml version="1.0"?><ListBucketResult>' +
    `<KeyCount>${page.length}</KeyCount><IsTruncated>${isTruncated}</IsTruncated>` +
    (isTruncated
      ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>`
      : '') +
    `${page.join('')}</ListBucketResult>`
  );
}

/**
 * Minimal in-memory S3 server for tests of the real io-objectstore module.
 * - `store` maps object keys to their text content
 * - `log` holds the received requests, e.g. `LIST a/.ts/`, `PUT a/x`
 * - `requests` holds the same requests as `{ op, headers }`
 * - `failWhen((op, headers) => status)` answers matching requests with that HTTP
 *   status
 * - `folderBased` behaves like servers which keep the objects in a file system
 *   (S3Proxy): it refuses to delete a folder that is not empty and finds the
 *   marker object `dir/` of a folder also as `dir`
 * - `undeletable` keys are reported as errors of a multi-object delete
 */
async function startFakeS3({
  latencyMs = 0,
  folderBased = false,
  undeletable = [],
} = {}) {
  const store = new Map();
  const log = [];
  const requests = [];
  let getFailure = () => undefined;

  function deleteObjects(body, respond) {
    const xml = { 'content-type': 'application/xml' };
    const keys = [...body.matchAll(/<Key>(.*?)<\/Key>/g)].map((m) => m[1]);
    if (keys.length > PAGE_SIZE) {
      respond(400, '<Error><Code>MalformedXML</Code></Error>', xml);
      return;
    }
    let result = '';
    for (const key of keys) {
      const hasContent = [...store.keys()].some(
        (other) => other !== key && other.startsWith(key),
      );
      if (folderBased && key.endsWith('/') && hasContent) {
        respond(400, '<Error><Code>DirectoryNotEmpty</Code></Error>', xml);
        return;
      }
      if (undeletable.includes(key)) {
        result += `<Error><Key>${key}</Key><Code>AccessDenied</Code></Error>`;
      } else {
        store.delete(key);
        result += `<Deleted><Key>${key}</Key></Deleted>`;
      }
    }
    respond(200, `<DeleteResult>${result}</DeleteResult>`, xml);
  }

  function handle(req, url, key, op, body, res) {
    const respond = (status, content = '', headers = {}) => {
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : content);
    };
    const failure = getFailure(op, req.headers);
    if (failure) {
      const code = { 403: 'AccessDenied', 503: 'SlowDown' }[failure] || 'Error';
      respond(
        failure,
        `<Error><Code>${code}</Code><Message>${code}</Message></Error>`,
        { 'content-type': 'application/xml' },
      );
    } else if (url.searchParams.has('list-type')) {
      respond(200, listObjects(store, url.searchParams), {
        'content-type': 'application/xml',
      });
    } else if (req.method === 'POST' && url.searchParams.has('delete')) {
      deleteObjects(body, respond);
    } else if (req.method === 'POST' && url.searchParams.has('uploads')) {
      respond(
        200,
        '<InitiateMultipartUploadResult><UploadId>u1</UploadId></InitiateMultipartUploadResult>',
      );
    } else if (req.method === 'POST' && url.searchParams.has('uploadId')) {
      respond(
        200,
        `<CompleteMultipartUploadResult><Key>${escapeXml(key)}</Key></CompleteMultipartUploadResult>`,
      );
    } else if (req.method === 'PUT' && req.headers['x-amz-copy-source']) {
      // like S3, which reads a plus sign in this header as a space
      const source = decodeURIComponent(
        req.headers['x-amz-copy-source'].replace(/\+/g, ' '),
      )
        .replace(/^\//, '')
        .split('/')
        .slice(1)
        .join('/');
      if (store.has(source)) {
        store.set(key, store.get(source));
        respond(200, '<CopyObjectResult><ETag>"a"</ETag></CopyObjectResult>');
      } else {
        respond(404, '<Error><Code>NoSuchKey</Code></Error>');
      }
    } else if (req.method === 'PUT') {
      store.set(key, body);
      respond(200, '', { etag: '"a"' });
    } else if (req.method === 'DELETE') {
      store.delete(key);
      respond(204);
    } else if (folderBased && store.has(key.replace(/\/?$/, '/'))) {
      respond(200, '', {
        'content-length': 0,
        'content-type': 'application/x-directory',
        'last-modified': new Date(LAST_MODIFIED).toUTCString(),
      });
    } else if (!store.has(key)) {
      respond(404, '<Error><Code>NoSuchKey</Code></Error>');
    } else {
      const content = store.get(key);
      respond(200, content, {
        'content-length': Buffer.byteLength(content),
        'last-modified': new Date(LAST_MODIFIED).toUTCString(),
      });
    }
  }

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const url = new URL(req.url, 'http://localhost');
      // path style URL: /bucket/key
      const key = decodeURIComponent(
        url.pathname.split('/').slice(2).join('/'),
      );
      const op = url.searchParams.has('list-type')
        ? `LIST ${url.searchParams.get('prefix') || ''}`
        : `${req.method} ${key}`;
      log.push(op);
      requests.push({ op, headers: req.headers });
      setTimeout(
        () => handle(req, url, key, op, Buffer.concat(chunks).toString(), res),
        latencyMs,
      );
    });
  });
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const location = {
    uuid: `fake-s3-${server.address().port}`,
    endpointURL: `http://127.0.0.1:${server.address().port}`,
    region: 'us-east-1',
    accessKeyId: 'test',
    secretAccessKey: 'test',
    bucketName: 'bucket',
  };

  return {
    location,
    store,
    log,
    requests,
    failWhen(fn) {
      getFailure = fn;
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => {
        server.close(resolve);
      });
    },
  };
}

module.exports = { startFakeS3 };
