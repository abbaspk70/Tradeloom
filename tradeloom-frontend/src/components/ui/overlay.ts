// The look every overlay shares (docs/design/ui-rules.md → 8): the dimmed page behind a
// dialog or sheet, and the surface of popovers and menus
export const backdropClasses =
  'fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0';

export const floatingClasses =
  'z-50 rounded-lg border border-border bg-popover font-sans text-sm text-popover-foreground shadow-lg outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95';
