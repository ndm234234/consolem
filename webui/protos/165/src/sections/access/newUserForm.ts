/** Поля нового пользователя. */
export const NEW_USER = {
  login: "",
  name: "",
  email: "",
  enabled: true,
  expires: "",
  web: "0",
  mobile: "0",
  password: "",
};
export type NewUserForm = typeof NEW_USER;
