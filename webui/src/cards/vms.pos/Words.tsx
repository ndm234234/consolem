import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Grow } from "../../ui/Grow";
import { Icon } from "../../ui/Icon";
import { fullColor, type Word } from "./receiptText";
import type { Pos } from "./usePos";

export const NEW_WORD = { color: "#ff4444", bg: "#000000" };

/** «Подсветка слов» в титрах. */
export function Words({ pos: { words, set, open } }: { pos: Pos }) {
  const t = useT();
  const change = (index: number, patch: Partial<Word>) =>
    set(
      "words",
      words.map((w, i) => (i === index ? { ...w, ...patch } : w)),
    );
  return (
    <Card title={t("pos.words")}>
      <Grow>
        <div data-field="words">
          <fieldset disabled={!open("words")} style={{ display: "contents" }}>
            <table className="ca-tbl pos-wtbl">
              <colgroup>
                <col />
                <col style={{ width: 46 }} />
                <col style={{ width: 74 }} />
                <col style={{ width: 38 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t("pos.word")}</th>
                  <th>{t("pos.color")}</th>
                  <th>{t("pos.bg")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {words.map((w, i) => (
                  <tr key={i} data-field={`words.${i}`}>
                    <td>
                      <input
                        type="text"
                        value={w.msg}
                        aria-label={t("pos.word")}
                        onChange={(e) => change(i, { msg: e.target.value })}
                      />
                      <div className="pos-wopt">
                        {(["caseSensitive", "wholeLine"] as const).map((flag) => (
                          <label
                            key={flag}
                            className="chk"
                            data-field={`words.${i}.${flag}`}
                            title={t(`pos.word.${flag}Hint`)}
                          >
                            <input
                              type="checkbox"
                              checked={w[flag] === true}
                              onChange={(e) => change(i, { [flag]: e.target.checked })}
                            />{" "}
                            {t(`pos.word.${flag}`)}
                          </label>
                        ))}
                      </div>
                    </td>
                    <td>
                      <input
                        type="color"
                        data-field={`words.${i}.color`}
                        className="pos-sw"
                        value={fullColor(w.color)}
                        aria-label={t("pos.f.overlayColor")}
                        onChange={(e) => change(i, { color: e.target.value })}
                      />
                    </td>
                    <td>
                      <div className="pos-bgw">
                        <input
                          type="checkbox"
                          data-field={`words.${i}.bgEnabled`}
                          checked={w.bgEnabled !== false}
                          aria-label={t("pos.word.bgEnabled")}
                          title={t("pos.word.bgEnabled")}
                          onChange={(e) => change(i, { bgEnabled: e.target.checked })}
                        />
                        <input
                          type="color"
                          data-field={`words.${i}.bg`}
                          className="pos-sw"
                          value={fullColor(w.bg)}
                          disabled={w.bgEnabled === false}
                          aria-label={t("pos.f.overlayBg")}
                          onChange={(e) => change(i, { bg: e.target.value })}
                        />
                      </div>
                    </td>
                    <td className="ca-x">
                      <Button
                        small
                        className="pos-x"
                        aria-label={t("pos.dropWord", { word: w.msg })}
                        onClick={() =>
                          set(
                            "words",
                            words.filter((x) => x !== w),
                          )
                        }
                      >
                        ×
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ca-foot">
              <Button
                small
                onClick={() =>
                  set("words", [...words, { msg: t("pos.newWord", { n: words.length + 1 }), ...NEW_WORD }])
                }
              >
                <Icon name="plus" />
                {t("pos.word")}
              </Button>
            </div>
          </fieldset>
        </div>
      </Grow>
      <p className="sub">
        {t("pos.words.about")}
        <br />
        {t("pos.words.case")}
        <br />
        {t("pos.words.line")}
      </p>
    </Card>
  );
}
