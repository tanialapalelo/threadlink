"use client";

type Props = { label: string; checked: boolean; onChange: (checked: boolean) => void };

// The visible track is 36x20; the button around it is 44px tall to be tappable.
export function Switch({ label, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 min-w-11 items-center justify-center rounded-control"
    >
      <span className={`relative h-5 w-9 rounded-full ${checked ? "bg-accent" : "bg-control-off"}`}>
        <span
          className={`absolute top-0.5 size-4 rounded-full bg-bg motion-safe:transition-[left] ${checked ? "left-[18px]" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}
