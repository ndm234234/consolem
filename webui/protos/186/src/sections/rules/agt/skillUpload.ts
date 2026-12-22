const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
export const isSkillName = (raw: string) => NAME.test(raw.trim()) && !raw.includes("..");

export interface Uploaded {
  /** Имена записанных файлов */
  added: string[];
  /** error — отказ сервера; null — такое имя файлу навыка дать нельзя */
  failed: { name: string; error: unknown }[];
}
/** Записать файлы с диска. Отказ по одному файлу остальных не останавливает. */
export async function uploadSkills(
  files: Iterable<File>,
  create: (name: string, content: string) => Promise<void>,
): Promise<Uploaded> {
  const out: Uploaded = { added: [], failed: [] };
  for (const file of files) {
    const name = file.name.trim();
    if (!isSkillName(name)) {
      out.failed.push({ name, error: null });
      continue;
    }
    try {
      await create(name, await file.text());
      out.added.push(name);
    } catch (error) {
      out.failed.push({ name, error });
    }
  }
  return out;
}
