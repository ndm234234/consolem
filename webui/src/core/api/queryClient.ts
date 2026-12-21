import {
  QueryClient,
  QueryObserver,
  type DefaultError,
  type InvalidateOptions,
  type InvalidateQueryFilters,
  type Query,
  type QueryExecuteOptions,
  type QueryKey,
} from "@tanstack/react-query";

/** Кэш данных сервера: чтение, которое ждут или пометили устаревшим, не теряется, когда экран закрыли. */
export class ConsoleQueryClient extends QueryClient {
  /** Записи, которые пометили устаревшими, пока их читают без экрана */
  readonly #late = new WeakSet<Query>();

  /**
   * Кто ждёт ответа через client.query(), держит чтение наравне с экраном.
   *
   * Чтение, которое берёт signal, TanStack Query отменяет, когда уходит последний useQuery; о ждущих client.query() он
   * не знает, и отмена доставалась им. Внешний запрос (queryFn с client.query внутри) принимал её за свою и оставался
   * в pending навсегда, а если данные уже были — молча получал прежние.
   */
  override query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(options: QueryExecuteOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey, TPageParam>): Promise<TData> {
    const answer = super.query(options);
    // Ответ уже в кэше: держать нечего
    if (this.getQueryState(options.queryKey)?.fetchStatus === "idle") return answer;
    // Только держит: сам не читает, и общее обновление его не считает. Свой staleTime — чтобы "static" ждущего
    // не закрыл запись от обновлений
    const hold = new QueryObserver(this, { ...options, enabled: false, staleTime: Infinity });
    return answer.finally(hold.subscribe(() => undefined));
  }

  /**
   * Запись пометили, пока её читают без экрана, — после ответа помечаем снова.
   *
   * Ответ снимает пометку, хотя мог уйти раньше события: экран открылся бы с прежними данными и считал их свежими.
   * Запись с экраном TanStack Query сам читает заново.
   */
  override invalidateQueries<TKey extends QueryKey = QueryKey>(
    filters?: InvalidateQueryFilters<TKey>,
    options?: InvalidateOptions,
  ): Promise<void> {
    for (const query of this.getQueryCache().findAll(filters)) {
      if (query.state.fetchStatus === "idle" || query.isActive() || this.#late.has(query)) continue;
      this.#late.add(query);
      const again = () => {
        this.#late.delete(query);
        void super.invalidateQueries({ queryKey: query.queryKey, exact: true });
      };
      // Чтение уже идёт: fetch() отдаёт его же
      query.fetch().then(again, again);
    }
    return super.invalidateQueries(filters, options);
  }
}
