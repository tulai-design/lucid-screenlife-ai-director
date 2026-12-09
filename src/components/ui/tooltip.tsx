import type { ComponentProps } from 'react';
import { Tooltip as Primitive } from 'radix-ui';
import { cn } from 'cn';

export const Tooltip = Primitive.Root;
export const TooltipProvider = Primitive.Provider;
export const TooltipTrigger = Primitive.Trigger;

export function TooltipContent({ className, sideOffset = 5, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Portal>
    <Primitive.Content data-slot="tooltip-content" sideOffset={sideOffset}
      className={cn('z-50 max-w-[min(22rem,calc(100vw-24px))] rounded-md bg-foreground px-2.5 py-1.5 text-xs leading-relaxed text-background shadow-md break-words', className)} {...props} />
  </Primitive.Portal>;
}
