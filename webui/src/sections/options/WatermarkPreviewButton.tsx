import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { useShownDomains } from "./useSettings";
import { watermarkDomains } from "./watermark";
import { WatermarkWindow } from "./WatermarkWindow";

/** «Предпросмотр…» у опции «Вид водяного знака». */
export function WatermarkPreviewButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const none = !watermarkDomains(useShownDomains()).length;
  return (
    <>
      <Button
        small
        disabled={none}
        title={none ? t("opt.watermark.offline") : undefined}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t("opt.watermark.preview")}
      </Button>
      {open && (
        <WatermarkWindow
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
