import { type ReactNode, useEffect, useRef, useState } from "react";

export function Popover({
  button,
  children,
  title,
  className = "chip",
  align = "left",
}: {
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  title?: string;
  className?: string;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="pop-anchor" ref={ref}>
      <button type="button" className={className} aria-expanded={open} title={title} onClick={() => setOpen((o) => !o)}>
        {button}
      </button>
      {open && (
        <div className={`popover ${align}`} role="dialog">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function ToggleRow({
  title,
  sub,
  on,
  onChange,
  disabled,
}: {
  title: string;
  sub?: string;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="toggle-row"
      role="switch"
      aria-checked={on}
      aria-disabled={disabled}
      onClick={() => !disabled && onChange(!on)}
    >
      <span className="text">
        <div className="title">{title}</div>
        {sub && <div className="sub">{sub}</div>}
      </span>
      <span className={`switch ${on && !disabled ? "on" : ""}`} />
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "C:\Users\me\Downloads\Snag" → "Downloads\Snag" */
export function shortPath(p: string) {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join("\\") : p;
}
