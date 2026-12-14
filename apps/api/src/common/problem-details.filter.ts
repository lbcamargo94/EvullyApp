import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ProblemDetails } from '@evully/contracts';
import { ConflictError, DomainError, NotFoundError } from '@evully/domain';
import type { FastifyReply } from 'fastify';

function domainStatus(error: DomainError): number {
  if (error instanceof NotFoundError) return HttpStatus.NOT_FOUND;
  if (error instanceof ConflictError) return HttpStatus.CONFLICT;
  return HttpStatus.UNPROCESSABLE_ENTITY;
}

function problemOf(error: unknown): ProblemDetails {
  if (error instanceof DomainError) {
    const status = domainStatus(error);
    return { type: 'about:blank', title: error.message, status, code: error.code };
  }
  if (error instanceof HttpException) {
    const status = error.getStatus();
    return { type: 'about:blank', title: error.message, status, code: `http.${status}` };
  }
  return {
    type: 'about:blank',
    title: 'Internal Server Error',
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'internal',
  };
}

/**
 * Every error leaves as ProblemDetails (RFC 9457) with a stable `code` (BACKEND.md §5).
 * Unexpected errors are logged by name only: messages may carry personal data.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(error: unknown, host: ArgumentsHost): void {
    const problem = problemOf(error);
    if (problem.code === 'internal') {
      this.logger.error(`Unhandled ${error instanceof Error ? error.name : typeof error}`);
    }
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    void reply.status(problem.status).type('application/problem+json').send(problem);
  }
}
