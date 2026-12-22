import { hasProfile, type System } from "./system";

/**
 * Система ведёт задания и сценарии: объявила оба вида. От этого зависят сразу четыре места «Автоматизации»: обзор
 * работ, «Настройки» (учётки для заданий), «Задания» и «Сценарии». Нет хотя бы одного вида — нет всех четырёх.
 */
export const hasWork = ({ kinds }: Pick<System, "kinds">) =>
  hasProfile(kinds, "core.task/1") && hasProfile(kinds, "core.step/1");
