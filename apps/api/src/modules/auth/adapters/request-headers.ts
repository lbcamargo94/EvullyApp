import type { FastifyRequest } from 'fastify';
import { CLIENT_IP_HEADER } from './better-auth';

/** Fetch `Headers` of a Fastify request, with the client IP taken from the socket. */
export function headersOf(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  headers.set(CLIENT_IP_HEADER, request.ip);
  return headers;
}
