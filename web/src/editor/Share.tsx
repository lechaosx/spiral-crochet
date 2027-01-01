import { Check, Copy, Download, Printer, Send } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { PatternSummary } from '../pattern/summary.ts';
import { closePopup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';

interface ShareWaysProps {
  readonly name: string;
  /** Null as long as there is none to share. */
  readonly pattern: PatternSummary | null;
  /** The pattern as text. */
  readonly sheet: () => string;
  /** Downloads the object as a file. */
  readonly onSave: () => void;
}

/** The ways to take something out of the app. */
export function ShareWays({ name, pattern, sheet, onSave }: ShareWaysProps) {
  const [{ step }] = usePreferences();
  const id = useId();
  const [copying, setCopying] = useState<'done' | 'refused' | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pattern has not been copied
  useEffect(() => setCopying(null), [pattern, step]);
  const byHand = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (copying !== 'refused') return;
    byHand.current?.focus();
    byHand.current?.select();
  }, [copying]);
  const copy = async (text: string) => {
    try {
      // It is missing where the page comes over plain HTTP.
      await navigator.clipboard.writeText(text);
      setCopying('done');
    } catch {
      setCopying('refused');
    }
  };
  const canSend = navigator.share !== undefined;
  const send = async (text: string) => {
    try {
      await navigator.share({ title: name, text });
    } catch (error) {
      const isCalledOff = error instanceof DOMException && error.name === 'AbortError';
      if (!isCalledOff) await copy(text);
    }
  };
  return (
    <>
      <h2 id={`${id}-pattern`}>Pattern</h2>
      <button
        type="button"
        aria-describedby={`${id}-pattern`}
        disabled={pattern === null}
        onClick={({ currentTarget }) => {
          closePopup(currentTarget);
          window.print();
        }}
      >
        <Printer aria-hidden="true" />
        Print or PDF
      </button>
      <button
        type="button"
        aria-describedby={`${id}-pattern`}
        disabled={pattern === null}
        onClick={() => (canSend ? send(sheet()) : copy(sheet()))}
      >
        {copying === 'done' ? (
          <Check aria-hidden="true" />
        ) : canSend ? (
          <Send aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
        <span aria-live="polite">
          {copying === 'done' ? 'Copied' : canSend ? 'Send' : 'Copy as text'}
        </span>
      </button>
      {copying === 'refused' && (
        <label className="by-hand">
          <span role="alert">The browser does not let this page copy. Copy it from here:</span>
          <textarea ref={byHand} readOnly rows={6} value={sheet()} />
        </label>
      )}
      <h2 id={`${id}-object`}>Object</h2>
      <button
        type="button"
        aria-describedby={`${id}-object`}
        onClick={({ currentTarget }) => {
          closePopup(currentTarget);
          onSave();
        }}
      >
        <Download aria-hidden="true" />
        Save as file
      </button>
    </>
  );
}
