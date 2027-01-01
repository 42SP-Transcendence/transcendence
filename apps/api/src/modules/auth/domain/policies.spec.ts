import { type Action, can, type Role } from './policies';

const ALLOWED: Record<Action, Record<Role, boolean>> = {
  'admin.ping': { user: false, moderator: false, admin: true },
  'users.list': { user: false, moderator: true, admin: true },
  'users.suspend': { user: false, moderator: true, admin: true },
  'users.update': { user: false, moderator: false, admin: true },
  'users.setRole': { user: false, moderator: false, admin: true },
  'users.delete': { user: false, moderator: false, admin: true },
};

const cases = Object.entries(ALLOWED).flatMap(([action, roles]) =>
  Object.entries(roles).map(([role, allowed]) => ({
    action: action as Action,
    role: role as Role,
    allowed,
  })),
);

describe('can', () => {
  it.each(cases)('$role performing $action is $allowed', ({ action, role, allowed }) => {
    expect(can(role, action)).toBe(allowed);
  });
});
