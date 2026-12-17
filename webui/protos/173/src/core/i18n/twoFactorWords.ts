// Строки входа по коду. При переносе уходят в lang/ru.json и lang/en.json
import en from "./twoFactor.en.json";
import ru from "./twoFactor.ru.json";

export const TWO_FACTOR_RU = ru;
export const TWO_FACTOR_EN: Record<keyof typeof ru, string> = en;
