/**
 * The text of the terms, the privacy policy and the optional consents, and its approval by an ADMIN.
 *
 * The texts are files in backend/legal-content/, one per date, written and reviewed like code. A file never
 * changes after its approval: a new text is a new file. The newest file waits until an ADMIN has read and
 * approved it; the approval publishes the next version of each policy whose text changed. A policy row holds
 * the SHA-256 of its text, so a version is only ever shown with the exact text that was approved for it.
 *
 * An older version stays visible until the newer text is approved. An earlier decision was about the older text
 * (see consent.rules.js): new customers accept the new terms, optional consents are asked again.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { conflict, notFound } from '../../shared/errors.js';
import { toDbTimestamp } from '../../shared/time.js';

const CONTENT_DIR = new URL('../../../legal-content/', import.meta.url);
const TERMS = 'TERMS_ACCEPTANCE';

/** Of the parsed text, not of the file: Git may change the line ends of a file. */
const sha256 = (text) => createHash('sha256').update(JSON.stringify(text)).digest('hex');

/** Every text file, newest first: { name, texts: { PURPOSE_CODE: text }, sha256 }. An unreadable file stops the startup. */
export function loadLegalTexts() {
  return readdirSync(CONTENT_DIR)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .reverse()
    .map((file) => {
      const texts = JSON.parse(readFileSync(new URL(file, CONTENT_DIR), 'utf8'));
      return { name: file.replace(/\.json$/, ''), texts, sha256: sha256(texts) };
    });
}

export function createLegalTextService({ db, repository, auditRepository, clock, legalTexts = loadLegalTexts() }) {
  const newest = legalTexts[0];
  const textByHash = new Map(legalTexts.flatMap((file) => Object.values(file.texts).map((text) => [sha256(text), text])));

  const currentPolicies = async (connection) =>
    new Map((await repository.listCurrentPolicies(connection, { now: toDbTimestamp(clock.now()) })).map((policy) => [policy.purposeCode, policy]));

  /** The approved texts, or null when the current version of the terms has no text here. */
  function publishedView(policies) {
    const terms = policies.get(TERMS);
    const documents = textByHash.get(terms?.textSha256);
    if (!documents) return null;
    const consents = [...policies.values()].filter((policy) => policy.purposeCode !== TERMS && textByHash.has(policy.textSha256));
    return {
      version: terms.version,
      publishedAt: terms.publishedAt,
      ...documents,
      consents: Object.fromEntries(consents.map((policy) => [policy.purposeCode, { version: policy.version, ...textByHash.get(policy.textSha256) }])),
    };
  }

  /** The purposes whose newest text is not the published one. */
  const changedPurposes = (policies) => Object.keys(newest.texts).filter((purposeCode) => policies.get(purposeCode)?.textSha256 !== sha256(newest.texts[purposeCode]));

  function staffView(policies) {
    const { [TERMS]: documents, ...consents } = newest.texts;
    return {
      published: publishedView(policies),
      waiting: changedPurposes(policies).length > 0 ? { name: newest.name, textSha256: newest.sha256, ...documents, consents } : null,
    };
  }

  return {
    /** GET /legal: what everybody may read. */
    async getPublished() {
      const view = publishedView(await db.withConnection(currentPolicies));
      if (!view) throw notFound('LEGAL_TEXT_NOT_PUBLISHED', 'The terms have not been approved yet.');
      return view;
    },

    /** GET /staff/legal: the approved text and the one that waits for approval. */
    async getForStaff() {
      return staffView(await db.withConnection(currentPolicies));
    },

    /** POST /staff/legal/approval. `textSha256` names the text the ADMIN read, so another text is never approved by accident. */
    async approve({ actorUserId, textSha256, reason, requestId = 'no-request-id' }) {
      return db.withTransaction(async (connection) => {
        await repository.lockPolicies(connection, TERMS); // two approvals at once: the second one finds nothing left to do
        const purposes = changedPurposes(await currentPolicies(connection));
        if (textSha256 !== newest.sha256 || purposes.length === 0) {
          throw conflict('LEGAL_TEXT_NOT_WAITING', 'This text is not waiting for approval. Read the page again.');
        }
        const now = toDbTimestamp(clock.now());
        for (const purposeCode of purposes) {
          await repository.insertPolicy(connection, {
            purposeCode,
            policyKind: purposeCode === TERMS ? 'TERMS' : 'CONSENT',
            textUri: `bions://legal/${newest.name}/${purposeCode.toLowerCase()}`,
            textSha256: sha256(newest.texts[purposeCode]),
            publishedAt: now,
          });
        }
        await auditRepository.addEvent(connection, {
          actorUserId,
          action: 'LEGAL_TEXT_APPROVED',
          resourceType: 'legal_text',
          resourceKey: newest.name,
          correlationId: requestId,
          occurredAt: now,
          metadata: { textSha256, purposes, reason },
        });
        return staffView(await currentPolicies(connection));
      });
    },
  };
}
