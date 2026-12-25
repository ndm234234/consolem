import { useT } from "../../core/i18n/I18n";

interface Props {
  file: string;
  /** Процессоры, на которых файл работает: id и имя */
  works: readonly { id: string; name: string }[];
  /** Нет — процессор не меняют */
  onChoose: ((id: string) => void) | undefined;
}
/** Файл нейросети не работает на выбранном процессоре. */
export function NeuralProblem({ file, works, onChoose }: Props) {
  const t = useT();
  const first = works[0];
  return (
    <div className="nt err nn-err" role="alert">
      {t("det.nn.only", { file, list: works.map((w) => w.name).join(", ") })}{" "}
      {first && onChoose && (
        <button type="button" className="lk" onClick={() => onChoose(first.id)}>
          {t("det.nn.choose", { name: first.name })}
        </button>
      )}
    </div>
  );
}
