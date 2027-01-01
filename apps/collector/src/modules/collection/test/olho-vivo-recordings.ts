import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const RECORDINGS = join(process.cwd(), '..', '..', 'fixtures', 'olho-vivo');

/**
 * Names the recording that answers an Olho Vivo query, or returns null for an endpoint that is not recorded.
 */
function recordingName(path: string, query: URLSearchParams): string | null {
  switch (path) {
    case '/Posicao':
      return 'posicao.json';
    case '/Posicao/Linha':
      return `posicao-linha-${query.get('codigoLinha')}.json`;
    case '/Linha/Buscar':
      return `linha-buscar-${query.get('termosBusca')}.json`;
    default:
      return null;
  }
}

/**
 * Reads the recorded answer to an Olho Vivo query from a folder, or returns null when there is none.
 */
export async function readRecording(
  directory: string,
  path: string,
  query: URLSearchParams,
): Promise<string | null> {
  const name = recordingName(path, query);
  if (name === null) {
    return null;
  }
  try {
    return await readFile(join(directory, name), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}
