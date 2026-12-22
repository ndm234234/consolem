import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { toast } from "../../../ui/toasts";
import { Card, PageHead } from "../parts";
import { ApiError } from "../../../core/api/problem";
import { AiAccountsSection } from "./AiAccountsSection";
import { fetchAssistantConfig, fetchInferModels, isDemoMode, saveAssistantConfig, useDemoSnapshot } from "./api";
import { AssistantSection } from "./AssistantSection";
import { GitAccountsSection } from "./GitAccountsSection";
import { SkillFilesSection } from "./SkillFilesSection";
import type { AssistantConfigInput } from "./types";
import { AGENT, ChangedMeanwhile, useAgentWrites, useAiAccounts, useGitAccounts, useSkills } from "./units";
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
  const head = (
    <PageHead
      title={t("agt.settings.title")}
      sub={t(assistant.config ? "agt.settings.subAssistant" : "agt.settings.sub")}
    />
  );
  if (lists.some((l) => l.loading) || assistant.loading)
    return (
      <>
        {head}
        <div className="sc" aria-busy="true" />
      </>
    );
  // Кнопки строки: своего места для отказа у них нет
  const say = (work: Promise<void>) =>
    work.catch((e: unknown) => void toast(e instanceof ChangedMeanwhile ? t("agt.settings.changed") : problemText(e)));
  const remove = (profile: (typeof AGENT)[keyof typeof AGENT]) => (uid: string, name: string) =>
    say(writes.remove(profile, uid).then(() => void toast(t("delete.done", { label: `«${name}»` }))));
  return (
    <>
      {head}
      <div className="sc">
        <div className="agt-stack">
          {lists.every((l) => !l.known) && <div className="nt">{t("agt.settings.none")}</div>}
          {ai.known && (
            <AiAccountsSection
              accounts={ai.items}
              unread={ai.error}
              canCreate={ai.canCreate}
              rights={ai.rights}
              onCreate={writes.createAi}
              onUpdate={writes.patchAi}
              onToggle={(a) => say(writes.patchAi(a, { enabled: !a.enabled }))}
              onDelete={remove(AGENT.ai)}
              onProbe={writes.check}
            />
          )}
          {git.known && (
            <GitAccountsSection
              accounts={git.items}
              unread={git.error}
              canCreate={git.canCreate}
              rights={git.rights}
              onCreate={writes.createGit}
              onUpdate={writes.patchGit}
              onDelete={remove(AGENT.git)}
              onTest={(uid, repo) => writes.check(uid, repo ? { repo } : {})}
            />
          )}
          {assistant.unread !== null && (
            <Card title={t("agt.assistant.cardTitle")}>
              <div className="nt err" role="alert">
                {t("agt.assistant.unread", { reason: problemText(assistant.unread) })}
              </div>
            </Card>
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
              unread={skills.error}
              canCreate={skills.canCreate}
              rights={skills.rights}
              onCreate={writes.createSkill}
              onUpdate={writes.patchSkill}
              onDelete={remove(AGENT.skill)}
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
    // 404 — настроек Ассистента у системы нет, это не сбой
    unread: config.data || (config.error instanceof ApiError && config.error.status === 404) ? null : config.error,
    models: demo ? snap.inferModels : (models.data ?? []),
    save: async (input: AssistantConfigInput, version?: string) => {
      await saveAssistantConfig(input, version);
      if (!demo) await client.invalidateQueries({ queryKey: ["agt", "assistant-config"] });
    },
  };
}
