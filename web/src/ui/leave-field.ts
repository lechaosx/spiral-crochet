import { flushSync } from 'react-dom';

/** Takes what is typed in a field as if it were left, before something replaces the field. */
export function leaveField() {
  flushSync(() => {
    const { activeElement } = document;
    if (activeElement instanceof HTMLInputElement) activeElement.blur();
  });
}
