import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { onUser, readPersonal, writePersonal } from "../core/personal";
import { aboutPassword, fromSaved, isEmpty, newChat, toSave, type Chat, type SavedChat } from "./chat";

export const POSITIONS = ["auto", "side", "over"] as const;
export type Position = (typeof POSITIONS)[number];

interface Assist {
  /** Новые — первыми */
  chats: readonly Chat[];
  /** id открытого разговора */
  current: string | null;
  open: boolean;
  history: boolean;
  position: Position;
  width: number;
  /** Сколько места от дерева до края окна; null — ещё не измерено */
  room: number | null;
  /** План выгрузки, заказ которого открыт в окне */
  /** Просьба летит из поля поиска в ленту */
  flight: { text: string; from: DOMRect } | null;
}

const CHATS = "consolem.next.assist";
const POSITION = "consolem.next.assist.position";
const WIDTH = "consolem.next.assist.width";
export const WIDTH_MIN = 320;
export const WIDTH_MAX = 720;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Хранилище браузера закрыто или полно: разговоры живут до перезагрузки
  }
}

function saved(): Pick<Assist, "chats" | "current" | "open" | "history"> {
  const list = readPersonal(CHATS);
  const chats = Array.isArray(list) ? (list as SavedChat[]).map(fromSaved) : [];
  return { chats, current: chats[0]?.id ?? null, open: false, history: false };
}
function start(): Assist {
  const width = read(WIDTH);
  return {
    ...saved(),
    position: POSITIONS.find((p) => p === read(POSITION)) ?? "auto",
    width: typeof width === "number" ? width : 400,
    room: null,
    flight: null,
  };
}
export const assist = createStore<Assist>(start);
onUser(() => {
  assist.setState(saved());
});
export const useAssist = <T>(pick: (s: Assist) => T): T => useStore(assist, pick);
export const currentChat = ({ chats, current }: Assist) => chats.find((c) => c.id === current) ?? null;
export const chatOf = (id: string) => assist.getState().chats.find((c) => c.id === id);

export function editChat(id: string, part: Partial<Chat> | ((chat: Chat) => Partial<Chat>)) {
  assist.setState((s) => ({
    chats: s.chats.map((c) => (c.id === id ? { ...c, ...(typeof part === "function" ? part(c) : part) } : c)),
  }));
}
/** Записать разговоры в браузер. */
export function keepChats() {
  for (const c of assist.getState().chats) if (!c.secret && aboutPassword(c)) editChat(c.id, { secret: true });
  writePersonal(CHATS, toSave(assist.getState().chats));
}

// ── Панель ──
const shown = { open: true, history: false } as const;

/** Новый разговор. Пустой не копится: новый занимает его место. */
export function startChat(): Chat {
  const chat = newChat();
  assist.setState((s) => ({ ...shown, chats: [chat, ...s.chats.filter((c) => !isEmpty(c))], current: chat.id }));
  return chat;
}
/** Новый разговор из поля поиска в шапке: фокус ещё в нём. */
export function chatFromSearch(text: string): string {
  const field = document.activeElement;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  assist.setState({ flight: field && !calm ? { text: text.trim(), from: field.getBoundingClientRect() } : null });
  return startChat().id;
}
export function openChat(id: string) {
  assist.setState({ ...shown, current: id });
}
export function closeDock() {
  assist.setState({ open: false, history: false });
}
/** Кнопка шапки ведёт туда, где есть что смотреть: готовый ответ, идущий ход, последний разговор. */
export function toggleDock() {
  const s = assist.getState();
  if (s.open) {
    closeDock();
    return;
  }
  const chat = s.chats.find((c) => c.unread) ?? s.chats.find((c) => c.turn) ?? currentChat(s);
  if (chat) openChat(chat.id);
  else startChat();
}
export function setPosition(position: Position) {
  assist.setState({ position });
  write(POSITION, position);
}
export function setWidth(px: number) {
  const width = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, window.innerWidth - 120, Math.round(px)));
  assist.setState({ width });
}
export const keepWidth = () => write(WIDTH, assist.getState().width);

// Уже — форма ломается: «Авто» кладёт панель поверх
const FORM_MIN = 700;
const NARROW = 860;
export function dockPlace({ position, room, width }: Pick<Assist, "position" | "room" | "width">): "side" | "over" {
  if (window.innerWidth <= NARROW) return "over";
  if (position !== "auto") return position;
  return room !== null && room - width >= FORM_MIN ? "side" : "over";
}
