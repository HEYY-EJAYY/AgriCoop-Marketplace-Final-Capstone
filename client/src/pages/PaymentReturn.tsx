import { PageFrame, shellContainerClass } from "@/components/AgriShell";
import { useAuth } from "@/_core/hooks/useAuth";
import { goToAuth } from "@/const";
import { trpc } from "@/lib/trpc";
import { toUserFacingErrorMessage } from "@shared/userFacingErrors";
import { CheckCircle2, Loader2, QrCode } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation, useSearch } from "wouter";

const POLL_MS = 3000;
const MAX_WAIT_MS = 2 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PayMongo sends the buyer here after the QR Ph page; the webhook, not this page, marks orders paid. */
export default function PaymentReturn() {
  const { user, loading } = useAuth();
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const reference = params.get("ref") ?? "";
  const cancelled = params.get("cancelled") === "1";
  const validReference = UUID.test(reference);
  const startedAt = useRef(Date.now());
  const [timedOut, setTimedOut] = useState(false);
  const isBuyer = user?.role === "buyer" || user?.role === "seller";

  const status = trpc.payments.paymongoStatus.useQuery(
    { reference },
    {
      enabled: Boolean(validReference && isBuyer && !timedOut),
      refetchInterval: query => (query.state.data?.status === "paid" ? false : POLL_MS),
      retry: 1,
    },
  );
  const startPaymongo = trpc.payments.startPaymongoCheckout.useMutation({
    onSuccess: session => window.location.assign(session.checkoutUrl),
    onError: problem => toast.error(toUserFacingErrorMessage(problem.message)),
  });

  useEffect(() => {
    if (timedOut) return;
    const timer = window.setTimeout(() => setTimedOut(true), Math.max(0, MAX_WAIT_MS - (Date.now() - startedAt.current)));
    return () => window.clearTimeout(timer);
  }, [timedOut]);

  const data = status.data;
  const orderIds = data?.orderIds ?? [];
  useEffect(() => {
    if (data?.status !== "paid") return;
    toast.success(orderIds.length > 1 ? "Payment received. Your orders are confirmed." : "Payment received. Your order is confirmed.");
    setLocation(orderIds.length === 1 ? `/orders/${orderIds[0]}` : "/activity");
  }, [data?.status, orderIds, setLocation]);

  if (loading) {
    return <PageFrame><div className="grid min-h-80 place-items-center"><Loader2 className="animate-spin text-[#4e8257]" /></div></PageFrame>;
  }
  if (!user) {
    return (
      <PageFrame>
        <main className={`${shellContainerClass} py-16 text-center`}>
          <h1 className="font-display text-3xl font-bold text-[#244e36]">Sign in to see your payment</h1>
          <button className="agri-button mt-6" type="button" onClick={() => goToAuth("PaymentReturn")}>Sign in</button>
        </main>
      </PageFrame>
    );
  }

  const waiting = validReference && isBuyer && !timedOut && !cancelled && (!data || data.status === "pending");
  const notCompleted = !waiting && data?.status !== "paid";

  return (
    <PageFrame>
      <main className={`${shellContainerClass} mx-auto max-w-xl py-16 text-center`}>
        {data?.status === "paid" ? (
          <>
            <CheckCircle2 className="mx-auto text-[#3f7d4e]" size={40} aria-hidden />
            <h1 className="mt-4 font-display text-3xl font-bold text-[#244e36]">Payment received</h1>
            <p className="mt-3 text-[#5c6c60]">Taking you to your order…</p>
          </>
        ) : waiting ? (
          <div role="status" aria-live="polite">
            <Loader2 className="mx-auto animate-spin text-[#4e8257]" size={36} aria-hidden />
            <h1 className="mt-4 font-display text-3xl font-bold text-[#244e36]">Checking your payment…</h1>
            <p className="mt-3 text-[#5c6c60]">This usually takes a few seconds after you pay in your app. Keep this page open.</p>
          </div>
        ) : notCompleted ? (
          <>
            <QrCode className="mx-auto text-[#8c5a2b]" size={36} aria-hidden />
            <h1 className="mt-4 font-display text-3xl font-bold text-[#244e36]">Payment not completed yet</h1>
            <p className="mt-3 text-[#5c6c60]">
              {!validReference || !isBuyer || data?.status === "not_found"
                ? "We couldn't find this payment for your account."
                : cancelled
                  ? "You left the payment page before paying. Your order is saved."
                  : data?.status === "failed"
                    ? "The payment didn't go through. Your order is saved; you can try again."
                    : "We haven't received a confirmation from PayMongo yet. If money left your account, it will update on its own; otherwise try again."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {orderIds.length > 0 && (
                <button
                  type="button"
                  className="agri-button"
                  disabled={startPaymongo.isPending}
                  aria-busy={startPaymongo.isPending}
                  onClick={() => startPaymongo.mutate({ orderIds })}
                >
                  {startPaymongo.isPending ? <Loader2 className="animate-spin" size={16} /> : null} Try again
                </button>
              )}
              <Link href={orderIds.length === 1 ? `/orders/${orderIds[0]}` : "/activity"} className="agri-ghost no-underline">
                View order
              </Link>
            </div>
          </>
        ) : null}
      </main>
    </PageFrame>
  );
}
