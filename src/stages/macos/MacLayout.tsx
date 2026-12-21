import type { ReactNode } from 'react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from 'glisse';

export function MacLayout({
  className,
  label,
  sidebar,
  children,
}: {
  className: string;
  label: string;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidebarProvider className={'ma-split ' + className} breakpoint={0} shortcut={false}>
      <Sidebar collapsible="none" aria-label={label}>
        <SidebarContent className="ma-side">{sidebar}</SidebarContent>
      </Sidebar>
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}

type Row = { label: string; icon?: ReactNode; active?: boolean; select: () => void };

export function Locations({ title, rows }: { title?: string; rows: Row[] }) {
  return (
    <SidebarGroup>
      {title && <SidebarGroupLabel>{title}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {rows.map(({ label, icon, active, select }) => (
            <SidebarMenuItem key={label}>
              <SidebarMenuButton isActive={active} onClick={select}>
                {icon}
                <span>{label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
