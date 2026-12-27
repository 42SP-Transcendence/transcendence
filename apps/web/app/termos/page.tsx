import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Termos de Uso · Observatório' };

/**
 * Terms of Service page at /termos.
 * ATENÇÃO: EDU AINDA VAI AJUSTAR O TEXTO"
 */
export default function Termspage() {
  return (
    <div className="px-gutter py-section mx-auto flex w-full max-w-2xl flex-col gap-10">
      <h1 className="font-display text-4xl font-extrabold">Termos de Uso · Observatório</h1>

      <section>
        <h2 className="font-display text-2xl font-extrabold">O que é o observatório cidadão</h2>
        <p>Este observatório serve para acessar dados dos ônibus da cidade de São Paulo</p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-extrabold">O que você pode e não pode fazer</h2>
        <p>Relatos reais/relatos falsos</p>
      </section>

      <section>
        <h2 className="font-display text-2xl font-extrabold">Os dados vem da SP trans</h2>
        <p>São dados públicos e podem ter lacunas</p>
      </section>

      <section>
        <h2 className="font-display mb-3 text-2xl font-extrabold">Denúncia facilitada</h2>
        <h3 className="font-display text-xl font-extrabold">
          Como fazer sua denúncia facilitada para o portal 156 de um ônibus que não passou ou de uma
          linha que sempre atrasa
        </h3>
        <p>pesquise os dados e clique em denúncia facilitada...</p>
        <h3 className="font-display text-xl font-extrabold">Por que fazer a denúncia facilitada</h3>
        <p>
          ajuda a reclamação e melhora do transporte em potencial mas nao podemos garantir a
          resposta/melhoria, isso depende da sp Trans
        </p>
      </section>

      <section>
        <h3 className="font-display text-xl font-extrabold">última atualização</h3>
        <p>27 dezembro 2026. 16:51</p>
      </section>
    </div>
  );
}
