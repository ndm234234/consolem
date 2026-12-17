import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { newDevice } from "./device";
import { FileTable, STATES, type Line, type State } from "./FileTable";
import { FindBox } from "./FindBox";
import { useAdd, useAddKept } from "./store";
import type { Facts } from "./useFacts";
import { useOutside } from "./useOutside";
import { usePush } from "./usePush";

const NONE: ReadonlySet<number> = new Set();
const ALL: readonly State[] = [];
const DOT = { ok: "ok", fix: "manual", bad: "bad" } as const;

/** Строки файла: поиск, отбор, «В план». */
export function FileLines({ lines, facts }: { lines: readonly Line[]; facts: Facts }) {
  const t = useT();
  const push = usePush();
  const server = useAdd((s) => s.server);
  const file = useAdd((s) => s.file?.n ?? 0);
  const [marked, setMarked] = useAddKept<ReadonlySet<number>>(`file${file}.marked`, NONE);
  const [query, setQuery] = useAddKept(`file${file}.q`, "");
  const [only, setOnly] = useAddKept(`file${file}.only`, false);
  const [hidden, setHidden] = useAddKept<readonly State[]>(`file${file}.hidden`, ALL);
  const { box, open, setOpen } = useOutside();
  const can = (l: Line) => l.state !== "bad" && !l.planned && !l.added;
  const picked = lines.filter((l) => can(l) && marked.has(l.n));
  const shown = lines.filter(
    ({ device: d, ...l }) =>
      !hidden.includes(l.state) &&
      (!only || !picked.length || marked.has(l.n)) &&
      matches(query, d.ip, d.vendor, d.model, d.name, d.identifier, d.short, d.rtsp),
  );
  const free = shown.filter(can);
  const on = free.filter((l) => marked.has(l.n)).length;
  const all = free.length > 0 && on === free.length;
  const mark = (list: readonly Line[], add: boolean) => {
    const ids = new Set(list.map((l) => l.n));
    setMarked(new Set([...[...marked].filter((n) => !ids.has(n)), ...(add ? ids : [])]));
  };
  const put = () => {
    push(
      picked.map((l) => {
        const device = newDevice(l.device);
        const serverId = facts.archiveServer(device.archive) || server || facts.firstServer;
        return { source: "file", device, serverId, domainId: facts.domainId };
      }),
    );
    setMarked(new Set());
    setOnly(false);
  };
  return (
    <>
      <div className="dev-search-head">
        <div className="dev-toolbar">
          <div className="dev-toolbar-row">
            <input
              type="checkbox"
              aria-label={t("add.markAll")}
              ref={(el) => {
                if (el) el.indeterminate = on > 0 && !all;
              }}
              checked={all}
              disabled={!free.length}
              onChange={() => mark(free, !all)}
            />
            <span className="dev-list-head-spacer" aria-hidden />
            <FindBox
              box={box}
              value={query}
              placeholder={t("add.file.find")}
              onChange={setQuery}
              marked={picked.length}
              only={only}
              onOnly={setOnly}
              all={t("add.file.showAll")}
              some={t("add.showMarked", { n: picked.length })}
              popup={
                open && (
                  <div className="dev-filt-pop open">
                    <div className="dev-statuses">
                      {STATES.map((s) => (
                        <label key={s}>
                          <input
                            type="checkbox"
                            checked={!hidden.includes(s)}
                            onChange={(e) =>
                              setHidden(e.target.checked ? hidden.filter((x) => x !== s) : [...hidden, s])
                            }
                          />
                          <span className={`dev-dot ${DOT[s]}`} />
                          {t(`add.file.state.${s}`)}
                        </label>
                      ))}
                    </div>
                  </div>
                )
              }
            >
              <button
                type="button"
                className={["sq-focus", open && "on", hidden.length && "hot"].filter(Boolean).join(" ")}
                title={t(hidden.length ? "add.filterOn" : "add.filter")}
                aria-label={t("add.filter")}
                aria-pressed={open}
                onClick={() => setOpen(!open)}
              >
                <Icon name="funnel" />
              </button>
            </FindBox>
            <div className="dev-toolbar-actions">
              <Button
                primary
                small
                disabled={!picked.length}
                title={picked.length ? undefined : t("add.file.markFirst")}
                onClick={put}
              >
                {t("add.toPlanN", { n: picked.length })}
              </Button>
            </div>
          </div>
        </div>
      </div>
      {shown.length ? (
        <FileTable lines={shown} can={can} marked={marked} onMark={(l, add) => mark([l], add)} />
      ) : (
        <div className="dev-empty">{t("combo.none")}</div>
      )}
    </>
  );
}
