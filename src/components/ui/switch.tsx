import type { ComponentProps } from 'react';
import { Switch as Primitive } from 'radix-ui';
import { cn } from 'cn';

export function Switch({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root
    data-slot="switch"
    className={cn('inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-muted-foreground/30 transition-colors data-[state=checked]:bg-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', className)}
    {...props}
  >
    <Primitive.Thumb data-slot="switch-thumb"
      className="pointer-events-none block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[18px]" />
  </Primitive.Root>;
}
