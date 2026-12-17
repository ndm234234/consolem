import { useVirtualizer } from "@tanstack/react-virtual";
import { useDeferredValue, useRef } from "react";
import type { DiscoveryCandidate, DiscoveryCandidateCategory } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { matches as hasWords } from "../../ui/pages";
import { FindBox } from "./FindBox";
import { FoundCard } from "./FoundCard";
import { FoundFilter, NO_FILTER, passes, type FoundFilterState } from "./FoundFilter";
import { SearchState } from "./SearchState";
import { editAdd, useAdd, useAddKept } from "./store";
import { TabFoot } from "./TabFoot";
import { editCandidate, useFound } from "./useFound";
import { useDiscovery } from "./useDiscovery";
import type { Facts } from "./useFacts";
import { useView, ViewMenu } from "./ViewMenu";

const CATEGORIES: readonly DiscoveryCandidateCategory[] = ["ip", "acfa", "textEvent"];

/** Вкладка «В сети»: что нашёл поиск. */
export function FoundTab({ facts }: { facts: Facts }) {
  const t = useT();
  const start = useAdd((s) => s.server);
  const [asked, setServer] = useAddKept("net.server", start);
  // Сервера нет в списке (не в домене, не виден) — для окна это весь домен. Список ещё читается — верим
  const server = !facts.servers.length || facts.servers.some((s) => s.uid === asked) ? asked : "";
  const [category, setCategory] = useAddKept<DiscoveryCandidateCategory>("net.category", "ip");
  // Идёт чужой поиск: окно показывает его сервер и категорию, как старая
  const search = useDiscovery(facts.domainId, { ...(asked && { serverId: asked }), category }, (at) => {
    setServer(at.serverId);
    setCategory(at.category);
    toast(t("add.foreignSearch"));
  });
  const candidates = search.data?.candidates ?? [];
  const { rows, deviceOf, put, isFree } = useFound(facts, candidates, server, true);

  const marked = useAdd((s) => s.marked);
  const [typed, setTyped] = useAddKept("net.q", "");
  const query = useDeferredValue(typed);
  const [filter, setFilter] = useAddKept<FoundFilterState>("net.filter", NO_FILTER);
  const [filtering, setFiltering] = useAddKept("net.filtering", false);
  const [only, setOnly] = useAddKept("net.only", false);
  const [view, setView] = useView();

  // Название — то, что ввёл человек, как в старой; имя, которое назвало устройство, поиск не смотрит
  const fits = (words: string, c: DiscoveryCandidate) =>
    hasWords(words, c.ip, c.vendor, c.model, deviceOf(c).name, c.mac, c.mac.replace(/[^a-f0-9]/gi, ""));
  const worded = rows.filter((c) => fits(query, c));
  const onlyOn = only && marked.size > 0;
  const listed = worded.filter((c) => passes(filter, c));
  const shown = worded.filter((c) => passes(filter, c) && (!onlyOn || marked.has(c.id)));
  const free = shown.filter(isFree);
  const picked = free.filter((c) => marked.has(c.id));
  const hot = Object.keys(filter.picked).length > 0 || (filter.from + filter.to).trim() !== "";
  const all = free.length > 0 && picked.length === free.length;
  // Скрытое отбором в план не уйдёт: отметку с него снимаем
  const narrow = (words: string, next: FoundFilterState) => {
    setTyped(words);
    setFilter(next);
    const left = rows.filter((c) => fits(words, c) && passes(next, c)).map((c) => c.id);
    editAdd({ marked: new Set(left.filter((id) => marked.has(id))) });
  };
  const mark = (ids: readonly string[], on: boolean) =>
    editAdd({ marked: new Set([...[...marked].filter((id) => !ids.includes(id)), ...(on ? ids : [])]) });

  const scroll = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: shown.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 108,
    getItemKey: (i) => shown[i]?.id ?? i,
    overscan: 4,
  });
  const items = list.getVirtualItems();
  return (
    <>
      <div className="plan-left-body">
        <div className="dev-wrap">
          <div className="dev-search-head">
            <div className="dev-toolbar">
              <div className="dev-where">
                <label className="dev-where-f">
                  <span>{t("add.where.server")}</span>
                  <select value={server} onChange={(e) => setServer(e.target.value)}>
                    <option value="">{t("add.where.all")}</option>
                    {facts.servers.map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dev-where-f">
                  <span>{t("add.where.category")}</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(CATEGORIES.find((c) => c === e.target.value) ?? "ip")}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t(`add.category.${c}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="sub dev-where-hint">{t(server ? "add.where.one" : "add.where.each")}</span>
              </div>
              <div className="dev-toolbar-row">
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = picked.length > 0 && !all;
                  }}
                  aria-label={t("add.markAll")}
                  title={onlyOn ? t("add.markAllOff") : undefined}
                  checked={all}
                  disabled={!free.length || onlyOn}
                  onChange={() =>
                    mark(
                      free.map((c) => c.id),
                      !all,
                    )
                  }
                />
                <span className="dev-list-head-spacer" aria-hidden />
                <FindBox
                  value={typed}
                  placeholder={t("add.findFound")}
                  title={t("add.findHint")}
                  onChange={(words) => narrow(words, filter)}
                  marked={picked.length}
                  only={only}
                  onOnly={setOnly}
                  all={t("add.showAll")}
                  some={t("add.showMarked", { n: picked.length })}
                >
                  <button
                    type="button"
                    className={["sq-focus", filtering && "on", hot && "hot"].filter(Boolean).join(" ")}
                    title={t(hot ? "add.filterOn" : "add.filter")}
                    aria-label={t(hot ? "add.filterOn" : "add.filter")}
                    aria-expanded={filtering}
                    onClick={() => setFiltering(!filtering)}
                  >
                    <Icon name="funnel" />
                  </button>
                </FindBox>
                <div className="dev-toolbar-actions">
                  <button
                    type="button"
                    className="ch-act"
                    title={t(search.busy ? "add.stopHint" : "add.refreshHint")}
                    onClick={() => {
                      if (search.busy) search.stop();
                      // Искали на сервере, которого в списке нет, а в поле — весь домен: там и искать
                      else if (asked === server) search.start();
                      else setServer(server);
                    }}
                  >
                    <Icon name={search.busy ? "square" : "refresh-cw"} />
                    {t(search.busy ? "add.stop" : "add.refresh")}
                  </button>
                  {rows.length > 0 && <ViewMenu view={view} onChange={setView} />}
                </div>
              </div>
              {!filtering && (
                <FoundFilter
                  folded
                  filter={filter}
                  items={worded}
                  shown={listed.length}
                  onChange={(next) => narrow(typed, next)}
                />
              )}
              <SearchState search={search} n={candidates.length} />
            </div>
          </div>
          <div className="dev-list-area">
            {filtering && (
              <aside className="dev-filt-side dfs-in" aria-label={t("add.filter")}>
                <FoundFilter
                  filter={filter}
                  items={worded}
                  shown={listed.length}
                  onChange={(next) => narrow(typed, next)}
                />
              </aside>
            )}
            <div className="dev-results-scroll" ref={scroll}>
              <div className="dev-results" style={{ height: list.getTotalSize(), display: "block" }}>
                <div style={{ transform: `translateY(${items[0]?.start ?? 0}px)` }}>
                  {items.map(({ index, key }) => {
                    const c = shown[index];
                    return (
                      c && (
                        <div key={key} data-index={index} ref={list.measureElement} style={{ paddingBlockEnd: 5 }}>
                          <FoundCard
                            candidate={c}
                            device={deviceOf(c)}
                            facts={facts}
                            serverId={server}
                            view={view}
                            marked={marked.has(c.id)}
                            onMark={(on) => mark([c.id], on)}
                            onChange={(d) => editCandidate(c.id, d)}
                            onPut={() => put([c])}
                          />
                        </div>
                      )
                    );
                  })}
                </div>
              </div>
              <Below search={search} shown={shown.length} total={candidates.length} />
            </div>
          </div>
        </div>
      </div>
      <TabFoot>
        <Button
          primary
          disabled={!picked.length}
          title={picked.length ? undefined : t("add.markFirst")}
          onClick={() => put(picked)}
        >
          {t("add.toPlanN", { n: picked.length })}
        </Button>
      </TabFoot>
    </>
  );
}

/** Под списком: поиск идёт или почему список пуст. */
function Below({ search, shown, total }: { search: ReturnType<typeof useDiscovery>; shown: number; total: number }) {
  const t = useT();
  const progress = search.data?.progress ?? 0;
  const spin = <span className="dev-spin" aria-hidden />;
  if (shown)
    return (
      search.busy && (
        <div className="dev-searching-note">
          {spin} {t("add.searchGoes", { progress })}
        </div>
      )
    );
  if (search.busy)
    return (
      <div className="dev-empty dev-empty-search">
        {spin}
        {t("add.searchFirst", { progress })}
      </div>
    );
  return (
    <div className="dev-empty">
      {t(search.error ? "add.searchNot" : total ? "add.filteredOut" : "add.nothingFound")}
    </div>
  );
}
