import { useEffect, useState, type ReactNode } from "react";
import type { ExportReference } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useArrived, useArrivedTimer } from "../../core/nav/arrived";
import { useNav } from "../../core/nav/nav";
import { dropSecrets, ORDER_TAB, setDraft, startDraft, useDraft } from "../../form/export/draft";
import { newOrder } from "../../form/export/order";
import { OrderBody, OrderFoot, OrderTabs } from "../../form/export/OrderForm";
import { useOrder, useOrderReference } from "../../form/export/useOrder";
import { Icon } from "../../ui/Icon";
import { Job } from "./Job";
import { useJobWords, useOpenExport } from "./useExports";

export function ExportPage() {
  const { can } = useSystem();
  const reference = useOrderReference();
  const job = useOpenExport();
  const words = useJobWords(job ? [job] : []);
  if (job)
    return (
      <>
        <Head title={words.title(job)} />
        <div className="sc">
          <Job key={job.id} job={job} reference={reference} />
        </div>
      </>
    );
  return reference && can("createExport") ? (
    <NewOrder key={reference.fonts[0]?.id} reference={reference} />
  ) : (
    <Head title="" />
  );
}

function Head({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  const t = useT();
  const flash = useNav((s) => s.flash);
  const arrived = useArrived();
  useArrivedTimer();
  return (
    <div className="hd">
      <div className="cr">
        <Icon name="download" /> {t("rail.export")}
      </div>
      <div className="hd-act">
        <h1 key={flash} className={arrived ? "hd-ti acc-flash" : "hd-ti"}>
          {title}
        </h1>
      </div>
      {sub && <p className="sub">{sub}</p>}
      {children}
    </div>
  );
}

function NewOrder({ reference }: { reference: ExportReference }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const draft = useDraft();
  const [first] = useState(() => newOrder({}, reference, Date.now()));
  const order = draft ?? first;
  useEffect(() => dropSecrets, []);
  const ordering = useOrder({
    tabName: ORDER_TAB,
    order,
    reference,
    onChange: setDraft,
    onDone: (job) => {
      startDraft(null);
      go({ app: "exp", job: job.id });
    },
  });
  return (
    <>
      <Head title={t("exp.new")} sub={order.origin}>
        <OrderTabs ordering={ordering} />
      </Head>
      <div className="sc">
        <OrderBody ordering={ordering} />
      </div>
      <div className="main-actions bk-foot">
        <OrderFoot
          ordering={ordering}
          onCancel={() => {
            startDraft(newOrder({}, reference, Date.now()));
          }}
        />
      </div>
    </>
  );
}
