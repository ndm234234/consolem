/* eslint-disable no-restricted-syntax -- словарь прототипа: при переносе строки уходят в lang/ */
// Прототип 163: строки группы «Роль». При переносе уходят в lang/ru.json и lang/en.json
export const ROLE_RU = {
  "access.role.card": "Роль",
  "access.role.name.empty": "Введите имя роли",
  "access.role.name.new": "Роль {n}",
  "access.role.name.copy": "{name} (копия)",
  "access.role.name.copyN": "{name} (копия {n})",
  "access.role.undoHint": "Вернуть имя, комментарий и расписание входа",

  "access.role.schedule.hint": "Вне расписания роль не даёт войти",
  "access.role.schedule.reading": "Консоль читает расписания",
  "access.role.schedule.failed": "Консоль не прочитала расписания: {reason}",
  "access.role.schedule.named": "«{name}»",
  "access.role.schedule.unread": "расписание не прочитано",
  "access.role.schedule.gone": "расписание удалено",
  "access.role.supervision.both": "Если у пользователя есть и роль «{name}», подтверждение ему не нужно",

  "access.role.depth.unit": "Единица глубины архива",
  "access.role.depth.unitH": "ч",
  "access.role.depth.unitD": "дн.",
  "access.role.depth.h": "{n} ч",
  "access.role.depth.d": "{n} дн.",
  "access.role.depth.none": "Без ограничения: роль показывает весь архив",
  "access.role.depth.hint": "Если поле пустое или 0, ограничения нет",
  "access.role.depth.keep": "Сейчас {now}: это не целое число дней. Ввести число дней или выбрать часы",
  "access.role.depth.bad": "Ввести целое число: 0 или больше",

  "access.role.copy": "Создать копию…",
  "access.role.copy.hint":
    "Консоль скопирует все права роли, права на папки и исключения. Пользователей роли она не скопирует",
  "access.role.copy.users":
    "Консоль не копирует пользователей роли. Назначить роль тем же пользователям можно на шаге «Кому»",
  "access.role.copy.admin":
    "Новая роль получит наибольшие права и все функции. Статус администратора консоль не копирует",
  "access.role.copy.more":
    "{folders, plural, =0 {{objects, plural, one {Ещё # исключение} few {Ещё # исключения} other {Ещё # исключений}}} one {Ещё # папка{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}} few {Ещё # папки{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}} other {Ещё # папок{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}}} из роли «{name}»",
  "access.role.copy.moreOwn":
    "{folders, plural, =0 {{objects, plural, one {Ещё # исключение} few {Ещё # исключения} other {Ещё # исключений}}} one {Ещё # папка{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}} few {Ещё # папки{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}} other {Ещё # папок{objects, plural, =0 {} one { и # исключение} few { и # исключения} other { и # исключений}}}}",
  "access.role.copy.where": "Все права на папки и объекты показывает страница роли",
  "access.role.copy.depth": "глубина архива {depth}",
  "access.role.copy.limits": "Ограничения роли: {list}",

  "access.role.plan.card": "Роль «{name}»: {changes}",
  "access.role.plan.name": "имя: «{from}» → «{to}»",
  "access.role.plan.comment": "комментарий: {from} → {to}",
  "access.role.plan.noComment": "нет",
  "access.role.plan.schedule": "вход: {from} → {to}",
  "access.role.plan.supervision": "подтверждение: {from} → {to}",
  "access.role.plan.depth": "глубина архива: {from} → {to}",
  "access.role.plan.viaGroups": "Личные роли пользователя {login}: нет. Через группы у него остаётся: {list}",
  "access.role.plan.newLimits": "Ограничения роли «{name}»: {list}",

  "access.role.pick": "Выбрать роль «{name}»",
  "access.role.pickAll": "Выбрать все роли",
  "access.role.pickAllN": "Выбрать все роли ({n})",
  "access.role.deletePicked": "Удалить выбранные…",
  "access.role.delete.builtin": "Встроенную роль удалить нельзя",
  "access.role.delete.mine": "Вы состоите в этой роли",
  "access.role.delete.ask":
    "{n, plural, =1 {Удалить роль?} one {Удалить # роль?} few {Удалить # роли?} other {Удалить # ролей?}}",
  "access.role.delete.lose":
    "{users, plural, =0 {{roles, plural, =1 {Роль никому не назначена} other {Эти роли никому не назначены}}} one {{roles, plural, =1 {Роль назначена} other {Эти роли назначены}} # пользователю} other {{roles, plural, =1 {Роль назначена} other {Эти роли назначены}} # пользователям}}",
  "access.role.delete.ldap":
    "{n, plural, one {# из них — из каталога LDAP. Синхронизация может создать его снова} other {# из них — из каталога LDAP. Синхронизация может создать их снова}}",
  "access.role.delete.bare": "У {n} из них нет других ролей: {list}",
  "access.role.delete.what": "Что сделать с пользователями без других ролей",
  "access.role.delete.keep": "Оставить их без ролей — войти они не смогут",
  "access.role.delete.users": "Удалить этих пользователей тоже",
  "access.role.delete.boss":
    "{n, plural, =1 {Роль {list} больше не потребует подтверждения: его давала удаляемая роль} other {Роли {list} больше не потребуют подтверждения: его давала удаляемая роль}}",
  "access.role.delete.draft":
    "Консоль добавит изменение в черновик. На сервере всё останется, пока вы не примените его",
  "access.role.delete.count": "Чтобы подтвердить, ввести число удаляемых ролей",
  "access.role.delete.countUsers": "Чтобы подтвердить, ввести число удаляемых ролей и пользователей вместе",
  "access.role.delete.label":
    "{roles, plural, one {# роль} few {# роли} other {# ролей}}{users, plural, =0 {} one { и # пользователь} few { и # пользователя} other { и # пользователей}}",
  "access.role.delete.kept":
    "{n, plural, one {Консоль не удалила # пользователя: у него появилась другая роль} other {Консоль не удалила # пользователей: у них появились другие роли}}",
  "access.role.delete.skipped":
    "{n, plural, =1 {Консоль не удалила роль {list}: теперь вы состоите в ней} other {Консоль не удалила роли {list}: теперь вы состоите в них}}",

  "access.role.signInChanged":
    "{n, plural, =1 {У роли {list} меняются условия входа: расписание или подтверждение} other {У ролей {list} меняются условия входа: расписание или подтверждение}}",
  "rules.uses.role": "Роли — расписание входа",
  "rules.sch.use.role": "вход по роли «{name}»",
  "access.role.sch.usesHint":
    "Если удалить расписание, роли получат расписание «Никогда». Пользователи не смогут войти по этим ролям.",
  "access.role.sch.delete":
    "{n, plural, =1 {Роль {list} получит расписание «Никогда»: её пользователи не смогут войти по этой роли} other {Роли {list} получат расписание «Никогда»: их пользователи не смогут войти по этим ролям}}",
  "access.role.sch.held":
    "{n, plural, =1 {Расписание держит роль {list}. Сначала выбрать для неё другое расписание входа} other {Расписание держат роли {list}. Сначала выбрать для них другое расписание входа}}",
  "access.role.sch.checking": "Консоль проверяет, какие роли используют расписание",
  "access.role.sch.unread":
    "Консоль не прочитала роли. Если расписание стоит у роли, роль получит расписание «Никогда», и её пользователи не смогут войти по этой роли.",
};

export const ROLE_EN: Record<keyof typeof ROLE_RU, string> = {
  "access.role.card": "Role",
  "access.role.name.empty": "Enter a role name",
  "access.role.name.new": "Role {n}",
  "access.role.name.copy": "{name} (copy)",
  "access.role.name.copyN": "{name} (copy {n})",
  "access.role.undoHint": "Restore the name, the comment and the sign-in schedule",

  "access.role.schedule.hint": "The role does not let users sign in outside the schedule",
  "access.role.schedule.reading": "The console reads the schedules",
  "access.role.schedule.failed": "The console did not read the schedules: {reason}",
  "access.role.schedule.named": "“{name}”",
  "access.role.schedule.unread": "the schedule is not read",
  "access.role.schedule.gone": "the schedule is deleted",
  "access.role.supervision.both": "If a user also has the role “{name}”, the user does not need the confirmation",

  "access.role.depth.unit": "Unit of the archive depth",
  "access.role.depth.unitH": "h",
  "access.role.depth.unitD": "days",
  "access.role.depth.h": "{n} h",
  "access.role.depth.d": "{n, plural, one {# day} other {# days}}",
  "access.role.depth.none": "No limit: the role shows the full archive",
  "access.role.depth.hint": "If the field is empty or 0, there is no limit",
  "access.role.depth.keep":
    "The value is now {now}. This is not a whole number of days. Enter a number of days or select hours",
  "access.role.depth.bad": "Enter a whole number: 0 or more",

  "access.role.copy": "Create a copy…",
  "access.role.copy.hint":
    "The console copies all rights of the role, the folder rights and the exceptions. It does not copy the users of the role",
  "access.role.copy.users":
    "The console does not copy the users of the role. You can give the role to the same users in the “Who” step",
  "access.role.copy.admin":
    "The new role gets the highest rights and all functions. The console does not copy the administrator status",
  "access.role.copy.more":
    "{folders, plural, =0 {{objects, plural, one {# more exception} other {# more exceptions}}} one {# more folder{objects, plural, =0 {} one { and # exception} other { and # exceptions}}} other {# more folders{objects, plural, =0 {} one { and # exception} other { and # exceptions}}}} from the role “{name}”",
  "access.role.copy.moreOwn":
    "{folders, plural, =0 {{objects, plural, one {# more exception} other {# more exceptions}}} one {# more folder{objects, plural, =0 {} one { and # exception} other { and # exceptions}}} other {# more folders{objects, plural, =0 {} one { and # exception} other { and # exceptions}}}}",
  "access.role.copy.where": "The role page shows all rights to folders and objects",
  "access.role.copy.depth": "archive depth {depth}",
  "access.role.copy.limits": "Limits of the role: {list}",

  "access.role.plan.card": "Role “{name}”: {changes}",
  "access.role.plan.name": "name: “{from}” → “{to}”",
  "access.role.plan.comment": "comment: {from} → {to}",
  "access.role.plan.noComment": "none",
  "access.role.plan.schedule": "sign-in: {from} → {to}",
  "access.role.plan.supervision": "confirmation: {from} → {to}",
  "access.role.plan.depth": "archive depth: {from} → {to}",
  "access.role.plan.viaGroups": "Personal roles of the user {login}: none. Through groups the user keeps: {list}",
  "access.role.plan.newLimits": "Limits of the role “{name}”: {list}",

  "access.role.pick": "Select the role “{name}”",
  "access.role.pickAll": "Select all roles",
  "access.role.pickAllN": "Select all roles ({n})",
  "access.role.deletePicked": "Delete selected…",
  "access.role.delete.builtin": "You cannot delete the built-in role",
  "access.role.delete.mine": "You have this role",
  "access.role.delete.ask": "{n, plural, =1 {Delete the role?} one {Delete # role?} other {Delete # roles?}}",
  "access.role.delete.lose":
    "{users, plural, =0 {{roles, plural, =1 {No user has this role} other {No user has these roles}}} one {# user has {roles, plural, =1 {this role} other {these roles}}} other {# users have {roles, plural, =1 {this role} other {these roles}}}}",
  "access.role.delete.ldap":
    "{n, plural, one {# of them is from the LDAP catalog. The sync can create this user again} other {# of them are from the LDAP catalog. The sync can create these users again}}",
  "access.role.delete.bare": "{n} of them {n, plural, one {has} other {have}} no other roles: {list}",
  "access.role.delete.what": "What to do with the users who have no other roles",
  "access.role.delete.keep": "Keep them without roles — they will not be able to sign in",
  "access.role.delete.users": "Delete these users too",
  "access.role.delete.boss":
    "{n, plural, =1 {The role {list} will no longer need a confirmation: the deleted role gave it} other {The roles {list} will no longer need a confirmation: the deleted role gave it}}",
  "access.role.delete.draft":
    "The console adds the change to the draft. Nothing changes on the server until you apply the draft",
  "access.role.delete.count": "To confirm, enter the number of roles to delete",
  "access.role.delete.countUsers": "To confirm, enter the total number of roles and users to delete",
  "access.role.delete.label":
    "{roles, plural, one {# role} other {# roles}}{users, plural, =0 {} one { and # user} other { and # users}}",
  "access.role.delete.kept":
    "{n, plural, one {The console did not delete # user: the user now has a different role} other {The console did not delete # users: they now have different roles}}",
  "access.role.delete.skipped":
    "{n, plural, =1 {The console did not delete the role {list}: you now have this role} other {The console did not delete the roles {list}: you now have these roles}}",

  "access.role.signInChanged":
    "{n, plural, =1 {The sign-in conditions of the role {list} change: the schedule or the confirmation} other {The sign-in conditions of the roles {list} change: the schedule or the confirmation}}",
  "rules.uses.role": "Roles — sign-in schedule",
  "rules.sch.use.role": "sign-in with the role “{name}”",
  "access.role.sch.usesHint":
    "If you delete the schedule, the roles get the “Never” schedule. Users will not be able to sign in with these roles.",
  "access.role.sch.delete":
    "{n, plural, =1 {The role {list} gets the “Never” schedule: its users will not be able to sign in with this role} other {The roles {list} get the “Never” schedule: their users will not be able to sign in with these roles}}",
  "access.role.sch.held":
    "{n, plural, =1 {The role {list} uses the schedule. First select a different sign-in schedule for it} other {The roles {list} use the schedule. First select a different sign-in schedule for them}}",
  "access.role.sch.checking": "The console checks which roles use the schedule",
  "access.role.sch.unread":
    "The console did not read the roles. If a role uses the schedule, the role gets the “Never” schedule, and its users will not be able to sign in with this role.",
};
