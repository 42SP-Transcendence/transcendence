import { SetMetadata } from '@nestjs/common';

import type { Action } from '../domain/policies';

export const ACTION_KEY = 'action';

/**
 * Marks the action a route performs, for RolesGuard to check against the policies.
 */
export function Can(action: Action): MethodDecorator & ClassDecorator {
  return SetMetadata(ACTION_KEY, action);
}
