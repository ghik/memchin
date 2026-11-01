import net from 'net';

/**
 * Whether the app server is up.
 *
 * It keeps the whole database in memory and writes it back whole on every save, so anything a
 * script writes while it runs is erased the next time it saves. A migration asks this first and
 * refuses rather than have its work quietly undone.
 */
export function appServerRunning(): Promise<boolean> {
  const port = Number(process.env.PORT) || 3000;
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    const finish = (running: boolean) => {
      socket.destroy();
      resolve(running);
    };
    socket.setTimeout(500);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
  });
}

/** Says where to look when a migration will not run, and stops it */
export async function refuseWhileServerRunning(): Promise<void> {
  if (await appServerRunning()) {
    console.error(
      `The app server is running on port ${Number(process.env.PORT) || 3000}. It holds the ` +
        'whole database in memory and would overwrite this run.\n' +
        'Stop it first, then start it again once this finishes.'
    );
    process.exit(1);
  }
}
