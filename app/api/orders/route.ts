import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { calculateProductPrice } from "@/lib/pricing";
import type { Product } from "@/lib/products";
import { sendTransactionalEmail } from "@/lib/notifications";

export const runtime = "nodejs";

const ALLOWED_MATERIALS = new Set(["standard", "premium", "transparent"]);

function isOwnedStoragePath(value: unknown, userId: string): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(`${userId}/`) &&
    !value.split("/").some((part) => part === "..")
  );
}

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Server configuration is incomplete." },
        { status: 500 }
      );
    }

    const cookieStore = await cookies();
    const supabase = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (items) => {
          items.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Please login first." }, { status: 401 });
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const productSlug = body?.productSlug;
    const admin = createAdminClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    let product: Product | undefined;
    if (typeof productSlug === "string") {
      const { data: catalogueProduct } = await admin.from("products_catalogue").select("slug,name,category,description,from,unit,accent,specs").eq("slug", productSlug).eq("is_published", true).maybeSingle();
      if (catalogueProduct) product = catalogueProduct as Product;
      else product = (await import("@/lib/products")).getProduct(productSlug);
    }
    const configuration = body?.configuration;

    if (!product || !configuration || typeof configuration !== "object" || Array.isArray(configuration)) {
      return NextResponse.json({ error: "Invalid product configuration." }, { status: 400 });
    }

    const width = Number(configuration.width_cm);
    const height = Number(configuration.height_cm);
    const quantity = Number(configuration.quantity);
    const material = configuration.material;

    if (
      !Number.isFinite(width) || width < 1 || width > 1000 ||
      !Number.isFinite(height) || height < 1 || height > 1000 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 100000 ||
      typeof material !== "string" || !ALLOWED_MATERIALS.has(material)
    ) {
      return NextResponse.json(
        { error: "Invalid dimensions, quantity or material." },
        { status: 400 }
      );
    }

    if (typeof configuration.artwork_text !== "string" || configuration.artwork_text.length > 200) {
      return NextResponse.json({ error: "Artwork text is invalid." }, { status: 400 });
    }

    const artworkPath = body?.artworkPath ?? null;
    const logoPath = configuration?.designer?.logo_path ?? null;
    const csvPath = configuration?.variable_data?.csv_path ?? null;

    for (const path of [artworkPath, logoPath, csvPath]) {
      if (path !== null && !isOwnedStoragePath(path, user.id)) {
        return NextResponse.json({ error: "Invalid artwork file path." }, { status: 400 });
      }
    }

    if (configuration?.variable_data?.enabled) {
      const rowCount = Number(configuration.variable_data.row_count);
      if (productSlug !== "race-numbers" && productSlug !== "labels-stickers") {
        return NextResponse.json({ error: "CSV personalisation is not available for this product." }, { status: 400 });
      }
      if (!csvPath || !Number.isInteger(rowCount) || rowCount !== quantity) {
        return NextResponse.json({ error: "CSV record count must match the order quantity." }, { status: 400 });
      }
    }

    // Recalculate all prices on the server. Browser-submitted price fields are ignored.
    const pricing = calculateProductPrice(product, width, height, quantity, material);

    const { data: order, error: insertError } = await admin
      .from("orders")
      .insert({
        customer_id: user.id,
        product_slug: product.slug,
        product_name: product.name,
        configuration,
        artwork_path: artworkPath,
        quantity: pricing.quantity,
        unit_price: pricing.unitPrice,
        subtotal: pricing.subtotal,
        tax: pricing.tax,
        total: pricing.total,
        status: "order",
      })
      .select("id,total,quantity,unit_price,subtotal,tax")
      .single();

    if (insertError || !order) {
      console.error("Order creation failed:", insertError);
      return NextResponse.json({ error: "Could not create order." }, { status: 500 });
    }

    // Optional order confirmation email. Delivery failure does not roll back a paid/order record.
    if (user.email) {
      await sendTransactionalEmail(
        user.email,
        `Order received · ${order.id.slice(0, 8).toUpperCase()}`,
        `<div style="font-family:Arial,sans-serif"><h2>Digital Heroes</h2><p>We received your order for <b>${String(product.name).replace(/[<>]/g, "")}</b>.</p><p>Order reference: ${order.id}</p><p>Total: GBP ${Number(order.total).toFixed(2)}</p><p>You can follow its progress from your customer dashboard.</p></div>`
      );
    }

    return NextResponse.json({
      success: true,
      id: order.id,
      pricing: {
        quantity: order.quantity,
        unitPrice: order.unit_price,
        subtotal: order.subtotal,
        tax: order.tax,
        total: order.total,
      },
    });
  } catch (error) {
    console.error("Order API error:", error);
    return NextResponse.json({ error: "Order creation failed." }, { status: 500 });
  }
}
