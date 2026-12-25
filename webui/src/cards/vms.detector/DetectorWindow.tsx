import { useState, type CSSProperties } from "react";
import { useStore } from "zustand";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useDraftProblem } from "../../core/draft/problems";
import { useT } from "../../core/i18n/I18n";
import { useKept } from "../../core/kept";
import { endNewSubdetector, newSubdetector } from "../../core/nav/newSubdetector";
import type { MessageKey } from "../../core/i18n/languages";
import { canDraw, type Settings } from "../../form/detectors/family";
import { isWhole, sizeOf } from "../../form/detectors/size";
import { hasSize } from "../../form/detectors/sections";
import { canDrawSub, detectorShapes, subShapes, swapAreas } from "../../form/detectors/shapes";
import { useFrame, type Frame } from "../../form/detectors/useFrame";
import { useMarks } from "../../form/detectors/useMarks";
import { ZoneFrame } from "../../form/detectors/ZoneFrame";
import { zoneModeOf } from "../../form/detectors/zoneMode";
import type { FieldSchema } from "../../form/schema";
import { isLine } from "../../form/detectors/zones";
import { Button } from "../../ui/Button";
import { ColumnGrip } from "../../ui/ColumnGrip";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { CheckPanel } from "./check/CheckPanel";
import { CheckRow } from "./check/CheckRow";
import { useCheck } from "./check/useCheck";
import { usePending } from "./check/usePending";
import { Drawing, Focus, FreezeButton, PlayLine } from "./FrameHead";
import { Fires } from "./Fires";
import { useFieldErrors } from "./kinds/useKind";
import { Panel, type PanelTab } from "./Panel";
import { subProblem } from "./subProblem";
import { useSubType } from "./SubTab";
import { useSettings, useSubs } from "./useDetector";

const WIDTH_KEY = "consolem-dw-rw";
function savedShare(): number | null {
  const share = Number(localStorage.getItem(WIDTH_KEY));
  return share >= 0.15 && share <= 0.8 ? share : null;
}

interface Props {
  unit: Unit;
  schema: FieldSchema;
  camera: Unit | null;
  /** Поддетектор, с которым открыли окно */
  sub: string | null;
  onAll: () => void;
}
/** Окно детектора: кадр с зонами слева, настройки справа. */
export function DetectorWindow({ unit, schema, camera, sub: opened, onAll }: Props) {
  const t = useT();
  const settings = useSettings(unit, schema, camera);
  const list = useSubs(unit);
  const [chosen, setTab] = useState<PanelTab>(opened ? "sub" : "det");
  // «Создать поддетектор…» из меню: вкладка «Поддетекторы» с выбором типа
  const asked = useStore(newSubdetector, (s) => s.uid === unit.uid);
  const tab = asked ? "sub" : chosen;
  const [sub, setSub] = useState(opened);
  const [share, setShare] = useState(savedShare);
  const [zones, setZones] = useKept("det.zones", true);
  const [sizes, setSizes] = useKept("det.sizes", false);
  const [frozen, setFrozen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const typeOf = useSubType(list);
  const check = useCheck(unit, camera, settings);
  // last — открыть последнюю проверку, new — сразу к запуску новой
  const [checking, setChecking] = useState<"last" | "new" | null>(null);
  const pending = usePending(unit, list);
  // Ошибки полей поддетекторов не пускают «Применить»: сервер ответил бы 422 (старая dwSubProblem)
  // Ошибки полей окна (номера классов, файл нейросети, шаг окна) — тоже
  const fieldError = useFieldErrors(unit.uid);
  const changed = useDrafts((s) => (s.drafts[unit.uid]?.edits.length ?? 0) > 0);
  useDraftProblem(unit.uid, subProblem(list.subs, settings.values["trackedObjectsMax"], t) ?? fieldError);

  const open = list.subs.find((s) => s.id === sub);
  const removing = list.subs.find((s) => s.id === list.removing);
  // Над кадром нет инструментов и слоёв: мета-детектор и вид other без режима зон
  const plain = (settings.family === "other" && !zoneModeOf(settings)) || settings.family === "meta";
  const own = plain ? { shapes: [], draws: [] } : detectorShapes(settings, t);
  const subs = list.subs.map((s, i) => ({ sub: s, ...subShapes(s, i, t, list.rules) }));
  // Выключенный поддетектор виден на кадре, только пока он открыт
  const visible = subs.filter(({ sub: s }) => s.values["enabled"] !== false || s === open);
  const onSub = tab === "sub";
  const active = onSub ? visible.filter((s) => !open || s.sub === open) : [own];
  const rest = onSub ? [own, ...visible.filter((s) => open && s.sub !== open)] : visible;
  const frame = useFrame(
    active.flatMap((d) => d.shapes),
    active.flatMap((d) => d.draws),
  );
  // Щёлкнули зону поддетектора в общем списке — открыт он
  const marks = useMarks(settings);
  const picked = onSub && !open ? frame.shapes.find((s) => s.key === frame.selected)?.owner : undefined;
  const current = open ?? list.subs.find((s) => s.id === picked) ?? null;

  // Зоны и линии открытого — детектора или поддетектора — сервер менять не даёт
  const shut = !(onSub && current ? canDrawSub(current) : canDraw(settings));

  const show = (next: PanelTab, id: string | null = null) => {
    if (asked) endNewSubdetector();
    setTab(next);
    setSub(id);
    frame.select(null);
    marks.select(null);
  };
  const resize = (next: number | null) => {
    setShare(next);
    if (next === null) localStorage.removeItem(WIDTH_KEY);
    else localStorage.setItem(WIDTH_KEY, String(next));
  };
  const width = share !== null && `clamp(320px, ${(share * 100).toFixed(1)}%, calc(100% - 400px))`;
  return (
    <div className="dw">
      <div
        className={checking ? "dw-grid ck-wide" : "dw-grid"}
        style={width ? ({ "--dw-rw": width } as CSSProperties) : undefined}
      >
        <div className="dw-left">
          {checking ? (
            <CheckPanel
              unit={unit}
              check={check}
              settings={settings}
              edits={pending.own}
              hasSubs={list.subs.length > 0}
              startNew={checking === "new"}
              onBack={() => setChecking(null)}
            />
          ) : (
            <>
              {list.subs.length > 0 && (
                <Focus
                  name={unit.name}
                  subs={list.subs}
                  current={onSub ? current : undefined}
                  typeOf={typeOf}
                  onHover={setHovered}
                  onPick={(s) => show(s ? "sub" : "det", s?.id)}
                />
              )}
              <div className="dw-tools">
                {frame.draw && <Drawing frame={frame} />}
                {!plain && (
                  <span className="dw-lay">
                    <span className="sub dw-tools-l">{t("det.show")}</span>
                    <Button
                      small
                      className={zones ? "on" : ""}
                      aria-pressed={zones}
                      title={t("det.showZones")}
                      onClick={() => setZones(!zones)}
                    >
                      {t("det.zonesShort")}
                    </Button>
                    {camera && <FreezeButton frozen={frozen} onToggle={() => setFrozen(!frozen)} />}
                  </span>
                )}
              </div>
              <ZoneFrame
                camera={camera}
                frame={frame}
                pale={rest.flatMap((d) => d.shapes)}
                size={sizes && hasSize(settings) ? sizeOf(settings.values["objectSize"]) : null}
                onSize={
                  settings.open("objectSize")
                    ? (size) => settings.set("objectSize", isWhole(size) ? undefined : size)
                    : undefined
                }
                frozen={frozen}
                hovered={hovered}
                opened={onSub ? (current?.id ?? null) : null}
                hidden={!zones}
                marks={{ drawn: marks, settings }}
                locked={shut}
                onTap={(key) => {
                  if (settings.family !== "visitors" || !key.startsWith("visit:") || own.shapes.length < 2) return;
                  swapAreas(settings);
                  toast(t("det.visit.swapped"));
                }}
              />
              <p className="sub dw-hint">
                {t(
                  shut && !plain && marks.selected === null
                    ? "det.hint.closed"
                    : hintOf(settings, frame, marks.selected, onSub && open !== undefined),
                )}
              </p>
              {camera && camera.status?.link !== "offline" && <PlayLine frozen={frozen} />}
              <CheckRow check={check} pending={pending} onOpen={setChecking} />
            </>
          )}
          {/* Скрыт, а не убран: счёт «после» идёт с момента «Применить», пока окно открыто */}
          <div hidden={checking !== null}>
            <Fires camera={camera} unit={unit} plain={plain && !list.subs.length} changed={changed} />
          </div>
        </div>
        <ColumnGrip
          label={t("det.width.settings")}
          title={t("det.width.hint")}
          onShare={resize}
          onReset={() => resize(null)}
        />
        <div className="dw-right" id="dwRight">
          <Panel
            unit={unit}
            schema={schema}
            camera={camera}
            settings={settings}
            frame={frame}
            marks={marks}
            shapes={own.shapes}
            list={list}
            tab={tab}
            sub={current}
            sizes={sizes}
            onSizes={setSizes}
            onTab={show}
            onAll={onAll}
          />
        </div>
      </div>
      {removing && (
        <Confirm
          title={t("det.sub.ask", { name: removing.name })}
          action={t("delete.action")}
          danger
          count={1}
          onConfirm={() => {
            show("sub");
            list.remove(removing, (id) => show("sub", id));
          }}
          onClose={list.endRemoving}
        >
          <ul className="bk-del">
            <li>
              {t(
                isLine(removing.values["subdetectorKind"])
                  ? "det.sub.askLine"
                  : removing.values["subdetectorKind"] === "a2a"
                    ? "det.sub.askAreas"
                    : "det.sub.askArea",
              )}
            </li>
            <li>{t("det.sub.askEvents")}</li>
            <li>{t("det.sub.askKeeps", { name: unit.name })}</li>
          </ul>
        </Confirm>
      )}
    </div>
  );
}

/** Подсказка над кадром. inSub — открыт поддетектор: как в старой, его зоны правят так же, как выбранную. */
function hintOf(
  settings: Settings,
  { draw, areas, selected, shapes }: Frame,
  mark: string | null,
  inSub: boolean,
): MessageKey {
  const { family } = settings;
  const mode = zoneModeOf(settings);
  if (draw?.tool === "quad") return "det.hint.quad";
  const clicking = areas.started.length > 0 && !areas.drag;
  if (mode && !clicking) {
    // Режим зон других видов: прямоугольник тянут мышью, многоугольник ставят щелчками
    if (draw?.key === "in:rect") return mode.one ? "det.zm.hint.rectOne" : "det.zm.hint.rect";
    if (draw?.key === "in:poly") return "det.zm.hint.poly";
    if (draw?.key === "in" && mode.one) return "det.hint.visitDraw";
    if (!draw && shapes.some((s) => s.key === selected && s.rect)) return "det.zm.hint.rectSel";
  }
  if (draw?.tool === "polyline") return clicking ? "det.hint.polyline" : "det.hint.line";
  if (draw && clicking) return "det.hint.poly";
  if (draw?.key.endsWith("/x")) return "det.hint.subEx";
  if (draw?.key.startsWith("visit:")) return "det.hint.visitDraw";
  if (draw) return draw.key === "ex" ? "det.hint.ex" : "det.hint.in";
  if (mark?.startsWith("rod")) return "det.hint.rod";
  if (mark === "human" || mark === "people") return `det.hint.${mark}`;
  if (mark) return "det.hint.water";
  if (family === "visitors") return "det.hint.visitors";
  if ((selected || inSub) && (family !== "other" || mode)) return "det.hint.selected";
  if (mode) return "det.zm.hint.idle";
  if (family === "other") return "det.hint.other";
  return family === "meta" ? "det.hint.meta" : "det.hint.any";
}
