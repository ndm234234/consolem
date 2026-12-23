export const DETAILS = { min: 280, usual: 340 };
const KEY = "consolem.journal.detailsWidth";

/** Ширина подробностей события — в этом браузере. */
export const detailsWidth = {
  read: (): number => {
    try {
      const px = Number(localStorage.getItem(KEY));
      return px >= DETAILS.min ? px : DETAILS.usual;
    } catch {
      return DETAILS.usual;
    }
  },
  save: (px: number) => {
    try {
      localStorage.setItem(KEY, String(px));
    } catch {
      // Браузер не дал записать: ширина — до перезагрузки
    }
  },
};
