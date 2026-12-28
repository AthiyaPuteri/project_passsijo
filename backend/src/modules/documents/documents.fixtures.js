/**
 * DEV and TEST only (`npm run seed:dev`, `npm run seed:test`): gives the seeded documents a real PDF.
 *
 * The database scripts create documents of sim.budi as GENERATED with made-up storage keys and
 * hashes, because shared SQL files carry no files; every download would answer 503. This step sets
 * them back to PENDING, and the worker makes them like any other document.
 *
 * Safe to run again: a document the worker made has a key of its own (see fileStorage.newKey).
 * @returns {Promise<number>} how many documents wait for the worker now
 */
export async function renewSeedDocuments({ db }) {
  return db.withTransaction(async (connection) => {
    const result = await connection.execute(
      `UPDATE bns_generated_document SET status = 'PENDING', storage_key = NULL, sha256 = NULL
        WHERE status = 'GENERATED' AND storage_key LIKE 'sim/docs/%'`,
    );
    return result.rowsAffected;
  });
}
