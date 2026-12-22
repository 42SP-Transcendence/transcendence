import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Política de Privacidade · Observatório' };

/**
 * Sign-in page at /termos.
 */
export default function Privacypage() {
  return (
    <div className="px-gutter py-section mx-auto flex w-full max-w-2xl flex-col gap-10">
      <p className="font-led text-led-text text-xl">4710-10</p>
      <h1 className="font-display text-4xl font-extrabold">
        Política de Privacidade · Observatório
      </h1>

      <section>
        <h2 className="font-display text-2xl font-extrabold">Dados da sua conta</h2>
        <p>
          Quando você cria uma conta, guardamos seu e-mail, seu nome de exibição, seu idioma
          preferido e a data de criação da conta. Sua senha nunca é guardada como texto: guardamos
          só um código irreversível dela (hash, com argon2id).
        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-extrabold">Sessão e cookies</h2>
        <p>
          Usamos um cookie chamado session para manter você logado. Ele é HttpOnly, ou seja, o
          código da página não consegue lê-lo. Usamos esse cookie só para isso. O registro da sessão
          fica guardado no nosso banco de dados.
        </p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-extrabold">O que fica ligado à sua conta</h2>
        <p>
          Seus relatos de espera, dossiês, linhas seguidas e pedidos de monitoramento ficam
          associados à sua conta.
        </p>
      </section>

      <section>
        <h2 className="font-display mb-3 text-2xl font-extrabold">Posições dos ônibus</h2>
        <p>
          As posições dos ônibus vêm da API pública da SPTrans. Elas são apagadas depois de 30 dias.
        </p>
      </section>

      <section>
        <h2 className="font-display mb-3 text-2xl font-extrabold">Seus direitos (LGPD)</h2>
        <p>
          Pela Lei Geral de Proteção de Dados, você pode acessar, corrigir e apagar os seus dados.
          Para fazer um pedido,{' '}
          <mark className="bg-yellow-200 text-red-600">??????????????????</mark>.
        </p>
      </section>

      <section>
        <h3 className="font-display text-xl font-extrabold">última atualização</h3>
        <p>20 dezembro 2027. 12:46</p>
      </section>
    </div>
  );
}
