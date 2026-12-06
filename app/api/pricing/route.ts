
import { NextResponse } from "next/server";
import { getCatalogueProduct } from "@/lib/catalogue";
import { getProduct } from "@/lib/products";
import { calculateProductPrice } from "@/lib/pricing";

export async function POST(req: Request) {
  try {
    const body = await req.json();

    const slug = String(body.slug || "");
    const width = Number(body.width);
    const height = Number(body.height);
    const quantity = Number(body.quantity);
    const material = String(body.material || "standard");

    if (!slug) {
      return NextResponse.json(
        { error: "Product slug is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      !Number.isFinite(quantity) ||
      width <= 0 ||
      height <= 0 ||
      quantity < 1
    ) {
      return NextResponse.json(
        { error: "Invalid product configuration." },
        { status: 400 }
      );
    }

    // First check the published Supabase catalogue.
    const databaseProduct = await getCatalogueProduct(slug);

    // Keep support for the original six products.
    const product = databaseProduct || getProduct(slug);

    if (!product) {
      return NextResponse.json(
        { error: "Product not found or not published." },
        { status: 404 }
      );
    }

    const pricing = calculateProductPrice(
      product,
      width,
      height,
      quantity,
      material
    );

    return NextResponse.json(pricing);
  } catch (error) {
    console.error("Pricing API error:", error);

    return NextResponse.json(
      { error: "Could not calculate product price." },
      { status: 400 }
    );
  }
}
