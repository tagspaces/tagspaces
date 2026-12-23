import net from 'net';
import { styleText } from 'util';

const port = process.env.PORT || '1212';

// The wildcard address can be free while a loopback one is taken, so try all.
const hosts = [undefined, '127.0.0.1', '::1'];

const isInUse = (host) =>
  new Promise((resolve) => {
    const server = net.createServer();
    // Other errors, e.g. a machine without IPv6, don't mean the port is taken.
    server.once('error', (err) => resolve(err.code === 'EADDRINUSE'));
    server.listen({ port: Number(port), host }, () =>
      server.close(() => resolve(false)),
    );
  });

(async () => {
  for (const host of hosts) {
    if (await isInUse(host)) {
      console.error(
        styleText(
          ['whiteBright', 'bgRed', 'bold'],
          `Port "${port}" on "localhost" is already in use. Please use another port. ex: PORT=4343 npm start`,
        ),
      );
      process.exit(1);
    }
  }
})();
