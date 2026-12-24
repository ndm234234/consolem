export type ReadText = { text: string } | { error: "big" | "binary" };

/** Текст файла: UTF-8, а старый файл Windows — в её кодировке. Концы строк — как в поле. */
export async function readText(file: Blob, max: number): Promise<ReadText> {
  // Знак — до четырёх байтов: длиннее файл точно не поместится, читать его незачем
  if (file.size > max * 4) return { error: "big" };
  const bytes = await file.arrayBuffer();
  const text = decode(bytes).replace(/\r\n?/g, "\n");
  if (text.includes("\0")) return { error: "binary" };
  return text.length > max ? { error: "big" } : { text };
}
function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(bytes);
  }
}
