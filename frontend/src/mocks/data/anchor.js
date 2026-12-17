/**
 * Fixed reference points of the mock dataset.
 *
 * Every timestamp in the dataset is anchored at one moment, so the data is the same on every run and in
 * every test. It is a snapshot, not a live feed: "now" never moves.
 *
 * ALL DATA IN src/mocks IS FICTIONAL. Names, e-mail addresses, prices and balances are invented for
 * demonstration; nothing here describes a real person, account or security.
 */

/** The snapshot moment: 10 Dec 2026, 14.06 WIB, a Thursday (UTC instant ending in Z). */
export const MOCK_NOW = '2026-12-10T07:06:00Z';

/** The Asia/Jakarta calendar date of MOCK_NOW ("today" for the bars route). */
export const MOCK_TODAY = '2026-12-10';

/** When the newest quote of the snapshot was observed (14.05 WIB). */
export const QUOTE_OBSERVED_AT = '2026-12-10T07:05:00Z';

export const USER_ID = 1;
export const ACCOUNT_ID = 1;
export const ARCHIVED_RUN_ID = 1;
export const ACTIVE_RUN_ID = 2;

/** Starting cash of both runs, as a money string. */
export const STARTING_CASH = '10000000.00';

/**
 * ASUMSI: an illustrative fee of 0.15% of the trade value on each side. The FE guide §14.5 uses the same
 * fixture. The real fee schedule is NOT DOCUMENTED; the dataset numbers are fixed values derived from it.
 */
export const ILLUSTRATIVE_FEE_PERCENT = '0.15';
