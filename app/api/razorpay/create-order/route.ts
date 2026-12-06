
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import Razorpay from "razorpay";

export const runtime = "nodejs";

const CURRENCY = "GBP";

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;

    if (
      !supabaseUrl ||
      !supabaseAnonKey ||
      !serviceRoleKey ||
      !razorpayKeyId ||
      !razorpaySecret
    ) {
      return NextResponse.json(
        { error: "Payment server configuration is incomplete." },
        { status: 500 }
      );
    }

    const cookieStore = await cookies();

    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (items) => {
            items.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          },
        },
      }
    );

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

    let body: { orderId?: string };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 }
      );
    }

    const orderId = body.orderId;

    if (typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json(
        { error: "Valid orderId is required." },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdmin(
      supabaseUrl,
      serviceRoleKey,
      { auth: { persistSession: false } }
    );

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select(
        "id,customer_id,total,payment_status,razorpay_order_id"
      )
      .eq("id", orderId)
      .maybeSingle();

    if (orderError || !order || order.customer_id !== user.id) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 404 }
      );
    }

    if (order.payment_status === "paid") {
      return NextResponse.json(
        { error: "This order is already paid." },
        { status: 409 }
      );
    }

    const total = Number(order.total);
    const amount = Math.round(total * 100);

    if (!Number.isFinite(total) || amount <= 0) {
      return NextResponse.json(
        { error: "Invalid order amount." },
        { status: 400 }
      );
    }

    // Reuse an existing Razorpay order instead of creating duplicates.
    if (order.razorpay_order_id) {
      return NextResponse.json({
        orderId: order.razorpay_order_id,
        amount,
        currency: CURRENCY,
        key: razorpayKeyId,
      });
    }

    const razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpaySecret,
    });

    const razorpayOrder = await razorpay.orders.create({
      amount,
      currency: CURRENCY,
      receipt: `dh_${order.id.replace(/-/g, "").slice(0, 30)}`,
      notes: {
        digital_heroes_order_id: order.id,
        customer_id: user.id,
      },
    });

    const { data: savedOrder, error: updateError } = await admin
      .from("orders")
      .update({
        razorpay_order_id: razorpayOrder.id,
      })
      .eq("id", order.id)
      .eq("customer_id", user.id)
      .is("razorpay_order_id", null)
      .select("id,razorpay_order_id")
      .maybeSingle();

    if (updateError) {
      console.error("Razorpay order save failed:", updateError);

      return NextResponse.json(
        { error: "Could not save payment order." },
        { status: 500 }
      );
    }

    if (!savedOrder) {
      return NextResponse.json(
        {
          error:
            "Payment order was created but could not be linked. Please contact support.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      key: razorpayKeyId,
    });
  } catch (error) {
    console.error("Razorpay create-order error:", error);

    return NextResponse.json(
      { error: "Unable to create payment order. Check server logs." },
      { status: 500 }
    );
  }
}
