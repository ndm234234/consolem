import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Cameras } from "./Cameras";
import { Card, Errors, Labelled, LateInput } from "./fields";
import { canGlue, formatOf } from "./order";
import { Periods } from "./Periods";
import type { Ordering } from "./useOrder";

export function MainTab({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const { order, grant, errorsAt } = ordering;
  const takesPassword = useTakesPassword(ordering);
  return (
    <>
      {/* Наверху: до поля «Пароль» на небольшом экране надо прокрутить, а кнопка заказа видна сразу */}
      {order.hadPassword !== "no" && takesPassword && (
        <div className="nt bk-warn" style={{ marginBlock: "0 12px" }}>
          {t(order.hadPassword === "yes" ? "exp.hadPassword" : "exp.hadPassword.unknown")}
        </div>
      )}
      <Cameras ordering={ordering} />
      {!order.live && <Periods ordering={ordering} />}
      <FileCard ordering={ordering} />
      <Areas ordering={ordering} />
      {(grant?.supervisorRequired === true || errorsAt("/supervisor").length > 0 || order.supervisor.login) && (
        <Supervisor ordering={ordering} />
      )}
    </>
  );
}

/** Файл этого заказа можно закрыть паролем. */
function useTakesPassword({ order, reference, grant }: Ordering): boolean {
  const { feature } = useSystem();
  const format = formatOf(order, reference);
  return (
    feature("exportPassword") &&
    !!format &&
    format.password !== "none" &&
    !(grant?.privacyForced && grant.refusal !== undefined)
  );
}

function FileCard({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const { feature } = useSystem();
  const { order, set, reference, grant, check, errorsAt, noName } = ordering;
  const format = formatOf(order, reference);
  // Кадр архива и видео — разные возможности; живой кадр открывают только с exportLiveFrame
  const declared = (kind: string) => order.live || feature(kind === "video" ? "exportVideo" : "exportFrame");
  const formats = reference.formats.filter(
    (f) => f.entries.includes(order.live ? "live" : "archive") && declared(f.kind),
  );
  const glue = canGlue(order, reference, feature);
  const files = order.cameras.length > 1 && !(glue && order.single) ? (check?.files ?? []) : [];
  const ownName = check?.files[0]?.name.replace(/\.[^.]+$/, "") ?? "";
  const passwordErrors = errorsAt("/password");
  const hasPassword = useTakesPassword(ordering);
  return (
    <Card title={t("exp.file")}>
      <div className="g">
        <Labelled label={t("exp.format")}>
          {(id) => (
            <select
              id={id}
              value={order.format}
              onChange={(e) => {
                set({ format: e.target.value });
              }}
            >
              {(["video", "frame"] as const).map((kind) => {
                const own = formats.filter((f) => f.kind === kind);
                return (
                  own.length > 0 && (
                    <optgroup key={kind} label={t(`exp.kind.${kind}`)}>
                      {own.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.id.toUpperCase()}
                        </option>
                      ))}
                    </optgroup>
                  )
                );
              })}
            </select>
          )}
        </Labelled>
        <div>
          {glue && (
            <>
              <label>{t("exp.oneFile")}</label>
              <div className="ln ln-sw" style={{ padding: "4px 0" }}>
                <button
                  type="button"
                  className={order.single ? "sw on" : "sw"}
                  role="switch"
                  aria-checked={order.single}
                  aria-label={t("exp.oneFile")}
                  onClick={() => {
                    set({ single: !order.single });
                  }}
                />
                <div>{t("exp.glue", { n: order.cameras.length })}</div>
              </div>
            </>
          )}
        </div>
        <Labelled label={t("exp.name")} wide>
          {(id) => (
            <>
              <input
                id={id}
                aria-invalid={noName}
                value={order.name ?? ownName}
                onChange={(e) => {
                  set({ name: e.target.value });
                }}
              />
              {noName ? (
                <p className="exp-err">{t("exp.noName")}</p>
              ) : (
                files.length > 0 && (
                  <p className="sub">
                    {files
                      .slice(0, 2)
                      .map((f) => f.name)
                      .join(", ")}
                    {files.length > 2 && ` ${t("exp.more", { n: files.length - 2 })}`}
                  </p>
                )
              )}
              <Errors ordering={ordering} list={errorsAt("/name")} />
            </>
          )}
        </Labelled>
        {hasPassword ? (
          <Labelled label={t("exp.password")} required={grant?.passwordRequired === true && t("exp.required")}>
            {(id) => (
              <>
                <input
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  value={order.password}
                  onChange={(e) => {
                    set({ password: e.target.value });
                  }}
                />
                {passwordErrors.length ? (
                  <Errors ordering={ordering} list={passwordErrors} />
                ) : (
                  <p className="sub">
                    {t(order.password && format?.password === "zip" ? "exp.zipNote" : "exp.passwordNote")}
                  </p>
                )}
              </>
            )}
          </Labelled>
        ) : (
          <div />
        )}
        <Labelled label={t("exp.comment")}>
          {(id) => (
            <textarea
              id={id}
              rows={2}
              style={{ width: "100%", resize: "vertical" }}
              value={order.comment}
              onChange={(e) => {
                set({ comment: e.target.value });
              }}
            />
          )}
        </Labelled>
      </div>
      <Errors ordering={ordering} list={[...errorsAt("/format"), ...errorsAt("/singleFile")]} />
    </Card>
  );
}

/** Область кадра выделяют на видео камеры; здесь её можно снять. */
function Areas({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const { order, set, units } = ordering;
  return order.cameras.map(
    ({ uid, area }) =>
      area && (
        <div key={uid} className="nt exp-area-nt">
          <b>{t("exp.area")}</b> {"—"}{" "}
          {t("exp.areaIs", {
            x: units.find((u) => u.uid === uid)?.name ?? uid,
            w: Math.round(area.w * 100),
            h: Math.round(area.h * 100),
          })}{" "}
          <button
            type="button"
            className="lk"
            onClick={() => {
              set({ cameras: order.cameras.map((c) => (c.uid === uid ? { uid } : c)) });
            }}
          >
            {t("exp.wholeFrame")}
          </button>
        </div>
      ),
  );
}

/** Поля уходят на проверку, когда из них вышли: неполный пароль мог бы запереть учётную запись. */
function Supervisor({ ordering }: { ordering: Ordering }) {
  const t = useT();
  const { order, set, errorsAt } = ordering;
  const { supervisor } = order;
  const errors = errorsAt("/supervisor");
  return (
    <Card title={t("exp.supervisor")}>
      <div className="g">
        <Labelled label={t("exp.supervisorLogin")} required={t("exp.required")}>
          {(id) => (
            <LateInput
              id={id}
              autoComplete="off"
              value={supervisor.login}
              onDone={(login) => {
                set({ supervisor: { ...supervisor, login } });
                return true;
              }}
            />
          )}
        </Labelled>
        <Labelled label={t("exp.password")}>
          {(id) => (
            <LateInput
              id={id}
              type="password"
              autoComplete="off"
              value={supervisor.password}
              onDone={(password) => {
                set({ supervisor: { ...supervisor, password } });
                return true;
              }}
            />
          )}
        </Labelled>
      </div>
      {errors.length ? <Errors ordering={ordering} list={errors} /> : <p className="sub">{t("exp.supervisorNote")}</p>}
    </Card>
  );
}
