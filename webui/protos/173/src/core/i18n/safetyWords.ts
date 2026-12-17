import en from "./safety.en.json";
import ru from "./safety.ru.json";

// Строки целостности системы и водяного знака. При переносе уходят в lang/ru.json и lang/en.json
export const SAFETY_RU = ru;
export const SAFETY_EN: Record<keyof typeof SAFETY_RU, string> = en;
