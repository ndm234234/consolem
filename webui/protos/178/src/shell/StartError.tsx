import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, useEffect, type ReactNode } from "react";
import { ApiError } from "../core/api/problem";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { readKnown } from "./login/memory";
import { ENDED, loginUrl } from "./login/state";

/** Консоль не запустилась: причина и «Повторить». */
export function StartError({ children }: { children: ReactNode }) {
  const { reset } = useQueryErrorResetBoundary();
  return <Boundary onRetry={reset}>{children}</Boundary>;
}

interface Props {
  onRetry: () => void;
  children: ReactNode;
}
class Boundary extends Component<Props, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override render() {
    if (this.state.error === null) return this.props.children;
    if (this.state.error instanceof ApiError && this.state.error.status === 401) return <ToSignIn />;
    return (
      <Failure
        error={this.state.error}
        onRetry={() => {
          this.props.onRetry();
          this.setState({ error: null });
        }}
      />
    );
  }
}

/**
 * Прототип 177: сессии нет уже при запуске — окно входа консоли, а не «Сервер не ответил». Браузер помнит вход —
 * строка «Сессия закончилась». Система без путей входа: окно само уводит на страницу входа места (config.json).
 */
function ToSignIn() {
  useEffect(() => {
    location.replace(loginUrl(readKnown().some((k) => k.lastIn) ? ENDED : ""));
  }, []);
  return null;
}

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useT();
  const problem = useProblemText();
  return (
    <div className="nt bk-warn" role="alert" style={{ margin: 16 }}>
      {t("head.noAnswer", { reason: problem(error) })}{" "}
      <button type="button" className="btn s" onClick={onRetry}>
        {t("common.retry")}
      </button>
    </div>
  );
}
