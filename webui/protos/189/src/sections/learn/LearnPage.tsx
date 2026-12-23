import { Fragment, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useLanguage } from "../../core/i18n/language";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Icon } from "../../ui/Icon";
import type { ChapterId } from "./chapters";
import { PlayButton } from "./PlayButton";
import { minutes, TOPICS } from "./topics";
import { findPlace, topicsOf, type Topic } from "./topicsOf";

export default function LearnPage() {
  const asked = useNav((s) => s.place.topic);
  const flash = useNav((s) => s.flash);
  const topics = topicsOf(useSystem());
  const { topic, chapter } = findPlace(topics, asked);
  if (topic && chapter) return <ChapterPage key={flash} topic={topic} id={chapter} />;
  const unknown = asked !== undefined && asked !== "home" && asked !== topic?.id;
  return topic ? (
    <TopicPage key={flash} topic={topic} unknown={unknown} />
  ) : (
    <HomePage topics={topics} unknown={unknown} />
  );
}

function HomePage({ topics, unknown }: { topics: Topic[]; unknown: boolean }) {
  const t = useT();
  const fact = (key: "safe" | "control" | "self") => (
    <div>
      <b>{t(`learn.fact.${key}`)}</b>
      <span className="sub">{t(`learn.fact.${key}.sub`)}</span>
    </div>
  );
  return (
    <>
      <Head title={t("learn.title")} icon />
      <div className="sc lrn">
        {unknown && <div className="nt">{t("learn.noTopic")}</div>}
        <p className="lrn-why">{t("learn.why")}</p>
        <div className="lrn-facts">
          {fact("safe")}
          {fact("control")}
          {fact("self")}
        </div>
        <div className="lrn-grid">
          {topics.map(({ id, chapters }) => (
            <div key={id} className="card lrn-topic">
              <Go to={id} className="as-link lrn-t">
                {t(`learn.t.${id}`)}
              </Go>
              <p className="sub">{t(`learn.t.${id}.why`)}</p>
              <div className="lrn-foot">
                <span className="sub">{t("learn.topicMeta", { n: chapters.length, min: minutes(chapters) })}</span>
                <PlayButton topic={id} chapter={null} label={t("learn.watch")} primary />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function TopicPage({ topic: { id, chapters }, unknown }: { topic: Topic; unknown: boolean }) {
  const t = useT();
  return (
    <>
      <Head title={t(`learn.t.${id}`)} crumbs={[["home", t("learn.title")]]}>
        <PlayButton topic={id} chapter={null} label={t("learn.watchTopic")} primary />
      </Head>
      <div className="sc lrn">
        {unknown && <div className="nt">{t("learn.noChapter")}</div>}
        <p className="lrn-why">{t(`learn.t.${id}.why`)}</p>
        <Meta>{t("learn.topicMeta", { n: chapters.length, min: minutes(chapters) })}</Meta>
        <div className="card">
          <table className="lrn-tbl">
            <colgroup>
              <col className="lrn-c1" />
              <col />
              <col className="lrn-c3" />
              <col className="lrn-c4" />
            </colgroup>
            <thead>
              <tr>
                <th>{t("learn.chapter")}</th>
                <th>{t("learn.goal")}</th>
                <th>{t("learn.time")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {chapters.map((c) => (
                <tr key={c}>
                  <td>
                    <Go to={c}>{t(`learn.t.${c}`)}</Go>
                  </td>
                  <td className="sub">{t(`learn.t.${c}.why`)}</td>
                  <td className="sub">{t("learn.min", { min: minutes([c]) })}</td>
                  <td>
                    <PlayButton topic={id} chapter={c} label={t("learn.watch")} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function ChapterPage({ topic, id }: { topic: Topic; id: ChapterId }) {
  const t = useT();
  const ru = useLanguage() === "ru";
  const { steps } = TOPICS[id];
  const at = topic.chapters.indexOf(id);
  const before = topic.chapters[at - 1];
  const after = topic.chapters[at + 1];
  const crumbs: Crumb[] = [
    ["home", t("learn.title")],
    [topic.id, t(`learn.t.${topic.id}`)],
  ];
  return (
    <>
      <Head title={t(`learn.t.${id}`)} crumbs={crumbs}>
        <PlayButton topic={topic.id} chapter={id} label={t("learn.watch")} primary />
      </Head>
      <div className="sc lrn">
        <p className="lrn-why">{t(`learn.t.${id}.why`)}</p>
        <Meta>{t("learn.chapterMeta", { n: steps.length, min: minutes([id]) })}</Meta>
        <div className="card">
          <div className="ch">{t("learn.steps")}</div>
          <ol className="lrn-steps">
            {steps.map((s, i) => (
              <li key={i}>{ru ? s.ru : s.en}</li>
            ))}
          </ol>
        </div>
        <div className="lrn-nav">
          {before ? <Go to={before}>‹ {t(`learn.t.${before}`)}</Go> : <span />}
          {after && <Go to={after}>{t(`learn.t.${after}`)} ›</Go>}
        </div>
      </div>
    </>
  );
}

type Crumb = [to: string, name: string];
interface HeadProps {
  title: string;
  crumbs?: Crumb[];
  icon?: boolean;
  children?: ReactNode;
}
function Head({ title, crumbs = [], icon = false, children }: HeadProps) {
  const linked = useNav((s) => s.flash) > 0;
  return (
    <div className="hd">
      {crumbs.length > 0 && (
        <div className="cr">
          {crumbs.map(([to, name]) => (
            <Fragment key={to}>
              <Go to={to}>{name}</Go>
              <span className="sub lrn-sep" aria-hidden="true">
                ›
              </span>
            </Fragment>
          ))}
          <span className="cr-it cr-last">
            <span className="cr-cur">{title}</span>
          </span>
        </div>
      )}
      <div className="hd-act">
        <h1 className={linked ? "hd-ti acc-flash" : "hd-ti"}>
          {icon && (
            <span className="hd-ic">
              <Icon name="graduation-cap" />
            </span>
          )}
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}

function Meta({ children }: { children: string }) {
  const t = useT();
  const ru = useLanguage() === "ru";
  return (
    <p className="sub lrn-meta">
      {children} · {t("learn.onDemo")}
      {!ru && ` · ${t("learn.inRussian")}`}
    </p>
  );
}

function Go({ to, className = "as-link", children }: { to: string; className?: string; children: ReactNode }) {
  const go = useNav((s) => s.go);
  return (
    <button type="button" className={className} onClick={() => go({ app: "learn", topic: to }, { link: true })}>
      {children}
    </button>
  );
}
