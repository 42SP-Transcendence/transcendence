import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';

const badge = cva(
  'inline-flex items-center rounded-sm px-2 py-0.5 text-sm font-medium leading-tight',
  {
    variants: {
      variant: {
        neutral: 'bg-surface-2 text-muted',
        ok: 'bg-ok-soft text-ok',
        warn: 'bg-warn-soft text-warn',
        alert: 'bg-alert-soft text-alert',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'>, VariantProps<typeof badge> {
  children: string;
}

/**
 * A badge component for displaying small pieces of information.
 */
export function Badge({ children, variant, className, ...props }: BadgeProps) {
  return (
    <span className={badge({ variant, className })} {...props}>
      {children}
    </span>
  );
}
