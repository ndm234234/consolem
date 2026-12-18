import { DirectionProvider } from "@base-ui/react/direction-provider";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Suspense } from "react";
import { I18n } from "../core/i18n/I18n";
import type { Refusal } from "../core/learn/isolate";
import { findLanguage } from "../core/i18n/languages";
import { useLanguage } from "../core/i18n/language";
import { SystemProvider } from "../core/kinds/SystemProvider";
import { Live } from "../core/units/Live";
import { Console } from "./Console";
import type { PlaceProblem } from "../core/place/place";
import { LearnRefused } from "./LearnRefused";
import { LoginPage } from "./login/LoginPage";
import { loginShown } from "./login/stub";
import { PlaceFailed } from "./PlaceFailed";
import { StartError } from "./StartError";

interface Props {
  queryClient: QueryClient;
  /** config.json не прочитан или учебные данные не загрузились */
  problem: PlaceProblem | null;
  refusal: Refusal | null;
}
export function App({ queryClient, problem, refusal }: Props) {
  const lang = useLanguage();
  return (
    <QueryClientProvider client={queryClient}>
      <I18n code={lang}>
        <StartError>
          {/* Прототип 177: ?login — окно входа вместо консоли (заглушка до пути входа в контракте) */}
          {loginShown() ? (
            <LoginPage />
          ) : problem ? (
            <PlaceFailed problem={problem} />
          ) : refusal ? (
            <LearnRefused why={refusal} />
          ) : (
            <Suspense>
              <DirectionProvider direction={findLanguage(lang).dir}>
                <SystemProvider>
                  <Live>
                    <Console />
                  </Live>
                </SystemProvider>
              </DirectionProvider>
            </Suspense>
          )}
        </StartError>
      </I18n>
    </QueryClientProvider>
  );
}
