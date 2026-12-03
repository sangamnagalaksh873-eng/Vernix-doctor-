const activeStreams = new Set<MediaStream>();

export function registerMediaStream(stream: MediaStream): () => void {
  activeStreams.add(stream);
  return () => {
    activeStreams.delete(stream);
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };
}

export function stopAllMediaStreams(): void {
  for (const stream of activeStreams) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
  activeStreams.clear();
}

export async function clearKioskPersistence(): Promise<string[]> {
  const errors: string[] = [];

  try {
    window.sessionStorage.clear();
  } catch {
    errors.push('Could not clear session storage.');
  }
  try {
    window.localStorage.clear();
  } catch {
    errors.push('Could not clear local storage.');
  }

  if ('caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      const results = await Promise.all(
        cacheNames.map((cacheName) => window.caches.delete(cacheName)),
      );
      if (results.some((deleted) => !deleted)) {
        errors.push('Some browser caches could not be removed.');
      }
    } catch {
      errors.push('Could not clear browser caches.');
    }
  }

  if ('indexedDB' in window) {
    try {
      const indexedDbFactory = window.indexedDB as IDBFactory & {
        databases?: () => Promise<Array<{ name?: string }>>;
      };
      if (typeof indexedDbFactory.databases === 'function') {
        const databases = await indexedDbFactory.databases();
        await Promise.all(
          databases.flatMap((database) => {
            const databaseName = database.name;
            if (!databaseName) {
              return [];
            }
            return [
              new Promise<void>((resolve, reject) => {
                const request =
                  window.indexedDB.deleteDatabase(databaseName);
                request.onsuccess = () => resolve();
                request.onerror = () =>
                  reject(new Error('IndexedDB deletion failed.'));
                request.onblocked = () =>
                  reject(new Error('IndexedDB deletion was blocked.'));
              }),
            ];
          }),
        );
      }
    } catch {
      errors.push('Could not clear all IndexedDB databases.');
    }
  }

  stopAllMediaStreams();
  return errors;
}
