export type Role = 'user' | 'moderator' | 'admin';

export type Action =
  'admin.ping' | 'users.list' | 'users.suspend' | 'users.update' | 'users.setRole' | 'users.delete';

/**
 * The roles allowed to perform each action; an action missing from the table does not compile.
 */
const POLICIES: Record<Action, readonly Role[]> = {
  'admin.ping': ['admin'],
  'users.list': ['admin', 'moderator'],
  'users.suspend': ['admin', 'moderator'],
  'users.update': ['admin'],
  'users.setRole': ['admin'],
  'users.delete': ['admin'],
};

/**
 * Tells whether a person with that role may perform the action.
 */
export function can(role: Role, action: Action): boolean {
  return POLICIES[action].includes(role);
}
