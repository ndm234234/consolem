import { useKept } from "../../core/kept";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { createAction } from "../../core/api/action";
import { checkExport, createExport, getExportGrant, getExportReference, listUnits } from "../../core/api/gen/contract";
import type { Export, ExportCheck, ExportCreate, ExportReference, Problem } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { upsertExport } from "./exports";
import { isFrame, NO_REFERENCE, numberProblems, tabOfField, toRequest, type Order, type TabId } from "./order";
import { useErrorText } from "./useErrorText";

const PAUSE = 250;

export const REFERENCE = { queryKey: ["export", "reference"], queryFn: () => getExportReference() };
export const useReference = () => useQuery(REFERENCE);

const RETRY_MS = 5000;
/** Справочник для заказа. Не прочитался — пустой: заказ заполняют, пока консоль читает его снова. */
export function useOrderReference(): ExportReference | undefined {
  const { data, isError } = useQuery({
    ...REFERENCE,
    refetchInterval: (query) => query.state.status === "error" && RETRY_MS,
  });
  return data ?? (isError ? NO_REFERENCE : undefined);
}

function useGrant(uids: readonly string[]) {
  const { can } = useSystem();
  const ids = uids.join(",");
  return useQuery({
    queryKey: ["export", "grant", ids],
    enabled: can("getExportGrant"),
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: () => getExportGrant(ids ? { ids } : {}),
  }).data;
}

/** Правка идёт — значение прежнее; остановилась — новое. */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, PAUSE);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return settled;
}

/** Проверка заказа без запуска: ошибки, оценка и имена файлов даёт сервер. */
function useCheck(order: Order, reference: ExportReference): ExportCheck | undefined {
  const { can, feature } = useSystem();
  const body = useSettled(JSON.stringify(toRequest(order, reference, feature)));
  // Камеру только выбрали: остановившийся заказ ещё без неё
  const settled = (JSON.parse(body) as ReturnType<typeof toRequest>).cameras.length > 0;
  return useQuery({
    queryKey: ["export", "check", body],
    enabled: order.cameras.length > 0 && settled && can("checkExport"),
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ExportCheck> => {
      try {
        return await checkExport(JSON.parse(body) as ReturnType<typeof toRequest>);
      } catch (e) {
        if (e instanceof ApiError && e.problem) return { ok: false, errors: [e.problem], transcode: false, files: [] };
        throw e;
      }
    },
  }).data;
}

export type How = "download" | "cloud" | "print";

interface Options {
  /** Имя, под которым помнят открытую вкладку */
  tabName?: string;
  order: Order;
  reference: ExportReference;
  onChange: (order: Order) => void;
  onDone: (job: Export) => void;
}
/** Заказ со всем, что о нём знает сервер. */
export function useOrder({ order, tabName, reference, onChange, onDone }: Options) {
  const { can, feature } = useSystem();
  const client = useQueryClient();
  const problemText = useProblemText();
  const [tab, setTab] = useKept<TabId>(tabName, "main");
  const [rejected, setRejected] = useState<{ order: Order; problem: Problem } | null>(null);
  const uids = order.cameras.map((c) => c.uid);
  const grant = useGrant(uids);
  const errorText = useErrorText(grant);
  const check = useCheck(order, reference);
  const units = useQuery({
    queryKey: ["export", "cameras", uids.join(",")],
    enabled: uids.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => (await listUnits({ ids: uids.join(",") })).items,
  }).data;
  const detectors = useQuery({
    queryKey: ["export", "detectors", ...uids],
    enabled: tab === "highlight" || order.detectorIds.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () =>
      Promise.all(
        uids.map(async (camera) => ({
          camera,
          items: (await listUnits({ parentId: camera, implements: "vms.detector/1", limit: 100 })).items,
        })),
      ),
  }).data;
  const [send] = useState(() => createAction<ExportCreate, Export>((body) => createExport(body)));
  const create = useMutation({
    mutationFn: (how: How) => {
      const request = toRequest(order, reference, feature);
      return send({
        ...request,
        ...(how === "cloud" && { destination: "cloud" }),
        ...(how === "print" && {
          format: "pdf",
          mode: "frame",
          ...(request.titles && { titles: { ...request.titles, overlay: "burned" } }),
        }),
      });
    },
    onSuccess: (job, how) => {
      upsertExport(client, job, how === "print");
      onDone(job);
    },
    onError: (e) => {
      const problem = e instanceof ApiError ? e.problem : null;
      toast(problem ? errorText(problem) : problemText(e));
      if (!problem?.field) return;
      setRejected({ order, problem });
      setTab(tabOfField(problem.field));
    },
  });

  const answered: Problem[] =
    rejected?.order === order ? [rejected.problem] : order.cameras.length ? (check?.errors ?? []) : [];
  // О числе консоль говорит сразу и точнее сервера: он назвал бы то же поле ещё раз
  const numbers = numberProblems(order, reference, feature);
  // Сервер, который поля не назвал, говорит о том же числе — только «запрос с ошибкой»
  const isSaid = (e: Problem) =>
    numbers.some((n) => n.field === e.field) || (numbers.length > 0 && !e.field && e.code === "VALIDATION_FAILED");
  const errors = [...numbers, ...answered.filter((e) => !isSaid(e))];
  const noName = order.name?.trim() === "";
  return {
    order,
    reference,
    set: (values: Partial<Order>) => {
      onChange({ ...order, ...values });
    },
    tab,
    setTab,
    grant,
    check,
    units: units ?? [],
    /** Детекторы камер заказа; undefined — ещё не прочитаны */
    detectors,
    frame: isFrame(order, reference),
    noName,
    errors,
    /** Ошибки поля и того, что внутри него */
    errorsAt: (field: string, exact = false) =>
      errors.filter((e) => e.field === field || (!exact && e.field?.startsWith(`${field}/`))),
    allowed: grant?.allowed !== false && can("createExport"),
    blocked: !order.cameras.length || errors.length > 0 || check?.ok === false || noName,
    create,
  };
}
export type Ordering = ReturnType<typeof useOrder>;
