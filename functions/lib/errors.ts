import type { ApiErrorPayload } from '../../shared/types.ts';

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function appError(status: number, code: string, message: string, details?: unknown): AppError {
  return new AppError(status, code, message, details);
}

export function jsonResponse(data: unknown, status = 200, headers?: Headers): Response {
  const out = headers ?? new Headers();
  out.set('Content-Type', 'application/json; charset=utf-8');
  out.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: out });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    const body: ApiErrorPayload = {
      error: { code: err.code, message: err.message, ...(err.details === undefined ? {} : { details: err.details }) },
    };
    return jsonResponse(body, err.status);
  }
  console.error('unhandled api error', err instanceof Error ? err.message : err);
  const body: ApiErrorPayload = {
    error: { code: 'INTERNAL', message: 'Terjadi kendala di server. Coba lagi.' },
  };
  return jsonResponse(body, 500);
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('Content-Type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw appError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Kirim body JSON.');
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw appError(400, 'INVALID_JSON', 'Body JSON tidak valid.');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw appError(400, 'INVALID_BODY', 'Body harus berupa objek JSON.');
  }
  return body as Record<string, unknown>;
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('Origin');
  if (!origin) return;
  const expected = new URL(request.url).origin;
  if (origin !== expected) {
    throw appError(403, 'CROSS_ORIGIN', 'Permintaan lintas origin ditolak.');
  }
}
