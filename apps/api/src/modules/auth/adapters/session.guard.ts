import {
  createParamDecorator,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '../../../common/actor';
import { AUTH, type Auth } from './better-auth';
import { headersOf } from './request-headers';

type RequestWithActor = FastifyRequest & { actor?: Actor };

/** Lets a request through only with a valid session, and resolves its actor. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithActor>();
    const session = await this.auth.api.getSession({ headers: headersOf(request) });
    if (!session) throw new UnauthorizedException();
    const { id, name, email, emailVerified, deletionDueAt, consentVersion } = session.user;
    request.actor = {
      id,
      name,
      email,
      emailVerified,
      deletionDueAt: deletionDueAt ? new Date(deletionDueAt).toISOString() : null,
      consentVersion: consentVersion ?? null,
    };
    return true;
  }
}

/** The actor resolved by `SessionGuard`. */
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const actor = context.switchToHttp().getRequest<RequestWithActor>().actor;
  if (!actor) throw new UnauthorizedException();
  return actor;
});
