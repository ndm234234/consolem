import { useEffect, useRef, type KeyboardEvent } from "react";
import { useT } from "../core/i18n/I18n";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/toasts";
import { current, type Chat } from "./chat";
import { FootActions } from "./FootActions";
import { useMode } from "./service";
import { editChat, keepChats } from "./store";
import { useMic } from "./useMic";
import { useSize } from "../core/i18n/useSize";
import { useTurn } from "./useTurn";

interface Props {
  chat: Chat;
  onAttach: ((files: readonly File[]) => void) | null;
  onPlan: () => void;
}
/** Просьба: текст, голос, файлы, секреты и кнопки ответа. */
export function ChatFoot({ chat, onAttach, onPlan }: Props) {
  const t = useT();
  const size = useSize();
  const send = useTurn();
  const mode = useMode(chat);
  const mic = useMic(chat);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { id, files, secrets, draft } = chat;
  const plan = current(chat, "plan")?.plan;
  // Плана больше нет — снова пишут
  useEffect(() => {
    if (!plan) area.current?.focus();
  }, [plan]);
  // Разговор на экране — ответ прочитан
  useEffect(() => {
    if (!chat.unread || chat.turn) return;
    editChat(id, { unread: false });
    keepChats();
  }, [id, chat.unread, chat.turn]);
  const submit = () => {
    mic.stop();
    if (draft.trim()) void send(id, draft);
    else toast(t("asst.write"));
  };
  const hint = t(mic.on ? "asst.speak" : plan ? "asst.refine" : current(chat, "ask") ? "asst.answer" : "asst.request");
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    submit();
  };
  return (
    <div className="asst-foot">
      <div className="asst-files">
        {files.map((f) => (
          <div key={`${f.name} ${f.size}`} className="asst-file">
            <span title={f.name}>{f.name}</span>
            <small>{size(f.size)}</small>
            <button
              type="button"
              className="asst-ib"
              aria-label={t("asst.file.drop", { name: f.name })}
              onClick={() => editChat(id, { files: files.filter((x) => x !== f) })}
            >
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
      <textarea
        ref={area}
        className="asst-ta"
        autoFocus
        aria-label={hint}
        placeholder={hint}
        value={draft}
        onChange={(e) => {
          mic.stop();
          editChat(id, { draft: e.target.value });
        }}
        onKeyDown={onKey}
      />
      {secrets.map((value, i) => (
        <div key={i} className="asst-sec">
          <input
            type="password"
            autoComplete="off"
            aria-label={t("asst.secretN", { n: i + 1 })}
            placeholder={t("asst.secretN", { n: i + 1 })}
            value={value}
            onChange={(e) => editChat(id, { secrets: secrets.with(i, e.target.value) })}
          />
        </div>
      ))}
      <div className="asst-act">
        <button
          type="button"
          className={mic.on ? "asst-ib asst-mic-on" : "asst-ib"}
          disabled={!mic.toggle}
          aria-pressed={mic.on}
          aria-label={mic.label}
          title={mic.label}
          onClick={mic.toggle ?? undefined}
        >
          <Icon name="mic" />
        </button>
        {onAttach && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                onAttach([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="asst-ib"
              aria-label={t("asst.file.add")}
              title={t("asst.file.addHint")}
              onClick={() => picker.current?.click()}
            >
              <Icon name="paperclip" />
            </button>
          </>
        )}
        {!plan && mode !== "on" && (
          <Button small title={t("asst.secretHint")} onClick={() => editChat(id, { secrets: [...secrets, ""] })}>
            {t("asst.secretAdd")}
          </Button>
        )}
        <span className="asst-gap" />
        <FootActions chat={chat} onSend={submit} onPlan={onPlan} />
      </div>
    </div>
  );
}
