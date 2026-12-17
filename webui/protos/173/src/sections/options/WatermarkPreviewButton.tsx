import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { WatermarkWindow } from "./WatermarkWindow";

/** «Предпросмотр…» у опции «Вид водяного знака». */
export function WatermarkPreviewButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        small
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
