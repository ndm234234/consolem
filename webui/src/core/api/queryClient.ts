import {
  hashKey,
  QueryClient,
  QueryObserver,
  type DefaultError,
  type InvalidateOptions,
  type InvalidateQueryFilters,
  type Query,
  type QueryExecuteOptions,
  type QueryKey,
} from "@tanstack/react-query";

/** Кэш данных сервера: чтение, которого ждут, не отменяется вместе с экраном, а пометка во время чтения не теряется. */
export class ConsoleQueryClient extends QueryClient {
  /** Запись → её чтение, которое пометили на ходу: ответ в пути мог уйти раньше пометки */
  readonly #late = new WeakMap<Query, Promise<unknown>>();

  /**
   * Кто ждёт ответа через client.query(), держит чтение наравне с экраном.
   *
   * Чтение, которое берёт signal, TanStack Query отменяет, когда уходит последний useQuery; о ждущих client.query() он
   * не знает, и отмена доставалась им. Внешний запрос (queryFn с client.query внутри) принимал её за свою и оставался
   * в pending навсегда, а если данные уже были — молча получал прежние.
   *
   * Чтение, которое пометили на ходу, ответом не служит: дожидаемся его конца и спрашиваем снова. Кому хватает того,
   * что в кэше ("static"), не ждёт.
   */
  override query<
    TQueryFnData,
    TError = DefaultError,
    TData = TQueryFnData,
    TQueryData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(options: QueryExecuteOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey, TPageParam>): Promise<TData> {
    const hash = hashKey(options.queryKey);
    const running = this.getQueryCache().get(hash);
    const late = running && this.#late.get(running);
    if (late && (options.staleTime !== "static" || running.state.data === undefined)) {
      const again = () => this.query(options);
      return late.then(again, again);
    }
    const answer = super.query(options);
    // Ответ уже в кэше: держать нечего
    if (this.getQueryCache().get(hash)?.state.fetchStatus === "idle") return answer;
    // Только держит: сам не читает, и общее обновление его не считает. Свой staleTime — чтобы "static" ждущего
    // не закрыл запись от обновлений
    const hold = new QueryObserver(this, { ...options, enabled: false, staleTime: Infinity });
    return answer.finally(hold.subscribe(() => undefined));
  }

  /**
   * Пометка во время чтения не теряется: после ответа помечаем снова, один раз на чтение.
   *
   * Ответ снимает пометку, хотя мог уйти раньше события: данные остались бы прежними, а считались свежими. TanStack
   * Query начинает заново не всякое чтение: первое, чтение без экрана и то, которое просили дочитать
   * (cancelRefetch: false), идут дальше.
   */
  override invalidateQueries<TKey extends QueryKey = QueryKey>(
    filters?: InvalidateQueryFilters<TKey>,
    options?: InvalidateOptions,
  ): Promise<void> {
    // До общей пометки: вложенное чтение, которое она начнёт, уже не должно брать прежний ответ
    for (const query of this.getQueryCache().findAll(filters)) if (query.promise) this.#readAgain(query, query.promise);
    return super.invalidateQueries(filters, options);
  }

  #readAgain(query: Query, read: Promise<unknown>) {
    if (this.#late.get(query) === read) return;
    this.#late.set(query, read);
    const again = () => {
      if (this.#late.get(query) === read) this.#late.delete(query);
      // Чтение начали заново: новый ответ пометку уже учёл
      if (!query.promise) void super.invalidateQueries({ queryKey: query.queryKey, exact: true });
    };
    read.then(again, again);
  }
}
