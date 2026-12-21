import { Button, StatusBadge, Timestamp } from '../../components/index.js';
import { DECIDER_WORDS, durationWords, restrictionState, scopeWord } from './staffModerationModel.js';

/**
 * One restriction of a user, as the server lists it: what it stops, from when until when, why, who decided it, whether it is active NOW (the server works that out) and, when it was revoked, when and why. An active one has the way to
 * revoke it (`onRevoke`) when the person may; the button names the exact restriction. Text of reasons is drawn as plain text.
 * @param {{ restriction: object, onRevoke?: (restriction: object) => void, disabled?: boolean }} props
 */
export function RestrictionItem({ restriction, onRevoke, disabled = false }) {
  const state = restrictionState(restriction);
  return (
    <li className="flex min-w-0 flex-col gap-1.5 rounded-md border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words text-label font-bold text-ink">Pembatasan #{restriction.restrictionId} · {scopeWord(restriction.scope)}</p>
        <StatusBadge tone={restriction.active ? 'menunggu' : 'netral'}>{state}</StatusBadge>
      </div>
      <p className="text-caption text-ink-2">Mulai <Timestamp value={restriction.startsAt} />, {durationWords(restriction)} · diputuskan oleh {DECIDER_WORDS[restriction.decidedBy]}{restriction.sourceActionId === null ? '' : ` (keputusan #${restriction.sourceActionId})`}</p>
      <p dir="auto" className="min-w-0 whitespace-pre-wrap break-words text-body text-ink">{restriction.reason}</p>
      {restriction.revokedAt !== null ? <p className="min-w-0 break-words text-caption text-ink-2">Dicabut <Timestamp value={restriction.revokedAt} />{restriction.revokeReason ? `: ${restriction.revokeReason}` : '.'}</p> : null}
      {restriction.active && onRevoke ? <div><Button variant="secondary" onClick={() => onRevoke(restriction)} disabled={disabled}>Cabut pembatasan #{restriction.restrictionId}…</Button></div> : null}
    </li>
  );
}
