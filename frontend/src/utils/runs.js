/** "Run 2": the account's own count of its runs (`runNumber`), never the run's id, which all accounts share. Just "Run" when the server did not give the number. */
export const runName = (run) => (run.runNumber ? `Run ${run.runNumber}` : 'Run');
