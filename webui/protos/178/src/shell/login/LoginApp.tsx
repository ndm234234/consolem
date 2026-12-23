import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLanguage } from "../../core/i18n/language";
import type { PlaceProblem } from "../../core/place/place";
import { PlaceFailed } from "../PlaceFailed";
import { LoginI18n } from "./LoginI18n";
import { LoginPage } from "./LoginPage";

interface Props {
  queryClient: QueryClient;
  /** Место прочитано и сервер готов; отказ — почему нет */
  started: Promise<PlaceProblem | null>;
}
/**
 * Страница входа без консоли: окно на экране сразу, config.json и встроенный сервер догружаются под ним, и первый
 * запрос окна ждёт их. Экраны консоли до входа не загружены.
 */
export function LoginApp({ queryClient, started }: Props) {
  const lang = useLanguage();
  const [problem, setProblem] = useState<PlaceProblem | null>(null);
  useEffect(() => {
    void started.then(setProblem);
  }, [started]);
  return (
    <QueryClientProvider client={queryClient}>
      <LoginI18n code={lang}>{problem ? <PlaceFailed problem={problem} /> : <LoginPage started={started} />}</LoginI18n>
    </QueryClientProvider>
  );
}
