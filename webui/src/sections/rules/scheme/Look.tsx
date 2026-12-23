import { useLayoutEffect, useRef } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useNav } from "../../../core/nav/nav";
import { scrollPage } from "../../../ui/arrive";
import { Segment } from "../parts";
import { UndoButtons } from "../Undo";
import { useView, view, type Look } from "../view";
import "./edit.css";

function LookSegment(props: { label: string; value: Look; onChange: (look: Look) => void }) {
  const t = useT();
  return (
    <Segment<Look>
      {...props}
      className="rch-seg"
      options={(["list", "scheme"] as const).map((id) => ({ id, label: t(`rules.flow.${id}`) }))}
    />
  );
}
/** Ссылка на схему приводит к ней, а не к началу карточки. */
function useLinked() {
  const linked = useNav((s) => (s.linked === s.place && s.place.look === "scheme" ? s.place : null));
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (linked && bar.current) scrollPage(bar.current, "start");
  }, [linked]);
  return bar;
}
function FlowSegment() {
  const t = useT();
  const look = useView((s) => s.look);
  return <LookSegment label={t("rules.flow.look")} value={look} onChange={(x) => view.setState({ look: x })} />;
}
/** Строка над пунктами правила: переключатель стоит на одном месте в обоих видах. */
export function RuleLook() {
  const t = useT();
  return (
    <div className="rch-bar" ref={useLinked()}>
      <span className="rch-bar-t">{t("rules.flow")}</span>
      <span className="rch-tools">
        <UndoButtons />
        <FlowSegment />
      </span>
    </div>
  );
}
/** Переключатель в заголовке секции «Ход сценария». */
export const FlowLook = () => (
  <div className="rch-tools" ref={useLinked()}>
    <UndoButtons />
    <FlowSegment />
  </div>
);
/** Тот же переключатель над разбором запуска. */
export function TraceLook() {
  const t = useT();
  const look = useView((s) => s.traceLook);
  return (
    <div className="rch-trace-bar">
      <LookSegment label={t("rules.flow.traceLook")} value={look} onChange={(x) => view.setState({ traceLook: x })} />
    </div>
  );
}
