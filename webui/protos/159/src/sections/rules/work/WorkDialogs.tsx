import { useId, useRef, useState } from "react";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { usePage } from "../view";
import { Hints, InputFields } from "./CallFields";
import {
  ask,
  commandId,
  drafts,
  dropPack,
  lackOf,
  launch,
  packId,
  PLACES,
  useDraft,
  useWork,
  type Command,
  type Scenario,
} from "./data";
import { useNouns } from "./names";

/** Окна сценариев и заданий: их открывают карточка, меню строки и таблица. */
export function WorkDialogs() {
  const asking = useDraft((d) => d.asking);
  const { scenarios } = useWork();
  if (!asking) return null;
  if (asking.what === "install") return <InstallDialog />;
  if (asking.what === "dropPack") return <DropPackDialog id={asking.id} />;
  if (asking.what !== "run") return <DropDialog what={asking.what} id={asking.id} />;
  const scenario = scenarios.find((s) => s.id === asking.id);
  return scenario ? <LaunchDialog scenario={scenario} /> : null;
}
const close = () => ask(null);

function LaunchDialog({ scenario }: { scenario: Scenario }) {
  const { open } = usePage();
  const [params, setParams] = useState<Record<string, string>>({});
  const lack = lackOf(scenario.inputs, { params });
  const run = () => {
    if (lack !== undefined) return;
    // Предмет запуска — первое заполненное поле: по нему запуск узнают в списке
    const subject = scenario.inputs.map((f) => params[f.name]).find(Boolean) ?? "Без параметров";
    launch(scenario, subject);
    close();
    open({ type: "scenario", id: scenario.id }, "runs");
    toast("Сценарий запущен");
  };
  return (
    <Dialog
      title={`Запустить «${scenario.name}»?`}
      onClose={close}
      onEnter={run}
      foot={
        <>
          <Button onClick={close}>Отменить</Button>
          <Button primary disabled={lack !== undefined} onClick={run}>
            Запустить
          </Button>
        </>
      }
    >
      {scenario.inputs.length ? (
        <div className="wk-form">
          <Hints value={[]}>
            <InputFields inputs={scenario.inputs} values={params} onChange={setParams} />
          </Hints>
        </div>
      ) : (
        <p>У сценария нет полей запуска. Добавить их: «Настройка», блок «Что задают при запуске».</p>
      )}
      {lack !== undefined && <p className="sub">Чтобы запустить, заполнить «{lack}»</p>}
    </Dialog>
  );
}

function DropDialog({ what, id }: { what: "dropScenario" | "dropPart"; id: string }) {
  const { scenarios, parts, runs } = useWork();
  const { whole, part } = useNouns();
  const { page, open } = usePage();
  const isScenario = what === "dropScenario";
  const name = (isScenario ? scenarios : parts).find((x) => x.id === id)?.name ?? "";
  const live = runs.filter((r) => isScenario && r.scenario === id && r.state === "now").length;
  return (
    <Confirm
      danger
      count={1}
      title={`Удалить ${(isScenario ? whole : part).acc}?`}
      action="Удалить"
      warn={
        live
          ? `Сейчас идут запуски: ${live}. Удаление их не останавливает. Чтобы остановить, отменить их на вкладке «Запуски».`
          : undefined
      }
      onConfirm={() => {
        drafts.setState((d) => ({ gone: [...d.gone, id] }));
        if ("id" in page && page.id === id) open({ type: isScenario ? "overview" : "library" });
        toast(`«${name}»: удалено`);
      }}
      onClose={close}
    >
      <p>
        {isScenario
          ? `«${name}»: система удалит сценарий и список его запусков. Задания останутся.`
          : `«${name}»: система удалит задание. Пакет и его команды останутся.`}
      </p>
    </Confirm>
  );
}

function DropPackDialog({ id }: { id: string }) {
  const { packs } = useWork();
  const p = packs.find((x) => x.id === id);
  if (!p) return null;
  const name = `${p.pack} ${p.version}`;
  return (
    <Confirm
      danger
      count={1}
      title="Удалить пакет?"
      action="Удалить"
      onConfirm={() => {
        dropPack(id);
        toast(`${name}: удалено`);
      }}
      onClose={close}
    >
      <p>
        Сервер удалит пакет «{name}» во всех его средах. Команды этого пакета ({p.commands}) нельзя будет выбрать в
        заданиях. Другие версии останутся.
      </p>
    </Confirm>
  );
}

const NAME = /^(.+?)-v?(\d+(?:\.\d+)+)\.(?:tar\.gz|tgz|zip)$/i;
/** «Установить пакет…»: архив и среды, в которых он нужен. */
function InstallDialog() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { commands, packs } = useWork();
  const [file, setFile] = useState<File | null>(null);
  const [places, setPlaces] = useState<readonly string[]>([PLACES[0] ?? ""]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const named = file && NAME.exec(file.name);
  const [, pack = "", version = ""] = named ?? [];
  const install = async () => {
    if (!file || !named) return;
    setBusy(true);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
    const sha = [...hash.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
    setBusy(false);
    const same = commands.find((c) => c.pack === pack && c.version === version);
    if (same) {
      setError(
        same.sha === sha
          ? `${pack} ${version} уже установлен`
          : `${pack} ${version} уже установлен с другим содержимым. Выбрать архив с новой версией`,
      );
      return;
    }
    // Прототип архив не читает: команды — как у прежней версии, у нового пакета — одна
    // Список пакетов начинается с новой версии
    const last = packs.find((p) => p.pack === pack);
    const latest = commands.filter((c) => packId(c) === last?.id);
    const made: Command[] = latest.length
      ? latest.map((c) => ({ ...c, version, sha }))
      : [{ command: "run", pack, version, sha, outcomes: ["ok", "failed"], inputs: [] }];
    const next = made.map(({ command, outcomes, inputs }) => ({ command, pack, version, sha, outcomes, inputs }));
    drafts.setState((d) => ({
      installed: [...d.installed, ...next],
      places: { ...d.places, [packId({ pack, version })]: PLACES.filter((x) => places.includes(x)) },
    }));
    close();
    toast(`${pack} ${version} установлен. Команд: ${new Set(next.map(commandId)).size}`);
  };
  return (
    <Dialog
      firm
      title="Установить пакет"
      onClose={close}
      foot={
        <>
          <Button onClick={close}>Отменить</Button>
          <Button primary disabled={!named || !places.length || busy} onClick={() => void install()}>
            Установить
          </Button>
        </>
      }
    >
      {error && (
        <div className="nt err" role="alert">
          {error}
        </div>
      )}
      <div className="wk-file">
        <Button small onClick={() => input.current?.click()}>
          Выбрать архив…
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          aria-label="Архив пакета"
          accept=".tar.gz,.tgz,.zip"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError("");
            e.target.value = "";
          }}
        />
        <span className="sub">{file ? file.name : "Архив .tar.gz, .tgz или .zip"}</span>
      </div>
      {named && (
        <p>
          Пакет <b>{pack}</b>, версия <b>{version}</b>
        </p>
      )}
      {file && !named && (
        <div className="nt err" role="alert">
          Имя архива должно содержать имя и версию пакета: agt-tools-0.4.0.tar.gz
        </div>
      )}
      <fieldset className="wk-places">
        <legend>В каких средах установить</legend>
        {PLACES.map((p, i) => (
          <label key={p} htmlFor={`${id}${i}`}>
            <input
              id={`${id}${i}`}
              type="checkbox"
              checked={places.includes(p)}
              onChange={() => setPlaces(places.includes(p) ? places.filter((x) => x !== p) : [...places, p])}
            />{" "}
            {p}
          </label>
        ))}
      </fieldset>
      <p className="sub">
        Система проверит архив и установит его на серверы выбранных сред. Готовые задания останутся на прежней версии.
      </p>
    </Dialog>
  );
}
