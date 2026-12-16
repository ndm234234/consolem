import { useMutation } from "@tanstack/react-query";
import { runUnitAction } from "../../core/api/gen/contract";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Help } from "../../form/detectors/rows";
import { Button } from "../../ui/Button";
import { uuid } from "../../core/uuid";

interface Props {
  server: string | null;
  serverName: string;
  /** Папка моделей */
  dir: string | undefined;
  file: string;
  locked: boolean;
  onChange: (path: string) => void;
}
/** Путь к файлу нейросети руками: сервер скажет, есть ли такой файл. */
export function NeuralPath({ server, serverName, dir, file, locked, onChange }: Props) {
  const t = useT();
  const { can } = useSystem();
  const problemText = useProblemText();
  const check = useMutation({
    mutationFn: (path: string) =>
      runUnitAction(server ?? "", "neural.checkModel", { idempotencyKey: uuid(), params: { path } }),
  });
  const now = check.variables === file;
  const why = (): string | null => {
    if (!now || check.isPending) return null;
    if (!file) return t("det.nn.path.empty");
    if (!file.toLowerCase().endsWith(".ann")) return t("det.nn.path.format");
    if (!check.error) return null;
    const reason = check.error instanceof ApiError ? check.error.problem?.params?.["reason"] : undefined;
    return reason === "notFound" ? t("det.nn.path.none", { name: serverName }) : problemText(check.error);
  };
  const bad = why();
  return (
    <>
      <div className="nn-path">
        <input
          type="text"
          className="dw-txt nn-path-in"
          spellCheck={false}
          aria-label={t("det.nn.path")}
          placeholder={dir ? `${dir}/model.ann` : "model.ann"}
          value={file}
          disabled={locked}
          onChange={(e) => onChange(e.target.value.trim())}
        />
        {can("runUnitAction") && server !== null && (
          <Button small busy={check.isPending} onClick={() => check.mutate(file)}>
            {t("det.nn.path.check")}
          </Button>
        )}
      </div>
      {bad ? (
        <div className="nt err nn-err" role="alert">
          {bad}
        </div>
      ) : (
        now &&
        check.isSuccess && (
          <div className="nt ok nn-err" role="status">
            {t("det.nn.path.ok")}
          </div>
        )
      )}
      <Help>
        {t("det.nn.path.help", { name: serverName })} {dir && t("det.nn.path.dir", { dir })}
      </Help>
    </>
  );
}
