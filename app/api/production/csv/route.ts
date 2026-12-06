
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
} from "pdf-lib";

export const runtime = "nodejs";

function parseCSV(text: string): {
  headers: string[];
  rows: string[][];
} {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if (
      (char === "\n" || char === "\r") &&
      !quoted
    ) {
      if (char === "\r" && next === "\n") i++;

      row.push(cell.trim());

      if (row.some((value) => value !== "")) {
        records.push(row);
      }

      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (quoted) {
    throw new Error("CSV contains an unclosed quotation mark.");
  }

  row.push(cell.trim());

  if (row.some((value) => value !== "")) {
    records.push(row);
  }

  if (records.length < 2) {
    throw new Error("CSV needs a header and at least one data row.");
  }

  const headers = records[0];

  if (
    headers.some((header) => !header) ||
    new Set(headers.map((h) => h.toLowerCase())).size !== headers.length
  ) {
    throw new Error("CSV headers must be non-empty and unique.");
  }

  const rows = records.slice(1);

  if (rows.length > 5000) {
    throw new Error("Maximum 5000 CSV records are allowed.");
  }

  rows.forEach((data, index) => {
    if (data.length !== headers.length) {
      throw new Error(
        `CSV row ${index + 2} has an incorrect number of columns.`
      );
    }
  });

  return { headers, rows };
}

function replacePlaceholders(
  template: string,
  headers: string[],
  values: string[]
) {
  return template.replace(
    /\{\{\s*([^}]+?)\s*\}\}/g,
    (match, key: string) => {
      const index = headers.findIndex(
        (header) => header.toLowerCase() === key.trim().toLowerCase()
      );

      return index >= 0 ? values[index] : match;
    }
  );
}

function wrapText(
  text: string,
  font: any,
  fontSize: number,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);

  return lines;
}

export async function POST(req: Request) {
  try {
    // 1. Server-side Supabase authentication
    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          },
        },
      }
    );

    // 2. Verify logged-in user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please login first." },
        { status: 401 }
      );
    }

    // 3. Verify admin role
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profileError || profile?.role !== "admin") {
      return NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      );
    }

    // 4. Read order ID
    const body = await req.json();
    const orderId = body.orderId;

    if (!orderId || typeof orderId !== "string") {
      return NextResponse.json(
        { error: "Valid orderId is required." },
        { status: 400 }
      );
    }

    // 5. Fetch order
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (orderError || !order) {
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // 6. Verify approved proof
    const { data: approvedProof, error: proofError } = await supabase
      .from("proofs")
      .select("id,version,file_path")
      .eq("order_id", orderId)
      .eq("status", "approved")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (proofError) throw proofError;

    if (!approvedProof) {
      return NextResponse.json(
        { error: "An approved proof is required before production." },
        { status: 409 }
      );
    }

    // 7. Get CSV information from order configuration
    const variableData = order.configuration?.variable_data;

    if (!variableData?.enabled || !variableData?.csv_path) {
      return NextResponse.json(
        { error: "This order does not contain a CSV file." },
        { status: 400 }
      );
    }

    // 8. Download CSV from private artwork bucket
    const { data: csvFile, error: csvError } = await supabase.storage
      .from("artwork")
      .download(variableData.csv_path);

    if (csvError || !csvFile) {
      throw new Error("Could not download the order CSV file.");
    }

    const csvText = await csvFile.text();
    const { headers, rows } = parseCSV(csvText);

    // 9. Load the latest approved artwork as the variable-data template.
    // Each CSV record gets its own page with the approved artwork preserved.
    const widthCm = Number(order.configuration?.width_cm || 8);
    const heightCm = Number(order.configuration?.height_cm || 5);
    const bleedMm = Math.max(0, Math.min(10, Number(order.configuration?.bleed_mm ?? 3)));

    if (
      !Number.isFinite(widthCm) || !Number.isFinite(heightCm) ||
      widthCm < 1 || heightCm < 1 || widthCm > 200 || heightCm > 200
    ) {
      throw new Error("Invalid production page dimensions.");
    }
    if (!approvedProof.file_path) throw new Error("The approved proof has no artwork file path.");

    const { data: proofFile, error: proofDownloadError } = await supabase.storage
      .from("artwork")
      .download(approvedProof.file_path);
    if (proofDownloadError || !proofFile) {
      console.error("Approved artwork download:", proofDownloadError);
      throw new Error("Could not download the approved artwork template. Check the proof storage path and artwork bucket.");
    }

    const proofBytes = await proofFile.arrayBuffer();
    const proofMime = (proofFile.type || "").toLowerCase();
    const proofPath = approvedProof.file_path.toLowerCase();
    const pdf = await PDFDocument.create();
    pdf.setTitle(`Variable Data Production - ${order.id}`);
    pdf.setSubject(`${order.product_name} - ${rows.length} personalised records`);
    pdf.setKeywords(["Digital Heroes", "variable data", order.product_slug]);

    let templatePdf: PDFDocument | null = null;
    let templatePdfPage: any = null;
    let templateImage: any = null;
    if (proofMime.includes("pdf") || proofPath.endsWith(".pdf")) {
      templatePdf = await PDFDocument.load(proofBytes);
      const pages = templatePdf.getPages();
      if (!pages.length) throw new Error("Approved PDF contains no pages.");
      templatePdfPage = pages[0];
    } else if (proofMime.includes("png") || proofPath.endsWith(".png")) {
      templateImage = await pdf.embedPng(proofBytes);
    } else if (proofMime.includes("jpeg") || proofMime.includes("jpg") || /\.jpe?g$/i.test(proofPath)) {
      templateImage = await pdf.embedJpg(proofBytes);
    } else {
      throw new Error("CSV artwork merge currently supports approved PDF, PNG and JPG templates. Convert SVG/AI artwork to PDF before approval.");
    }

    const trimWidth = (widthCm / 2.54) * 72;
    const trimHeight = (heightCm / 2.54) * 72;
    const bleed = (bleedMm / 25.4) * 72;
    const outputWidth = templatePdfPage ? templatePdfPage.getWidth() : trimWidth + bleed * 2;
    const outputHeight = templatePdfPage ? templatePdfPage.getHeight() : trimHeight + bleed * 2;
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);

    const template = String(order.configuration?.artwork_text || "CUSTOM PRINT");
    const maxTextWidth = Math.max(24, Math.min(outputWidth - 24, outputWidth * 0.84));
    const designer = order.configuration?.designer || {};
    const position = designer.text_position || { x: 50, y: 50 };
    const baseSize = Math.max(6, Math.min(96, Number(designer.font_size || Math.min(outputWidth / 9, 28))));
    const textColor = String(designer.font_color || "#111111");
    const rgbMatch = /^#?([0-9a-f]{6})$/i.exec(textColor);
    const hex = rgbMatch ? rgbMatch[1] : "111111";
    const ink = rgb(
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255
    );

    // Reject control characters that can break PDF text encoding. Standard PDF
    // fonts are WinAnsi; non-Latin artwork should be supplied as outlined artwork.
    for (let i = 0; i < rows.length; i++) {
      const personalisedText = replacePlaceholders(template, headers, rows[i]);
      if (/[\u0100-\uFFFF]/.test(personalisedText)) {
        throw new Error(`CSV record ${i + 1} contains characters outside the built-in PDF font encoding. Use a Unicode font/outlined artwork for this language.`);
      }

      let page: any;
      if (templatePdf && templatePdfPage) {
        const [copied] = await pdf.copyPages(templatePdf, [0]);
        page = pdf.addPage(copied);
      } else {
        page = pdf.addPage([outputWidth, outputHeight]);
        if (templateImage) {
          // Place the approved artwork as a full-page background, preserving its aspect ratio.
          page.drawImage(templateImage, { x: 0, y: 0, width: outputWidth, height: outputHeight });
        }
      }

      // Apply CSV values to the designer's text placeholder. Shrink-to-fit keeps
      // long names/numbers inside the available print area.
      let fontSize = baseSize;
      while (fontSize > 5 && boldFont.widthOfTextAtSize(personalisedText, fontSize) > maxTextWidth) fontSize -= 0.5;
      const measured = boldFont.widthOfTextAtSize(personalisedText, fontSize);
      const xPercent = Math.max(0, Math.min(100, Number(position.x ?? 50)));
      const yPercent = Math.max(0, Math.min(100, Number(position.y ?? 50)));
      const x = Math.max(bleed + 2, Math.min(outputWidth - measured - bleed - 2, (outputWidth - measured) * xPercent / 100));
      const y = Math.max(bleed + 2, Math.min(outputHeight - fontSize - bleed - 2, (outputHeight - fontSize) * (100 - yPercent) / 100));
      page.drawText(personalisedText, {
        x, y, size: fontSize, font: boldFont, color: ink,
        rotate: degrees(Math.max(-180, Math.min(180, Number(designer.text_rotation || 0)))),
      });

      // Print job marks: trim boundary and record metadata are outside the artwork area.
      if (bleed > 0 && !templatePdf) {
        page.drawRectangle({ x: bleed, y: bleed, width: trimWidth, height: trimHeight, borderColor: rgb(0.65, 0.65, 0.65), borderWidth: 0.25 });
      }
      page.drawText(`Record ${i + 1} / ${rows.length}`, {
        x: 6, y: 4, size: 5, font, color: rgb(0.35, 0.35, 0.35),
      });
    }

    // 11. Generate PDF bytes
    const pdfBytes = await pdf.save();

    const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength);
    new Uint8Array(pdfBuffer).set(pdfBytes);

    const filename =
      `variable-production-${order.id.slice(0, 8)}.pdf`;

    // 12. Download PDF
    return new Response(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Production-Records": String(rows.length),
      },
    });
  } catch (error: any) {
    console.error("CSV production error:", error);

    return NextResponse.json(
      {
        error: error.message || "CSV production failed.",
      },
      { status: 500 }
    );
  }
}
