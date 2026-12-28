/**
 * SQL for policies and consent decisions (BNS_CONSENT_POLICY, BNS_CONSENT_EVENT).
 *
 * BNS_CONSENT_EVENT is append-only: decisions are added, never changed or deleted. The order of a
 * user's decisions is `sequence_no` (1, 2, 3, ... per user), with the event id as tie-breaker.
 * The table has no unique key on (user, sequence_no), so the service locks the user's row first
 * and two decisions at the same moment still get different numbers.
 */
import { returningId } from '../../db/oracle.js';
import { toCount, toId } from '../../shared/ids.js';
import { sqlTimestampParam as tsParam, sqlTimestampText as tsText } from '../../shared/time.js';

function mapPolicy(row) {
  return {
    policyId: toId(row.CONSENT_POLICY_ID),
    purposeCode: row.PURPOSE_CODE,
    policyKind: row.POLICY_KIND,
    version: toCount(row.VERSION),
    textUri: row.TEXT_URI,
    textSha256: row.TEXT_SHA256,
    publishedAt: row.PUBLISHED_AT,
  };
}

function mapDecision(row) {
  return {
    consentEventId: toId(row.CONSENT_EVENT_ID),
    policyId: toId(row.CONSENT_POLICY_ID),
    purposeCode: row.PURPOSE_CODE,
    version: toCount(row.VERSION),
    action: row.ACTION,
    occurredAt: row.OCCURRED_AT,
    sequenceNo: toCount(row.SEQUENCE_NO),
  };
}

// Newest PUBLISHED version of each purpose (a policy published in the future is not in force yet).
const CURRENT_POLICIES = `
  SELECT consent_policy_id, purpose_code, policy_kind, version, text_uri, text_sha256, ${tsText('published_at')} AS published_at
    FROM (SELECT p.*, ROW_NUMBER() OVER (PARTITION BY p.purpose_code ORDER BY p.version DESC) AS rn
            FROM bns_consent_policy p
           WHERE p.published_at <= ${tsParam('now')})
   WHERE rn = 1`;

// The user's newest decision for each purpose.
const LATEST_DECISIONS = `
  SELECT consent_event_id, consent_policy_id, purpose_code, version, action, sequence_no, ${tsText('occurred_at')} AS occurred_at
    FROM (SELECT e.consent_event_id, e.consent_policy_id, p.purpose_code, p.version, e.action, e.sequence_no, e.occurred_at,
                 ROW_NUMBER() OVER (PARTITION BY p.purpose_code ORDER BY e.sequence_no DESC, e.consent_event_id DESC) AS rn
            FROM bns_consent_event e
            JOIN bns_consent_policy p ON p.consent_policy_id = e.consent_policy_id
           WHERE e.user_id = :userId)
   WHERE rn = 1`;

export const consentRepository = {
  /** The current version of every purpose, sorted by purpose code. */
  async listCurrentPolicies(connection, { now }) {
    const result = await connection.execute(`${CURRENT_POLICIES} ORDER BY purpose_code`, { now });
    return result.rows.map(mapPolicy);
  },

  /** The current version of one purpose, or null when none is published. */
  async findCurrentPolicy(connection, { purposeCode, now }) {
    const result = await connection.execute(`${CURRENT_POLICIES} AND purpose_code = :purposeCode`, { now, purposeCode });
    return result.rows[0] ? mapPolicy(result.rows[0]) : null;
  },

  /** The user's newest decision for every purpose they ever decided on. */
  async listLatestDecisions(connection, userId) {
    const result = await connection.execute(LATEST_DECISIONS, { userId });
    return result.rows.map(mapDecision);
  },

  /** The user's newest decision for one purpose, or null. */
  async findLatestDecision(connection, { userId, purposeCode }) {
    const result = await connection.execute(`${LATEST_DECISIONS} AND purpose_code = :purposeCode`, { userId, purposeCode });
    return result.rows[0] ? mapDecision(result.rows[0]) : null;
  },

  /** Locks every version of one policy until the transaction ends, so a policy gets its next version one at a time. */
  async lockPolicies(connection, purposeCode) {
    await connection.execute('SELECT consent_policy_id FROM bns_consent_policy WHERE purpose_code = :purposeCode FOR UPDATE', { purposeCode });
  },

  /** Publishes the next version of a policy. Call after `lockPolicies`. */
  async insertPolicy(connection, { purposeCode, policyKind, textUri, textSha256, publishedAt }) {
    await connection.execute(
      `INSERT INTO bns_consent_policy (purpose_code, policy_kind, version, text_uri, text_sha256, published_at)
       SELECT :purposeCode, :policyKind, NVL(MAX(version), 0) + 1, :textUri, :textSha256, ${tsParam('publishedAt')}
         FROM bns_consent_policy WHERE purpose_code = :purposeCode`,
      { purposeCode, policyKind, textUri, textSha256, publishedAt },
    );
  },

  /** Locks the user's row until the transaction ends, so the user's decisions are numbered one at a time. */
  async lockUser(connection, userId) {
    await connection.execute('SELECT user_id FROM bns_app_users WHERE user_id = :userId FOR UPDATE', { userId });
  },

  /** Adds one decision with the next sequence number. Call after `lockUser`. Returns the new event id. */
  async insertDecision(connection, { userId, policyId, action, occurredAt, evidenceRef }) {
    const next = await connection.execute('SELECT NVL(MAX(sequence_no), 0) + 1 AS next_no FROM bns_consent_event WHERE user_id = :userId', { userId });
    const result = await connection.execute(
      `INSERT INTO bns_consent_event (user_id, consent_policy_id, action, occurred_at, sequence_no, evidence_ref)
       VALUES (:userId, :policyId, :action, ${tsParam('occurredAt')}, :sequenceNo, :evidenceRef)
       RETURNING consent_event_id INTO :id`,
      { userId, policyId, action, occurredAt, sequenceNo: toCount(next.rows[0].NEXT_NO), evidenceRef, id: returningId() },
    );
    return toId(result.outBinds.id[0]);
  },
};
