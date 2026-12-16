import { hasProfile, type System } from "../../core/kinds/system";
import { CHAPTERS, topicOf, type ChapterId, type TopicId } from "./chapters";

export interface Topic {
  id: TopicId;
  chapters: ChapterId[];
}

/** Что должно быть в системе: профиль карточки, раздел рельса или операция. Нет — темы или главы не видно. */
const NEEDS: Partial<Record<TopicId | ChapterId, string>> = {
  detectors: "vms.detector/1",
  "detectors.subdet": "vms.subdetector/1",
  bulk: "createOperation",
  storage: "vms.archive/1",
  "wizards.storage": "vms.archive/1",
  "wizards.role": "acc",
  "wizards.short": "acc",
  rules: "rules",
  "rules.modes-what": "getModes",
  "rules.modes-manual": "getModes",
  "rules.modes-overlap": "getModes",
  "rules.modes-off": "getModes",
  assistant: "assistTurn",
  "assistant-panel": "assistTurn",
  "edge-rep": "vms.edge/1",
  "edge-rep.rule": "rules",
  "tag-track": "vms.ptz/1",
};

export function topicsOf({ kinds, apps, can }: Pick<System, "kinds" | "apps" | "can">): Topic[] {
  const has = (need: string | undefined) =>
    need === undefined || hasProfile(kinds, need) || apps.some((a) => a.id === need) || can(need);
  const topics = new Map<TopicId, Topic>();
  for (const id of CHAPTERS) {
    const topic = topicOf(id);
    if (!has(NEEDS[topic]) || !has(NEEDS[id])) continue;
    const known = topics.get(topic) ?? { id: topic, chapters: [] };
    topics.set(topic, { ...known, chapters: [...known.chapters, id] });
  }
  return [...topics.values()];
}

/** Что открыто по адресу #learn=…: глава, тема или, если такой нет, первый экран. */
export function findPlace(topics: Topic[], id: string | undefined): { topic?: Topic; chapter?: ChapterId } {
  const topic = topics.find((t) => t.id === id || id?.startsWith(`${t.id}.`));
  const chapter = topic?.chapters.find((c) => c === id);
  return { ...(topic && { topic }), ...(chapter && { chapter }) };
}
