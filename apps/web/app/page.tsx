import { Card, LineCode } from '@transcendence/ui';

/**
 * Home page placeholder until the first screens are designed.
 */
export default function HomePage() {
  return (
    <div className="px-gutter py-section mx-auto w-full max-w-2xl">
      <LineCode code="4710-10" />
      <h1 className="font-display text-4xl font-extrabold">Observatório</h1>
      <Card className="mt-6" title="TESTE Card Title" description="TESTE Card Description">
        <p>Card Content</p>
      </Card>
    </div>
  );
}
