/** Error shape of the desktop IPC; the HTTP API carries the same `code` in ProblemDetails (contracts/api.ts). */
export interface ApiError {
  code: string;
  message: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };
