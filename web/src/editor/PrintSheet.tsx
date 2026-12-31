import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { unbroken } from '../pattern/text.ts';

/** The pattern on paper. It is only in the page while it is printed, also from the browser's menu. */
export function PrintSheet({ sheet }: { readonly sheet: () => string }) {
  const [isPrinting, setPrinting] = useState(false);
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);
  return (
    isPrinting &&
    createPortal(<pre className="print-sheet">{unbroken(sheet())}</pre>, document.body)
  );
}
