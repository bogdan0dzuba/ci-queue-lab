import { PGlite } from '@electric-sql/pglite';

// One factory per sequential test file. Keep the pristine dump in memory only.
// Never accept a data directory from another process or from the network.
export function emptyDatabases() {
  let image: Blob | undefined;
  return async function fresh() {
    if (image) return PGlite.create({ loadDataDir: image });
    const first = await PGlite.create();
    try {
      image = await first.dumpDataDir('none');
      return first;
    } catch (error) {
      await first.close();
      throw error;
    }
  };
}
