import { PageFrame, marketingShellClass } from "@/components/AgriShell";
import { Compass, Home, ShoppingBasket } from "lucide-react";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <PageFrame>
      <main className={`${marketingShellClass} flex min-h-[60vh] items-center justify-center py-16`}>
        <div className="agri-card w-full max-w-lg p-6 text-center sm:p-8">
          <Compass className="mx-auto h-14 w-14 text-[#7ba15b]" aria-hidden />
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.18em] text-[#3f6f45]">Error 404</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#254f37] sm:text-4xl">Page not found</h1>
          <p className="mt-4 text-sm leading-6 text-[#5a6d5f]">
            We couldn&apos;t find that page. The link may be old, or the page may have been moved.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/marketplace" className="agri-button min-h-11 no-underline">
              <ShoppingBasket className="h-4 w-4" aria-hidden />
              Back to marketplace
            </Link>
            <Link href="/" className="agri-ghost min-h-11 no-underline">
              <Home className="h-4 w-4" aria-hidden />
              Home
            </Link>
          </div>
        </div>
      </main>
    </PageFrame>
  );
}
