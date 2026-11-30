/**
 * Single source of truth for every tool: routing, search, SEO copy,
 * category, processing location and honest limitations.
 * Adding a tool = add an entry here + a UI config in src/tools/groups/*.
 */

export type CategoryId = "pdf" | "convert" | "image" | "media" | "download";
export type Runtime = "browser" | "server";

export interface Category {
  id: CategoryId;
  name: string;
  blurb: string;
  /** Tailwind classes for the category accent. */
  accent: string;
  tint: string;
}

export const CATEGORIES: Category[] = [
  { id: "pdf", name: "PDF Toolkit", blurb: "Merge, split, organise, protect and edit PDFs.", accent: "text-rose-600 dark:text-rose-400", tint: "bg-rose-500/10" },
  { id: "convert", name: "Documents", blurb: "Convert between PDF, Word, Excel, PowerPoint, text and more.", accent: "text-sky-600 dark:text-sky-400", tint: "bg-sky-500/10" },
  { id: "image", name: "Images", blurb: "Convert, compress, resize, crop and rotate images.", accent: "text-emerald-600 dark:text-emerald-400", tint: "bg-emerald-500/10" },
  { id: "media", name: "Audio & Video", blurb: "Convert, trim and compress audio and video.", accent: "text-amber-600 dark:text-amber-400", tint: "bg-amber-500/10" },
  { id: "download", name: "Downloader", blurb: "Save media you own or are permitted to download.", accent: "text-violet-600 dark:text-violet-400", tint: "bg-violet-500/10" },
];

export type IconName =
  | "merge" | "split" | "extract" | "trash" | "reorder" | "rotate" | "compress" | "hash" | "stamp" | "lock" | "unlock" | "tags"
  | "images" | "imageDown" | "fileText" | "fileType" | "sheet" | "presentation" | "fileCode" | "scan" | "image" | "crop" | "resize"
  | "audio" | "video" | "scissors" | "gif" | "download" | "wave" | "film";

export interface Tool {
  slug: string;
  name: string;
  /** One line for cards. */
  short: string;
  /** Meta description / intro (≤ 160 chars). */
  description: string;
  category: CategoryId;
  icon: IconName;
  runtime: Runtime;
  keywords: string[];
  /** What the tool accepts, shown under the drop zone. */
  accepts: string;
  steps: string[];
  limitations: string[];
  popular?: boolean;
}

const pdfToImageLimits = [
  "Pages are rendered at the chosen resolution; very large pages are capped at about 36 megapixels to protect memory.",
  "Password-protected PDFs must be unlocked first.",
];

export const TOOLS: Tool[] = [
  /* ------------------------------------------------------------- PDF */
  {
    slug: "merge-pdf", name: "Merge PDF", short: "Combine multiple PDFs into one, in any order.",
    description: "Merge PDF files online for free. Drag to reorder, preview pages, name the result and download one combined PDF — processed privately in your browser.",
    category: "pdf", icon: "merge", runtime: "browser", popular: true, keywords: ["combine", "join", "append", "concatenate"],
    accepts: "PDF files · up to 100 files", steps: ["Add two or more PDFs.", "Drag the cards into the order you want and preview pages.", "Name the output and select Merge."],
    limitations: ["Interactive form fields and bookmarks from source files may not be preserved.", "Password-protected PDFs must be unlocked first."],
  },
  {
    slug: "split-pdf", name: "Split PDF", short: "Split by ranges, every N pages, or into single pages.",
    description: "Split a PDF into multiple files by page ranges, fixed chunks or one file per page. Free, private and processed in your browser.",
    category: "pdf", icon: "split", runtime: "browser", popular: true, keywords: ["separate", "divide", "break apart", "chunks"],
    accepts: "PDF files", steps: ["Add a PDF.", "Choose ranges, a fixed chunk size, or one file per page.", "Download the parts individually or as a ZIP."],
    limitations: ["Bookmarks and links pointing to pages in other parts are not preserved."],
  },
  {
    slug: "extract-pages", name: "Extract Pages", short: "Pull selected pages into a new PDF.",
    description: "Extract selected pages from a PDF into a new document. Click thumbnails or type ranges like 1-3, 7. Runs entirely in your browser.",
    category: "pdf", icon: "extract", runtime: "browser", keywords: ["select pages", "save pages", "copy pages"],
    accepts: "One PDF file", steps: ["Add a PDF.", "Click page thumbnails or type page ranges.", "Select Extract to download a new PDF."],
    limitations: ["Form fields that span pages may stop working in the extracted copy."],
  },
  {
    slug: "delete-pages", name: "Delete Pages", short: "Remove unwanted pages from a PDF.",
    description: "Delete pages from a PDF by clicking thumbnails or typing ranges. Free and private — your file never leaves your device.",
    category: "pdf", icon: "trash", runtime: "browser", keywords: ["remove pages", "drop pages"],
    accepts: "One PDF file", steps: ["Add a PDF.", "Select the pages to remove.", "Download the cleaned PDF."],
    limitations: ["At least one page must remain."],
  },
  {
    slug: "organize-pdf", name: "Organize PDF", short: "Reorder, rotate and remove pages with drag and drop.",
    description: "Reorder PDF pages with drag and drop, rotate or delete individual pages and save a new PDF. Visual page editor in your browser.",
    category: "pdf", icon: "reorder", runtime: "browser", popular: true, keywords: ["reorder", "rearrange", "sort pages", "move pages"],
    accepts: "One PDF file", steps: ["Add a PDF.", "Drag thumbnails to reorder; rotate or remove pages.", "Save the new PDF."],
    limitations: ["Very large documents (hundreds of pages) take longer to render thumbnails."],
  },
  {
    slug: "rotate-pdf", name: "Rotate PDF", short: "Rotate all or selected pages permanently.",
    description: "Rotate PDF pages 90°, 180° or 270° — all pages or just the ones you select. Saved permanently, processed in your browser.",
    category: "pdf", icon: "rotate", runtime: "browser", keywords: ["turn", "landscape", "portrait", "flip"],
    accepts: "One PDF file", steps: ["Add a PDF.", "Choose an angle and which pages to rotate.", "Download the rotated PDF."],
    limitations: [],
  },
  {
    slug: "compress-pdf", name: "Compress PDF", short: "Shrink PDFs with lossless or strong compression.",
    description: "Reduce PDF file size. Choose lossless optimisation that keeps text selectable, or strong compression that re-renders pages as images.",
    category: "pdf", icon: "compress", runtime: "browser", popular: true, keywords: ["reduce size", "shrink", "optimize", "smaller"],
    accepts: "PDF files", steps: ["Add one or more PDFs.", "Pick Lossless or Strong and a quality level.", "Compare sizes and download."],
    limitations: [
      "Lossless mode restructures the file; savings depend on how the PDF was made and may be small.",
      "Strong mode converts every page into an image: text is no longer selectable or searchable and links are lost.",
      "If compression would make a file larger, the original is returned and marked as such.",
    ],
  },
  {
    slug: "add-page-numbers", name: "Add Page Numbers", short: "Stamp page numbers in any corner and style.",
    description: "Add page numbers to a PDF. Choose position, format (1, 1 / 10, Page 1 of 10), starting number, size and colour.",
    category: "pdf", icon: "hash", runtime: "browser", keywords: ["paginate", "numbering", "footer"],
    accepts: "PDF files", steps: ["Add PDFs.", "Pick position, format and style.", "Download the numbered PDFs."],
    limitations: ["Numbers are drawn on top of existing content and may overlap it if the margin is too small."],
  },
  {
    slug: "watermark-pdf", name: "Watermark PDF", short: "Add a text watermark, centred or tiled.",
    description: "Add a text watermark to every page of a PDF. Control opacity, angle, size, colour and layout. Unicode text supported.",
    category: "pdf", icon: "stamp", runtime: "browser", keywords: ["confidential", "draft", "stamp", "brand"],
    accepts: "PDF files", steps: ["Add PDFs.", "Type your watermark and adjust its look.", "Download the watermarked PDFs."],
    limitations: ["Watermarks are drawn as a page layer; they can be removed with PDF editing software, so they deter rather than prevent copying."],
  },
  {
    slug: "protect-pdf", name: "Protect PDF", short: "Encrypt with a password (AES-256).",
    description: "Password-protect a PDF with AES-256 encryption and optional permission restrictions. Encryption happens in your browser — the password never leaves your device.",
    category: "pdf", icon: "lock", runtime: "browser", keywords: ["encrypt", "password", "secure", "lock"],
    accepts: "PDF files", steps: ["Add PDFs.", "Enter a password and choose permissions.", "Download the encrypted PDFs."],
    limitations: ["AES-256 requires a PDF 2.0 / Acrobat X-compatible viewer — all current viewers qualify.", "Permission flags are honoured by compliant viewers but are not a strong technical barrier; only the open password is."],
  },
  {
    slug: "unlock-pdf", name: "Unlock PDF", short: "Remove a password you know.",
    description: "Remove password protection from a PDF using the correct password. UniConvert never cracks or bypasses passwords.",
    category: "pdf", icon: "unlock", runtime: "browser", keywords: ["decrypt", "remove password"],
    accepts: "Encrypted PDF files", steps: ["Add a protected PDF.", "Enter its password.", "Download the unlocked copy."],
    limitations: ["You must know the password. Password recovery or cracking is intentionally not offered.", "Some legacy or proprietary encryption schemes are not supported."],
  },
  {
    slug: "edit-pdf-metadata", name: "Edit PDF Metadata", short: "Change title, author, subject and keywords.",
    description: "View and edit PDF metadata — title, author, subject, keywords, creator and producer — directly in your browser.",
    category: "pdf", icon: "tags", runtime: "browser", keywords: ["properties", "title", "author", "info"],
    accepts: "One PDF file", steps: ["Add a PDF.", "Edit the fields.", "Save a copy with the new metadata."],
    limitations: ["Embedded XMP metadata streams written by other tools are left in place and may still contain old values."],
  },
  {
    slug: "images-to-pdf", name: "Images to PDF", short: "Turn photos and scans into one PDF.",
    description: "Combine JPG, PNG, WebP or HEIC images into a single PDF. Reorder with drag and drop, choose page size and margins.",
    category: "pdf", icon: "images", runtime: "browser", popular: true, keywords: ["photos to pdf", "scan to pdf", "picture to pdf"],
    accepts: "JPG, PNG, WebP, GIF, BMP, HEIC", steps: ["Add images.", "Drag to reorder and pick a page size.", "Download one PDF."],
    limitations: ["Animated GIFs use their first frame.", "Non-JPEG/PNG images are converted to PNG before embedding, which can increase size."],
  },
  {
    slug: "pdf-to-images", name: "PDF to Images", short: "Export pages as JPG or PNG images.",
    description: "Convert PDF pages to JPG or PNG images at the resolution you choose. Download single images or a ZIP.",
    category: "pdf", icon: "imageDown", runtime: "browser", keywords: ["export pages", "rasterize", "png", "jpg"],
    accepts: "PDF files", steps: ["Add PDFs.", "Pick format, resolution and pages.", "Download images or a ZIP."],
    limitations: pdfToImageLimits,
  },

  /* ---------------------------------------------------------- Convert */
  {
    slug: "pdf-to-word", name: "PDF to Word", short: "Convert PDF to editable DOCX.",
    description: "Convert PDF to an editable Word document (DOCX), keeping text, tables, images and layout as closely as possible.",
    category: "convert", icon: "fileText", runtime: "server", popular: true, keywords: ["pdf to docx", "editable", "doc"],
    accepts: "PDF files · up to 50 pages", steps: ["Add a PDF.", "It is uploaded securely, converted and deleted immediately.", "Download the DOCX."],
    limitations: ["Works best with text-based PDFs. Scanned PDFs produce images — run OCR first.", "Complex layouts, multi-column text and unusual fonts may shift.", "Requires the processing server."],
  },
  {
    slug: "word-to-pdf", name: "Word to PDF", short: "Convert DOC/DOCX/ODT to PDF.",
    description: "Convert Word documents (DOCX, DOC, ODT, RTF) to PDF with LibreOffice, preserving fonts, images and layout.",
    category: "convert", icon: "fileType", runtime: "server", popular: true, keywords: ["docx to pdf", "doc to pdf", "odt"],
    accepts: "DOCX, DOC, ODT, RTF", steps: ["Add a document.", "It is converted with LibreOffice on the server and deleted immediately.", "Download the PDF."],
    limitations: ["Fonts not available on the server are substituted with metric-compatible alternatives, which can change line breaks.", "Macros are never executed.", "Requires the processing server."],
  },
  {
    slug: "pdf-to-excel", name: "PDF to Excel", short: "Extract tables from PDF to XLSX.",
    description: "Extract tables from text-based PDFs into an Excel workbook (XLSX), one sheet per page with detected tables.",
    category: "convert", icon: "sheet", runtime: "server", keywords: ["pdf to xlsx", "tables", "spreadsheet"],
    accepts: "PDF files · up to 50 pages", steps: ["Add a PDF.", "Tables are detected on each page.", "Download the XLSX."],
    limitations: ["Only text-based PDFs with ruled or clearly aligned tables extract well.", "Merged cells and multi-line cells may be split.", "Requires the processing server."],
  },
  {
    slug: "excel-to-pdf", name: "Excel to PDF", short: "Convert XLSX/XLS/ODS sheets to PDF.",
    description: "Convert Excel spreadsheets (XLSX, XLS, ODS, CSV) to PDF using LibreOffice, keeping print areas and formatting.",
    category: "convert", icon: "sheet", runtime: "server", keywords: ["xlsx to pdf", "spreadsheet to pdf"],
    accepts: "XLSX, XLS, ODS", steps: ["Add a spreadsheet.", "It is converted on the server and deleted immediately.", "Download the PDF."],
    limitations: ["Wide sheets follow the workbook's page setup; set print areas in Excel for best results.", "Requires the processing server."],
  },
  {
    slug: "pdf-to-powerpoint", name: "PDF to PowerPoint", short: "Turn each PDF page into a slide.",
    description: "Convert a PDF into a PowerPoint (PPTX) presentation with one high-resolution slide per page. Created in your browser.",
    category: "convert", icon: "presentation", runtime: "browser", keywords: ["pdf to pptx", "slides"],
    accepts: "PDF files", steps: ["Add a PDF.", "Choose image quality.", "Download the PPTX."],
    limitations: ["Each slide contains an image of the page — text is not editable. This keeps the layout exact; use PDF to Word if you need editable text."],
  },
  {
    slug: "powerpoint-to-pdf", name: "PowerPoint to PDF", short: "Convert PPTX/PPT/ODP to PDF.",
    description: "Convert PowerPoint presentations (PPTX, PPT, ODP) to PDF with LibreOffice — one page per slide.",
    category: "convert", icon: "presentation", runtime: "server", keywords: ["pptx to pdf", "slides to pdf"],
    accepts: "PPTX, PPT, ODP", steps: ["Add a presentation.", "It is converted on the server and deleted immediately.", "Download the PDF."],
    limitations: ["Animations, transitions and embedded video are not represented in PDF.", "Requires the processing server."],
  },
  {
    slug: "pdf-to-jpg", name: "PDF to JPG", short: "Save every page as a JPG.",
    description: "Convert PDF pages to high-quality JPG images in your browser. Choose resolution and quality; download as ZIP.",
    category: "convert", icon: "imageDown", runtime: "browser", popular: true, keywords: ["pdf to jpeg", "pdf to image"],
    accepts: "PDF files", steps: ["Add PDFs.", "Pick resolution and quality.", "Download JPGs or a ZIP."], limitations: pdfToImageLimits,
  },
  {
    slug: "jpg-to-pdf", name: "JPG to PDF", short: "Combine JPG photos into a PDF.",
    description: "Convert JPG images to PDF. Reorder pages, choose page size, orientation and margins. Private, in-browser processing.",
    category: "convert", icon: "images", runtime: "browser", popular: true, keywords: ["jpeg to pdf", "photo to pdf"],
    accepts: "JPG / JPEG images", steps: ["Add JPGs.", "Reorder and choose page settings.", "Download the PDF."], limitations: ["JPEGs are embedded as-is without re-compression."],
  },
  {
    slug: "png-to-pdf", name: "PNG to PDF", short: "Combine PNG images into a PDF.",
    description: "Convert PNG images to a PDF document, keeping transparency and full quality. Reorder and set page size.",
    category: "convert", icon: "images", runtime: "browser", keywords: ["png to pdf", "screenshot to pdf"],
    accepts: "PNG images", steps: ["Add PNGs.", "Reorder and choose page settings.", "Download the PDF."], limitations: ["Large PNG screenshots produce large PDFs — PNG is lossless."],
  },
  {
    slug: "pdf-to-png", name: "PDF to PNG", short: "Save every page as a lossless PNG.",
    description: "Convert PDF pages to lossless PNG images at up to 300 DPI, right in your browser.",
    category: "convert", icon: "imageDown", runtime: "browser", keywords: ["pdf to png", "export png"],
    accepts: "PDF files", steps: ["Add PDFs.", "Pick a resolution.", "Download PNGs or a ZIP."], limitations: pdfToImageLimits,
  },
  {
    slug: "word-to-txt", name: "Word to TXT", short: "Extract plain text from DOCX.",
    description: "Extract the plain text from Word (DOCX) documents in your browser. Fast, private and free.",
    category: "convert", icon: "fileText", runtime: "browser", keywords: ["docx to txt", "extract text"],
    accepts: "DOCX files", steps: ["Add DOCX files.", "Text is extracted locally.", "Download .txt files."],
    limitations: ["Legacy .doc (Word 97-2003) files are not supported in the browser — convert them to PDF or DOCX first.", "Formatting, images and tables' structure are discarded (table text is kept)."],
  },
  {
    slug: "txt-to-pdf", name: "TXT to PDF", short: "Turn plain text into a clean PDF.",
    description: "Convert plain text files to PDF with automatic word wrapping, pagination and Unicode support.",
    category: "convert", icon: "fileText", runtime: "browser", keywords: ["text to pdf", "notes to pdf"],
    accepts: "TXT, MD, LOG and other plain-text files", steps: ["Add text files.", "Pick font size and page size.", "Download PDFs."],
    limitations: ["Uses Noto Sans, which covers Latin, Greek and Cyrillic scripts. Characters outside it (e.g. CJK, emoji) are replaced with '?'.", "Right-to-left scripts are not shaped."],
  },
  {
    slug: "csv-to-excel", name: "CSV to Excel", short: "Convert CSV to an XLSX workbook.",
    description: "Convert CSV files to Excel (XLSX) in your browser, with automatic delimiter detection and UTF-8 support.",
    category: "convert", icon: "sheet", runtime: "browser", keywords: ["csv to xlsx", "spreadsheet"],
    accepts: "CSV, TSV files", steps: ["Add CSV files.", "Choose delimiter handling.", "Download XLSX workbooks."],
    limitations: ["Values that look like numbers or dates are converted automatically; enable 'Keep everything as text' to prevent that."],
  },
  {
    slug: "excel-to-csv", name: "Excel to CSV", short: "Export sheets to CSV files.",
    description: "Convert Excel spreadsheets (XLSX, XLS, ODS) to CSV — one CSV per sheet — in your browser.",
    category: "convert", icon: "sheet", runtime: "browser", keywords: ["xlsx to csv", "export csv"],
    accepts: "XLSX, XLS, ODS", steps: ["Add a workbook.", "Choose a delimiter.", "Download CSVs (ZIP for multiple sheets)."],
    limitations: ["Formulas are exported as their last calculated values. Formatting and charts are not part of CSV."],
  },
  {
    slug: "html-to-pdf", name: "HTML to PDF", short: "Convert an HTML file to PDF.",
    description: "Convert an uploaded HTML file to PDF. Scripts and remote resources are stripped for security before rendering.",
    category: "convert", icon: "fileCode", runtime: "server", keywords: ["webpage to pdf", "html file"],
    accepts: "HTML files (self-contained)", steps: ["Add an .html file.", "It is sanitised and rendered on the server.", "Download the PDF."],
    limitations: [
      "For security, JavaScript, external stylesheets and remote images are removed — use inline CSS and data: images.",
      "Rendering uses LibreOffice, not a browser engine, so modern CSS (flexbox, grid) is only partially supported.",
      "Converting a live URL is intentionally not offered (to prevent server-side request forgery).",
      "Requires the processing server.",
    ],
  },
  {
    slug: "ocr", name: "OCR — Image & Scan to Text", short: "Recognise text in scans and photos.",
    description: "Extract text from scanned PDFs and images with OCR, and create searchable PDFs. Runs in your browser with Tesseract.",
    category: "convert", icon: "scan", runtime: "browser", popular: true, keywords: ["optical character recognition", "scan to text", "searchable pdf", "extract text from image"],
    accepts: "PDF, JPG, PNG, WebP, HEIC", steps: ["Add scans or photos.", "Choose the document language.", "Download text or a searchable PDF."],
    limitations: [
      "Accuracy depends on scan quality; 300 DPI, straight, well-lit pages work best. Handwriting is not supported.",
      "The OCR engine and language data (2–15 MB) download on first use.",
      "Large PDFs take time: roughly 2–10 seconds per page depending on your device.",
    ],
  },

  /* ------------------------------------------------------------ Image */
  {
    slug: "jpg-to-png", name: "JPG to PNG", short: "Convert JPG images to PNG.",
    description: "Convert JPG images to lossless PNG in your browser. Batch convert and download as ZIP.",
    category: "image", icon: "image", runtime: "browser", keywords: ["jpeg to png"], accepts: "JPG / JPEG images",
    steps: ["Add JPGs.", "Convert.", "Download PNGs."], limitations: ["PNG is lossless, so files are usually larger than the JPG source."],
  },
  {
    slug: "png-to-jpg", name: "PNG to JPG", short: "Convert PNG images to JPG.",
    description: "Convert PNG images to JPG with adjustable quality. Transparent areas become your chosen background colour.",
    category: "image", icon: "image", runtime: "browser", popular: true, keywords: ["png to jpeg"], accepts: "PNG images",
    steps: ["Add PNGs.", "Pick quality and background.", "Download JPGs."], limitations: ["JPG has no transparency; transparent pixels are filled with the background colour."],
  },
  {
    slug: "convert-to-webp", name: "Image to WebP", short: "Convert images to modern WebP.",
    description: "Convert JPG, PNG and other images to WebP for smaller web-ready files, with quality control and before/after preview.",
    category: "image", icon: "image", runtime: "browser", keywords: ["webp", "jpg to webp", "png to webp"], accepts: "JPG, PNG, GIF, BMP, HEIC",
    steps: ["Add images.", "Pick a quality.", "Download WebP files."], limitations: ["Safari before version 17 cannot encode WebP — use Chrome, Edge or Firefox there."],
  },
  {
    slug: "webp-to-jpg", name: "WebP to JPG / PNG", short: "Convert WebP images to JPG or PNG.",
    description: "Convert WebP images to widely compatible JPG or PNG in your browser, in batches.",
    category: "image", icon: "image", runtime: "browser", keywords: ["webp to png", "webp to jpeg"], accepts: "WebP images",
    steps: ["Add WebP images.", "Pick JPG or PNG.", "Download."], limitations: ["Animated WebP files are converted using their first frame."],
  },
  {
    slug: "heic-to-jpg", name: "HEIC to JPG", short: "Convert iPhone photos to JPG or PNG.",
    description: "Convert HEIC / HEIF photos from iPhone to JPG or PNG directly in your browser — no upload required.",
    category: "image", icon: "image", runtime: "browser", popular: true, keywords: ["heif", "iphone photo", "heic to png"], accepts: "HEIC / HEIF images",
    steps: ["Add HEIC photos.", "Pick JPG or PNG and quality.", "Download."],
    limitations: ["Decoding uses a WebAssembly build of libheif; very large or 10-bit HEIC files may fail or be slow.", "Photo metadata (EXIF, location) is not copied to the output — a privacy benefit."],
  },
  {
    slug: "compress-image", name: "Compress Image", short: "Reduce image size with quality control.",
    description: "Compress JPG, PNG and WebP images with adjustable quality and optional max width. Compare before and after.",
    category: "image", icon: "compress", runtime: "browser", popular: true, keywords: ["reduce image size", "optimize image", "shrink photo"], accepts: "JPG, PNG, WebP",
    steps: ["Add images.", "Set quality and optional max width.", "Compare and download."],
    limitations: ["Browsers cannot lossy-compress PNG; PNGs are converted to WebP when you lower the quality (the file extension changes).", "If the result is larger, the original file is kept."],
  },
  {
    slug: "resize-image", name: "Resize Image", short: "Resize by pixels or percentage.",
    description: "Resize images by exact pixels or percentage, with aspect-ratio lock. Batch resize JPG, PNG, WebP and HEIC.",
    category: "image", icon: "resize", runtime: "browser", keywords: ["scale", "dimensions", "shrink image"], accepts: "JPG, PNG, WebP, GIF, BMP, HEIC",
    steps: ["Add images.", "Enter new dimensions or a percentage.", "Download resized images."], limitations: ["Upscaling cannot add detail and will look soft."],
  },
  {
    slug: "crop-image", name: "Crop Image", short: "Crop visually with aspect presets.",
    description: "Crop images visually with free-form or fixed aspect ratios (1:1, 4:3, 16:9). Precise pixel controls.",
    category: "image", icon: "crop", runtime: "browser", keywords: ["cut", "trim image", "aspect ratio"], accepts: "One image at a time",
    steps: ["Add an image.", "Drag the crop box or enter exact values.", "Download the cropped image."], limitations: [],
  },
  {
    slug: "rotate-image", name: "Rotate Image", short: "Rotate or flip images.",
    description: "Rotate images 90°, 180° or 270° and flip horizontally or vertically. Batch processing in your browser.",
    category: "image", icon: "rotate", runtime: "browser", keywords: ["flip", "mirror", "turn image"], accepts: "JPG, PNG, WebP, GIF, BMP, HEIC",
    steps: ["Add images.", "Choose rotation and flip.", "Download."], limitations: ["JPEGs are re-encoded, which is very slightly lossy at the default 92% quality."],
  },

  /* ------------------------------------------------------------ Media */
  {
    slug: "mp4-to-mp3", name: "MP4 to MP3", short: "Extract MP3 audio from video.",
    description: "Convert MP4 (and MOV, WebM, MKV) video to MP3 audio in your browser with FFmpeg. Choose the bitrate.",
    category: "media", icon: "audio", runtime: "browser", popular: true, keywords: ["video to mp3", "extract audio"], accepts: "MP4, MOV, WebM, MKV, AVI",
    steps: ["Add videos.", "Pick an MP3 bitrate.", "Download MP3s."], limitations: ["The media engine (~31 MB) downloads on first use.", "Files up to ~700 MB; browser memory is the limit."],
  },
  {
    slug: "audio-converter", name: "Audio Converter", short: "Convert between MP3, WAV, AAC, OGG, FLAC.",
    description: "Convert audio between MP3, WAV, AAC (M4A), OGG and FLAC in your browser. WAV to MP3, MP3 to WAV and more.",
    category: "media", icon: "wave", runtime: "browser", popular: true, keywords: ["wav to mp3", "mp3 to wav", "aac", "m4a", "flac", "ogg"], accepts: "MP3, WAV, AAC, M4A, OGG, FLAC, WebM audio",
    steps: ["Add audio files.", "Pick the output format and quality.", "Download."], limitations: ["Converting from a lossy format (MP3/AAC) to WAV/FLAC does not restore lost quality."],
  },
  {
    slug: "extract-audio", name: "Extract Audio", short: "Pull the original audio track from video.",
    description: "Extract the audio track from a video without re-encoding when possible (copy mode), or convert to MP3/WAV.",
    category: "media", icon: "audio", runtime: "browser", keywords: ["rip audio", "soundtrack", "audio from video"], accepts: "MP4, MOV, WebM, MKV",
    steps: ["Add a video.", "Choose original (lossless copy), MP3 or WAV.", "Download the audio."], limitations: ["'Original' keeps the source codec; the file extension follows the codec (e.g. .m4a for AAC)."],
  },
  {
    slug: "compress-video", name: "Compress Video", short: "Shrink videos with H.264.",
    description: "Compress videos in your browser using H.264 with quality presets and optional resolution reduction.",
    category: "media", icon: "compress", runtime: "browser", popular: true, keywords: ["reduce video size", "shrink mp4"], accepts: "MP4, MOV, WebM, MKV",
    steps: ["Add a video.", "Pick a quality preset and max resolution.", "Download the compressed MP4."],
    limitations: ["In-browser encoding is single-threaded and slow: expect roughly 0.2–1× real time. Short clips work best.", "Files up to ~700 MB."],
  },
  {
    slug: "trim-video", name: "Trim Video", short: "Cut a clip by start and end time.",
    description: "Trim a video to a start and end time with a live preview. Fast lossless cut or precise re-encode.",
    category: "media", icon: "scissors", runtime: "browser", keywords: ["cut video", "clip", "shorten video"], accepts: "MP4, MOV, WebM, MKV",
    steps: ["Add a video.", "Set start and end using the player.", "Download the clip."], limitations: ["Fast mode cuts at keyframes, so the start may shift by up to a few seconds. Use Precise for frame accuracy."],
  },
  {
    slug: "trim-audio", name: "Trim Audio", short: "Cut audio by start and end time.",
    description: "Trim MP3, WAV, AAC and other audio files to a start and end time with preview, in your browser.",
    category: "media", icon: "scissors", runtime: "browser", keywords: ["cut mp3", "ringtone", "shorten audio"], accepts: "MP3, WAV, AAC, M4A, OGG, FLAC",
    steps: ["Add an audio file.", "Set start and end.", "Download the trimmed audio."], limitations: [],
  },
  {
    slug: "video-converter", name: "Video Converter", short: "Convert to MP4, WebM, MOV or MKV.",
    description: "Convert videos between MP4 (H.264), WebM (VP9), MOV and MKV in your browser with FFmpeg.",
    category: "media", icon: "film", runtime: "browser", keywords: ["mov to mp4", "webm to mp4", "mkv to mp4", "avi to mp4"], accepts: "MP4, MOV, WebM, MKV, AVI",
    steps: ["Add a video.", "Choose the output format.", "Download."], limitations: ["WebM (VP9) encoding in the browser is very slow; prefer MP4 for long videos."],
  },
  {
    slug: "video-to-gif", name: "Video to GIF", short: "Make a GIF from a video clip.",
    description: "Create an animated GIF from a video: pick start time, duration, frame rate and width. High-quality palette generation.",
    category: "media", icon: "gif", runtime: "browser", keywords: ["mp4 to gif", "animated gif", "meme"], accepts: "MP4, MOV, WebM, MKV",
    steps: ["Add a video.", "Choose start, length, FPS and width.", "Download the GIF."], limitations: ["GIFs are limited to 256 colours and get large quickly — keep clips short (≤ 15 s)."],
  },

  /* --------------------------------------------------------- Download */
  {
    slug: "video-downloader", name: "Video Downloader", short: "Save permitted videos from supported sites.",
    description: "Download videos you own or have permission to save from supported sites and direct links, as MP4 or audio. Respects platform rules and never bypasses DRM.",
    category: "download", icon: "download", runtime: "server", popular: true,
    keywords: ["youtube", "vimeo", "instagram", "tiktok", "facebook", "twitter", "x", "reddit", "dailymotion", "save video", "mp4"],
    accepts: "A public video URL",
    steps: ["Paste a link.", "Review the detected platform, title and the download policy that applies.", "Pick a quality and download."],
    limitations: [
      "Only public content is supported. Private, login-only, paywalled or DRM-protected media is never accessed.",
      "YouTube downloads are only offered for videos their uploader licensed under Creative Commons; for others, official alternatives are shown.",
      "Sites change frequently; extraction can break until the open-source extractor (yt-dlp) is updated.",
      "Free hosting has small bandwidth/disk limits, and some platforms block requests from cloud servers.",
      "Requires the processing server.",
    ],
  },
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.slug, t]));

export function getTool(slug: string): Tool | undefined {
  return TOOL_MAP.get(slug);
}

export function getCategory(id: CategoryId): Category {
  return CATEGORIES.find((c) => c.id === id)!;
}

export function relatedTools(tool: Tool, n = 4): Tool[] {
  return TOOLS.filter((t) => t.category === tool.category && t.slug !== tool.slug).slice(0, n);
}

/** Lightweight fuzzy-ish search over names, descriptions and keywords. */
export function searchTools(query: string, list: Tool[] = TOOLS): Tool[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const terms = q.split(/\s+/);
  return list
    .map((t) => {
      const name = t.name.toLowerCase();
      const hay = [t.name, t.short, t.description, ...t.keywords].join(" ").toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (name.startsWith(term)) score += 6;
        else if (name.includes(term)) score += 4;
        else if (t.keywords.some((k) => k.includes(term))) score += 3;
        else if (hay.includes(term)) score += 1;
        else return { t, score: -1 };
      }
      return { t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t);
}
