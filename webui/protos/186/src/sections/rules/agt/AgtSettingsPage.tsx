import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { PageHead } from "../parts";
import {
  createAiAccount,
  createGitAccount,
  createSkillFile,
  deleteAiAccount,
  deleteGitAccount,
  deleteSkillFile,
  fetchAiAccounts,
  fetchAssistantConfig,
  fetchGitAccounts,
  fetchInferModels,
  fetchSkillFiles,
  isDemoMode,
  probeAiAccount,
  saveAssistantConfig,
  testGitAccount,
  updateAiAccount,
  updateGitAccount,
  updateSkillFile,
  useDemoSnapshot,
} from "./api";
import { AiAccountsSection } from "./AiAccountsSection";
import { AssistantSection } from "./AssistantSection";
import { GitAccountsSection } from "./GitAccountsSection";
import { SkillFilesSection } from "./SkillFilesSection";
import type { AiAccountInput, AssistantConfigInput, GitAccountInput } from "./types";
import "./agt.css";

const TITLES = {
  connections: ["agt.connections.title", "agt.connections.sub"],
  skills: ["agt.skills.title", "agt.skills.sub"],
  all: ["agt.settings.title", "agt.settings.sub"],
} as const;

/** part — подключения и Ассистент, навыки или всё на одной странице */
export function AgtSettingsPage({ part }: { part: keyof typeof TITLES }) {
  const t = useT();
  const queryClient = useQueryClient();
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();

  const assistantQ = useQuery({
    queryKey: ["agt", "assistant-config"],
    queryFn: fetchAssistantConfig,
    enabled: !demo,
  });
  const inferQ = useQuery({
    queryKey: ["agt", "infer-models"],
    queryFn: fetchInferModels,
    enabled: !demo,
  });
  const aiQ = useQuery({
    queryKey: ["agt", "ai-accounts"],
    queryFn: fetchAiAccounts,
    enabled: !demo,
  });
  const gitQ = useQuery({
    queryKey: ["agt", "git-accounts"],
    queryFn: fetchGitAccounts,
    enabled: !demo,
  });
  const skillsQ = useQuery({
    queryKey: ["agt", "skill-files"],
    queryFn: fetchSkillFiles,
    enabled: !demo,
  });

  const assistantConfig = demo ? demoSnap.assistantConfig : assistantQ.data;
  const inferModels = demo ? demoSnap.inferModels : (inferQ.data ?? []);
  const aiAccounts = demo ? demoSnap.aiAccounts : (aiQ.data ?? []);
  const gitAccounts = demo ? demoSnap.gitAccounts : (gitQ.data ?? []);
  const skillFiles = demo ? demoSnap.skillFiles : (skillsQ.data ?? []);

  const invalidate = async (key: string) => {
    if (!demo) await queryClient.invalidateQueries({ queryKey: ["agt", key] });
  };

  const handleSaveAssistant = async (input: AssistantConfigInput, version?: string) => {
    await saveAssistantConfig(input, version);
    await invalidate("assistant-config");
  };

  const handleCreateAi = async (input: AiAccountInput) => {
    await createAiAccount(input);
    await invalidate("ai-accounts");
  };

  const handleUpdateAi = async (name: string, patch: Partial<AiAccountInput>, version?: string) => {
    await updateAiAccount(name, patch, version);
    await invalidate("ai-accounts");
  };

  const handleDeleteAi = async (name: string) => {
    await deleteAiAccount(name);
    await invalidate("ai-accounts");
  };

  const handleProbeAi = async (name: string) => {
    const res = await probeAiAccount(name);
    await invalidate("ai-accounts");
    return res;
  };

  const handleCreateGit = async (input: GitAccountInput) => {
    await createGitAccount(input);
    await invalidate("git-accounts");
  };

  const handleUpdateGit = async (name: string, patch: Partial<GitAccountInput>, version?: string) => {
    await updateGitAccount(name, patch, version);
    await invalidate("git-accounts");
  };

  const handleDeleteGit = async (name: string) => {
    await deleteGitAccount(name);
    await invalidate("git-accounts");
  };

  const handleTestGit = async (name: string, repo?: string) => {
    const res = await testGitAccount(name, repo);
    await invalidate("git-accounts");
    return res;
  };

  const handleCreateSkill = async (name: string, content: string) => {
    await createSkillFile(name, content);
    await invalidate("skill-files");
  };

  const handleUpdateSkill = async (name: string, content: string) => {
    await updateSkillFile(name, content);
    await invalidate("skill-files");
  };

  const handleDeleteSkill = async (name: string) => {
    await deleteSkillFile(name);
    await invalidate("skill-files");
  };

  const [title, sub] = TITLES[part];
  const connections = part !== "skills";
  if (!demo && (assistantQ.isPending || aiQ.isPending || gitQ.isPending)) {
    return (
      <>
        <PageHead title={t(title)} sub={t(sub)} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  // Страница названа по учёткам — они первые; Ассистент берёт одну из них
  const assistant = assistantConfig && (
    <AssistantSection
      config={assistantConfig}
      aiAccounts={aiAccounts}
      inferModels={inferModels}
      onSave={handleSaveAssistant}
    />
  );
  return (
    <>
      <PageHead title={t(title)} sub={t(sub)} />
      <div className="sc">
        <div className="agt-stack">
          {part === "all" && assistant}
          {connections && (
            <>
              <AiAccountsSection
                accounts={aiAccounts}
                onCreate={handleCreateAi}
                onUpdate={handleUpdateAi}
                onDelete={handleDeleteAi}
                onProbe={handleProbeAi}
              />
              <GitAccountsSection
                accounts={gitAccounts}
                onCreate={handleCreateGit}
                onUpdate={handleUpdateGit}
                onDelete={handleDeleteGit}
                onTest={handleTestGit}
              />
            </>
          )}
          {part === "connections" && assistant}
          {part !== "connections" && (
            <SkillFilesSection
              files={skillFiles}
              onCreate={handleCreateSkill}
              onUpdate={handleUpdateSkill}
              onDelete={handleDeleteSkill}
            />
          )}
        </div>
      </div>
    </>
  );
}
