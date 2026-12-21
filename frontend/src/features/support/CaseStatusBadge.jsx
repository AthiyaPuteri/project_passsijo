import { StatusBadge } from '../../components/index.js';

/** The status of a case as a badge. The words are always there: the status is never told by colour alone. @param {{ label: string, tone: string }} props */
export function CaseStatusBadge({ label, tone }) {
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
