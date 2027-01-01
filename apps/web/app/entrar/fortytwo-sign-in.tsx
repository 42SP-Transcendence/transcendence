import { FormAlert } from '../../components/form-alert';
import { errorMessage } from '../../lib/auth-messages';

interface FortyTwoSignInProps {
  error?: string;
}

/**
 * Link that starts the login with the 42 in the API, with the error the API sent back when it failed.
 */
export function FortyTwoSignIn({ error }: FortyTwoSignInProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted flex items-center gap-3 before:h-px before:flex-1 before:bg-current after:h-px after:flex-1 after:bg-current">
        ou
      </p>
      <FormAlert message={errorMessage(error)} />
      <a
        href="/api/auth/42"
        className="border-line text-ink hover:bg-bg focus-visible:outline-focus w-full rounded-sm border-2 px-4 py-3 text-center font-bold focus-visible:outline-3 focus-visible:outline-offset-2"
      >
        Entrar com a 42
      </a>
    </div>
  );
}
