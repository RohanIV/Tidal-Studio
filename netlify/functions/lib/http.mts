export function json(data: unknown, status = 200) {
  return Response.json(data, { status })
}

export function error(message: string, status = 400) {
  return json({ error: message }, status)
}

export function methodNotAllowed(allowed: string[]) {
  return new Response('Method not allowed', {
    status: 405,
    headers: { Allow: allowed.join(', ') },
  })
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  return (await req.json()) as T
}
