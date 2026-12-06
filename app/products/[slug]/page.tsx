
import { getCatalogueProduct } from "@/lib/catalogue";
import ProductConfigurator from "@/components/ProductConfigurator";
import Link from "next/link";
import { notFound } from "next/navigation";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ savedDesign?: string }>;
};

export default async function ProductPage({
  params,
  searchParams,
}: ProductPageProps) {
  const { slug } = await params;

  const resolvedSearchParams: { savedDesign?: string } =
    searchParams ? await searchParams : {};

  const product = await getCatalogueProduct(slug);

  if (!product) {
    notFound();
  }

  return (
    <main className="shell">
      <div className="page-top">
        <div className="eyebrow">
          PRODUCT CONFIGURATION / {product.category}
        </div>

        <h1>{product.name}</h1>
        <p>{product.description}</p>

        <Link className="muted" href="/">
          ← Back to all divisions
        </Link>
      </div>

      <ProductConfigurator
        product={product}
        savedDesignId={resolvedSearchParams.savedDesign}
      />
    </main>
  );
}
