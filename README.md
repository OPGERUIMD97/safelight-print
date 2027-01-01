# Safelight Print

A **Print module** for [Safelight](https://github.com/anthonyreimche/SafeLight) (v2.6+). It adds a Print tab beside Library and Develop: lay out a page, preview the selection, and print through the OS dialog.

Requires the [module registry](https://github.com/anthonyreimche/SafeLight/discussions/142) (`registerModule`).

## Features

- Top-level **Print** tab, plus a Library toolbar button and **Ctrl+Shift+P**
- Paper sizes: A3–A6, photo sizes, squares, Letter, Legal, 4×6, 5×7, 8×10, and a custom size
- Portrait / landscape, margins (mm), gap, Fit or Fill
- Layouts: 1, 2, 4, 6 photos per page, contact sheets, and a custom contact grid
- Rulers and margin guides. Units follow the system locale, or cm, inch, or mm
- Optional captions: filename and/or capture date, each on its own line under the photo
- A Stop button while the preview or the print output is rendering
- Page preview with the same margins, gaps and caption space as the output. The OS dialog can print that page or save it as a PDF.
- Preview and print pixels come from `api.export.renderPhotos` (develop pipeline, including export processors such as watermark / mat / border when those extensions are enabled)
- Print at 300 ppi per cell, via a hidden iframe (no pop-up window)

## Installation

In Safelight → **View → Extensions**, enter:

```
OPGERUIMD97/safelight-print
```

Safelight 2.6.0 or newer is required.

## Usage

1. Select one or more photos in the Library
2. Open the **Print** tab (toolbar button, module strip, or Ctrl+Shift+P)
3. Configure paper, orientation, margins, layout and fit in **Print settings**
4. Click **Print** — the OS dialog opens. From there you can print, or save the same pages as a PDF.

## Limitations

- Color-managed printing (printer ICC, rendering intent, soft proof) is **not** implemented yet. The OS print dialog / driver may apply its own color handling.
- Output sharpening for print is not applied here.
- Preview uses a lighter long-edge than the print render so the tab stays responsive.

## Changelog

- **1.3.1**: A single photo or page reads correctly again in English.
- **1.3.0**: The Print tab follows the Safelight language in French and German. English stays the source language, and older Safelight keeps showing English.
- **1.2.0**: Preview and output share one page layout, so margins, gaps and captions match for both print and PDF. Filename and capture date sit under the photo. A Stop button cancels preview rendering and print preparation. Adds rulers, unit choice, more paper sizes, custom paper, extra contact grids, and margin guides.
- **1.1.4**: A photo whose original file is missing is skipped, with a message, instead of printing its thumbnail. The page preview stops its render when you leave the page.
- **1.1.3**: When the kit number field is absent, the margin keeps a minus sign and a comma until Enter or blur.
- **1.1.2**: Panel limited to the Print module (`modules` field in `registerPanel`).
- **1.1.1**: Fixed blank pages when printing. The print frame now has a real size, photos are embedded inline and the dialog only opens after all images have loaded.
- **1.1.0**: Initial release of the Print module.

## License

MIT
