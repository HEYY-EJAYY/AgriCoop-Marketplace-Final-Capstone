import { FilterTabs } from "@/components/FilterTabs";
import { OrderCancelDialog, type OrderCancelTarget } from "@/components/OrderCancelDialog";
import { StatusPill } from "@/components/StatusPill";
import { trpc } from "@/lib/trpc";
import { formatEnumLabel } from "@shared/enumLabels";
import { canPartyCancelOrder, countByTab, isFinishedOrderStatus, SELLER_QUEUE_TABS, sellerQueueTab, type SellerQueueTab } from "@shared/orderLifecycle";
import { fulfillmentLabel, paymentMethodLabel } from "@shared/paymentMethods";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { ClipboardList, Loader2, MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

const peso = (cents: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);

/** The server returns one row per item; the queue and its counts work per order. */
export function groupSellerOrders<T extends { order: { id: number; status: string } }>(rows: readonly T[]) {
  const groups = new Map<number, { order: T["order"]; items: T[] }>();
  for (const row of rows) {
    const existing = groups.get(row.order.id);
    if (existing) existing.items.push(row);
    else groups.set(row.order.id, { order: row.order, items: [row] });
  }
  return Array.from(groups.values());
}

const SELLER_AVAILABILITY_RESPONSES = [
  { value: "available", label: "Can prepare the full quantity" },
  { value: "partially_available", label: "Only partially available" },
  { value: "unavailable", label: "Unavailable" },
  { value: "needs_clarification", label: "Needs clarification" },
] as const;

function SellerAvailabilityResponse({ orderId, onDone }: { orderId: number; onDone: () => void }) {
  const respond = trpc.orders.respondAvailability.useMutation({
    onSuccess: () => {
      toast.success("Availability response sent to the cooperative officer.");
      onDone();
    },
    onError: error => toast.error(toUserFacingErrorMessage(error.message)),
  });
  const [response, setResponse] = useState<(typeof SELLER_AVAILABILITY_RESPONSES)[number]["value"]>("available");
  const [note, setNote] = useState("");
  const needsNote = response !== "available";
  return <div className="mt-3 rounded-xl border border-[#d9dfd2] bg-white p-3">
    <p className="text-xs font-bold text-[#315640]">The cooperative officer asked you to confirm availability for this order.</p>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select aria-label="Availability response" className="field-control w-auto text-xs" value={response} onChange={event => setResponse(event.target.value as typeof response)}>
        {SELLER_AVAILABILITY_RESPONSES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <input aria-label="Availability note" className="field-control min-w-40 flex-1 text-xs" placeholder={needsNote ? "Explain for the officer (required)" : "Optional note for the officer"} value={note} onChange={event => setNote(event.target.value)} />
      <button type="button" className="agri-button px-3 py-1.5 text-xs" disabled={respond.isPending || (needsNote && !note.trim())} onClick={() => respond.mutate({ orderId, response, note: note.trim() || undefined })}>{respond.isPending ? "Sending…" : "Send response"}</button>
    </div>
    <p className="mt-1 text-[11px] text-[#5a6d5f]">Confirming availability tells the officer you can prepare the requested quantity; the officer still reviews and approves the order.</p>
  </div>;
}

export function FulfillmentQueue() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<SellerQueueTab>("needs_action");
  const [showArchived, setShowArchived] = useState(false);
  const [declining, setDeclining] = useState<OrderCancelTarget | null>(null);
  const query = trpc.orders.sellerMine.useQuery({ archived: showArchived });
  const counts = trpc.orders.sellerMineCounts.useQuery();
  const groups = useMemo(() => groupSellerOrders(query.data ?? []), [query.data]);
  // Archived orders are always finished, so the active-only tabs are not offered there.
  const tabs = showArchived ? SELLER_QUEUE_TABS.filter(item => item.id === "completed" || item.id === "cancelled") : SELLER_QUEUE_TABS;
  const currentTab = tabs.some(item => item.id === tab) ? tab : tabs[0]!.id;
  const tabCounts = countByTab(groups, group => sellerQueueTab(group.order.status));
  const visible = groups.filter(group => sellerQueueTab(group.order.status) === currentTab);
  const refresh = () => {
    void utils.orders.sellerMine.invalidate();
    void utils.orders.sellerMineCounts.invalidate();
    void utils.notifications.pendingCounts.invalidate();
  };
  const onError = (error: { message: string }) => { toast.error(toUserFacingErrorMessage(error.message)); };
  const openChat = trpc.conversations.openForOrder.useMutation({ onSuccess: data => setLocation(`/messages?id=${data.conversationId}`), onError });
  const openOfficerChat = trpc.conversations.openOfficerOrderThread.useMutation({ onSuccess: data => setLocation(`/messages?id=${data.conversationId}`), onError });
  const updateStatus = trpc.orders.updateStatus.useMutation({ onSuccess: () => { toast.success("Order marked ready."); refresh(); }, onError });
  const archive = trpc.orders.sellerUpdateArchive.useMutation({
    onSuccess: (_data, variables) => { toast.success(variables.action === "archive" ? "Order archived." : "Order restored."); refresh(); },
    onError,
  });

  return <section className="mt-5 agri-card p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#264f37]">{showArchived ? "Archived orders" : "Fulfillment queue"}</h2>
        <p className="mt-1 text-sm text-[#5a6d5f]">{tabs.find(item => item.id === currentTab)?.hint}</p>
      </div>
      <button type="button" className="agri-ghost min-h-11 px-3 text-xs" aria-pressed={showArchived} onClick={() => setShowArchived(value => !value)}>
        {showArchived ? "Back to queue" : `Archived (${counts.data?.archived ?? 0})`}
      </button>
    </div>
    <div className="mt-4"><FilterTabs label="Order status" value={currentTab} onChange={setTab} tabs={tabs.map(item => ({ id: item.id, label: item.label, count: tabCounts[item.id] ?? 0 }))}/></div>
    <div className="mt-5 grid gap-3 xl:grid-cols-2">
      {query.isLoading ? <Loader2 className="m-8 animate-spin text-[#3f6f45]" aria-label="Loading"/>
        : query.error ? <p role="alert" className="text-sm text-[#a34838]">{toUserFacingErrorMessage(query.error.message)}</p>
          : visible.length ? visible.map(({ order, items }) => <article key={order.id} className="rounded-xl bg-[#f2f6ef] p-4" data-testid={`queue-order-${order.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/orders/${order.id}`} className="font-bold text-[#315640] no-underline hover:text-[#1f5a3c]">Order #{order.id} · {items[0]!.buyerName || "Buyer"}</Link>
                <p className="mt-0.5 text-[11px] font-semibold text-[#4c5f52]">{fulfillmentLabel(order.fulfillmentMethod)} · {paymentMethodLabel(order.paymentMethod)}</p>
                {items.map(row => <p key={row.item.id} className="mt-1 text-xs text-[#5a6d5f]">{row.productName} × {row.item.quantity} {row.unit} · {peso(row.item.unitPriceCents * row.item.quantity)}</p>)}
              </div>
              <StatusPill value={order.status}/>
            </div>
            {order.status === "submitted" && order.sellerConfirmationStatus !== "pending" && <p className="mt-3 text-xs text-[#5a6d5f]">{order.sellerConfirmationStatus ? `Availability response sent: ${formatEnumLabel(order.sellerConfirmationStatus)}. ` : ""}Awaiting cooperative officer approval.</p>}
            {order.status === "ready" && <p className="mt-3 text-xs text-[#5a6d5f]">Ready for the cooperative officer to complete after fulfillment and payment.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {order.status === "confirmed" && <button type="button" className="agri-button min-h-11 px-3 text-xs" disabled={updateStatus.isPending} onClick={() => updateStatus.mutate({ orderId: order.id, status: "ready" })}>Mark ready</button>}
              <button type="button" className="agri-ghost min-h-11 px-3 text-xs" disabled={openChat.isPending} onClick={() => openChat.mutate({ orderId: order.id })}><MessageCircle size={14}/> Message</button>
              {order.cooperativeId != null && <button type="button" className="agri-ghost min-h-11 px-3 text-xs" disabled={openOfficerChat.isPending} onClick={() => openOfficerChat.mutate({ orderId: order.id })}><MessageCircle size={14}/> Message officer</button>}
              {canPartyCancelOrder("seller", order.status) && <button type="button" className="agri-danger min-h-11" onClick={() => setDeclining({ orderId: order.id, party: "seller" })}>Decline</button>}
              {isFinishedOrderStatus(order.status) && <button type="button" className="agri-ghost min-h-11 px-3 text-xs" disabled={archive.isPending} onClick={() => archive.mutate({ orderIds: [order.id], action: showArchived ? "restore" : "archive" })}>{showArchived ? "Restore" : "Archive"}</button>}
            </div>
            {order.status === "submitted" && order.sellerConfirmationStatus === "pending" && <SellerAvailabilityResponse orderId={order.id} onDone={refresh}/>}
          </article>)
            : <div className="py-9 text-center xl:col-span-2"><ClipboardList className="mx-auto text-[#a0b796]" size={29}/><p className="mt-3 text-sm text-[#5a6d5f]">{currentTab === "needs_action" ? "Nothing needs your action right now." : "No orders here."}</p></div>}
    </div>
    <OrderCancelDialog target={declining} onClose={() => setDeclining(null)} onDone={refresh}/>
  </section>;
}
