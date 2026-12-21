import { FakeLineRepository, LINE_8000_10 } from '../test/fake-line.repository';
import { SearchLines } from './search-lines.use-case';

describe('SearchLines', () => {
  it('groups the directions of each line under it, named by their headsign', async () => {
    await expect(new SearchLines(new FakeLineRepository()).execute('8000')).resolves.toEqual([
      {
        routeId: '8000-10',
        longName: 'Term. Lapa - Pça. Ramos De Azevedo',
        variants: [
          { id: LINE_8000_10[0]?.id, directionId: 0, headsign: 'Pça. Ramos De Azevedo' },
          { id: LINE_8000_10[1]?.id, directionId: 1, headsign: 'Term. Lapa' },
        ],
      },
    ]);
  });

  it('keeps each line apart and asks for at most 40 directions', async () => {
    const repository = new FakeLineRepository([
      { id: 'a', routeId: '8000-1', directionId: 0, longName: null, headsign: null },
      { id: 'b', routeId: '8000-10', directionId: 1, longName: null, headsign: null },
    ]);

    const lines = await new SearchLines(repository).execute('8000');

    expect(lines.map((line) => [line.routeId, line.variants.length])).toEqual([
      ['8000-1', 1],
      ['8000-10', 1],
    ]);
    expect(repository.searches).toEqual([{ query: '8000', limit: 40 }]);
  });

  it('answers an empty list when nothing matches', async () => {
    await expect(new SearchLines(new FakeLineRepository()).execute('9999')).resolves.toEqual([]);
  });
});
