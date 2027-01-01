import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from './badge.js';

describe('Badge', () => {
  it('shows the status text', () => {
    render(<Badge>Coleta em andamento</Badge>);
    expect(screen.getByText('Coleta em andamento')).toBeInTheDocument();
  });

  it('uses the neutral variant by default', () => {
    render(<Badge>Sem dados</Badge>);
    expect(screen.getByText('Sem dados')).toHaveClass('bg-surface-2', 'text-muted');
  });

  it.each([
    ['ok', 'bg-ok-soft', 'text-ok'],
    ['warn', 'bg-warn-soft', 'text-warn'],
    ['alert', 'bg-alert-soft', 'text-alert'],
  ] as const)('applies the %s colors', (variant, background, text) => {
    render(<Badge variant={variant}>Estado</Badge>);
    expect(screen.getByText('Estado')).toHaveClass(background, text);
  });

  it('keeps extra classes', () => {
    render(<Badge className="mt-2">Dados atrasados</Badge>);
    expect(screen.getByText('Dados atrasados')).toHaveClass('mt-2');
  });
});
