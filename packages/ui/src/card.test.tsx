import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Card } from './card.js';

describe('Card', () => {
  it('renders the title, description, and children', () => {
    render(
      <Card title="Card Title" description="Card Description">
        <p>Card Content</p>
      </Card>,
    );

    expect(screen.getByRole('heading', { name: 'Card Title' })).toBeInTheDocument();
    expect(screen.getByText('Card Description')).toBeInTheDocument();
    expect(screen.getByText('Card Content')).toBeInTheDocument();
  });

  it('renders the title with the specified heading level', () => {
    render(
      <Card title="Card Title" tag="h3">
        <p>Card Content</p>
      </Card>,
    );

    expect(screen.getByRole('heading', { name: 'Card Title', level: 3 })).toBeInTheDocument();
  });

  it('renders without a title and description', () => {
    render(
      <Card>
        <p>Card Content</p>
      </Card>,
    );

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.queryByText('Card Description')).not.toBeInTheDocument();
    expect(screen.getByText('Card Content')).toBeInTheDocument();
  });

  it('keeps extra classes', () => {
    render(<Card className="mt-6">Card Content</Card>);

    expect(screen.getByText('Card Content')).toHaveClass('bg-surface', 'mt-6');
  });
});
