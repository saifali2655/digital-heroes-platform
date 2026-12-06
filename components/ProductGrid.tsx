import Link from 'next/link';
import { ArrowUpRight,Layers,Hash,Mountain,Stamp,Trophy,Scissors } from 'lucide-react';
import type { Product } from '@/lib/products';
const icons=[Layers,Hash,Mountain,Stamp,Trophy,Scissors];
export default function ProductGrid({products}:{products:Product[]}){return <div className="product-grid">{products.map((p,i)=>{const Icon=icons[i%icons.length];return <Link className="product-card" href={`/products/${p.slug}`} key={p.slug}><div className="product-icon"><Icon size={21}/></div><h3>{p.name}</h3><p>{p.description}</p><div className="product-foot"><span>FROM £{Number(p.from).toFixed(2)} / {p.unit.toUpperCase()}</span><span className="arrow"><ArrowUpRight size={16}/></span></div></Link>})}</div>}
