
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { PDFDocument } from "pdf-lib";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Supabase server environment is incomplete." },
        { status: 500 }
      );
    }

    // 1. Authenticate the current user using their session cookies.
    const cookieStore = await cookies();

    const authClient = createServerClient(supabaseUrl, anonKey, {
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
    });

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please login first." },
        { status: 401 }
      );
    }

    // 2. Verify admin role using the authenticated user.
    const { data: profile, error: profileError } = await authClient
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

    // 3. Validate the requested order.
    const body = await req.json();
    const orderId = body.orderId;

    if (
      typeof orderId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)
    ) {
      return NextResponse.json(
        { error: "Valid orderId is required." },
        { status: 400 }
      );
    }

    // 4. Create a server-only service client.
    // This client bypasses RLS. It is used only after admin verification.
    const adminClient = createSupabaseClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // 5. Fetch the order.
    const { data: order, error: orderError } = await adminClient
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (orderError || !order) {
      console.error("Production order lookup:", orderError);
      return NextResponse.json(
        { error: "Order not found." },
        { status: 404 }
      );
    }

    // 6. Fetch the latest approved proof.
    const { data: approvedProof, error: proofError } = await adminClient
      .from("proofs")
      .select("*")
      .eq("order_id", orderId)
      .eq("status", "approved")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (proofError) {
      console.error("Approved proof lookup:", proofError);
      return NextResponse.json(
        { error: "Could not retrieve approved proof." },
        { status: 500 }
      );
    }

    if (!approvedProof) {
      return NextResponse.json(
        { error: "No approved proof exists for this order." },
        { status: 409 }
      );
    }

    if (!approvedProof.file_path) {
      return NextResponse.json(
        { error: "Approved proof has no artwork file path." },
        { status: 422 }
      );
    }

    // 7. Download the artwork from private storage.
    const { data: artwork, error: downloadError } =
      await adminClient.storage
        .from("artwork")
        .download(approvedProof.file_path);

    if (downloadError || !artwork) {
      console.error("Artwork download:", downloadError);
      return NextResponse.json(
        { error: "Could not download approved artwork." },
        { status: 500 }
      );
    }

    const artworkBytes = await artwork.arrayBuffer();
    const mimeType = (artwork.type || "").toLowerCase();
    const filePath = approvedProof.file_path.toLowerCase();

    let outputPdf: PDFDocument;

    // 8. Convert or load supported artwork formats.
    if (mimeType.includes("pdf") || filePath.endsWith(".pdf")) {
      outputPdf = await PDFDocument.load(artworkBytes);
    } else if (mimeType.includes("png") || filePath.endsWith(".png")) {
      outputPdf = await PDFDocument.create();

      const image = await outputPdf.embedPng(artworkBytes);
      const page = outputPdf.addPage([
        (image.width * 72) / 300,
        (image.height * 72) / 300,
      ]);

      page.drawImage(image, {
        x: 0,
        y: 0,
        width: page.getWidth(),
        height: page.getHeight(),
      });
    } else if (
      mimeType.includes("jpeg") ||
      mimeType.includes("jpg") ||
      /\.(jpe?g)$/i.test(filePath)
    ) {
      outputPdf = await PDFDocument.create();

      const image = await outputPdf.embedJpg(artworkBytes);
      const page = outputPdf.addPage([
        (image.width * 72) / 300,
        (image.height * 72) / 300,
      ]);

      page.drawImage(image, {
        x: 0,
        y: 0,
        width: page.getWidth(),
        height: page.getHeight(),
      });
    } else {
      return NextResponse.json(
        {
          error: "Unsupported artwork format. Please use PDF, PNG or JPG.",
        },
        { status: 415 }
      );
    }

    // 9. Add PDF metadata.
    outputPdf.setTitle(`Production Order ${order.id}`);
    outputPdf.setSubject(
      `${order.product_name} - Proof Version ${approvedProof.version}`
    );

    // 10. Generate downloadable PDF.
    const pdfBytes = await outputPdf.save();

    return new Response(pdfBytes as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          `attachment; filename="production-${order.id.slice(0, 8)}-v${approvedProof.version}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    console.error("Production PDF error:", error);

    return NextResponse.json(
      { error: error.message || "PDF generation failed." },
      { status: 500 }
    );
  }
}
