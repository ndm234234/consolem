import { useId } from "react";
import { BrowseAnyServer } from "../../../form/files/AskServer";

interface Props {
  label: string;
  hint: string;
  value: string;
  onChange: (path: string) => void;
}
/** Программа на компьютере оператора. «Обзор…» показывает файлы сервера: до компьютера оператора консоль не достаёт. */
export function ProgramPath({ label, hint, value, onChange }: Props) {
  const id = useId();
  return (
    <>
      <div className="rl-f gb-in">
        <input
          type="text"
          aria-label={label}
          aria-describedby={hint ? `${id}hint` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <BrowseAnyServer mode="file" start={value} onPick={onChange} />
      </div>
      {hint && (
        <div className="sub" id={`${id}hint`}>
          {hint}
        </div>
      )}
    </>
  );
}
