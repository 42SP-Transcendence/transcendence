import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { type Action, can } from '../domain/policies';
import { ACTION_KEY } from './can.decorator';
import { currentUserFrom } from './current-user.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  /**
   * Receives the reflector that reads the action marked by @Can.
   */
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  /**
   * Lets the request through when the route has no @Can or the user's role may perform its action; otherwise answers 401 unauthenticated without a user or 403 forbidden.
   */
  canActivate(context: ExecutionContext): boolean {
    const action = this.reflector.getAllAndOverride<Action | undefined>(ACTION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!action) {
      return true;
    }
    const user = currentUserFrom(context);
    if (!user) {
      throw new UnauthorizedException({ message: 'unauthenticated' });
    }
    if (!can(user.role, action)) {
      throw new ForbiddenException({ message: 'forbidden' });
    }
    return true;
  }
}
