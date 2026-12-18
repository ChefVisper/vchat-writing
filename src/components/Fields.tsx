import {
  useId,
  useState,
  cloneElement,
  isValidElement,
  type ReactNode,
  type ReactElement,
} from "react";
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      {isValidElement(children)
        ? cloneElement(
            children as ReactElement<{ "aria-labelledby"?: string }>,
            { "aria-labelledby": labelId },
          )
        : children}
    </label>
  );
}
export function NumberField({
  label,
  value,
  defaultValue,
  min,
  max,
  step = 1,
  onChange,
  onError,
}: {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  onError: (message: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? value}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={(event) => {
          if (draft === null) return;
          const next = event.currentTarget.valueAsNumber;
          setDraft(null);
          if (
            !Number.isFinite(next) ||
            next < min ||
            next > max ||
            (step === 1 && !Number.isSafeInteger(next))
          ) {
            if (value !== defaultValue) onChange(defaultValue);
            onError(
              `${label} needs ${step === 1 ? "a whole number" : "a number"} between ${min} and ${max}. Restored the default of ${defaultValue}.`,
            );
          } else if (next !== value) onChange(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape")
            event.currentTarget.blur();
        }}
      />
    </Field>
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (b: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
export function Position({
  value,
  onChange,
}: {
  value: string;
  onChange: (s: "before" | "after") => void;
}) {
  return (
    <Field label="Injection position">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as "before" | "after")}
      >
        <option value="before">Before story</option>
        <option value="after">Near continuation</option>
      </select>
    </Field>
  );
}
