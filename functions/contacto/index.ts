const CONTACT_QUERY_KEYS = ['motivo', 'event_id', 'event_slug', 'origin'] as const;

type PagesContext = {
  request: Request;
  next: () => Promise<Response>;
};

/** Contact variants share the static HTML and differ only in their robots header. */
export async function onRequest({ request, next }: PagesContext): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const response = await next();
  if (pathname !== '/contacto/' || !CONTACT_QUERY_KEYS.some((key) => searchParams.has(key))) {
    return response;
  }

  // Static asset headers can be immutable and shared across query variants.
  const variant = new Response(response.body, response);
  variant.headers.set('X-Robots-Tag', 'noindex, follow');
  return variant;
}
