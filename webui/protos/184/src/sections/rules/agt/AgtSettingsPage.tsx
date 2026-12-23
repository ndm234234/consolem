import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { PageHead } from "../parts";
import {
  createAiAccount,
  createGitAccount,
  createMailAccount,
  createSkillFile,
  deleteAiAccount,
  deleteGitAccount,
  deleteMailAccount,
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
  testMailAccount,
  updateAiAccount,
  updateGitAccount,
  updateMailAccount,
  updateSkillFile,
  useDemoSnapshot,
  useMailAccounts,
} from "./api";
import { AiAccountsSection } from "./AiAccountsSection";
import { AssistantPlanFoot, AssistantSection, type AssistantDraft } from "./AssistantSection";
import { GitAccountsSection } from "./GitAccountsSection";
import { MailAccountsSection } from "./MailAccountsSection";
import { SkillFilesSection } from "./SkillFilesSection";
import type { AiAccountInput, AssistantConfigInput, GitAccountInput, MailAccountInput } from "./types";
import "./agt.css";

export function AgtSettingsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const demo = isDemoMode();
  const demoSnap = useDemoSnapshot();
  const [assistantDraft, setAssistantDraft] = useState<AssistantDraft | null>(null);
  const [assistantResetSeq, setAssistantResetSeq] = useState(0);

  const assistantQ = useQuery({
    queryKey: ["agt", "assistant-config"],
    queryFn: fetchAssistantConfig,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const inferQ = useQuery({
    queryKey: ["agt", "infer-models"],
    queryFn: fetchInferModels,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const aiQ = useQuery({
    queryKey: ["agt", "ai-accounts"],
    queryFn: fetchAiAccounts,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const gitQ = useQuery({
    queryKey: ["agt", "git-accounts"],
    queryFn: fetchGitAccounts,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const { accounts: mailAccounts } = useMailAccounts();
  const skillsQ = useQuery({
    queryKey: ["agt", "skill-files"],
    queryFn: fetchSkillFiles,
    enabled: !demo,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const assistantConfig = demo ? demoSnap.assistantConfig : assistantQ.data;
  const fetchedInferModels = demo ? demoSnap.inferModels : (inferQ.data ?? []);
  const availableInferModels = (() => {
    const seen = new Set<string>();
    const out = [];
    for (const m of [...(assistantConfig?.available_infer_models ?? []), ...fetchedInferModels]) {
      if (!m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(m);
    }
    return out;
  })();
  const aiAccounts = demo ? demoSnap.aiAccounts : (aiQ.data ?? []);
  const gitAccounts = demo ? demoSnap.gitAccounts : (gitQ.data ?? []);
  const skillFiles = demo ? demoSnap.skillFiles : (skillsQ.data ?? []);

  const invalidate = async (key: string) => {
    if (!demo) await queryClient.invalidateQueries({ queryKey: ["agt", key] });
  };

  const handleSaveAssistant = async (input: AssistantConfigInput, version?: string) => {
    const saved = await saveAssistantConfig(input, version);
    await invalidate("assistant-config");
    return saved;
  };

  const handleResetAssistant = () => {
    setAssistantDraft(null);
    setAssistantResetSeq((n) => n + 1);
  };

  const handleCreateAi = async (input: AiAccountInput) => {
    const created = await createAiAccount(input);
    await invalidate("ai-accounts");
    return created;
  };

  const handleUpdateAi = async (name: string, patch: Partial<AiAccountInput>, version?: string) => {
    const updated = await updateAiAccount(name, patch, version);
    await invalidate("ai-accounts");
    return updated;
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

  const handleCreateMail = async (input: MailAccountInput) => {
    await createMailAccount(input);
    await invalidate("mail-accounts");
  };

  const handleUpdateMail = async (id: string, patch: Partial<MailAccountInput>) => {
    await updateMailAccount(id, patch);
    await invalidate("mail-accounts");
  };

  const handleDeleteMail = async (id: string) => {
    await deleteMailAccount(id);
    await invalidate("mail-accounts");
  };

  const handleTestMail = async (id: string) => {
    const res = await testMailAccount(id);
    await invalidate("mail-accounts");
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

  if (!demo && (assistantQ.isPending || aiQ.isPending || gitQ.isPending)) {
    return (
      <>
        <PageHead title={t("agt.settings.title")} sub={t("agt.settings.sub")} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  return (
    <>
      <PageHead title={t("agt.settings.title")} sub={t("agt.settings.sub")} />
      <div className="sc">
        <div className="agt-stack">
          {assistantConfig && (
            <AssistantSection
              config={assistantConfig}
              draft={assistantDraft}
              resetSeq={assistantResetSeq}
              aiAccounts={aiAccounts}
              inferModels={availableInferModels}
              onDraftChange={setAssistantDraft}
            />
          )}

          <AiAccountsSection
            accounts={aiAccounts}
            availableInferModels={availableInferModels}
            onCreate={handleCreateAi}
            onUpdate={handleUpdateAi}
            onDelete={handleDeleteAi}
            onProbe={handleProbeAi}
            onRefresh={() => void invalidate("ai-accounts")}
          />

          <GitAccountsSection
            accounts={gitAccounts}
            onCreate={handleCreateGit}
            onUpdate={handleUpdateGit}
            onDelete={handleDeleteGit}
            onTest={handleTestGit}
          />

          <MailAccountsSection
            accounts={mailAccounts}
            onCreate={handleCreateMail}
            onUpdate={handleUpdateMail}
            onDelete={handleDeleteMail}
            onTest={handleTestMail}
            onRefresh={() => void invalidate("mail-accounts")}
          />

          <SkillFilesSection
            files={skillFiles}
            onCreate={handleCreateSkill}
            onUpdate={handleUpdateSkill}
            onDelete={handleDeleteSkill}
          />
        </div>
      </div>
      {assistantConfig && (
        <AssistantPlanFoot
          config={assistantConfig}
          draft={assistantDraft}
          aiAccounts={aiAccounts}
          onReset={handleResetAssistant}
          onApply={handleSaveAssistant}
        />
      )}
    </>
  );
}
