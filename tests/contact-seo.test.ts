import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/contacto/index.ts';
import { eventFeedbackPath } from '../src/lib/presentation/urls.ts';

async function serve(path: string, method = 'GET') {
  const asset = new Response(method === 'HEAD' ? null : '<html>Contacto</html>', {
    headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"ssg-contact"' },
  });
  const next = vi.fn(async () => asset);
  const response = await onRequest({
    request: new Request(`https://clasicamadrid.com${path}`, { method }), next,
  });
  expect(next).toHaveBeenCalledExactlyOnceWith();
  return { response, asset };
}

describe('noindex de las variantes de contacto en Pages', () => {
  it.each([
    '/contacto/',
    '/contacto/?utm_source=test&origin_url=example',
    '/?motivo=correccion',
    '/api/contacto?event_id=evt_test',
  ])('deja intacta la respuesta de %s', async (path) => {
    const { response, asset } = await serve(path);
    expect(response).toBe(asset);
    expect(response.headers.has('X-Robots-Tag')).toBe(false);
  });

  it.each([
    eventFeedbackPath('evt_test', 'concierto'),
    '/contacto/?motivo=error-ficha',
    '/contacto/?utm_source=test&event_id=evt_test',
    '/contacto/?event_slug=concierto',
    '/contacto/?origin',
  ])('añade la directiva sin alterar el recurso de %s', async (path) => {
    const { response, asset } = await serve(path);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('ETag')).toBe('"ssg-contact"');
    expect(await response.text()).toBe('<html>Contacto</html>');
    expect(asset.headers.has('X-Robots-Tag')).toBe(false);
  });

  it('aplica la misma directiva a HEAD sin añadir un cuerpo', async () => {
    const { response } = await serve('/contacto/?motivo=correccion', 'HEAD');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    expect(await response.text()).toBe('');
  });
});
