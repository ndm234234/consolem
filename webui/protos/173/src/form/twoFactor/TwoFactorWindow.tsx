import { DisableWindow } from "./DisableWindow";
import { EnableWindow, type Target } from "./EnableWindow";

interface Props {
  what: "on" | "off";
  user: Target;
  inShell?: boolean;
  onClose: () => void;
}
/** Окно одного пользователя: включить или выключить 2FA. */
export function TwoFactorWindow({ what, inShell = false, ...rest }: Props) {
  return what === "on" ? <EnableWindow {...rest} inShell={inShell} /> : <DisableWindow {...rest} />;
}
