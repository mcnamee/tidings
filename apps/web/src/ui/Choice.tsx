/**
 * A `fieldset` of radios drawn as segments (Settings Theme and Text size, TID-079's filter editor). Native
 * radios, so the arrow keys, Space and focus work as on any radio group; the chosen segment has a thicker
 * border and weight (never colour alone).
 */
export function Choice<T extends string>({
  legend,
  hint,
  name,
  value,
  options,
  labels,
  onChange,
  columns = 3,
  disabled,
  className = 'mt-4',
  autoFocusChecked = false,
}: {
  legend: string;
  hint?: string;
  name: string;
  value: T | null;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (v: T) => void;
  columns?: 2 | 3;
  /** Options that cannot be chosen (`aria-disabled`, dimmed, still focusable). */
  disabled?: readonly T[];
  className?: string;
  /** The checked radio takes initial focus in a sheet (`data-autofocus`). */
  autoFocusChecked?: boolean;
}) {
  return (
    <fieldset className={className}>
      <legend className="text-base font-medium text-fg">{legend}</legend>
      {hint && <p className="text-sm text-fg-muted">{hint}</p>}
      <div className={`mt-2 grid gap-2 ${columns === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {options.map((o) => {
          const off = disabled?.includes(o) ?? false;
          return (
            <label key={o} className={`relative block ${off ? 'opacity-55' : ''}`}>
              <input
                type="radio"
                name={name}
                value={o}
                checked={value === o}
                aria-disabled={off ? true : undefined}
                data-autofocus={autoFocusChecked && value === o ? '' : undefined}
                onChange={() => {
                  if (!off) onChange(o);
                }}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              />
              <span className="flex min-h-11 items-center justify-center rounded-md border border-line-strong bg-surface px-2 text-center text-base text-fg peer-checked:border-2 peer-checked:border-accent peer-checked:bg-accent-subtle peer-checked:font-semibold peer-checked:text-accent-subtle-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
                {labels[o]}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
