import { createStore } from "zustand/vanilla";

export interface NewFile {
  name: string;
  size: number;
  /** Адрес картинки в этой вкладке: сервер отдаст свой позже */
  url: string;
}
/** Файлы, которые загрузили в этой вкладке: сервер отдаёт только их номер. */
const files = createStore<Readonly<Record<string, NewFile | undefined>>>(() => ({}));

export const fileOf = (id: string): NewFile | undefined => files.getState()[id];
export const rememberFile = (id: string, file: File) =>
  files.setState({ [id]: { name: file.name, size: file.size, url: URL.createObjectURL(file) } });
