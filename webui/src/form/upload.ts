import { useIsMutating } from "@tanstack/react-query";

export const UPLOADING = ["formFile"];
/** Файл формы ещё едет на сервер: команду без него не отправляют. */
export const useUploading = () => useIsMutating({ mutationKey: UPLOADING }) > 0;

// Windows называет zip по-своему, а система объявляет application/zip
const SAME: Readonly<Record<string, string>> = {
  "application/x-zip-compressed": "application/zip",
  "application/x-gzip": "application/gzip",
};
/** Тип файла, каким его объявляет reference.limits.fileTypes. Браузер типа не знает — пустая строка. */
export const fileType = (file: Pick<File, "type">) => SAME[file.type] ?? file.type;
