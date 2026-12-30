import { FilterTabs } from "@/components/FilterTabs";
import { StatusPill } from "@/components/StatusPill";
import { trpc } from "@/lib/trpc";
import { countByTab, QUOTATION_TABS, quotationTab, type QuotationTab } from "@shared/orderLifecycle";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { FileText, Loader2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

const peso = (cents: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);
const Status = StatusPill;

function QuotationResponse({ row, onRespond }: { row: any; onRespond: (price: number, note: string | undefined, status: "responded" | "declined") => void }) {
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const submitResponse = (event: FormEvent) => {
    event.preventDefault();
    const quotedPriceCents = Math.round(Number(price) * 100);
    if (!Number.isSafeInteger(quotedPriceCents) || quotedPriceCents <= 0) return;
    onRespond(quotedPriceCents, note.trim() || undefined, "responded");
  };

  return <div className="rounded-xl bg-[#f2f6ef] p-4">
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="font-bold text-[#315640]">{row.productName}</p>
        <p className="mt-1 text-xs text-[#5a6d5f]">{row.buyerName || "Buyer"} requests {row.quotation.requestedQty} {row.unit}</p>
      </div>
      <Status value={row.quotation.status}/>
    </div>
    {row.quotation.buyerNote && <p className="mt-2 text-xs italic leading-5 text-[#5a6d5f]">“{row.quotation.buyerNote}”</p>}
    {row.quotation.status !== "requested" && row.quotation.quotedPriceCents !== null && row.quotation.status !== "declined" && <p className="mt-2 text-sm font-bold text-[#2c603f]">Quoted {peso(row.quotation.quotedPriceCents)} per {row.unit}</p>}
    {row.quotation.status === "requested" && <form onSubmit={submitResponse} className="mt-3 space-y-3">
      <label className="field-label">Price per unit (PHP)
        <input required type="number" min="0.01" step="0.01" value={price} onChange={event => setPrice(event.target.value)} className="field-control"/>
      </label>
      <label className="field-label">Note for the buyer (optional)
        <textarea maxLength={600} value={note} onChange={event => setNote(event.target.value)} className="field-control min-h-20"/>
      </label>
      <div className="flex gap-2">
        <button type="submit" className="agri-button shrink-0 px-3 py-2 text-xs">Reply</button>
        <button type="button" onClick={() => onRespond(1, note.trim() || undefined, "declined")} className="agri-danger">Decline</button>
      </div>
    </form>}
  </div>;
}


export function SellerQuotations() {
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<QuotationTab>("requested");
  const [showArchived, setShowArchived] = useState(false);
  const query = trpc.quotations.sellerMine.useQuery({ archived: showArchived });
  const counts = trpc.quotations.counts.useQuery({ side: "seller" });
  const rows = query.data ?? [];
  const tabCounts = countByTab(rows, row => quotationTab(row.quotation.status));
  const visible = rows.filter(row => quotationTab(row.quotation.status) === tab);
  const refresh = () => {
    void utils.quotations.sellerMine.invalidate();
    void utils.quotations.counts.invalidate();
    void utils.notifications.pendingCounts.invalidate();
  };
  const respond = trpc.quotations.respond.useMutation({
    onSuccess: (_data, variables) => {
      toast.success(variables.status === "declined" ? "Quotation declined." : "Quotation response sent.");
      refresh();
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });
  const updateState = trpc.quotations.updateState.useMutation({
    onSuccess: (_data, variables) => {
      toast.success(variables.action === "archive" ? "Quotation archived." : "Quotation restored.");
      refresh();
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });

  return <section className="mt-5 agri-card p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#264f37]">{showArchived ? "Archived quotations" : "Quotation requests"}</h2>
        <p className="mt-1 text-sm text-[#5a6d5f]">Reply with a unit price, or decline what you cannot supply.</p>
      </div>
      <button type="button" className="agri-ghost min-h-11 px-3 text-xs" aria-pressed={showArchived} onClick={() => setShowArchived(value => !value)}>
        {showArchived ? "Back to quotations" : `Archived (${counts.data?.archived ?? 0})`}
      </button>
    </div>
    <div className="mt-4"><FilterTabs label="Quotation status" value={tab} onChange={setTab} tabs={QUOTATION_TABS.map(item => ({ ...item, count: tabCounts[item.id] ?? 0 }))}/></div>
    <div className="mt-5 grid gap-3 xl:grid-cols-2">
      {query.isLoading ? <Loader2 className="m-8 animate-spin text-[#3f6f45]" aria-label="Loading"/>
        : query.error ? <p role="alert" className="text-sm text-[#a34838]">{toUserFacingErrorMessage(query.error.message)}</p>
          : visible.length ? visible.map(row => <div key={row.quotation.id}>
            <QuotationResponse row={row} onRespond={(quotedPriceCents, sellerNote, status) => respond.mutate({ quotationId: row.quotation.id, quotedPriceCents, sellerNote, status })}/>
            {(showArchived || row.quotation.status !== "requested") && <button type="button" className="agri-ghost mt-2 min-h-11 px-3 text-xs" disabled={updateState.isPending} onClick={() => updateState.mutate({ quotationIds: [row.quotation.id], action: showArchived ? "restore" : "archive", side: "seller" })}>{showArchived ? "Restore" : "Archive"}</button>}
          </div>)
            : <div className="py-9 text-center xl:col-span-2"><FileText className="mx-auto text-[#a0b796]" size={29}/><p className="mt-3 text-sm text-[#5a6d5f]">No {tab} quotations{showArchived ? " in your archive" : ""}.</p></div>}
    </div>
  </section>;
}
