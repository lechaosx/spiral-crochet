import {
  type ComponentProps,
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { formatNumber, parseLength, parseNumber, UNITS, type Unit } from '../units.ts';

interface FieldProps {
  readonly label: string;
  readonly isLabelHidden?: boolean;
  /** What to say below it, where an error stands instead. Without it that covers the label. */
  readonly hint?: ReactNode;
  /** What stands in the line of the label, at its end. */
  readonly corner?: ReactNode;
}

/** What follows from a field, or what is wrong with it, always in the same place. */
function Below({ id, hint, error }: { id: string; hint: ReactNode; error: string | null }) {
  if (error !== null) {
    return (
      <p id={id} className={`below error ${hint ? '' : 'over'}`} role="alert">
        {error}
      </p>
    );
  }
  return (
    hint && (
      <p id={id} className="below">
        {hint}
      </p>
    )
  );
}

/** Text that takes effect once it is confirmed or left, unless it is refused. */
function useTyping(text: string, take: (typed: string) => string | null) {
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = () => {
    setTyped(null);
    setError(null);
  };
  // What was refused is of no use any more once the value has changed from elsewhere.
  const [textBefore, setTextBefore] = useState(text);
  if (text !== textBefore) {
    setTextBefore(text);
    if (error !== null) stop();
  }
  const finish = () => {
    if (typed === null || typed === text) return stop();
    const problem = take(typed);
    if (problem === null) stop();
    else setError(problem);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') finish();
    if (event.key === 'Escape' && typed !== null) {
      event.stopPropagation();
      stop();
    }
  };
  const input = {
    type: 'text',
    autoComplete: 'off',
    'data-typing': typed !== null || undefined,
    value: typed ?? text,
    'aria-invalid': error !== null,
    onChange: (event: { target: { value: string } }) => setTyped(event.target.value),
    onBlur: finish,
  } as const;
  return { input, error, press, isTyping: typed !== null };
}

interface TextNumberProps extends FieldProps {
  readonly text: string;
  readonly suffix: string;
  readonly parse: (text: string) => number | null;
  /** What to say about a value that cannot be taken, or null. */
  readonly refuse: (value: number) => string | null;
  readonly example: string;
  readonly isDisabled?: boolean;
  readonly onCommit: (value: number) => void;
  /** Goes up or down by steps from the keyboard. */
  readonly onStep: (steps: number) => void;
  readonly children?: ReactNode;
}

function TextNumber(props: TextNumberProps) {
  const { label, isLabelHidden, hint, text, suffix, parse, refuse, example } = props;
  const { isDisabled = false, onCommit, onStep } = props;
  const id = useId();
  const { input, error, press, isTyping } = useTyping(text, (typed) => {
    const value = parse(typed);
    if (value === null) return `Type a number, such as ${example}`;
    const problem = refuse(value);
    if (problem === null) onCommit(value);
    return problem;
  });
  const pressKey = (event: KeyboardEvent<HTMLInputElement>) => {
    press(event);
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !isTyping) {
      event.preventDefault();
      onStep((event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1));
    }
  };
  const stepper = (sign: '−' | '+') => (
    <button
      type="button"
      className="stepper"
      tabIndex={-1}
      disabled={isDisabled}
      aria-label={`${label}, ${sign === '+' ? 'more' : 'less'}`}
      onClick={() => onStep(sign === '+' ? 1 : -1)}
    >
      {sign}
    </button>
  );
  return (
    <div className="field">
      <label htmlFor={id} className={isLabelHidden ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <div className="field-row">
        <div className="number">
          {stepper('−')}
          <input
            {...input}
            id={id}
            inputMode="decimal"
            disabled={isDisabled}
            aria-describedby={hint || error ? `${id}-below` : undefined}
            onFocus={(event) => event.target.select()}
            onKeyDown={pressKey}
          />
          <span aria-hidden="true">{suffix}</span>
          {stepper('+')}
        </div>
        {props.children}
      </div>
      {props.corner}
      <Below id={`${id}-below`} {...{ hint, error }} />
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
  const { input, error, press } = useTyping(text, (typed) => {
    const value = typed.trim();
    if (value === text) return null;
    const problem = refuse?.(value) ?? null;
    if (problem === null) onCommit(value);
    return problem;
  });
  return (
    <div className="field">
      <label htmlFor={id} className={isLabelHidden ? 'visually-hidden' : undefined}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        list={suggestions && `${id}-suggestions`}
        aria-describedby={hint || error ? `${id}-below` : undefined}
        onKeyDown={press}
      />
      {suggestions && (
        <datalist id={`${id}-suggestions`}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      )}
      <Below id={`${id}-below`} {...{ hint, error }} />
    </div>
  );
}

/** A name that is a heading at the same time. */
export function NameField(props: {
  readonly label: string;
  readonly name: string;
  readonly onRename: (name: string) => void;
}) {
  const { label, name, onRename } = props;
  const { input, press } = useTyping(name, (typed) => {
    onRename(typed);
    return null;
  });
  return (
    <input
      {...input}
      className="name"
      aria-label={label}
      title={name}
      onKeyDown={(event) => {
        press(event);
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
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
  readonly isDisabled?: boolean;
  readonly onCommit: Commit;
  readonly children?: ReactNode;
}

/** Longer than anything crocheted in one piece. */
export const LONGEST = 10_000;

/** What is wrong with a length that was typed, or null. */
export function refuseLength(mm: number, unit: Unit, min: number, max: number, extraDigits = 0) {
  const show = (value: number) => `${formatNumber(value, unit, extraDigits)} ${unit}`;
  if (mm < min) return `At least ${show(min)}`;
  return mm > max ? `At most ${show(max)}` : null;
}

export const lengthExample = (unit: Unit) => (unit === 'in' ? '4.5 or 12 cm' : '12 or 4.5 in');

/** A length moved by steps of its last digit. */
export function stepLength(mm: number, unit: Unit, steps: number, extraDigits = 0): number {
  const step = UNITS[unit].mm / 10 ** (UNITS[unit].digits + extraDigits);
  return (Math.round(mm / step) + steps) * step;
}

export function LengthField(props: LengthFieldProps) {
  const { mm, unit, min, max = LONGEST, extraDigits = 0, label, onCommit, ...rest } = props;
  return (
    <TextNumber
      {...rest}
      label={label}
      text={formatNumber(mm, unit, extraDigits)}
      suffix={unit}
      parse={(text) => parseLength(text, unit)}
      refuse={(value) => refuseLength(value, unit, min, max, extraDigits)}
      example={lengthExample(unit)}
      onCommit={(value) => onCommit(value)}
      onStep={(steps) => {
        const next = stepLength(mm, unit, steps, extraDigits);
        onCommit(Math.min(max, Math.max(min, next)), `${label} by steps`);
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
  readonly parse?: (text: string) => number | null;
  readonly isDisabled?: boolean;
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
      parse={parseNumber}
      {...rest}
      label={label}
      text={value === null ? '' : String(Number(value.toFixed(digits)) + 0)}
      suffix={suffix}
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
  const { label, value, min, max, step = 1, isDisabled, onCommit } = field;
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
        disabled={isDisabled}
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

/** A reason, which shows while what stands before it is pointed at or has the focus. */
export const Why = ({ children, ...rest }: ComponentProps<'small'>) => (
  <small role="tooltip" className="why" {...rest}>
    {children}
  </small>
);

interface ChoiceProps<T extends string> extends FieldProps {
  readonly value: T | null;
  readonly options: readonly {
    readonly value: T;
    readonly label: string;
    readonly picture?: ReactNode;
    readonly isDisabled?: boolean;
    /** Why it cannot be chosen, or why it does not hold although it is. */
    readonly why?: string | null;
  }[];
  readonly onChange: (value: T) => void;
  /** The one that is chosen already is pressed. */
  readonly onConfirm?: () => void;
}

/** One of a few options, all in view. */
export function Choice<T extends string>(props: ChoiceProps<T>) {
  const { label, isLabelHidden, hint, corner, value, options, onChange, onConfirm } = props;
  const id = useId();
  const isPictured = options.some(({ picture }) => picture !== undefined);
  return (
    <fieldset className="field" aria-describedby={hint ? `${id}-below` : undefined}>
      <legend className={isLabelHidden ? 'visually-hidden' : undefined}>{label}</legend>
      <div className={isPictured ? 'options pictured' : 'options'}>
        {options.map(({ value: own, label, picture, isDisabled, why }) => (
          <Fragment key={own}>
            <label>
              <input
                type="radio"
                name={id}
                checked={value === own}
                disabled={isDisabled}
                // It still takes the focus and a press, which say why.
                aria-disabled={(why && value !== own) || undefined}
                aria-invalid={(why && value === own) || undefined}
                aria-describedby={why ? `${id}-${own}` : undefined}
                onChange={() => !why && onChange(own)}
                onClick={() => value === own && onConfirm?.()}
              />
              <span>
                {picture}
                {label}
              </span>
            </label>
            {why && <Why id={`${id}-${own}`}>{why}</Why>}
          </Fragment>
        ))}
      </div>
      {corner}
      <Below id={`${id}-below`} error={null} hint={hint} />
    </fieldset>
  );
}
