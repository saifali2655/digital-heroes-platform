
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const CURRENCY = "GBP";

function safeEqualHex(a: string, b: string) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) {
    return false;
  }

  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");

  return timingSafeEqual(left, right);
}

export async function POST(req: Request) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Webhook configuration is incomplete." },
        { status: 500 }
      );
    }

    const signature = req.headers.get("x-razorpay-signature");

    if (!signature) {
      return NextResponse.json(
        { error: "Missing webhook signature." },
        { status: 400 }
      );
    }

    const rawBody = await req.text();

    const expectedSignature = createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    if (!safeEqualHex(signature, expectedSignature)) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 400 }
      );
    }

    let event: any;

    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid webhook JSON." },
        { status: 400 }
      );
    }

    const eventType = event?.event;

    if (
      eventType !== "payment.captured" &&
      eventType !== "order.paid"
    ) {
      return NextResponse.json({
        received: true,
        ignored: true,
      });
    }

    const payment = event?.payload?.payment?.entity;
    const razorpayOrder = event?.payload?.order?.entity;

    const razorpayOrderId =
      payment?.order_id || razorpayOrder?.id;

    if (!razorpayOrderId) {
      return NextResponse.json(
        { error: "Razorpay order ID is missing." },
        { status: 400 }
      );
    }

    if (
      payment?.order_id &&
      razorpayOrder?.id &&
      payment.order_id !== razorpayOrder.id
    ) {
      return NextResponse.json(
        { error: "Payment order mismatch." },
        { status: 400 }
      );
    }

    const paidAmount =
      eventType === "payment.captured"
        ? payment?.amount
        : razorpayOrder?.amount_paid;

    const currency =
      eventType === "payment.captured"
        ? payment?.currency
        : razorpayOrder?.currency;

    if (
      !Number.isSafeInteger(paidAmount) ||
      currency !== CURRENCY
    ) {
      return NextResponse.json(
        { error: "Invalid payment amount or currency." },
        { status: 400 }
      );
    }

    if (
      eventType === "payment.captured" &&
      payment?.status !== "captured"
    ) {
      return NextResponse.json(
        { error: "Payment is not captured." },
        { status: 400 }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data: order, error: lookupError } = await admin
      .from("orders")
      .select(
        "id,total,payment_status,razorpay_payment_id,paid_at"
      )
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();

    if (lookupError) {
      console.error("Webhook order lookup failed:", lookupError);

      return NextResponse.json(
        { error: "Could not locate order." },
        { status: 500 }
      );
    }

    if (!order) {
      console.warn("Unknown Razorpay order:", razorpayOrderId);

      return NextResponse.json({
        received: true,
        unmatched: true,
      });
    }

    const expectedAmount = Math.round(Number(order.total) * 100);

    if (
      !Number.isSafeInteger(expectedAmount) ||
      expectedAmount <= 0 ||
      paidAmount !== expectedAmount
    ) {
      console.error("Webhook amount mismatch:", {
        orderId: order.id,
        expectedAmount,
        paidAmount,
        currency,
      });

      return NextResponse.json(
        { error: "Payment amount does not match the order." },
        { status: 400 }
      );
    }

    const paymentId =
      payment?.id || order.razorpay_payment_id;

    const { error: updateError } = await admin
      .from("orders")
      .update({
        payment_status: "paid",
        razorpay_payment_id: paymentId,
        paid_at: order.paid_at || new Date().toISOString(),
      })
      .eq("id", order.id);

    if (updateError) {
      console.error("Webhook payment update failed:", updateError);

      return NextResponse.json(
        { error: "Could not update payment status." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      received: true,
      success: true,
      alreadyPaid: order.payment_status === "paid",
    });
  } catch (error) {
    console.error("Razorpay webhook error:", error);

    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
