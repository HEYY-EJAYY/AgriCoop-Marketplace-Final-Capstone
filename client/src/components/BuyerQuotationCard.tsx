import { StatusPill } from "@/components/StatusPill";
import { trpc } from "@/lib/trpc";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { useRef, useState } from "react";
import { requestIdFor } from "@/lib/checkoutRequestIds";
import { toast } from "sonner";
import { Link } from "wouter";

const peso = (cents: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(cents / 100);

type Row = {
  quotation: {
    id: number; productId: number; requestedQty: number; status: string;
    quotedPriceCents: number | null; sellerNote: string | null;
  };
  productName: string;
  unit: string;
  sellerName: string | null;
  orderedOrderId: number | null;
};

/** A buyer's quotation: accept or decline the seller's price, then place the order at that price. */
export function BuyerQuotationCard({ row, archived, archivePending, onArchive, onChanged }: {
  row: Row;
  archived: boolean;
  archivePending: boolean;
  onArchive: (action: "archive" | "restore") => void;
  onChanged: () => void;
}) {
  const { quotation } = row;
  const [paymentMethod, setPaymentMethod] = useState<"cash_pickup" | "cash_delivery">("cash_pickup");
  // One idempotency key per choice: a double-click or retry returns the same order.
  const requestIds = useRef(new Map<string, string>());
  const onError = (error: { message: string }) => { toast.error(toUserFacingErrorMessage(error.message)); };
  const decide = trpc.quotations.decide.useMutation({ onSuccess: () => { toast.success("Quotation decision saved."); onChanged(); }, onError });
  const place = trpc.orders.create.useMutation({ onSuccess: () => { toast.success("Order placed at the quoted unit price."); onChanged(); }, onError });
  return (
    <article className="rounded-xl bg-[#f2f6ef] p-4" data-testid={`buyer-quotation-${quotation.id}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-[#315640]">{row.productName}</p>
          <p className="mt-1 text-xs text-[#5a6d5f]">{quotation.requestedQty} {row.unit} from {row.sellerName || "farm seller"}</p>
        </div>
        <StatusPill value={quotation.status} />
      </div>
      {quotation.quotedPriceCents !== null && quotation.status !== "declined" && <p className="mt-3 font-display text-lg font-bold text-[#2b603f]">{peso(quotation.quotedPriceCents)} per {row.unit}</p>}
      {quotation.sellerNote && <p className="mt-2 text-xs leading-5 text-[#5a6d5f]">“{quotation.sellerNote}”</p>}
      {quotation.status === "accepted" && row.orderedOrderId != null && (
        <p className="mt-3 text-xs font-semibold text-[#315640]"><Link href={`/orders/${row.orderedOrderId}`} className="underline underline-offset-2 hover:text-[#1f5a3c]">Ordered (#{row.orderedOrderId})</Link></p>
      )}
      {!archived && quotation.status === "accepted" && row.orderedOrderId == null && (
        <div className="mt-3 space-y-2">
          <label className="field-label">Payment method
            <select className="field-control" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value as typeof paymentMethod)}>
              <option value="cash_pickup">Cash on pickup</option>
              <option value="cash_delivery">Cash on delivery</option>
            </select>
          </label>
          <button
            type="button"
            className="agri-button min-h-11 px-3 text-xs"
            disabled={place.isPending}
            onClick={() => place.mutate({
              items: [{ productId: quotation.productId, quantity: quotation.requestedQty }],
              quotationId: quotation.id,
              paymentMethod,
              fulfillmentMethod: paymentMethod === "cash_pickup" ? "pickup" : "delivery",
              clientRequestId: requestIdFor(requestIds.current, `quotation:${quotation.id}:${paymentMethod}`),
            })}
          >
            Place order at quoted price
          </button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!archived && quotation.status === "responded" && (
          <>
            <button type="button" className="agri-button min-h-11 px-3 text-xs" disabled={decide.isPending} onClick={() => decide.mutate({ quotationId: quotation.id, status: "accepted" })}>Accept quote</button>
            <button type="button" className="agri-ghost min-h-11 px-3 text-xs" disabled={decide.isPending} onClick={() => decide.mutate({ quotationId: quotation.id, status: "declined" })}>Decline quote</button>
          </>
        )}
        <button type="button" className="agri-ghost min-h-11 px-3 text-xs" disabled={archivePending} onClick={() => onArchive(archived ? "restore" : "archive")}>{archived ? "Restore" : "Archive"}</button>
      </div>
    </article>
  );
}
