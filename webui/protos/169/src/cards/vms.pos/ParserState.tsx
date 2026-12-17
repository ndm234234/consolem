import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useProblemText } from "../../core/i18n/useProblemText";
import type { Pos } from "./usePos";
import { movedServer, usePosParse } from "./usePosParse";

const REASONS: Readonly<Record<string, MessageKey>> = {
  notFound: "pos.parser.no.notFound",
  noServer: "pos.parser.no.noServer",
  denied: "pos.parser.no.denied",
  format: "pos.parser.no.format",
  driver: "pos.parser.no.driver",
  terminalType: "pos.parser.no.terminalType",
  encoding: "pos.parser.no.encoding",
  badFormat: "pos.parser.no.badFormat",
  noEpilog: "pos.parser.no.noEpilog",
};

/** Под «Файлом парсера»: прочитал ли его сервер источника. Сохранить путь можно и с ошибкой. */
export function ParserState({ pos }: { pos: Pos }) {
  const t = useT();
  const problemText = useProblemText();
  const file = pos.value("parserFile");
  const moved = movedServer(pos);
  const parse = usePosParse(pos, { wanted: typeof file === "string" && file !== "" && !moved });
  const bad = (text: string) => (
    <div className="bk-hint bk-bad" role="status">
      {text}
    </div>
  );
  const note = (text: string) => (
    <div className="bk-hint" role="status">
      {text}
    </div>
  );
  if (typeof file !== "string" || !file) return null;
  if (parse.badPath) return bad(t("pos.parser.no.extension"));
  if (!parse.able) return null;
  if (moved) return note(t("pos.parser.otherServer"));
  if (parse.busy) return note(t("pos.parser.reading"));
  if (parse.error) return bad(t("pos.parser.failed", { reason: problemText(parse.error) }));
  if (!parse.data) return null;
  const { parser, problem } = parse.data;
  if (problem) {
    const key = REASONS[problem.reason];
    const text = key ? t(key) : t("pos.parser.no.other");
    return bad(problem.line === undefined ? text : `${text} ${t("pos.parser.line", { n: problem.line })}`);
  }
  if (parser?.format !== "xml") return note(t("pos.parser.ok.pos"));
  return note(
    t("pos.parser.ok.xml", {
      n: parser.functions ?? 0,
      start: parser.start?.join(", ") || "—",
      end: parser.end?.join(", ") || "—",
    }),
  );
}
