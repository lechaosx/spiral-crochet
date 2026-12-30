import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { formatNumber, parseLength, parseNumber, UNITS, type Unit } from '../units.ts';

interface FieldProps {
  readonly label: string;
  readonly hint?: ReactNode;
  readonly isLabelHidden?: boolean;
}

interface TextNumberProps extends FieldProps {
  readonly text: string;
  readonly suffix: string;
  readonly parse: (text: string) => number | null;
  /** What to say about a value that cannot be taken, or null. */
  readonly refuse: (value: number) => string | null;
  readonly example: string;
  readonly onCommit: (value: number) => void;
  /** Goes up or down by steps from the keyboard. */
  readonly onStep: (steps: number) => void;
  readonly children?: ReactNode;
}

function TextNumber(props: TextNumberProps) {
  const { label, isLabelHidden, hint, text, suffix, parse, refuse, example, onCommit, onStep } =
    props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = () => {
    if (typed === null || typed === text) {
      setTyped(null);
      setError(null);
      return;
    }
    const value = parse(typed);
    const problem = value === null ? `Type a number, such as ${example}` : refuse(value);
    setError(problem);
    if (problem !== null || value === null) return;
    setTyped(null);
    onCommit(value);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') finish();
    if (event.key === 'Escape' && typed !== null) {
      event.stopPropagation();
      setTyped(null);
      setError(null);
    }
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && typed === null) {
      event.preventDefault();
      onStep((event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1));
    }
  };
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id} className={isLabelHidden ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <div className="field-row">
        <span className="number">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            data-typing={typed !== null || undefined}
            value={typed ?? text}
            aria-invalid={error !== null}
            aria-describedby={described || undefined}
            onChange={(event) => setTyped(event.target.value)}
            onFocus={(event) => event.target.select()}
            onBlur={finish}
            onKeyDown={press}
          />
          <span aria-hidden="true">{suffix}</span>
        </span>
        {props.children}
      </div>
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

interface TextFieldProps extends FieldProps {
  readonly text: string;
  readonly suggestions?: readonly string[];
  /** What to say about a text that cannot be taken, or null. */
  readonly refuse?: (text: string) => string | null;
  readonly onCommit: (text: string) => void;
}

export function TextField(props: TextFieldProps) {
  const { label, isLabelHidden, hint, text, suggestions, refuse, onCommit } = props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = () => {
    const value = (typed ?? text).trim();
    const problem = value === text ? null : (refuse?.(value) ?? null);
    setError(problem);
    if (problem !== null) return;
    setTyped(null);
    if (value !== text) onCommit(value);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') finish();
    if (event.key === 'Escape' && typed !== null) {
      event.stopPropagation();
      setTyped(null);
      setError(null);
    }
  };
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id} className={isLabelHidden ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        list={suggestions && `${id}-suggestions`}
        data-typing={typed !== null || undefined}
        value={typed ?? text}
        aria-invalid={error !== null}
        aria-describedby={described || undefined}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={finish}
        onKeyDown={press}
      />
      {suggestions && (
        <datalist id={`${id}-suggestions`}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      )}
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Edits with the same `joins` in a row are one step to undo. */
type Commit = (value: number, joins?: string) => void;

interface LengthFieldProps extends FieldProps {
  readonly mm: number;
  readonly unit: Unit;
  readonly min: number;
  readonly max?: number;
  /** More digits than suit the size of an object. */
  readonly extraDigits?: number;
  readonly onCommit: Commit;
  readonly children?: ReactNode;
}

/** Longer than anything crocheted in one piece. */
const LONGEST = 10_000;

export function LengthField(props: LengthFieldProps) {
  const { mm, unit, min, max = LONGEST, extraDigits = 0, label, onCommit, ...rest } = props;
  const show = (value: number) => `${formatNumber(value, unit, extraDigits)} ${unit}`;
  const refuse = (value: number) => {
    if (value < min) return `At least ${show(min)}`;
    return value > max ? `At most ${show(max)}` : null;
  };
  const step = UNITS[unit].mm / 10 ** (UNITS[unit].digits + extraDigits);
  return (
    <TextNumber
      {...rest}
      label={label}
      text={formatNumber(mm, unit, extraDigits)}
      suffix={unit}
      parse={(text) => parseLength(text, unit)}
      refuse={refuse}
      example={unit === 'in' ? '4.5 or 12 cm' : '12 or 4.5 in'}
      onCommit={(value) => onCommit(value)}
      onStep={(steps) => {
        const next = Math.min(max, Math.max(min, (Math.round(mm / step) + steps) * step));
        onCommit(next, `${label} by steps`);
      }}
    />
  );
}

interface NumberFieldProps extends FieldProps {
  /** Null leaves it empty. */
  readonly value: number | null;
  readonly suffix: string;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly digits?: number;
  readonly onCommit: Commit;
  readonly children?: ReactNode;
}

export function NumberField(props: NumberFieldProps) {
  const { value, suffix, min, max, step = 1, digits = 0, label, onCommit, ...rest } = props;
  const refuse = (typed: number) => {
    if (typed < min) return `At least ${min}`;
    return typed > max ? `At most ${max}` : null;
  };
  return (
    <TextNumber
      {...rest}
      label={label}
      text={value === null ? '' : String(Number(value.toFixed(digits)) + 0)}
      suffix={suffix}
      parse={parseNumber}
      refuse={refuse}
      example={String(Math.max(min, step))}
      onCommit={(typed) => onCommit(typed)}
      onStep={(steps) => {
        const next = Math.round((value ?? min) / step + steps) * step;
        onCommit(Math.min(max, Math.max(min, next)), `${label} by steps`);
      }}
    />
  );
}

interface RangeFieldProps extends Omit<NumberFieldProps, 'children' | 'value'> {
  readonly value: number;
  /** The part of the range that the slider covers, if not all of it. */
  readonly slider?: { readonly min: number; readonly max: number };
  readonly onPreview: (value: number) => void;
}

/** A number with a slider beside it. */
export function RangeField({ slider, onPreview, ...field }: RangeFieldProps) {
  const { label, value, min, max, step = 1, onCommit } = field;
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const isKeyed = useRef(false);
  // React reports every movement as a change. The native event comes once, when it is let go.
  useEffect(() => {
    const element = input.current;
    const finish = () => {
      if (element === null) return;
      commit.current(Number(element.value), isKeyed.current ? `${label} by steps` : undefined);
    };
    element?.addEventListener('change', finish);
    return () => element?.removeEventListener('change', finish);
  }, [label]);
  return (
    <NumberField {...field}>
      <input
        ref={input}
        type="range"
        aria-label={`${label}, slider`}
        min={slider?.min ?? min}
        max={slider?.max ?? max}
        step={step}
        value={value}
        onPointerDown={() => {
          isKeyed.current = false;
        }}
        onKeyDown={() => {
          isKeyed.current = true;
        }}
        onInput={(event) => onPreview(Number(event.currentTarget.value))}
        onChange={() => {}}
      />
    </NumberField>
  );
}

interface ChoiceProps<T extends string> extends FieldProps {
  readonly value: T | null;
  readonly options: readonly {
    readonly value: T;
    readonly label: string;
    readonly isDisabled?: boolean;
  }[];
  readonly onChange: (value: T) => void;
}

/** One of a few options, all in view. */
export function Choice<T extends string>(props: ChoiceProps<T>) {
  const { label, isLabelHidden, hint, value, options, onChange } = props;
  const name = useId();
  return (
    <fieldset className="field choice">
      <legend className={isLabelHidden ? 'visually-hidden' : undefined}>{label}</legend>
      <div className="options">
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              disabled={option.isDisabled}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}

interface SelectProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly (readonly [value: T, label: string])[];
  readonly onChange: (value: T) => void;
}

export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}
