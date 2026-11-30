/**
 * UniConvert interface icons.
 * Drawn on a 20 × 20 grid with 1.5px strokes, square caps and mitred joins.
 * Decorative by default (aria-hidden); pass `aria-label` to expose one.
 */
import type { SVGProps, ReactNode } from "react";

export type IconProps = SVGProps<SVGSVGElement> & { strokeWidth?: number };

function icon(name: string, body: ReactNode) {
  function Icon({ strokeWidth = 1.5, className, ...rest }: IconProps) {
    const labelled = Boolean(rest["aria-label"]);
    return (
      <svg
        viewBox="0 0 20 20"
        width={20}
        height={20}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="square"
        strokeLinejoin="miter"
        focusable="false"
        aria-hidden={labelled ? undefined : true}
        role={labelled ? "img" : undefined}
        className={className}
        {...rest}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

const circle = <circle cx="10" cy="10" r="7.25" />;
const file = (
  <>
    <path d="M5 2.75h6.5l3.75 3.75v10.75H5z" />
    <path d="M11.5 2.75V6.5h3.75" />
  </>
);
const shield = <path d="M10 2.5l6.25 2.4v4.6c0 3.9-2.7 6.8-6.25 8-3.55-1.2-6.25-4.1-6.25-8V4.9z" />;
const cloud = <path d="M6 15.25h8.25a3.25 3.25 0 0 0 .5-6.46A4.75 4.75 0 0 0 5.6 8.3 3.5 3.5 0 0 0 6 15.25z" />;
const clockHands = <path d="M10 6v4.25l2.75 1.75" />;
const cw = (
  <>
    <path d="M16 3.5v4.25h-4.25" />
    <path d="M15.6 7.75A6.5 6.5 0 1 0 16.4 12" />
  </>
);
const ccw = (
  <>
    <path d="M4 3.5v4.25h4.25" />
    <path d="M4.4 7.75A6.5 6.5 0 1 1 3.6 12" />
  </>
);

export const X = icon("X", <path d="M5 5l10 10M15 5L5 15" />);
export const Check = icon("Check", <path d="M4 10.5l4 4L16 6" />);
export const CheckCircle2 = icon("CheckCircle2", <>{circle}<path d="M6.75 10.25l2.25 2.25 4.25-4.5" /></>);
export const AlertCircle = icon("AlertCircle", <>{circle}<path d="M10 6v5M10 13.5v.5" /></>);
export const Info = icon("Info", <>{circle}<path d="M10 9v5M10 6.25v.5" /></>);
export const AlertTriangle = icon("AlertTriangle", <path d="M10 3l8 14H2zM10 8.25v4M10 14.5v.25" />);
export const ArrowRight = icon("ArrowRight", <path d="M3.5 10h12M11.25 5.75L15.5 10l-4.25 4.25" />);
export const ChevronRight = icon("ChevronRight", <path d="M8 5l5 5-5 5" />);
export const ArrowUpDown = icon("ArrowUpDown", <path d="M6.5 4v12.5M3.75 6.75L6.5 4l2.75 2.75M13.5 16V3.5M10.75 13.25L13.5 16l2.75-2.75" />);
export const Search = icon("Search", <><circle cx="8.75" cy="8.75" r="5.25" /><path d="M12.5 12.5L17 17" /></>);
export const SearchX = icon("SearchX", <><circle cx="8.75" cy="8.75" r="5.25" /><path d="M12.5 12.5L17 17M7 7l3.5 3.5M10.5 7L7 10.5" /></>);
export const Menu = icon("Menu", <path d="M3 5.5h14M3 10h14M3 14.5h14" />);
export const Moon = icon("Moon", <path d="M15.75 12.25A6.75 6.75 0 0 1 7.75 4.25a6.75 6.75 0 1 0 8 8z" />);
export const Sun = icon("Sun", <><circle cx="10" cy="10" r="3.25" /><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.35 4.35l1.4 1.4M14.25 14.25l1.4 1.4M4.35 15.65l1.4-1.4M14.25 5.75l1.4-1.4" /></>);
export const Monitor = icon("Monitor", <path d="M2.75 3.75h14.5v10H2.75zM7 17h6M10 13.75V17" />);
export const MonitorSmartphone = Monitor;
export const Cloud = icon("Cloud", cloud);
export const CloudOff = icon("CloudOff", <>{cloud}<path d="M3 3l14 14" /></>);
export const Download = icon("Download", <path d="M10 3v10M5.75 8.75L10 13l4.25-4.25M3.5 16.5h13" />);
export const Upload = icon("Upload", <path d="M10 13V3M5.75 7.25L10 3l4.25 4.25M3.5 16.5h13" />);
export const UploadCloud = Upload;
export const ExternalLink = icon("ExternalLink", <path d="M11 3.5h5.5V9M16.5 3.5L9 11M14 12.25v4.25H3.5V6h4.25" />);
export const Eye = icon("Eye", <><path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" /><circle cx="10" cy="10" r="2.25" /></>);
export const FileText = icon("FileText", <>{file}<path d="M7.75 10.25h4.5M7.75 13h4.5" /></>);
export const FileImage = icon("FileImage", <>{file}<path d="M7 14.75l2.25-3 1.5 1.75 1-1.25 1.5 2.5z" /></>);
export const FileArchive = icon("FileArchive", <>{file}<path d="M9.25 8h1.5M9.25 10.5h1.5M9.25 13h1.5" /></>);
export const FileWarning = icon("FileWarning", <>{file}<path d="M10 9v3M10 14.25v.25" /></>);
export const FileQuestion = icon("FileQuestion", <>{file}<path d="M8.5 9.5a1.5 1.5 0 1 1 2.25 1.3c-.5.3-.75.6-.75 1.2M10 14.25v.25" /></>);
export const Film = icon("Film", <path d="M3 3h14v14H3zM7 3v14M13 3v14M3 7h4M3 13h4M13 7h4M13 13h4" />);
export const Music = icon("Music", <><path d="M8 15V4.5l8-1.75V13" /><circle cx="6" cy="15" r="2" /><circle cx="14" cy="13" r="2" /></>);
export const GripVertical = icon("GripVertical", <path d="M7.5 5h1M11.5 5h1M7.5 10h1M11.5 10h1M7.5 15h1M11.5 15h1" />);
export const Clock = icon("Clock", <>{circle}{clockHands}</>);
export const History = Clock;
export const Loader2 = icon("Loader2", <path d="M10 2.75A7.25 7.25 0 1 1 2.75 10" />);
export const Play = icon("Play", <path d="M6 4l10 6-10 6z" />);
export const Square = icon("Square", <path d="M4.5 4.5h11v11h-11z" />);
export const Star = icon("Star", <path d="M10 2.75l2.2 4.6 5.05.65-3.7 3.45.95 4.95L10 14.1l-4.5 2.3.95-4.95L2.75 8l5.05-.65z" />);
export const Trash2 = icon("Trash2", <path d="M3.5 5.5h13M8 5.5v-2h4v2M5 5.5l.75 11h8.5l.75-11M8.5 8.5v5M11.5 8.5v5" />);
export const Undo2 = icon("Undo2", <path d="M7 4L3.5 7.5 7 11M3.5 7.5h8a4.5 4.5 0 0 1 0 9H8" />);
export const RotateCw = icon("RotateCw", cw);
export const RotateCcw = icon("RotateCcw", ccw);
export const RefreshCw = RotateCw;
export const RefreshCcw = RotateCcw;
export const Crop = icon("Crop", <path d="M5.5 2v12.5H18M2 5.5h12.5V18" />);
export const Scissors = icon("Scissors", <><circle cx="5.5" cy="5.5" r="2.25" /><circle cx="5.5" cy="14.5" r="2.25" /><path d="M7.5 6.75L17 15M7.5 13.25L17 5" /></>);
export const ShieldCheck = icon("ShieldCheck", <>{shield}<path d="M7 10l2 2 4-4" /></>);
export const ShieldAlert = icon("ShieldAlert", <>{shield}<path d="M10 6.5v4M10 13v.25" /></>);
export const ShieldX = icon("ShieldX", <>{shield}<path d="M7.75 7.75l4.5 4.5M12.25 7.75l-4.5 4.5" /></>);
export const SplitSquareHorizontal = icon("SplitSquareHorizontal", <path d="M2.75 3.75h14.5v12.5H2.75zM10 2v16" />);
export const ClipboardPaste = icon("ClipboardPaste", <path d="M7 2.75h6v2.5H7zM7 4H4.25v13.25h11.5V4H13" />);
export const Link2 = icon("Link2", <path d="M8.5 11.5l3-3M9 5.5l1.5-1.5a3.2 3.2 0 0 1 4.5 4.5l-1.5 1.5M11 14.5L9.5 16A3.2 3.2 0 0 1 5 11.5l1.5-1.5" />);
export const User = icon("User", <><circle cx="10" cy="6.75" r="3.25" /><path d="M3.5 17c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" /></>);
