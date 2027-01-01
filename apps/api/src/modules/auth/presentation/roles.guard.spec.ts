import { type ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser } from '@transcendence/schemas';

import type { Role } from '../domain/policies';
import { Can } from './can.decorator';
import { RolesGuard } from './roles.guard';
import type { AuthenticatedRequest } from './session.guard';

class Routes {
  /**
   * A route only admins may use.
   */
  @Can('users.delete')
  deleteUser(): void {}

  /**
   * A route admins and moderators may use.
   */
  @Can('users.suspend')
  suspendUser(): void {}

  /**
   * A route without @Can.
   */
  open(): void {}
}

/**
 * Wraps a request and the route it reaches in the minimal ExecutionContext the guard reads.
 */
function contextFor(request: AuthenticatedRequest, handler: () => void): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => Routes,
  } as unknown as ExecutionContext;
}

/**
 * Builds a request with a logged-in user of that role, like SessionGuard leaves it.
 */
function requestAs(role: Role): AuthenticatedRequest {
  const authUser: AuthUser = {
    id: '00000000-0000-7000-8000-000000000001',
    email: 'ana@exemplo.com',
    displayName: 'Ana',
    role,
    locale: 'pt_BR',
  };
  return { headers: {}, authUser };
}

/**
 * Runs the guard and returns the thrown error, or undefined when it let the request through.
 */
function rejection(request: AuthenticatedRequest, handler: () => void): unknown {
  try {
    new RolesGuard(new Reflector()).canActivate(contextFor(request, handler));
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('RolesGuard', () => {
  const routes = new Routes();

  it.each<Role>(['user', 'moderator', 'admin'])('lets %s through a route without @Can', (role) => {
    expect(rejection(requestAs(role), routes.open)).toBeUndefined();
  });

  it('lets admin through an admin-only action', () => {
    expect(rejection(requestAs('admin'), routes.deleteUser)).toBeUndefined();
  });

  it.each<Role>(['user', 'moderator'])(
    'answers 403 forbidden to %s on an admin-only action',
    (role) => {
      const error = rejection(requestAs(role), routes.deleteUser);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toEqual({ message: 'forbidden' });
    },
  );

  it.each<Role>(['admin', 'moderator'])('lets %s through a moderation action', (role) => {
    expect(rejection(requestAs(role), routes.suspendUser)).toBeUndefined();
  });

  it('answers 403 forbidden to user on a moderation action', () => {
    expect(rejection(requestAs('user'), routes.suspendUser)).toBeInstanceOf(ForbiddenException);
  });

  it('answers 401 unauthenticated when no user reached a route with @Can', () => {
    const error = rejection({ headers: {} }, routes.deleteUser);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual({ message: 'unauthenticated' });
  });
});
