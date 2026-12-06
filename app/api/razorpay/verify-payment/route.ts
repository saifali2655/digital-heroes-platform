
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import Razorpay from "razorpay";

export const runtime = "nodejs";

const CURRENCY = "GBP";

function verifySignature(
  orderId: string,
  paymentId: string,
  receivedSignature: string,
  secret: string
) {
  if (!/^[a-f0-9]{64}$/i.test(receivedSignature)) {
    return false;
  }

  const expectedSignature = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();

  const received = Buffer.from(receivedSignature, "hex");

  return (
    received.length === expectedSignature.length &&
    timingSafeEqual(received, expectedSignature)
  );
}

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;

    if (
      !supabaseUrl ||
      !anonKey ||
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
      anonKey,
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

    let body: {
      orderId?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 }
      );
    }

    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = body;

    if (
      !orderId ||
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return NextResponse.json(
        { error: "Missing payment details." },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdmin(
      supabaseUrl,
      serviceRoleKey,
      { auth: { persistSession: false } }
    );

    const { data: order, error: lookupError } = await admin
      .from("orders")
      .select(
        "id,customer_id,total,razorpay_order_id,payment_status,razorpay_payment_id,paid_at"
      )
      .eq("id", orderId)
      .maybeSingle();

    if (
      lookupError ||
      !order ||
      order.customer_id !== user.id
    ) {
      return NextResponse.json(
        { error: "Order not found or access denied." },
        { status: 404 }
      );
    }

    if (order.razorpay_order_id !== razorpay_order_id) {
      return NextResponse.json(
        { error: "Payment order mismatch." },
        { status: 400 }
      );
    }

    if (
      !verifySignature(
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
        razorpaySecret
      )
    ) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 400 }
      );
    }

    if (order.payment_status === "paid") {
      return NextResponse.json({
        success: true,
        message: "Already paid.",
      });
    }

    const razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpaySecret,
    });

    const payment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    const expectedAmount = Math.round(Number(order.total) * 100);

    if (
      payment.order_id !== razorpay_order_id ||
      payment.status !== "captured" ||
      payment.currency !== CURRENCY ||
      payment.amount !== expectedAmount
    ) {
      return NextResponse.json(
        { error: "Payment amount, currency or capture status mismatch." },
        { status: 409 }
      );
    }

    const { data: updatedOrder, error: updateError } = await admin
      .from("orders")
      .update({
        payment_status: "paid",
        razorpay_payment_id,
        paid_at: order.paid_at || new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("customer_id", user.id)
      .eq("razorpay_order_id", razorpay_order_id)
      .neq("payment_status", "paid")
      .select("id")
      .maybeSingle();

    if (updateError) {
      console.error("Payment update failed:", updateError);

      return NextResponse.json(
        { error: "Payment verified but order update failed." },
        { status: 500 }
      );
    }

    if (!updatedOrder) {
      return NextResponse.json({
        success: true,
        message: "Payment already recorded.",
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Razorpay verification error:", error);

    return NextResponse.json(
      { error: "Payment verification failed." },
      { status: 500 }
    );
  }
}
