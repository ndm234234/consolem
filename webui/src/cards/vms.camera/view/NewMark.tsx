import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createUnitBookmark } from "../../../core/api/gen/contract";
import { ApiError } from "../../../core/api/problem";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { CategoryPick } from "./CategoryPick";
import { useMarkOptions } from "./useMarkOptions";
import "./marks-form.css";

const UNITS = [1, 60, 3600] as const;
const HOUR = 3600;

/** Настройки домена сменили, пока закладка уходила: что не так — словами формы. null — общие слова. */
function refusalOf(
  error: unknown,
  sent: readonly { id: string; label: string }[],
  t: ReturnType<typeof useT>,
): string | null {
  const params = error instanceof ApiError ? error.problem?.params : undefined;
  const lost = params?.["reason"] === "unknownCategory" && sent.find((c) => c.id === params["id"]);
  if (lost) return t("marks.lost", { x: lost.label });
  const limit = params?.["reason"] === "tooLong" ? params["limitHours"] : undefined;
  return typeof limit === "number" ? t("marks.tooLong", { n: limit }) : null;
}

/** Новая закладка камеры: комментарий или категория, момент или отрезок. */
export function NewMark({ unit, player }: { unit: Unit; player: Player }) {
  const t = useT();
  const problemText = useProblemText();
  const client = useQueryClient();
  const { feature, allows } = useSystem();
  const { categories, maxHours } = useMarkOptions(unit);
  const [note, setNote] = useState("");
  const [type, setType] = useState<"moment" | "span">("moment");
  const [length, setLength] = useState("30");
  const [per, setPer] = useState<number>(UNITS[0]);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [secret, setSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** Человек поправил форму — прежний отказ больше не о ней. */
  const typed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setRefused(null);
      set(value);
    };
  // Категорию удалили, пока форма открыта, — её больше не шлём
  const picked = chosen.filter((id) => categories.some((c) => c.id === id));
  const seconds = Number(length) * per;
  const isSpan = type === "span";
  const problem =
    isSpan && !(seconds > 0)
      ? t("marks.badLength")
      : isSpan && maxHours !== undefined && seconds > maxHours * HOUR
        ? t("marks.tooLong", { n: maxHours })
        : null;
  const bad = problem ?? refused;
  const isEmpty = !note.trim() && !picked.length;
  const isReady = !problem && !isEmpty;
  const add = async () => {
    if (!isReady || busy) return;
    // В живом отрезок кончается сейчас, в записи — начинается с момента на экране
    const { head } = player.store.getState();
    const start = head ?? player.moment - seconds * 1000;
    const iso = (ms: number) => new Date(ms).toISOString();
    setBusy(true);
    setRefused(null);
    try {
      await createUnitBookmark(unit.uid, {
        ...(note.trim() && { note: note.trim() }),
        ...(isSpan
          ? { type, occurred: iso(start), to: iso(start + seconds * 1000) }
          : head !== null && { occurred: iso(head) }),
        ...(picked.length > 0 && { categories: picked }),
        ...(secret && { confidential: true }),
      });
      setNote("");
      setChosen([]);
      setSecret(false);
      void client.invalidateQueries({ queryKey: ["bookmarks", unit.uid] });
    } catch (e) {
      const why = refusalOf(e, categories, t);
      if (why) setRefused(why);
      else toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mk-new">
      <div className="live-row">
        <input
          autoFocus
          className="mk-note"
          maxLength={500}
          placeholder={t("view.mark.hint")}
          aria-label={t("marks.comment")}
          value={note}
          onChange={(e) => typed(setNote)(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add();
          }}
        />
        <select
          aria-label={t("view.mark.type")}
          value={type}
          onChange={(e) => typed(setType)(e.target.value === "span" ? "span" : "moment")}
        >
          <option value="moment">{t("view.mark.moment")}</option>
          <option value="span">{t("view.mark.span")}</option>
        </select>
        {isSpan && (
          <span className="mk-length">
            <input
              type="number"
              min={1}
              aria-label={t("marks.length")}
              aria-invalid={problem ? true : undefined}
              value={length}
              onChange={(e) => typed(setLength)(e.target.value)}
            />
            <select
              aria-label={t("marks.lengthUnit")}
              value={per}
              onChange={(e) => typed(setPer)(Number(e.target.value))}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`opt.unit.${u}`)}
                </option>
              ))}
            </select>
          </span>
        )}
        <Button
          small
          disabled={!isReady}
          busy={busy}
          title={!problem && isEmpty ? t("view.mark.needNote") : undefined}
          onClick={() => void add()}
        >
          {t("view.mark.add")}
        </Button>
      </div>
      {bad && (
        <p className="mk-bad" role="alert">
          {bad}
        </p>
      )}
      {categories.length > 0 && (
        <div className="mk-cats">
          <span className="sub">{t("marks.categories")}</span>
          <CategoryPick options={categories} value={picked} onChange={typed(setChosen)} />
        </div>
      )}
      {/* Право отозвали, а флажок стоит — оставить его: без него закладку увидели бы все */}
      {((feature("bookmarkConfidential") && allows("CONFIDENTIAL_BOOKMARKS")) || secret) && (
        <label className="mk-secret" title={t("marks.secret.help")}>
          <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
          {t("marks.secret")}
        </label>
      )}
    </div>
  );
}
