"use client";

type Props = { label: string; checked: boolean; onChange: (checked: boolean) => void };

// The visible track is 46x28; the button around it is 44px tall to be tappable.
export function Switch({ label, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 min-w-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className={`relative h-7 w-[46px] rounded-full ${checked ? "bg-ink" : "bg-control-off"}`}>
        <span
          className={`absolute top-[3px] size-[22px] rounded-full bg-surface motion-safe:transition-[left] ${checked ? "left-[21px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}
