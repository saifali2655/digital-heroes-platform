import { getProduct, type Product } from './products';

/**
 * Calculate product pricing.
 * Width and height are entered in centimetres in the configurator.
 * 8cm x 5cm (40cm²) is the reference area for size-based pricing.
 */
export function calculateProductPrice(
  product: Product,
  width: number,
  height: number,
  quantity: number,
  material: string
) {
  const q = Math.max(1, Math.min(100000, Math.floor(quantity || 1)));

  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);

  // Normalise area against a 40cm² reference size (8cm x 5cm).
  // This avoids treating centimetre inputs as millimetres.
  const areaFactor = (safeWidth * safeHeight) / 40;

  const materialFactor =
    material === 'premium' ? 1.45 : material === 'transparent' ? 1.25 : 1;

  const slug = product.slug;
  const sizeFactor =
    slug === 'labels-stickers'
      ? Math.max(0.65, areaFactor)
      : slug === 'mtb-boards'
        ? Math.max(1, areaFactor * 0.55)
        : slug === 'race-numbers'
          ? Math.max(0.8, areaFactor * 0.35)
          : Math.max(0.8, areaFactor * 0.25);

  const base = Number(product.from) * sizeFactor * materialFactor;
  const discount = q >= 1000 ? 0.25 : q >= 500 ? 0.18 : q >= 100 ? 0.1 : q >= 50 ? 0.05 : 0;

  const unit = base * (1 - discount);
  const subtotal = unit * q;
  const tax = subtotal * 0.2;

  return {
    unitPrice: round(unit),
    discountPercent: discount * 100,
    subtotal: round(subtotal),
    tax: round(tax),
    total: round(subtotal + tax),
    quantity: q,
  };
}

export function calculatePrice(
  slug: string,
  width: number,
  height: number,
  quantity: number,
  material: string
) {
  const product = getProduct(slug);
  if (!product) throw new Error('Unknown product');
  return calculateProductPrice(product, width, height, quantity, material);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
