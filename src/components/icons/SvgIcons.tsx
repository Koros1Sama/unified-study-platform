// ==============================================================================
// المنصة التعليمية الموحدة — مكتبة أيقونات المتجهات الخطية (SVG Line-Art Icons)
// Zero Emojis Standard · 100% Crisp Vector Graphics
// ==============================================================================

import React from "react";

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  className?: string;
}

export const SvgIcon: React.FC<IconProps & { children: React.ReactNode }> = ({
  size = 20,
  className = "",
  children,
  ...props
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`svg-ic ${className}`}
    aria-hidden="true"
    {...props}
  >
    {children}
  </svg>
);

export const Icons = {
  // Navigation & Sections
  Slides: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </SvgIcon>
  ),
  Summary: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <line x1="10" y1="9" x2="8" y2="9" />
    </SvgIcon>
  ),
  Emergency: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </SvgIcon>
  ),
  Table: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M3 3h18v18H3z" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="3" y1="15" x2="21" y2="15" />
      <line x1="12" y1="3" x2="12" y2="21" />
    </SvgIcon>
  ),
  Questions: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </SvgIcon>
  ),
  Explorer: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
      <line x1="11" y1="8" x2="11" y2="14" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </SvgIcon>
  ),
  Exam: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="m9 14 2 2 4-4" />
    </SvgIcon>
  ),
  Interactive: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </SvgIcon>
  ),

  // UI Controls
  Search: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </SvgIcon>
  ),
  Filter: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </SvgIcon>
  ),
  Check: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="20 6 9 17 4 12" />
    </SvgIcon>
  ),
  Cross: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </SvgIcon>
  ),
  Target: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </SvgIcon>
  ),
  Tip: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </SvgIcon>
  ),
  Bookmark: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </SvgIcon>
  ),
  BookmarkFill: (p: IconProps) => (
    <SvgIcon {...p} fill="currentColor">
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </SvgIcon>
  ),
  Sun: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </SvgIcon>
  ),
  Moon: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </SvgIcon>
  ),
  Eye: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </SvgIcon>
  ),
  EyeOff: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </SvgIcon>
  ),
  Hash: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="4" y1="9" x2="20" y2="9" />
      <line x1="4" y1="15" x2="20" y2="15" />
      <line x1="10" y1="3" x2="8" y2="21" />
      <line x1="16" y1="3" x2="14" y2="21" />
    </SvgIcon>
  ),
  Back: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="9 14 4 9 9 4" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </SvgIcon>
  ),
  Translate: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M5 8l6 6" />
      <path d="M4 14l6-6 2-3" />
      <path d="M2 5h12" />
      <path d="M7 2h1" />
      <path d="M22 22l-5-10-5 10" />
      <path d="M14 18h6" />
    </SvgIcon>
  ),
  ChevronRight: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="9 18 15 12 9 6" />
    </SvgIcon>
  ),
  ChevronLeft: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="15 18 9 12 15 6" />
    </SvgIcon>
  ),
  ChevronDown: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="6 9 12 15 18 9" />
    </SvgIcon>
  ),
  ChevronUp: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="18 15 12 9 6 15" />
    </SvgIcon>
  ),
  ArrowRight: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </SvgIcon>
  ),
  ArrowLeft: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </SvgIcon>
  ),
  ZoomIn: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
      <line x1="11" y1="8" x2="11" y2="14" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </SvgIcon>
  ),
  ZoomOut: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
      <line x1="8" y1="11" x2="14" y2="11" />
    </SvgIcon>
  ),
  Reset: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </SvgIcon>
  ),
  Maximize: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    </SvgIcon>
  ),
  Minimize: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
    </SvgIcon>
  ),
  Focus: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M3 9V5a2 2 0 0 1 2-2h4" />
      <path d="M15 3h4a2 2 0 0 1 2 2v4" />
      <path d="M21 15v4a2 2 0 0 1-2 2h-4" />
      <path d="M9 21H5a2 2 0 0 1-2-2v-4" />
    </SvgIcon>
  ),
  Normal: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <line x1="9" y1="3" x2="9" y2="21" />
    </SvgIcon>
  ),
  Menu: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </SvgIcon>
  ),
  Grid: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </SvgIcon>
  ),
  List: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </SvgIcon>
  ),
  Jump: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </SvgIcon>
  ),
  Portal: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </SvgIcon>
  ),
  Clock: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </SvgIcon>
  ),
  Definitions: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <path d="M9 7h7" />
      <path d="M9 11h7" />
      <path d="M9 15h4" />
    </SvgIcon>
  ),
  Glossary: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" />
    </SvgIcon>
  ),
  Patterns: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M3 3h7v7H3z" />
      <path d="M14 3h7v7h-7z" />
      <path d="M3 14h7v7H3z" />
      <path d="M14 14h7v7h-7z" />
      <path d="M6.5 6.5h0" />
      <path d="M17.5 6.5h0" />
      <path d="M6.5 17.5h0" />
      <path d="M17.5 17.5h0" />
    </SvgIcon>
  ),
  Lab: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M9 3h6" />
      <path d="M10 3v5l-5 9a3 3 0 0 0 2.6 4.5h8.8A3 3 0 0 0 19 17l-5-9V3" />
      <line x1="7.5" y1="14" x2="16.5" y2="14" />
    </SvgIcon>
  ),
  Flag: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" y1="22" x2="4" y2="15" />
    </SvgIcon>
  ),
  Award: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </SvgIcon>
  ),
  Layers: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </SvgIcon>
  ),
  Warning: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </SvgIcon>
  ),
  Twin: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="2" y="7" width="12" height="14" rx="2" ry="2" />
      <path d="M10 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
    </SvgIcon>
  ),
  Settings: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </SvgIcon>
  ),
  Models: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M9 14h6" />
      <path d="M9 10h6" />
      <path d="M9 18h4" />
    </SvgIcon>
  ),
  Shuffle: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="16 3 21 3 21 8" />
      <line x1="4" y1="20" x2="21" y2="3" />
      <polyline points="21 16 21 21 16 21" />
      <line x1="15" y1="15" x2="21" y2="21" />
      <line x1="4" y1="4" x2="9" y2="9" />
    </SvgIcon>
  ),
  Rotate: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="1 4 1 10 7 10" />
      <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
    </SvgIcon>
  ),
  Pen: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </SvgIcon>
  ),
  Plus: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </SvgIcon>
  ),
  Minus: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="5" y1="12" x2="19" y2="12" />
    </SvgIcon>
  ),
  Copy: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </SvgIcon>
  ),
  Download: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </SvgIcon>
  ),
  Print: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </SvgIcon>
  ),
  Share: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </SvgIcon>
  ),
  Laptop: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <line x1="2" y1="20" x2="22" y2="20" />
    </SvgIcon>
  ),
  Mobile: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
      <line x1="12" y1="18" x2="12.01" y2="18" />
    </SvgIcon>
  ),
  BookOpen: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </SvgIcon>
  ),
  Columns: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="12" y1="3" x2="12" y2="21" />
    </SvgIcon>
  ),
  SinglePage: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <line x1="9" y1="7" x2="15" y2="7" />
      <line x1="9" y1="11" x2="15" y2="11" />
      <line x1="9" y1="15" x2="13" y2="15" />
    </SvgIcon>
  ),
  Upload: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </SvgIcon>
  ),
  WifiOff: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="1" y1="1" x2="23" y2="23" />
      <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
      <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
      <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
      <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <line x1="12" y1="20" x2="12.01" y2="20" />
    </SvgIcon>
  ),
  Contrast: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" stroke="none" />
    </SvgIcon>
  ),
  Send: (p: IconProps) => (
    <SvgIcon {...p}>
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </SvgIcon>
  ),
  Shield: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </SvgIcon>
  ),
  Alert: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </SvgIcon>
  ),
  ScrollVertical: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M12 3v18" />
      <polyline points="8 7 12 3 16 7" />
      <polyline points="8 17 12 21 16 17" />
    </SvgIcon>
  ),
  TapRipple: (p: IconProps) => (
    <SvgIcon {...p}>
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="8" strokeDasharray="3 2.5" />
    </SvgIcon>
  ),
  WordFocus: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M5 17L9.5 6h1l4.5 11" />
      <line x1="7" y1="13.5" x2="13" y2="13.5" />
      <line x1="4" y1="20" x2="20" y2="20" />
      <circle cx="18.5" cy="8.5" r="2" />
    </SvgIcon>
  ),
  Volume: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </SvgIcon>
  ),
  User: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </SvgIcon>
  ),
  Cloud: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
    </SvgIcon>
  ),
  CloudCheck: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
      <polyline points="9.5 13 11.5 15 15 11" />
    </SvgIcon>
  ),
  Archive: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="21 8 21 21 3 21 3 8" />
      <rect x="1" y="3" width="22" height="5" rx="1" />
      <line x1="10" y1="12" x2="14" y2="12" />
    </SvgIcon>
  ),
  Mail: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <polyline points="22 6 12 13 2 6" />
    </SvgIcon>
  ),
  Lock: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </SvgIcon>
  ),
  LogOut: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </SvgIcon>
  ),
  GraduationCap: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M22 10L12 5 2 10l10 5 10-5z" />
      <path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5" />
      <path d="M22 10v6" />
    </SvgIcon>
  ),
  Trash: (p: IconProps) => (
    <SvgIcon {...p}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </SvgIcon>
  ),
  ExternalLink: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </SvgIcon>
  ),
  Play: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="6 4 20 12 6 20 6 4" />
    </SvgIcon>
  ),
  Pause: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </SvgIcon>
  ),
  Video: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="2" y="5" width="15" height="14" rx="2" />
      <polygon points="17 10 22 7 22 17 17 14 17 10" />
    </SvgIcon>
  ),
  Subtitles: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="2" y="4" width="20" height="16" rx="2.5" />
      <line x1="6" y1="13" x2="12" y2="13" />
      <line x1="15" y1="13" x2="18" y2="13" />
      <line x1="6" y1="16.5" x2="9" y2="16.5" />
      <line x1="12" y1="16.5" x2="18" y2="16.5" />
    </SvgIcon>
  ),
  VolumeMute: (p: IconProps) => (
    <SvgIcon {...p}>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="23" y1="9" x2="17" y2="15" />
      <line x1="17" y1="9" x2="23" y2="15" />
    </SvgIcon>
  ),
  BoardImage: (p: IconProps) => (
    <SvgIcon {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </SvgIcon>
  ),
  Heart: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </SvgIcon>
  ),
  Telegram: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M21.5 3.5L2.5 10.8c-.9.35-.88 1.62.03 1.94l4.72 1.64 1.82 5.45c.26.78 1.24.97 1.78.35l2.68-3.1 4.74 3.47c.68.5 1.65.14 1.83-.68L22.9 4.9c.18-.85-.62-1.56-1.4-1.4z" />
      <path d="M7.25 14.38L18.2 7.4" />
    </SvgIcon>
  ),
  WhatsApp: (p: IconProps) => (
    <SvgIcon {...p}>
      <path d="M21 11.5a8.5 8.5 0 0 1-12.55 7.48L3 20.5l1.56-5.22A8.5 8.5 0 1 1 21 11.5z" />
      <path d="M9.4 8.6c-.2-.45-.42-.46-.62-.47h-.53c-.2 0-.5.07-.76.36-.26.3-1 .98-1 2.38s1.02 2.76 1.16 2.95c.14.2 1.97 3.16 4.86 4.3 2.4.95 2.9.76 3.42.71.52-.05 1.69-.69 1.93-1.36.24-.67.24-1.24.17-1.36-.07-.12-.26-.19-.55-.33-.29-.14-1.69-.83-1.95-.93-.26-.1-.45-.14-.64.14-.19.29-.74.93-.9 1.12-.17.19-.34.22-.62.07-.29-.14-1.21-.45-2.3-1.42-.85-.76-1.43-1.7-1.6-1.99-.17-.29-.02-.44.12-.58.13-.13.29-.34.43-.5.14-.17.19-.29.29-.48.1-.19.05-.36-.02-.5-.07-.14-.62-1.54-.88-2.1z" />
    </SvgIcon>
  )
};
