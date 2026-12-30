import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { trpc } from "@/lib/trpc";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { Loader2 } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";

export type OrderCancelTarget = { orderId: number; party: "buyer" | "seller" };

/** Seller "Decline" and buyer "Cancel order". Both cancel the order for everyone, not only for this user. */
export function OrderCancelDialog({ target, onClose, onDone }: {
  target: OrderCancelTarget | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => { setReason(""); }, [target?.orderId]);
  const isSeller = target?.party === "seller";
  const handlers = {
    onSuccess: (data: { outcome: "cancelled" | "officer_review" }) => {
      toast.success(data.outcome === "cancelled"
        ? isSeller ? "Order declined. The buyer and officer were notified." : "Order cancelled. The seller and officer were notified."
        : "Request sent. A cooperative officer will settle the payment before cancelling this order.");
      onDone();
      onClose();
    },
    onError: (error: { message: string }) => { toast.error(toUserFacingErrorMessage(error.message)); },
  };
  const decline = trpc.orders.decline.useMutation(handlers);
  const cancel = trpc.orders.cancelMine.useMutation(handlers);
  const pending = decline.isPending || cancel.isPending;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    if (isSeller) decline.mutate({ orderId: target.orderId, reason: reason.trim() });
    else cancel.mutate({ orderId: target.orderId, reason: reason.trim() || undefined });
  };
  return (
    <AlertDialog open={target !== null} onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <AlertDialogContent className="bg-white">
        <form onSubmit={submit} className="grid gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>{isSeller ? "Decline" : "Cancel"} order #{target?.orderId}?</AlertDialogTitle>
            <AlertDialogDescription>
              This cancels the order for the buyer, the seller and the cooperative officer, and returns the reserved stock. It cannot be undone.
              If a payment was already made, an officer settles it first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="field-label">
            {isSeller ? "Reason (the buyer will see this)" : "Reason (optional)"}
            <textarea
              className="field-control min-h-20"
              value={reason}
              onChange={event => setReason(event.target.value)}
              required={isSeller}
              minLength={isSeller ? 3 : undefined}
              maxLength={600}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>Keep order</AlertDialogCancel>
            <button type="submit" className="agri-danger min-h-11 px-4 text-sm" disabled={pending || (isSeller && reason.trim().length < 3)}>
              {pending && <Loader2 className="animate-spin" size={15} />} {isSeller ? "Decline order" : "Cancel order"}
            </button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
