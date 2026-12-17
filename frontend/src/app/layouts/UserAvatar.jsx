import { useAuthStore } from '../../stores/useAuthStore.js';

function initialsOf(username) {
  const parts = String(username ?? '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

/** Round badge with the initials of the signed-in user ("?" while there is no user). Decorative: the name is on the button. */
export function UserAvatar({ className = '' }) {
  const username = useAuthStore((state) => state.user?.username);
  return (
    <span aria-hidden="true" className={`inline-flex size-11 items-center justify-center rounded-pill bg-primary-soft text-label font-bold text-primary-ink ${className}`}>
      {initialsOf(username)}
    </span>
  );
}
