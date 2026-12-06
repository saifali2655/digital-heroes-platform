import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { sendTransactionalEmail } from "@/lib/notifications";

export const runtime = "nodejs";
const allowed = new Set(["quote", "order", "artwork", "proof", "production", "completed"]);

export async function POST(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anon || !service) return NextResponse.json({ error: "Server configuration is incomplete." }, { status: 500 });

    const cookieStore = await cookies();
    const auth = createServerClient(url, anon, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (items) => items.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    });
    const { data: { user } } = await auth.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { data: profile } = await auth.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });

    const body = await request.json();
    if (typeof body.orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.orderId) || !allowed.has(body.status)) {
      return NextResponse.json({ error: "Valid orderId and status are required." }, { status: 400 });
    }

    const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: order, error } = await admin.from("orders").update({ status: body.status, updated_at: new Date().toISOString() }).eq("id", body.orderId).select("id,customer_id,product_name,status,total").single();
    if (error || !order) return NextResponse.json({ error: "Could not update order status." }, { status: 500 });

    const { data: customer } = await admin.auth.admin.getUserById(order.customer_id);
    if (customer?.user?.email) {
      await sendTransactionalEmail(customer.user.email, `Order update · ${order.id.slice(0, 8).toUpperCase()}`,
        `<div style="font-family:Arial,sans-serif"><h2>Digital Heroes</h2><p>Your order <b>${order.id.slice(0, 8).toUpperCase()}</b> (${String(order.product_name).replace(/[<>]/g, "")}) has moved to <b>${order.status}</b>.</p><p>View your order in your customer dashboard.</p></div>`);
    }
    return NextResponse.json({ success: true, order });
  } catch (error) {
    console.error("Admin status update:", error);
    return NextResponse.json({ error: "Could not update order status." }, { status: 500 });
  }
}
