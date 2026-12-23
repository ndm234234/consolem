import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { getExportGrant, retryExport } from "../../core/api/gen/contract";
import type { Export, ExportGrant, RetryExportBody } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { upsertExport } from "../../form/export/exports";
import { Labelled } from "../../form/export/fields";
import { hadPassword } from "../../form/export/order";
import { useErrorText } from "../../form/export/useErrorText";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";

const WHY = {
  required: "exp.retryPassword.required",
  yes: "exp.retryPassword.yes",
  unknown: "exp.retryPassword.unknown",
} as const;
interface Needs {
  /** Почему спрашиваем пароль; null — не спрашиваем */
  password: keyof typeof WHY | null;
  supervisor: boolean;
}

/** Повторить неудачные части. Пароль и супервизора сервер не хранит, поэтому их спрашивают снова. */
export function RetryButton({ job }: { job: Export }) {
  const t = useT();
  const { can, feature } = useSystem();
  const client = useQueryClient();
  const go = useNav((s) => s.go);
  const problemText = useProblemText();
  const errorText = useErrorText();
  const [ask, setAsk] = useState<Needs | null>(null);
  const [password, setPassword] = useState("");
  const [supervisor, setSupervisor] = useState({ login: "", password: "" });
  const first = useRef<HTMLInputElement>(null);
  const whyPassword = (grant: ExportGrant | null): Needs["password"] => {
    // Маски, которая обязательна, система не делает: пароль повтору не поможет
    if (grant?.privacyForced && grant.refusal !== undefined) return null;
    if (grant ? grant.passwordRequired : job.enforced?.password) return "required";
    const had = hadPassword(job, feature);
    return had === "no" ? null : had;
  };
  const retry = useMutation({
    mutationFn: async (body: RetryExportBody | null) => {
      if (!body) {
        const ids = job.parts.filter((p) => p.state === "fail" || p.state === "cancel").map((p) => p.uid);
        const grant = can("getExportGrant") ? await getExportGrant({ ids: [...new Set(ids)].join(",") }) : null;
        const needs: Needs = {
          password: whyPassword(grant),
          supervisor: grant?.supervisorRequired === true || job.supervisedBy !== undefined,
        };
        if (needs.password !== null || needs.supervisor) {
          setAsk(needs);
          return null;
        }
      }
      return retryExport(job.id, body ?? {});
    },
    onSuccess: (next) => {
      if (!next) return;
      upsertExport(client, next);
      go({ app: "exp", job: next.id });
    },
    onError: (e) => {
      const problem = e instanceof ApiError ? e.problem : null;
      toast(problem ? errorText(problem) : problemText(e));
      const field = problem?.field;
      if (field === "/supervisor" || field === "/password")
        setAsk((was) => ({
          password: field === "/password" ? "required" : (was?.password ?? null),
          supervisor: field === "/supervisor" || !!was?.supervisor,
        }));
    },
  });
  return (
    <>
      <Button
        small
        busy={retry.isPending}
        onClick={() => {
          retry.mutate(null);
        }}
      >
        {t("exp.retry")}
      </Button>
      {ask && (
        <Confirm
          title={t("exp.retry")}
          action={t("common.retry")}
          focus={first}
          onConfirm={() => {
            const { login, password: secret } = supervisor;
            retry.mutate({ ...(password && { password }), ...(login && secret && { supervisor }) });
          }}
          onClose={() => {
            setAsk(null);
          }}
        >
          {ask.password && <p>{t(WHY[ask.password])}</p>}
          {ask.password && (
            <Labelled label={t("exp.password")}>
              {(id) => (
                <input
                  ref={first}
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                  }}
                />
              )}
            </Labelled>
          )}
          {ask.supervisor &&
            (["login", "password"] as const).map((field) => (
              <Labelled key={field} label={t(field === "login" ? "exp.supervisorLogin" : "exp.supervisorPassword")}>
                {(id) => (
                  <input
                    ref={field === "login" && !ask.password ? first : undefined}
                    id={id}
                    type={field === "login" ? "text" : "password"}
                    autoComplete="off"
                    value={supervisor[field]}
                    onChange={(e) => {
                      setSupervisor({ ...supervisor, [field]: e.target.value });
                    }}
                  />
                )}
              </Labelled>
            ))}
        </Confirm>
      )}
    </>
  );
}
