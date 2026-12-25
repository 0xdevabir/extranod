type Props = { size?: number; className?: string };

function Icon({ size = 24, className, children }: Props & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={`shrink-0 ${className ?? ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CameraIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 7h4l2-3h6l2 3h4v13H3z" />
    <circle cx="12" cy="13" r="4" />
  </Icon>
);
export const AlertIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M12 3 2 21h20z" />
    <path d="M12 10v5M12 18v.01" />
  </Icon>
);
export const ChevronIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);
export const BackIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m15 5-7 7 7 7" />
  </Icon>
);
export const PlusIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const MinusIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M5 12h14" />
  </Icon>
);
export const CloseIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);
export const ImageIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M3 4h18v16H3z" />
    <path d="m3 17 5-6 4 4 3-3 6 6" />
  </Icon>
);
export const PenIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m4 20 1-5L16 4l4 4L9 19z" />
  </Icon>
);
export const LinkIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M12 15V3M7 8l5-5 5 5M5 13v8h14v-8" />
  </Icon>
);
export const SignalOffIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M4 20v-4M10 20v-8M16 20V8M3 3l18 18" />
  </Icon>
);
export const PrintIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M7 9V3h10v6M7 17H3V9h18v8h-4M7 14h10v7H7z" />
  </Icon>
);
export const TickIcon = (p: Props) => (
  <Icon {...p}>
    <path d="m4 12.5 5.5 5.5L20 7" />
  </Icon>
);
