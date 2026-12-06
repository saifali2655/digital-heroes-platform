import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const orderId = request.nextUrl.searchParams.get("orderId");
    if (!orderId) {
      return NextResponse.json({ error: "Missing orderId." }, { status: 400 });
    }

    const cookieStore = await cookies();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json({ error: "Supabase environment is not configured." }, { status: 500 });
    }

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: any) {
          try { cookieStore.set({ name, value, ...options }); } catch {}
        },
        remove(name: string, options: any) {
          try { cookieStore.set({ name, value: "", ...options }); } catch {}
        },
      },
    });

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return NextResponse.json({ error: "Please sign in to download an invoice." }, { status: 401 });
    }

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .eq("customer_id", authData.user.id)
      .single();

    if (orderError || !order) {
      return NextResponse.json({ error: "Order not found or access denied." }, { status: 404 });
    }

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595.28, 841.89]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const draw = (text: string, x: number, y: number, size = 11, isBold = false) => {
      page.drawText(text, {
        x, y, size,
        font: isBold ? bold : font,
        color: rgb(0.12, 0.14, 0.17),
        maxWidth: 480,
      });
    };

    const safe = (value: unknown) => String(value ?? "").replace(/[^\x20-\x7E]/g, " ").slice(0, 100);
    const money = (value: unknown) => `GBP ${Number(value || 0).toFixed(2)}`;

    draw("DIGITAL HEROES", 48, 785, 22, true);
    draw("ORDER INVOICE / SUMMARY", 48, 755, 13, true);
    draw(`Order reference: ${order.id}`, 48, 715);
    draw(`Date: ${new Date(order.created_at).toLocaleDateString("en-GB")}`, 48, 695);
    draw(`Product: ${safe(order.product_name)}`, 48, 655);
    draw(`Product code: ${safe(order.product_slug)}`, 48, 635);
    draw(`Quantity: ${Number(order.quantity)}`, 48, 615);
    draw(`Order status: ${safe(order.status)}`, 48, 595);

    draw("PRICE SUMMARY", 48, 535, 12, true);
    draw(`Unit price: ${money(order.unit_price)}`, 48, 505);
    draw(`Subtotal: ${money(order.subtotal)}`, 48, 480);
    draw(`Tax / VAT: ${money(order.tax)}`, 48, 455);
    draw(`Total: ${money(order.total)}`, 48, 420, 16, true);

    draw("This document is an order summary, not proof of payment.", 48, 345, 10, true);
    draw("Payment is confirmed only when a separate payment record or receipt is issued.", 48, 327, 9);
    draw("Thank you for your order.", 48, 270, 11, true);

    const bytes = await pdf.save();
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="invoice-${order.id.slice(0, 8)}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Invoice generation failed." }, { status: 500 });
  }
}