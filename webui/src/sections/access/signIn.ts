import { equal, roleOf, type AccessRole, type AccessState } from "./model";

const rulesFor = ({ loginSchedule, scheduleId, supervision: s }: AccessRole) => [
  loginSchedule,
  scheduleId,
  s.login && s.roleId,
];

/** Роли, у которых черновик меняет, когда и с чьим подтверждением по ним входят. Возможность входа это не отнимает. */
export const signInChanged = (from: AccessState, to: AccessState) =>
  to.roles.filter((r) => {
    const was = roleOf(from, r.id);
    return !!was && !equal(rulesFor(was), rulesFor(r));
  });
