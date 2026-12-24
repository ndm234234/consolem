import type { TreeNode } from "../core/api/gen/contract.schemas";
import type { BranchRef } from "../core/units/queries";
import { refKey, type Branches } from "./branchReader";

interface RowBase {
  /** Место строки: один объект бывает в дереве не раз */
  key: string;
  level: number;
}
export interface NodeRow extends RowBase {
  type: "node";
  node: TreeNode;
  parentKey: string | null;
  expandable: boolean;
  open: boolean;
  /** В срезе под строкой ничего нет */
  hollow?: boolean;
  /** Фильтр списка строку не оставил: она бледная, но отметить её можно */
  pale?: boolean;
  /** Сколько внутри, если известно */
  count: number | undefined;
  /** Вместо имени и значка объекта */
  label?: { icon: string; name: string; also?: string | undefined; tip: string };
  /** Где объект стоит: вторая строчка в списке найденного */
  path?: string;
  /** Чем узел наполнен; у найденного — неизвестно */
  sections?: readonly Section[];
}
export interface MoreRow extends RowBase {
  type: "more";
  ref: BranchRef;
  /** asks — читать дальше только по щелчку */
  state: "ready" | "asks" | "busy" | "failed";
}
interface SkeletonRow extends RowBase {
  type: "skeleton";
}
interface NoteRow extends RowBase {
  type: "note";
  note: "domainOffline";
}
interface CaptionRow extends RowBase {
  type: "caption";
  text: string;
}
export type Row = NodeRow | MoreRow | SkeletonRow | NoteRow | CaptionRow;

/** Часть содержимого узла: ветка сервера и, если надо, строка-группа над ней. */
export interface Section {
  ref: BranchRef;
  /** Группу делает консоль: пустой её нет на экране */
  group?: TreeNode;
  /** Какие строки ветки сюда входят; нет — все видимые */
  only?: (node: TreeNode) => boolean;
  /** Часть ветки, которую показывает и другая часть: «ещё» — у неё. Группа из такой части до ответа не видна */
  part?: boolean;
  /** Группа видна и пустой; без стрелки — по node.hasChildren */
  lone?: boolean;
  /** Есть ли группа, ещё не известно: строк с этого места нет, пока не станет известно */
  unsure?: boolean;
  /** Подпись над строками */
  caption?: string;
}
export interface TreeShape {
  root: BranchRef;
  /** Группа под всеми областями; пустой её нет */
  tail: { group: TreeNode; sections: Section[] } | null;
  /** Что лежит внутри узла; layout — раскладка, из которой пришла его строка */
  sectionsOf: (node: TreeNode, layout: string) => Section[];
  /** Видна ли строка в срезе; parent null — верхний уровень */
  shows: (node: TreeNode, parent: TreeNode | null) => boolean;
  canOpen: (node: TreeNode) => boolean;
  /** Галочка узла берёт его содержимое, а не его самого */
  holds: (node: TreeNode) => boolean;
  /** Галочка родителя берёт и этот объект */
  takes: (node: TreeNode, parent: TreeNode) => boolean;
  noteOf: (node: TreeNode) => NoteRow["note"] | null;
  /** В срезе под узлом ничего нет */
  hollow: (node: TreeNode) => boolean;
  sort: (nodes: TreeNode[], parent: TreeNode | null) => TreeNode[];
}
/** Объекты на непрочитанной странице ветки: их строки стоят в конце прочитанного. По ключу ветки. */
export type Pinned = ReadonlyMap<string, readonly TreeNode[]>;

const SKELETONS = 3;

/** Строки дерева сверху вниз и ветки, которые для них надо читать. */
export function buildRows(shape: TreeShape, branches: Branches, isOpen: (id: string) => boolean, pinned: Pinned) {
  const rows: Row[] = [];
  const wanted: BranchRef[] = [];
  // Пустая группа исчезла бы и сдвинула всё, что под ней. Ветки ниже читаются сразу
  let end = Infinity;
  const isLoading = (ref: BranchRef) => (branches.get(refKey(ref))?.state ?? "loading") === "loading";

  function addBranch(section: Section, parent: TreeNode | null, parentKey: string | null, level: number) {
    const { ref, only, part } = section;
    wanted.push(ref);
    const branch = branches.get(refKey(ref));
    const at = `${parentKey ?? ""}/${refKey(ref)}`;
    if (!branch || isLoading(ref)) {
      for (let i = 0; i < SKELETONS; i++) rows.push({ type: "skeleton", key: `${at}~${i}`, level });
      return;
    }
    const nodes = shape.sort(branch.nodes, parent);
    const pins = pinned.get(refKey(ref)) ?? [];
    const fits = (node: TreeNode) => only?.(node) !== false;
    for (const node of nodes) if (fits(node) && shape.shows(node, parent)) addNode(node, ref.layout, parentKey, level);
    const ahead = branch.more ? pins.filter((pin) => !nodes.some((n) => n.id === pin.id)) : [];
    for (const pin of ahead) if (fits(pin)) addNode(pin, ref.layout, parentKey, level);
    if (!part && (branch.state === "failed" || branch.more)) {
      // Строка объекта стоит рядом и держит окно здесь: сами мы прочитали бы ветку до его страницы
      const next = ahead.length ? "asks" : "ready";
      const state = branch.busy ? "busy" : branch.state === "failed" || branch.stuck ? "failed" : next;
      rows.push({ type: "more", key: `${at}~more`, level, ref, state });
    }
  }

  function addNode(node: TreeNode, layout: string, parentKey: string | null, level: number, own?: Section[]) {
    const key = `${parentKey ?? ""}/${node.id}`;
    const sections = own ?? (shape.canOpen(node) ? shape.sectionsOf(node, layout) : []);
    // Группы консоли бывают и там, где у сервера детей нет
    const expandable = sections.length > 1 || (sections.length === 1 && node.hasChildren);
    const open = expandable && isOpen(node.id);
    const count = branches.get(refKey(sections[0]?.ref ?? { layout, id: node.id }))?.count;
    const hollow = shape.hollow(node);
    rows.push({ type: "node", key, level, node, parentKey, expandable, open, hollow, count, sections });
    if (!open) return;
    const note = shape.noteOf(node);
    if (note) rows.push({ type: "note", key: `${key}~note`, level: level + 1, note });
    // Ответ ветки вставит строки и сдвинет всё, что ниже: щелчок попал бы в чужую строку. Поэтому части под ней ждут
    // её, а читаются сразу
    let waiting = false;
    for (const section of sections) {
      const { ref, group, caption, part } = section;
      const from = rows.length;
      if (section.unsure) end = Math.min(end, from);
      const unread = isLoading(ref) && (own !== undefined || !group || part === true);
      if (caption && !isEmpty(section, node))
        rows.push({ type: "caption", key: `${key}~${refKey(ref)}`, level: level + 1, text: caption });
      if (own || !group || unread) addBranch(section, node, key, level + 1);
      else if (section.lone) addNode(group, ref.layout, key, level + 1, group.hasChildren ? [section] : []);
      else if (!isEmpty(section, group)) addNode(group, ref.layout, key, level + 1, [section]);
      // Пустую группу читаем дальше: появится объект — появится и она
      else wanted.push(ref);
      if (waiting) rows.length = from;
      waiting ||= unread;
    }
  }

  // Непрочитанная группа видна: пуста ли она, станет известно, когда её раскроют
  function isEmpty({ ref, only }: Section, parent: TreeNode): boolean {
    const branch = branches.get(refKey(ref));
    if (!branch || branch.more || branch.state !== "ready" || pinned.has(refKey(ref))) return false;
    return !branch.nodes.some((n) => only?.(n) !== false && shape.shows(n, parent));
  }

  addBranch({ ref: shape.root }, null, null, 0);
  const { tail } = shape;
  if (tail) {
    for (const { ref } of tail.sections) wanted.push(ref);
    const filled = tail.sections.filter((s) => branches.has(refKey(s.ref)) && !isEmpty(s, tail.group));
    const captioned = filled.length > 1 ? filled : filled.map((s) => ({ ...s, caption: "" }));
    // Области и то, что прямо в них, ещё читаются и встанут выше группы
    const moves = rows.some((r) => r.type === "skeleton" && r.level < 2);
    if (filled.length && !moves) addNode(tail.group, shape.root.layout, null, 0, captioned);
  }
  if (end === Infinity) return { rows, wanted };
  // Конец дерева ещё не весь
  return { rows: [...rows.slice(0, end), { type: "skeleton" as const, key: "~unsure", level: 1 }], wanted };
}
