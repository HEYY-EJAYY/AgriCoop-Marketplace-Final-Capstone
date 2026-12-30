import type { KeyboardEvent } from "react";

export type FilterTab<T extends string> = { id: T; label: string; count?: number; attention?: boolean };

/** Row of single-choice filters with counts. Scrolls sideways on small screens. */
export function FilterTabs<T extends string>({ label, tabs, value, onChange, variant = "filter" }: {
  label: string;
  tabs: ReadonlyArray<FilterTab<T>>;
  value: T;
  onChange: (id: T) => void;
  variant?: "filter" | "section";
}) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onChange(tabs[next]!.id);
    (event.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  const section = variant === "section";
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex gap-2 overflow-x-auto ${section ? "rounded-2xl border border-[#dce4d6] bg-[#fffdf8] p-1.5" : "pb-1 sm:flex-wrap sm:overflow-visible"}`}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            data-testid={`tab-${tab.id}`}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-bold ${section ? "flex-1 justify-center sm:px-5" : ""} ${
              selected ? "bg-[#1f4f36] text-white" : section ? "text-[#315640] hover:bg-[#edf3e9]" : "bg-[#edf3e9] text-[#315640] hover:bg-[#e2ebdc]"
            }`}
            onClick={() => onChange(tab.id)}
            onKeyDown={event => move(event, index)}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold ${
                tab.attention ? "bg-[#a34838] text-white" : selected ? "bg-white/20 text-white" : "bg-white text-[#315640]"
              }`}>
                {tab.count > 99 ? "99+" : tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
