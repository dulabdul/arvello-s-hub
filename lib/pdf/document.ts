import { jsPDF } from "jspdf";
import { MARK_HEIGHT, MARK_PATH, MARK_WIDTH } from "@/lib/brandMark";
import { DEFAULT_BUSINESS_PROFILE, type BusinessProfile } from "@/lib/business";
import { INTER_REGULAR, INTER_SEMIBOLD, PLAYFAIR_BOLD } from "./fonts";

type Rgb = readonly [number, number, number];
type FontRole = "body" | "strong" | "display";
type Align = "left" | "right";

export const PDF_COLOR = {
  cobalt: [0, 71, 171],
  ink: [34, 42, 54],
  muted: [71, 85, 105],
  line: [213, 220, 230],
  tint: [238, 243, 251],
  soft: [160, 174, 192],
  white: [255, 255, 255],
} as const satisfies Record<string, Rgb>;

const PAGE = { width: 595.28, height: 841.89 };
export const MARGIN = 48;
export const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const BOTTOM = PAGE.height - 64;
const CONTINUATION_TOP = 92;

/** Horizontal run per unit of height of the left leg of the A in the monogram. */
const SLANT = 0.434;

export interface MetaItem {
  label: string;
  value: string;
}

export interface PdfColumn {
  label: string;
  width: number;
  align?: Align;
}

export interface PdfCell {
  text: string;
  role?: FontRole;
  color?: Rgb;
}

interface TextOptions {
  role?: FontRole;
  size?: number;
  color?: Rgb;
  align?: Align;
  width?: number;
  leading?: number;
}

/**
 * Shared layout for every Arvello Creative PDF: cobalt header cut at the angle of the A,
 * Playfair headings, Inter body, contact footer, and tables that wrap and repeat their header.
 */
export class ArvelloDocument {
  readonly doc: jsPDF;
  y = 0;

  constructor(
    private readonly kind: string,
    private readonly reference: string,
    readonly business: BusinessProfile = DEFAULT_BUSINESS_PROFILE,
  ) {
    this.doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
    const fonts: [FontRole, string][] = [
      ["body", INTER_REGULAR],
      ["strong", INTER_SEMIBOLD],
      ["display", PLAYFAIR_BOLD],
    ];
    for (const [role, data] of fonts) {
      this.doc.addFileToVFS(`${role}.ttf`, data);
      this.doc.addFont(`${role}.ttf`, role, "normal");
    }
    this.doc.setProperties({
      title: `${kind} ${reference}`,
      author: business.name,
      creator: business.name,
    });
  }

  lines(text: string, width: number, role: FontRole = "body", size = 9.5): string[] {
    this.doc.setFont(role, "normal");
    this.doc.setFontSize(size);
    return this.doc.splitTextToSize(text, width) as string[];
  }

  /** Draws wrapped text with its first baseline at `y` and returns the height used. */
  text(text: string, x: number, y: number, options: TextOptions = {}): number {
    const { role = "body", size = 9.5, color = PDF_COLOR.ink, align = "left", width = CONTENT_WIDTH } = options;
    const leading = options.leading ?? size * 1.45;
    const lines = this.lines(text, width, role, size);
    this.doc.setTextColor(...color);
    lines.forEach((line, index) => this.doc.text(line, x, y + index * leading, { align }));
    return lines.length * leading;
  }

  private polygon(points: [number, number][], color: Rgb) {
    const [start, ...rest] = points;
    this.doc.setFillColor(...color);
    this.doc.lines(
      rest.map(([x, y], index) => [x - points[index][0], y - points[index][1]]),
      start[0],
      start[1],
      [1, 1],
      "F",
      true,
    );
  }

  private slantedBar(x: number, y: number, width: number, height: number, color: Rgb) {
    const run = height * SLANT;
    this.polygon([[x + run, y], [x + run + width, y], [x + width, y + height], [x, y + height]], color);
  }

  private mark(x: number, y: number, width: number, color: Rgb) {
    const scale = width / MARK_WIDTH;
    this.doc.setFillColor(...color);
    for (const [, command, args] of MARK_PATH.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const n = args.trim().split(/\s+/).map(Number).map((value, index) => (index % 2 ? y : x) + value * scale);
      if (command === "M") this.doc.moveTo(n[0], n[1]);
      else if (command === "L") this.doc.lineTo(n[0], n[1]);
      else if (command === "C") this.doc.curveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
      else this.doc.close();
    }
    this.doc.fill();
    return MARK_HEIGHT * scale;
  }

  header({ title, subtitle, meta }: { title: string; subtitle?: string; meta: MetaItem[] }) {
    const titleSize = title.length > 28 ? 22 : 32;
    const titleLeading = titleSize * 1.18;
    const titleLines = this.lines(title, 300, "display", titleSize);
    const subtitleLines = subtitle ? this.lines(subtitle, 280, "body", 10.5) : [];
    const height = Math.max(176, 92 + titleLines.length * titleLeading + subtitleLines.length * 15 + 22);
    const run = height * SLANT;
    const edge = 372;

    this.polygon([[0, 0], [edge + run / 2, 0], [edge - run / 2, height], [0, height]], PDF_COLOR.cobalt);
    this.slantedBar(edge - run / 2 + 9, 0, 7, height, PDF_COLOR.cobalt);

    this.mark(MARGIN, 38, 42, PDF_COLOR.white);
    this.text(this.business.name, MARGIN + 54, 56, { role: "strong", size: 12, color: PDF_COLOR.white, width: 230 });

    let y = height - 22 - subtitleLines.length * 15 - (titleLines.length - 1) * titleLeading;
    y += this.text(title, MARGIN, y, { role: "display", size: titleSize, color: PDF_COLOR.white, width: 300, leading: titleLeading });
    if (subtitle) this.text(subtitle, MARGIN, y - titleLeading + 20, { size: 10.5, color: PDF_COLOR.white, width: 280, leading: 15 });

    const right = PAGE.width - MARGIN;
    let metaY = 50;
    for (const { label, value } of meta) {
      this.text(label, right, metaY, { size: 8, color: PDF_COLOR.muted, align: "right" });
      metaY += 13 + this.text(value, right, metaY + 13, { role: "strong", size: 10, align: "right", width: 132, leading: 13 });
      metaY += 5;
    }
    this.y = Math.max(height, metaY) + 38;
  }

  private continuationHeader() {
    this.mark(MARGIN, 36, 26, PDF_COLOR.cobalt);
    this.text(`${this.kind} ${this.reference}`, MARGIN + 38, 48, { role: "strong", size: 9, width: 380 });
    this.slantedBar(PAGE.width - MARGIN - 22, 0, 12, 56, PDF_COLOR.cobalt);
    this.slantedBar(PAGE.width - MARGIN - 5, 0, 4, 56, PDF_COLOR.cobalt);
    this.y = CONTINUATION_TOP;
  }

  /** Starts a new page when `height` no longer fits. Returns true if it did. */
  ensure(height: number): boolean {
    if (this.y + height <= BOTTOM) return false;
    this.doc.addPage();
    this.continuationHeader();
    return true;
  }

  heading(text: string, keepWith = 60) {
    this.ensure(24 + keepWith);
    this.text(text, MARGIN, this.y + 12, { role: "display", size: 15 });
    this.y += 28;
  }

  rule(x = MARGIN, width = CONTENT_WIDTH, color: Rgb = PDF_COLOR.line, weight = 0.75) {
    this.doc.setDrawColor(...color);
    this.doc.setLineWidth(weight);
    this.doc.line(x, this.y, x + width, this.y);
  }

  /** Body copy that keeps the author's line breaks and flows across pages. */
  paragraph(text: string, size = 10.5) {
    const leading = size * 1.55;
    for (const block of text.replace(/\r\n/g, "\n").split("\n")) {
      if (!block.trim()) {
        this.y += leading * 0.6;
        continue;
      }
      for (const line of this.lines(block, CONTENT_WIDTH, "body", size)) {
        this.ensure(leading);
        this.text(line, MARGIN, this.y + size, { size, width: CONTENT_WIDTH + 20 });
        this.y += leading;
      }
    }
  }

  table(columns: PdfColumn[], rows: PdfCell[][]) {
    const size = 9;
    const leading = 13;
    const gap = 12;
    const positions = columns.map((_, index) => MARGIN + columns.slice(0, index).reduce((sum, c) => sum + c.width, 0));
    const anchor = (index: number) =>
      columns[index].align === "right" ? positions[index] + columns[index].width : positions[index];
    const innerWidth = (index: number) => columns[index].width - (index === columns.length - 1 ? 0 : gap);

    const drawHead = () => {
      columns.forEach((column, index) =>
        this.text(column.label, anchor(index), this.y + 9, {
          role: "strong",
          size: 8.5,
          color: PDF_COLOR.cobalt,
          align: column.align,
          width: innerWidth(index),
        }),
      );
      this.y += 17;
      this.rule(MARGIN, CONTENT_WIDTH, PDF_COLOR.cobalt, 1.2);
    };

    this.ensure(60);
    drawHead();
    for (const row of rows) {
      const wrapped = row.map((cell, index) => this.lines(cell.text, innerWidth(index), cell.role, size));
      const total = Math.max(...wrapped.map((lines) => lines.length));
      // A cell longer than the space left continues on the next page, line by line.
      let drawn = 0;
      while (drawn < total) {
        if (this.ensure(Math.min(total - drawn, 3) * leading + 14)) drawHead();
        const fit = Math.min(total - drawn, Math.max(1, Math.floor((BOTTOM - this.y - 14) / leading)));
        wrapped.forEach((lines, index) => {
          const { role = "body", color = PDF_COLOR.ink } = row[index];
          this.doc.setFont(role, "normal");
          this.doc.setFontSize(size);
          this.doc.setTextColor(...color);
          lines.slice(drawn, drawn + fit).forEach((line, lineIndex) =>
            this.doc.text(line, anchor(index), this.y + 17 + lineIndex * leading, { align: columns[index].align ?? "left" }),
          );
        });
        drawn += fit;
        this.y += fit * leading + 13;
      }
      this.rule();
    }
  }

  /** Right-aligned label and value pairs. The emphasised row is the figure the reader is looking for. */
  totals(rows: { label: string; value: string; emphasis?: boolean }[]) {
    const width = 250;
    const x = PAGE.width - MARGIN - width;
    this.ensure(rows.length * 20 + 24);
    this.y += 10;
    for (const { label, value, emphasis } of rows) {
      if (emphasis) {
        this.y += 4;
        this.doc.setFillColor(...PDF_COLOR.tint);
        this.doc.rect(x - 12, this.y, width + 12, 32, "F");
        this.text(label, x, this.y + 20, { role: "strong", size: 10, color: PDF_COLOR.cobalt });
        this.text(value, x + width - 12, this.y + 21, { role: "strong", size: 13, color: PDF_COLOR.cobalt, align: "right" });
        this.y += 36;
      } else {
        this.text(label, x, this.y + 11, { color: PDF_COLOR.muted });
        this.text(value, x + width - 12, this.y + 11, { align: "right" });
        this.y += 19;
      }
    }
  }

  finish(): jsPDF {
    const pages = this.doc.getNumberOfPages();
    const contact = [this.business.name, this.business.phone, this.business.email, this.business.website]
      .filter(Boolean)
      .join("   ");
    for (let page = 1; page <= pages; page++) {
      this.doc.setPage(page);
      this.y = PAGE.height - 46;
      this.rule();
      this.text(contact, MARGIN, PAGE.height - 30, { size: 8, color: PDF_COLOR.muted, width: 420 });
      this.text(`Halaman ${page} dari ${pages}`, PAGE.width - MARGIN, PAGE.height - 30, {
        size: 8,
        color: PDF_COLOR.muted,
        align: "right",
      });
    }
    return this.doc;
  }
}
