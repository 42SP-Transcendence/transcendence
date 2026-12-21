import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FortyTwoSignIn } from './fortytwo-sign-in';

describe('FortyTwoSignIn', () => {
  it('links to the login with the 42 in the API, without an error', () => {
    render(<FortyTwoSignIn />);

    expect(screen.getByRole('link', { name: 'Entrar com a 42' })).toHaveAttribute(
      'href',
      '/api/auth/42',
    );
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('announces the error the API sent back', () => {
    render(<FortyTwoSignIn error="fortytwo_login_failed" />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível entrar com a 42. Tente de novo.',
    );
  });

  it('explains when the login with the 42 is off', () => {
    render(<FortyTwoSignIn error="fortytwo_unavailable" />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'O login com a 42 não está disponível no momento. Entre com e-mail e senha.',
    );
  });
});
