import type { ReactNode } from 'react';

export interface CardProps {
  className?: string;
  title?: string;
  tag?: 'h2' | 'h3';
  description?: string;
  children: ReactNode;
}

/**
 * A card component for grouping related content, with an optional description and an optional title whose heading level (h2 or h3) the caller chooses.
 */
export function Card({ className = '', title, tag = 'h2', description, children }: CardProps) {
  const Tag = tag;
  return (
    <div className={`bg-surface border-line rounded-lg border p-4 ${className}`}>
      {title && <Tag className="text-lg font-semibold">{title}</Tag>}
      {description && <p className="text-muted">{description}</p>}
      {children}
    </div>
  );
}
