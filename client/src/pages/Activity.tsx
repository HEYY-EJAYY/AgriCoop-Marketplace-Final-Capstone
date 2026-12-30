import { shellContainerClass, WorkspaceHeader } from "@/components/AgriShell";
import { BuyerPaymentProof } from "@/components/BuyerPaymentProof";
import { BuyerQuotationCard } from "@/components/BuyerQuotationCard";
import { FilterTabs } from "@/components/FilterTabs";
import { OrderCancelDialog, type OrderCancelTarget } from "@/components/OrderCancelDialog";
import { StatusPill } from "@/components/StatusPill";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { formatEnumLabel } from "@shared/enumLabels";
import {
  BUYER_ORDER_TABS, buyerOrderTab, canPartyCancelOrder, cashDueLabel, countByTab, isFinishedOrderStatus,
  QUOTATION_TABS, quotationTab, type BuyerOrderTab, type QuotationTab,
} from "@shared/orderLifecycle";
import { paymentMethodLabel } from "@shared/paymentMethods";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { ClipboardList, FileText, Leaf, Loader2, MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";

const peso = (cents: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);

function OfficerApplicationNotice() {
  const application = trpc.officerApplications.mine.useQuery();
  const status = application.data?.application.status;
  if (application.isLoading || status === "approved") return null;
  return (
    <div className="mb-6 rounded-2xl border border-[#d7e4cf] bg-[#f3f8ef] p-4" role="status">
      <p className="font-bold text-[#2f5a3d]">{status === "pending" ? "Application waiting for approval" : "Complete your OfficerAdmin application"}</p>
      <p className="mt-1 text-sm text-[#5a6d5f]">
        {status === "pending"
          ? "Your OfficerAdmin documents are under review. We will contact you once they are reviewed."
          : "Upload your ID and proof of position so a SuperAdmin can review OfficerAdmin access."}
      </p>
      {status !== "pending" && <Link href="/applications/cooperative-admin" className="agri-button mt-3 inline-flex min-h-11 text-sm no-underline">Open application</Link>}
    </div>
  );
}

export default function Activity() {
  const { user, loading } = useAuth();
  const search = useSearch();
  const [, setLocation] = useLocation();
  const showArchived = new URLSearchParams(search).get("tab") === "archived";
  const [statusTab, setStatusTab] = useState<BuyerOrderTab | "all">("all");
  const [chosenQuotationTab, setQuotationTab] = useState<QuotationTab | null>(null);
  const [cancelling, setCancelling] = useState<OrderCancelTarget | null>(null);
  const enabled = !!user && (user.role === "buyer" || user.role === "seller");
  const utils = trpc.useUtils();

  const ordersQuery = trpc.orders.buyerMine.useQuery({ archived: showArchived }, { enabled });
  const orderCounts = trpc.orders.buyerMineCounts.useQuery(undefined, { enabled });
  const quotationsQuery = trpc.quotations.buyerMine.useQuery({ archived: showArchived }, { enabled });
  const paymentsQuery = trpc.payments.mine.useQuery(undefined, { enabled });
  const refresh = () => {
    void utils.orders.buyerMine.invalidate();
    void utils.orders.buyerMineCounts.invalidate();
    void utils.quotations.buyerMine.invalidate();
    void utils.quotations.counts.invalidate();
    void utils.payments.mine.invalidate();
    void utils.notifications.pendingCounts.invalidate();
  };
  const onError = (error: { message: string }) => { toast.error(toUserFacingErrorMessage(error.message)); };
  const openChat = trpc.conversations.openForOrder.useMutation({ onSuccess: data => setLocation(`/messages?id=${data.conversationId}`), onError });
  const archiveOrder = trpc.orders.updateArchive.useMutation({
    onSuccess: (_data, variables) => { toast.success(variables.action === "archive" ? "Order archived." : "Order restored."); refresh(); },
    onError,
  });
  const archiveQuotation = trpc.quotations.updateState.useMutation({
    onSuccess: (_data, variables) => { toast.success(variables.action === "archive" ? "Quotation archived." : "Quotation restored."); refresh(); },
    onError,
  });
  const quotationCounts = trpc.quotations.counts.useQuery({ side: "buyer" }, { enabled });

  const orders = ordersQuery.data ?? [];
  const quotations = quotationsQuery.data ?? [];
  const tabCounts = useMemo(() => countByTab(ordersQuery.data ?? [], row => buyerOrderTab(row.order)), [ordersQuery.data]);
  const tabs = showArchived
    ? BUYER_ORDER_TABS.filter(tab => tab.id === "all" || tab.id === "completed" || tab.id === "cancelled")
    : BUYER_ORDER_TABS;
  const currentTab = tabs.some(tab => tab.id === statusTab) ? statusTab : "all";
  const visibleOrders = currentTab === "all" ? orders : orders.filter(row => buyerOrderTab(row.order) === currentTab);
  const quotationTabCounts = countByTab(quotations, row => quotationTab(row.quotation.status));
  // A buyer acts on quotes the seller has answered, so open there when one is waiting.
  const currentQuotationTab = chosenQuotationTab ?? (quotationTabCounts.responded ? "responded" : "requested");
  const visibleQuotations = quotations.filter(row => quotationTab(row.quotation.status) === currentQuotationTab);
  const receiptPayments = (paymentsQuery.data ?? []).filter(payment => payment.paymentMethod === "online" || payment.paymentMethod === "gcash");
  const archivedTotal = (orderCounts.data?.archived ?? 0) + (quotationCounts.data?.archived ?? 0);
  const error = ordersQuery.error ?? quotationsQuery.error;

  if (loading) {
    return <div className="grid min-h-[40vh] place-items-center bg-[#f8f5ee]"><Loader2 className="animate-spin text-[#4e8257]" aria-label="Loading" /></div>;
  }
  if (!enabled) {
    return (
      <>
        <WorkspaceHeader title="My Orders" description="Your orders and quotation requests." />
        <main className={`${shellContainerClass} py-10`}>
          <div className="agri-card p-5 text-center sm:p-6">
            <Leaf className="mx-auto text-[#6d9852]" />
            <h2 className="mt-4 font-display text-3xl font-bold text-[#254f37]">Buyer or Farmer access required</h2>
            <p className="mt-3 text-[#5a6d5f]">Approved Buyer and Farmer accounts can review their orders here.</p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <WorkspaceHeader title="My Orders" description="Track the orders and quotations you sent to sellers.">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="agri-ghost min-h-11 text-sm" aria-pressed={showArchived} onClick={() => setLocation(showArchived ? "/activity" : "/activity?tab=archived")}>
            {showArchived ? "Back to My Orders" : `Archived (${archivedTotal})`}
          </button>
          <Link href="/marketplace" className="agri-button min-h-11 text-sm no-underline">Browse marketplace</Link>
        </div>
      </WorkspaceHeader>
      <main className={`${shellContainerClass} py-6`}>
        {user?.role === "buyer" && user.requestedRole === "admin" && <OfficerApplicationNotice />}
        {user?.verificationStatus !== "approved" && (
          <p role="status" className="mb-6 rounded-xl border border-[#ead9a8] bg-[#fff8e3] p-4 text-sm text-[#6b4a00]">
            Your account must be verified before you can order. <Link href="/profile#verification" className="font-bold text-[#1f5a3c] underline">Open profile verification</Link>
          </p>
        )}
        {error ? (
          <div className="rounded-xl bg-[#fff1ec] p-4 text-sm text-[#a34838]">
            <p role="alert">{toUserFacingErrorMessage(error.message)}</p>
            <button type="button" className="agri-button mt-4 min-h-11 text-sm" disabled={ordersQuery.isFetching || quotationsQuery.isFetching} onClick={() => void Promise.all([ordersQuery.refetch(), quotationsQuery.refetch()])}>Retry</button>
          </div>
        ) : (
          <section className="grid grid-cols-1 items-start gap-7 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,.75fr)]">
            <div className="agri-card min-w-0 p-5 sm:p-6">
              <h2 className="flex items-center gap-3 font-display text-2xl font-bold text-[#264f37]"><ClipboardList size={20} className="text-[#4b814d]" /> {showArchived ? "Archived orders" : "Orders"}</h2>
              <div className="mt-4">
                <FilterTabs label="Order status" value={currentTab} onChange={setStatusTab} tabs={tabs.map(tab => ({ id: tab.id, label: tab.label, count: tab.id === "all" ? orders.length : tabCounts[tab.id] ?? 0 }))} />
                <p className="mt-2 text-sm text-[#5a6d5f]">{tabs.find(tab => tab.id === currentTab)?.hint}</p>
              </div>
              <div className="mt-5 space-y-3">
                {ordersQuery.isLoading ? (
                  <Loader2 className="mx-auto my-8 animate-spin text-[#5d8a5e]" aria-label="Loading" />
                ) : visibleOrders.length ? visibleOrders.map(({ order, sellerName, items }) => {
                  const cashDue = cashDueLabel(order);
                  return (
                    <article key={order.id} className="rounded-xl border border-[#e2e9dd] p-4" data-testid={`buyer-order-${order.id}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Link href={`/orders/${order.id}`} className="font-bold text-[#315640] no-underline hover:text-[#1f5a3c]">Order #{order.id} · {sellerName || "Farm seller"}</Link>
                          <p className="mt-1 text-xs text-[#5a6d5f]">{formatEnumLabel(order.orderType)} Order</p>
                        </div>
                        {order.status === "confirmed" && order.fulfillmentMethod === "pickup"
                          ? <span className="status-pill status-confirmed">Preparing</span>
                          : <StatusPill value={order.status} />}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {items.map(item => <span key={item.item.id} className="rounded-lg bg-[#f0f5ed] px-2 py-1 text-xs text-[#45614e]">{item.productName} × {item.item.quantity} {item.unit}</span>)}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0e9] pt-3">
                        <strong className="font-display text-[#27573a]">{peso(order.totalCents)}</strong>
                        <span className="text-xs text-[#5a6d5f]">
                          {paymentMethodLabel(order.paymentMethod || "f2f")}
                          {order.status === "cancelled" && order.paymentStatus !== "refunded" ? null : <> · {cashDue ? <span className="font-bold text-[#315640]">{cashDue}</span> : <StatusPill value={order.paymentStatus} />}</>}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {buyerOrderTab(order) === "to_pay" && order.paymentMethod === "online_auto" && <Link href={`/orders/${order.id}`} className="agri-button min-h-11 text-sm no-underline">Pay now</Link>}
                        <button type="button" className="agri-ghost min-h-11 text-sm" disabled={openChat.isPending} onClick={() => openChat.mutate({ orderId: order.id })}><MessageCircle size={15} /> Message</button>
                        {canPartyCancelOrder("buyer", order.status) && <button type="button" className="agri-danger min-h-11 text-sm" onClick={() => setCancelling({ orderId: order.id, party: "buyer" })}>Cancel order</button>}
                        {isFinishedOrderStatus(order.status) && <button type="button" className="agri-ghost min-h-11 text-sm" disabled={archiveOrder.isPending} onClick={() => archiveOrder.mutate({ orderIds: [order.id], action: showArchived ? "restore" : "archive" })}>{showArchived ? "Restore" : "Archive"}</button>}
                      </div>
                    </article>
                  );
                }) : <p className="py-9 text-center text-sm text-[#5a6d5f]">No orders here.</p>}
              </div>
            </div>

            <div className="grid min-w-0 gap-7">
              <div className="agri-card min-w-0 p-5 sm:p-6" id="quotations">
                <h2 className="flex items-center gap-3 font-display text-2xl font-bold text-[#264f37]"><FileText size={20} className="text-[#4b814d]" /> {showArchived ? "Archived quotations" : "Quotation requests"}</h2>
                <div className="mt-4"><FilterTabs label="Quotation status" value={currentQuotationTab} onChange={setQuotationTab} tabs={QUOTATION_TABS.map(tab => ({ ...tab, count: quotationTabCounts[tab.id] ?? 0 }))} /></div>
                <div className="mt-5 space-y-3">
                  {quotationsQuery.isLoading ? <Loader2 className="mx-auto my-8 animate-spin text-[#5d8a5e]" aria-label="Loading" />
                    : visibleQuotations.length ? visibleQuotations.map(row => (
                      <BuyerQuotationCard
                        key={row.quotation.id}
                        row={row}
                        archived={showArchived}
                        archivePending={archiveQuotation.isPending}
                        onArchive={action => archiveQuotation.mutate({ quotationIds: [row.quotation.id], action, side: "buyer" })}
                        onChanged={refresh}
                      />
                    )) : <p className="py-9 text-center text-sm text-[#5a6d5f]">No {currentQuotationTab} quotations.</p>}
                </div>
              </div>
              {!showArchived && receiptPayments.length > 0 && (
                <div className="agri-card min-w-0 p-5 sm:p-6">
                  <h2 className="font-display text-2xl font-bold text-[#264f37]">Payment receipts</h2>
                  <p className="mt-1 text-sm text-[#5a6d5f]">Submit or resend a receipt after paying with the AgriCoop QR.</p>
                  <div className="mt-5 max-h-[32rem] space-y-4 overflow-y-auto">
                    {receiptPayments.map(payment => <BuyerPaymentProof key={payment.id} payment={payment} onSubmitted={refresh} />)}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
      <OrderCancelDialog target={cancelling} onClose={() => setCancelling(null)} onDone={refresh} />
    </>
  );
}
