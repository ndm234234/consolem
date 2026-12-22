import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { toast } from "../../../ui/toasts";
import { PageHead } from "../parts";
import { AiAccountsSection } from "./AiAccountsSection";
import { fetchAssistantConfig, fetchInferModels, isDemoMode, saveAssistantConfig, useDemoSnapshot } from "./api";
import { AssistantSection } from "./AssistantSection";
import { GitAccountsSection } from "./GitAccountsSection";
import { SkillFilesSection } from "./SkillFilesSection";
import type { AssistantConfigInput } from "./types";
import { useAgentWrites, useAiAccounts, useGitAccounts, useSkills } from "./units";
import "./agt.css";

/** «Учётные записи»: с чем работают агенты. Карточка есть, только если система объявила её вид. */
export function AgtSettingsPage() {
  const t = useT();
  const problemText = useProblemText();
  const ai = useAiAccounts();
  const git = useGitAccounts();
  const skills = useSkills();
  const writes = useAgentWrites();
  const assistant = useAssistant();

  const lists = [ai, git, skills];
  const head = <PageHead title={t("agt.settings.title")} sub={t("agt.settings.sub")} />;
  if (lists.some((l) => l.loading) || assistant.loading)
    return (
      <>
        {head}
        <div className="sc" aria-busy="true" />
      </>
    );
  const failed = lists.find((l) => l.error)?.error;
  // Кнопки строки: своего места для отказа у них нет
  const say = (work: Promise<void>) => work.catch((e: unknown) => void toast(problemText(e)));
  const remove = (unit: { uid: string; version: string }) => say(writes.remove(unit));
  return (
    <>
      {head}
      <div className="sc">
        <div className="agt-stack">
          {failed !== undefined && (
            <div className="nt err" role="alert">
              {t("agt.settings.unread", { reason: problemText(failed) })}
            </div>
          )}
          {lists.every((l) => !l.known) && <div className="nt">{t("agt.settings.none")}</div>}
          {ai.known && (
            <AiAccountsSection
              accounts={ai.items}
              onCreate={writes.createAi}
              onUpdate={writes.patchAi}
              onToggle={(a) => say(writes.patchAi(a, { enabled: !a.enabled }))}
              onDelete={remove}
              onProbe={writes.check}
            />
          )}
          {git.known && (
            <GitAccountsSection
              accounts={git.items}
              onCreate={writes.createGit}
              onUpdate={writes.patchGit}
              onDelete={remove}
              onTest={(uid, repo) => writes.check(uid, repo ? { repo } : {})}
            />
          )}
          {assistant.config && (
            <AssistantSection
              config={assistant.config}
              aiAccounts={ai.items}
              inferModels={assistant.models}
              onSave={assistant.save}
            />
          )}
          {skills.known && (
            <SkillFilesSection
              files={skills.items}
              onCreate={writes.createSkill}
              onUpdate={writes.patchSkill}
              onDelete={remove}
            />
          )}
        </div>
      </div>
    </>
  );
}

/** ЗАГЛУШКА: настройки Ассистента. В контракте их нет: профиль модели снят вместе с 0.86.0. */
function useAssistant() {
  const client = useQueryClient();
  const demo = isDemoMode();
  const snap = useDemoSnapshot();
  const config = useQuery({
    queryKey: ["agt", "assistant-config"],
    queryFn: fetchAssistantConfig,
    enabled: !demo,
    retry: false,
  });
  const models = useQuery({
    queryKey: ["agt", "infer-models"],
    queryFn: fetchInferModels,
    enabled: !demo,
    retry: false,
  });
  return {
    loading: !demo && config.isPending,
    config: demo ? snap.assistantConfig : config.data,
    models: demo ? snap.inferModels : (models.data ?? []),
    save: async (input: AssistantConfigInput, version?: string) => {
      await saveAssistantConfig(input, version);
      if (!demo) await client.invalidateQueries({ queryKey: ["agt", "assistant-config"] });
    },
  };
}
