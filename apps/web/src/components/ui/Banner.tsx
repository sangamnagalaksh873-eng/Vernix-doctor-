import type { ReactNode } from 'react';

interface BannerProps {
  tone?: 'info' | 'warning' | 'emergency';
  title?: string;
  children: ReactNode;
}

export function Banner({ tone = 'info', title, children }: BannerProps) {
  return (
    <div
      className={`ui-banner ui-banner--${tone}`}
      role={tone === 'emergency' ? 'alert' : 'status'}
    >
      {title && <strong>{title}</strong>}
      <div>{children}</div>
    </div>
  );
}
