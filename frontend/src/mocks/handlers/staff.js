import { http } from 'msw';
import { clone, apiPath, jsonResponse } from '../http.js';
import { OPS_STATUS } from '../data/staffStatus.js';
import { listDeadEvents } from '../staffOpsState.js';
import { authenticateStaff } from './staffGate.js';

/**
 * The staff routes of the mock. Batch 21b has ONE (the read the landing page needs); each domain adds its own file and its own list in its own batch. Every route goes through the gate of staffGate.js FIRST. Reading only: there is no
 * handler for another method here.
 *
 *   GET /api/v1/staff/ops/status    TRADING_OPS, SECURITY_OPS, ADMIN    the backlogs, the data check and the pool (no customer data)
 *
 * Not scenario-aware (no "slow", "error" or "empty" domain exists for staff): a test makes those answers with server.use() or with the clock and the grant hooks of the mock layer.
 */
export const STAFF_OPS_STATUS_GRANTS = Object.freeze(['TRADING_OPS', 'SECURITY_OPS', 'ADMIN']);

export const staffHandlers = [
  http.get(apiPath('/staff/ops/status'), ({ request }) => {
    const gate = authenticateStaff(request, [...STAFF_OPS_STATUS_GRANTS]);
    if (gate.response) return gate.response;
    // Batch 21g (OPS-03): the number of events that failed for good is the count of the dead outbox the SAME page lists (staffOpsState.js), so the page does not say 0 above a list of 23, and a replay lowers it. The rest of the snapshot is static (A54).
    const status = clone(OPS_STATUS);
    status.outbox.dead = listDeadEvents({ page: 1, pageSize: 1 }).total;
    return jsonResponse(status);
  }),
];
