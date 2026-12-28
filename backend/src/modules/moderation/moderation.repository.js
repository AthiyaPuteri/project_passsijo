/**
 * SQL for moderation: customer reports, automated flags, moderation decisions and user
 * restrictions (BNS_CONTENT_REPORT, BNS_AUTOMATED_CONTENT_FLAG, BNS_MODERATION_ACTION,
 * BNS_USER_RESTRICTION_EVENT).
 *
 * Flags, decisions and restriction events are append-only: rows are added, never changed. Only a
 * report's status moves (OPEN -> RESOLVED or DISMISSED) when a moderator decides.
 * Every query here is for the moderation service; the staff routes check the MODERATOR role first.
 */
import { returningId } from '../../db/oracle.js';
import { toCount, toId } from '../../shared/ids.js';
import { sqlTimestampParam as tsParam, sqlTimestampText as tsText } from '../../shared/time.js';

/** Revisions that wait for a moderator: open reports, or the current revision of a held post. */
const QUEUE_ITEMS = `
  WITH open_reports AS (
    SELECT post_revision_id, COUNT(*) AS n, MIN(created_at) AS first_at,
           LISTAGG(DISTINCT reason_code, ',') WITHIN GROUP (ORDER BY reason_code) AS reasons
      FROM bns_content_report WHERE status IN ('OPEN', 'REVIEWING') GROUP BY post_revision_id),
  held AS (
    SELECT r.post_revision_id
      FROM bns_community_post p JOIN bns_post_revision r ON r.post_id = p.post_id AND r.revision_no = p.current_revision_no
     WHERE p.status = 'HELD_FOR_REVIEW'),
  items AS (SELECT post_revision_id FROM open_reports UNION SELECT post_revision_id FROM held)`;

function mapEvent(row) {
  return {
    eventId: toId(row.RESTRICTION_EVENT_ID),
    userId: toId(row.SUBJECT_USER_ID),
    action: row.ACTION,
    scope: row.RESTRICTION_SCOPE,
    actorType: row.ACTOR_TYPE,
    actorUserId: toId(row.ACTOR_USER_ID),
    startsAt: row.STARTS_AT,
    endsAt: row.ENDS_AT,
    reason: row.REASON,
    sourceActionId: toId(row.SOURCE_ACTION_ID),
    revokesEventId: toId(row.REVOKES_EVENT_ID),
    policyVersion: row.POLICY_VERSION,
    createdAt: row.CREATED_AT,
  };
}

const EVENT_COLUMNS = `restriction_event_id, subject_user_id, action, restriction_scope, actor_type, actor_user_id,
  ${tsText('starts_at')} AS starts_at, ${tsText('ends_at')} AS ends_at, reason, source_action_id, revokes_event_id, policy_version,
  ${tsText('created_at')} AS created_at`;

export const moderationRepository = {
  // ---------------------------------------------------------------- screening and decisions

  async insertFlag(connection, { postRevisionId, detectorCode, detectorVersion, reasonCode, score, evidence, detectedAt }) {
    const result = await connection.execute(
      `INSERT INTO bns_automated_content_flag (post_revision_id, detector_code, detector_version, reason_code, score, evidence_redacted, detected_at, created_at)
       VALUES (:postRevisionId, :detectorCode, :detectorVersion, :reasonCode, :score, :evidence, ${tsParam('detectedAt')}, ${tsParam('detectedAt')})
       RETURNING automated_flag_id INTO :id`,
      { postRevisionId, detectorCode, detectorVersion, reasonCode, score, evidence: JSON.stringify(evidence), detectedAt, id: returningId() },
    );
    return toId(result.outBinds.id[0]);
  },

  /** A decision. HUMAN needs moderatorUserId; SYSTEM needs policyVersion and automatedFlagId (row check). */
  async insertAction(connection, { postRevisionId, reportId = null, moderatorUserId = null, action, reason, actorType, policyVersion = null, automatedFlagId = null, createdAt }) {
    const result = await connection.execute(
      `INSERT INTO bns_moderation_action (post_revision_id, report_id, moderator_user_id, action, reason, actor_type, policy_version, automated_flag_id, created_at)
       VALUES (:postRevisionId, :reportId, :moderatorUserId, :action, :reason, :actorType, :policyVersion, :automatedFlagId, ${tsParam('createdAt')})
       RETURNING moderation_action_id INTO :id`,
      { postRevisionId, reportId, moderatorUserId, action, reason, actorType, policyVersion, automatedFlagId, createdAt, id: returningId() },
    );
    return toId(result.outBinds.id[0]);
  },

  /** Newest decision on any revision of a post (shown to its author), or null. */
  async latestDecisionForPost(connection, postId) {
    const result = await connection.execute(
      `SELECT a.action, a.reason, a.actor_type, r.revision_no, ${tsText('a.created_at')} AS created_at
         FROM bns_moderation_action a JOIN bns_post_revision r ON r.post_revision_id = a.post_revision_id
        WHERE r.post_id = :postId
        ORDER BY a.created_at DESC, a.moderation_action_id DESC FETCH FIRST 1 ROW ONLY`,
      { postId },
    );
    const row = result.rows[0];
    return row ? { action: row.ACTION, reason: row.REASON, decidedBy: row.ACTOR_TYPE, revisionNo: toCount(row.REVISION_NO), decidedAt: row.CREATED_AT } : null;
  },

  // ---------------------------------------------------------------- reports

  /** One report per customer and revision: a second one raises ORA-00001. */
  async insertReport(connection, { reporterUserId, postRevisionId, reasonCode, detail, createdAt }) {
    const result = await connection.execute(
      `INSERT INTO bns_content_report (reporter_user_id, post_revision_id, reason_code, detail, status, created_at)
       VALUES (:reporterUserId, :postRevisionId, :reasonCode, :detail, 'OPEN', ${tsParam('createdAt')})
       RETURNING report_id INTO :id`,
      { reporterUserId, postRevisionId, reasonCode, detail, createdAt, id: returningId() },
    );
    return toId(result.outBinds.id[0]);
  },

  async findReport(connection, reportId) {
    const result = await connection.execute('SELECT report_id, post_revision_id, status FROM bns_content_report WHERE report_id = :reportId', { reportId });
    const row = result.rows[0];
    return row ? { reportId: toId(row.REPORT_ID), postRevisionId: toId(row.POST_REVISION_ID), status: row.STATUS } : null;
  },

  async oldestOpenReport(connection, postRevisionId) {
    const result = await connection.execute(
      `SELECT report_id FROM bns_content_report WHERE post_revision_id = :postRevisionId AND status IN ('OPEN', 'REVIEWING')
        ORDER BY created_at, report_id FETCH FIRST 1 ROW ONLY`,
      { postRevisionId },
    );
    return result.rows[0] ? toId(result.rows[0].REPORT_ID) : null;
  },

  /**
   * Closes the open reports on one revision, or on every revision of a post (`postId`).
   * Returns the closed report ids.
   */
  async closeReports(connection, { postRevisionId = null, postId = null, status }) {
    const target = postId
      ? 'post_revision_id IN (SELECT post_revision_id FROM bns_post_revision WHERE post_id = :postId)'
      : 'post_revision_id = :postRevisionId';
    const binds = postId ? { postId } : { postRevisionId };
    const open = await connection.execute(`SELECT report_id FROM bns_content_report WHERE ${target} AND status IN ('OPEN', 'REVIEWING') ORDER BY report_id`, binds);
    const ids = open.rows.map((r) => toId(r.REPORT_ID));
    if (ids.length) await connection.execute(`UPDATE bns_content_report SET status = :status WHERE ${target} AND status IN ('OPEN', 'REVIEWING')`, { ...binds, status });
    return ids;
  },

  // ---------------------------------------------------------------- staff queue and detail

  async countQueue(connection) {
    const result = await connection.execute(`${QUEUE_ITEMS} SELECT COUNT(*) AS n FROM items`);
    return toCount(result.rows[0].N);
  },

  /** Held posts first, then the longest waiting. */
  async listQueue(connection, { offset, limit }) {
    const result = await connection.execute(
      `${QUEUE_ITEMS}
       SELECT i.post_revision_id, r.post_id, r.revision_no, p.current_revision_no, p.status, p.parent_post_id, pr.handle,
              NVL(o.n, 0) AS open_reports, o.reasons, ${tsText('o.first_at')} AS first_report_at, ${tsText('r.created_at')} AS revision_created_at,
              (SELECT LISTAGG(f.reason_code || ':' || f.detector_code, ',') WITHIN GROUP (ORDER BY f.score DESC)
                 FROM bns_automated_content_flag f WHERE f.post_revision_id = i.post_revision_id) AS flags
         FROM items i
         JOIN bns_post_revision r ON r.post_revision_id = i.post_revision_id
         JOIN bns_community_post p ON p.post_id = r.post_id
         JOIN bns_public_profile pr ON pr.profile_id = p.author_profile_id
         LEFT JOIN open_reports o ON o.post_revision_id = i.post_revision_id
        ORDER BY CASE WHEN p.status = 'HELD_FOR_REVIEW' THEN 0 ELSE 1 END, NVL(o.first_at, r.created_at), i.post_revision_id
       OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
      { offset, limit },
    );
    return result.rows.map((row) => ({
      postRevisionId: toId(row.POST_REVISION_ID),
      postId: toId(row.POST_ID),
      parentPostId: toId(row.PARENT_POST_ID),
      revisionNo: toCount(row.REVISION_NO),
      isCurrentRevision: toCount(row.REVISION_NO) === toCount(row.CURRENT_REVISION_NO),
      postStatus: row.STATUS,
      authorHandle: row.HANDLE,
      openReports: toCount(row.OPEN_REPORTS),
      reportReasons: row.REASONS ? row.REASONS.split(',') : [],
      flags: row.FLAGS ? row.FLAGS.split(',').map((f) => ({ reasonCode: f.split(':')[0], detectorCode: f.split(':')[1] })) : [],
      waitingSince: row.FIRST_REPORT_AT ?? row.REVISION_CREATED_AT,
    }));
  },

  /** One revision with its post and author, for a moderator. Null when it does not exist. */
  async findRevision(connection, postRevisionId) {
    const result = await connection.execute(
      `SELECT r.post_revision_id, r.post_id, r.revision_no, r.title, r.body, r.thesis, r.risk_statement, r.conflict_disclosure,
              r.evidence_text, r.investment_horizon, r.is_sponsored, r.sponsor_name, ${tsText('r.created_at')} AS created_at,
              p.status, p.current_revision_no, p.parent_post_id, pr.handle, pr.display_name, u.user_id, u.username
         FROM bns_post_revision r
         JOIN bns_community_post p ON p.post_id = r.post_id
         JOIN bns_public_profile pr ON pr.profile_id = p.author_profile_id
         JOIN bns_app_users u ON u.user_id = pr.user_id
        WHERE r.post_revision_id = :postRevisionId`,
      { postRevisionId },
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      postRevisionId: toId(row.POST_REVISION_ID),
      postId: toId(row.POST_ID),
      revisionNo: toCount(row.REVISION_NO),
      post: { postId: toId(row.POST_ID), status: row.STATUS, currentRevisionNo: toCount(row.CURRENT_REVISION_NO), parentPostId: toId(row.PARENT_POST_ID) },
      author: { userId: toId(row.USER_ID), username: row.USERNAME, handle: row.HANDLE, displayName: row.DISPLAY_NAME },
      content: {
        title: row.TITLE,
        body: row.BODY,
        thesis: row.THESIS,
        riskStatement: row.RISK_STATEMENT,
        conflictDisclosure: row.CONFLICT_DISCLOSURE,
        evidenceText: row.EVIDENCE_TEXT,
        investmentHorizon: row.INVESTMENT_HORIZON,
        sponsored: String(row.IS_SPONSORED) === '1',
        sponsorName: row.SPONSOR_NAME,
      },
      createdAt: row.CREATED_AT,
    };
  },

  /** All revisions of a post, as a short list for navigation. */
  async listRevisionIds(connection, postId) {
    const result = await connection.execute(
      `SELECT post_revision_id, revision_no, ${tsText('created_at')} AS created_at FROM bns_post_revision WHERE post_id = :postId ORDER BY revision_no`,
      { postId },
    );
    return result.rows.map((r) => ({ postRevisionId: toId(r.POST_REVISION_ID), revisionNo: toCount(r.REVISION_NO), createdAt: r.CREATED_AT }));
  },

  async listReports(connection, postRevisionId) {
    const result = await connection.execute(
      `SELECT c.report_id, c.reporter_user_id, u.username, c.reason_code, c.detail, c.status, ${tsText('c.created_at')} AS created_at
         FROM bns_content_report c JOIN bns_app_users u ON u.user_id = c.reporter_user_id
        WHERE c.post_revision_id = :postRevisionId ORDER BY c.created_at, c.report_id`,
      { postRevisionId },
    );
    return result.rows.map((r) => ({
      reportId: toId(r.REPORT_ID),
      reporter: { userId: toId(r.REPORTER_USER_ID), username: r.USERNAME },
      reasonCode: r.REASON_CODE,
      detail: r.DETAIL,
      status: r.STATUS,
      createdAt: r.CREATED_AT,
    }));
  },

  async listFlags(connection, postRevisionId) {
    const result = await connection.execute(
      `SELECT automated_flag_id, detector_code, detector_version, reason_code, score, evidence_redacted, ${tsText('detected_at')} AS detected_at
         FROM bns_automated_content_flag WHERE post_revision_id = :postRevisionId ORDER BY automated_flag_id`,
      { postRevisionId },
    );
    return result.rows.map((r) => ({
      flagId: toId(r.AUTOMATED_FLAG_ID),
      detectorCode: r.DETECTOR_CODE,
      detectorVersion: r.DETECTOR_VERSION,
      reasonCode: r.REASON_CODE,
      score: r.SCORE === null ? null : Number(r.SCORE),
      evidence: JSON.parse(r.EVIDENCE_REDACTED),
      detectedAt: r.DETECTED_AT,
    }));
  },

  async listActions(connection, postRevisionId) {
    const result = await connection.execute(
      `SELECT a.moderation_action_id, a.action, a.reason, a.actor_type, a.policy_version, a.report_id, a.automated_flag_id,
              u.username AS moderator_username, ${tsText('a.created_at')} AS created_at
         FROM bns_moderation_action a LEFT JOIN bns_app_users u ON u.user_id = a.moderator_user_id
        WHERE a.post_revision_id = :postRevisionId ORDER BY a.created_at, a.moderation_action_id`,
      { postRevisionId },
    );
    return result.rows.map((r) => ({
      actionId: toId(r.MODERATION_ACTION_ID),
      action: r.ACTION,
      reason: r.REASON,
      actorType: r.ACTOR_TYPE,
      policyVersion: r.POLICY_VERSION,
      reportId: toId(r.REPORT_ID),
      flagId: toId(r.AUTOMATED_FLAG_ID),
      moderatorUsername: r.MODERATOR_USERNAME,
      createdAt: r.CREATED_AT,
    }));
  },

  // ---------------------------------------------------------------- restrictions

  async findUser(connection, userId) {
    const result = await connection.execute('SELECT user_id, username, role, status FROM bns_app_users WHERE user_id = :userId', { userId });
    const row = result.rows[0];
    return row ? { userId: toId(row.USER_ID), username: row.USERNAME, role: row.ROLE, status: row.STATUS } : null;
  },

  /** Did a post or comment of this user ever come before a moderator, through a report or the automatic screening? */
  async wasReviewed(connection, userId) {
    const result = await connection.execute(
      `SELECT COUNT(*) AS n FROM dual
        WHERE EXISTS (SELECT 1
                        FROM bns_post_revision r
                        JOIN bns_community_post p ON p.post_id = r.post_id
                        JOIN bns_public_profile pr ON pr.profile_id = p.author_profile_id
                       WHERE pr.user_id = :userId
                         AND (EXISTS (SELECT 1 FROM bns_content_report c WHERE c.post_revision_id = r.post_revision_id)
                              OR EXISTS (SELECT 1 FROM bns_automated_content_flag f WHERE f.post_revision_id = r.post_revision_id)))`,
      { userId },
    );
    return toCount(result.rows[0].N) === 1;
  },

  /** Locks the user row: restriction changes for one user happen one at a time. */
  async lockUser(connection, userId) {
    await connection.execute('SELECT user_id FROM bns_app_users WHERE user_id = :userId FOR UPDATE', { userId });
  },

  /** Every restriction event of a user (optionally only some scopes), oldest first. */
  async listRestrictionEvents(connection, { userId, scopes = null }) {
    const scopeFilter = scopes ? `AND restriction_scope IN (${scopes.map((_, i) => `:s${i}`).join(', ')})` : '';
    const result = await connection.execute(
      `SELECT ${EVENT_COLUMNS} FROM bns_user_restriction_event WHERE subject_user_id = :userId ${scopeFilter}
        ORDER BY created_at, restriction_event_id`,
      { userId, ...(scopes ? Object.fromEntries(scopes.map((s, i) => [`s${i}`, s])) : {}) },
    );
    return result.rows.map(mapEvent);
  },

  async findRestrictionEvent(connection, eventId) {
    const result = await connection.execute(`SELECT ${EVENT_COLUMNS} FROM bns_user_restriction_event WHERE restriction_event_id = :eventId`, { eventId });
    return result.rows[0] ? mapEvent(result.rows[0]) : null;
  },

  /** A second REVOKE of the same grant raises ORA-00001 (UQ_BNS_USER_RESTRICTION_EVENT_REVOKES_EVENT_ID). */
  async insertRestrictionEvent(connection, e) {
    const result = await connection.execute(
      `INSERT INTO bns_user_restriction_event (subject_user_id, actor_user_id, actor_type, action, restriction_scope, starts_at, ends_at,
                                               reason, source_action_id, revokes_event_id, policy_version, created_at)
       VALUES (:userId, :actorUserId, :actorType, :action, :scope, ${tsParam('startsAt')}, ${tsParam('endsAt')},
               :reason, :sourceActionId, :revokesEventId, :policyVersion, ${tsParam('startsAt')})
       RETURNING restriction_event_id INTO :id`,
      {
        userId: e.userId,
        actorUserId: e.actorUserId ?? null,
        actorType: e.actorType,
        action: e.action,
        scope: e.scope,
        startsAt: e.startsAt,
        endsAt: e.endsAt ?? null,
        reason: e.reason,
        sourceActionId: e.sourceActionId ?? null,
        revokesEventId: e.revokesEventId ?? null,
        policyVersion: e.policyVersion ?? null,
        id: returningId(),
      },
    );
    return toId(result.outBinds.id[0]);
  },
};
