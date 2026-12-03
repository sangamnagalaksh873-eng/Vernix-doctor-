import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const databaseFile = resolve(workspaceRoot, 'apps', 'api', 'e2e.db');

for (const suffix of ['', '-journal', '-wal', '-shm']) {
  const file = `${databaseFile}${suffix}`;
  try {
    rmSync(file);
  } catch (cause) {
    if (
      typeof cause !== 'object' ||
      cause === null ||
      !('code' in cause) ||
      cause.code !== 'ENOENT'
    ) {
      throw cause;
    }
  }
}
