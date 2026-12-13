import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onInput' | 'onFocus'> & {
  value: string;
  onValueChange(value: string): void;
};

/** A service configuration field must never pick up the studio login. */
export function ConfigInput({ type, value, onValueChange, ...props }: Props) {
  return <Input {...props} type={type} value={value}
    autoComplete={type === 'password' ? 'new-password' : 'off'} autoCorrect="off" autoCapitalize="off" spellCheck={false}
    data-1p-ignore="true" data-lpignore="true" data-bwignore="true"
    onFocus={event => {
      // Some managers write directly to the DOM without dispatching an input event.
      if (event.currentTarget.value !== value) event.currentTarget.value = value;
    }}
    onInput={event => {
      const field = event.currentTarget;
      // Browsers can ignore autocomplete, and extensions can fill several fields at once.
      if (!event.isTrusted || field !== field.ownerDocument.activeElement || field.matches(':is(:autofill, :-webkit-autofill)')) {
        field.value = value;
        return;
      }
      onValueChange(field.value);
    }} />;
}
