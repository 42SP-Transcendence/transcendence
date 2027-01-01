import type { Metadata } from 'next';

import { AuthCard } from '../../components/auth-card';
import { FortyTwoSignIn } from './fortytwo-sign-in';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Entrar · Observatório' };

interface SignInPageProps {
  searchParams: Promise<{ erro?: string | string[] }>;
}

/**
 * Sign-in page at /entrar; the API sends the person back here with ?erro= when the login with the 42 fails.
 */
export default async function SignInPage({ searchParams }: SignInPageProps) {
  const { erro } = await searchParams;
  return (
    <AuthCard
      title="Entrar"
      description="Acesse sua conta do Observatório."
      footerText="Ainda não tem conta?"
      footerLinkLabel="Criar conta"
      footerHref="/cadastro"
    >
      <SignInForm />
      <FortyTwoSignIn error={typeof erro === 'string' ? erro : undefined} />
    </AuthCard>
  );
}
