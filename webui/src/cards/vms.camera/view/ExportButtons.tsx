import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";

export type ExportWhat = "video" | "frame" | "area";

/** «Экспорт…», «Кадр» и «Область»: всё это — выгрузка, поэтому одной группой. */
export function ExportButtons({ onExport }: { onExport: (what: ExportWhat) => void }) {
  const t = useT();
  const { can, feature } = useSystem();
  if (!can("createExport")) return null;
  return (
    <>
      <span className="vw-sep" aria-hidden="true" />
      <span className="vw-expg" role="group" aria-label={t("rail.export")}>
        {feature("exportVideo") && (
          <Button small title={t("view.export.hint")} onClick={() => onExport("video")}>
            <Icon name="download" size={14} />
            {t("view.export")}
          </Button>
        )}
        {feature("exportLiveFrame") && (
          <Button small title={t("view.frameExport.hint")} onClick={() => onExport("frame")}>
            <Icon name="camera" size={14} />
            {t("view.frameExport")}
          </Button>
        )}
        {feature("exportArea") && (
          <Button small title={t("view.crop.title")} onClick={() => onExport("area")}>
            <Icon name="crop" size={14} />
            {t("view.crop")}
          </Button>
        )}
      </span>
    </>
  );
}
