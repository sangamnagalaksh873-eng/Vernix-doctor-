import type { ReactNode } from 'react';

export type BadgeStatus =
  | 'Confirmed'
  | 'Denied'
  | 'Unknown'
  | 'Validated'
  | 'Warning'
  | 'Invalid'
  | 'Urgent'
  | 'Manual';

interface BadgeProps {
  status: BadgeStatus;
  children?: ReactNode;
}

const statusClass: Record<BadgeStatus, string> = {
  Confirmed: 'confirmed',
  Denied: 'denied',
  Unknown: 'unknown',
  Validated: 'validated',
  Warning: 'warning',
  Invalid: 'invalid',
  Urgent: 'urgent',
  Manual: 'manual',
};

export function Badge({ status, children }: BadgeProps) {
  return (
    <span className={`ui-badge ui-badge--${statusClass[status]}`}>
      {children ?? status}
    </span>
  );
}
