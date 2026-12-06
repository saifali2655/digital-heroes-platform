
import Link from 'next/link';
import { ArrowUpRight, ArrowRight } from 'lucide-react';
import { getCatalogue } from '@/lib/catalogue';
import ProductGrid from '@/components/ProductGrid';
import WorkGallery from '@/components/WorkGallery';

export default async function Home() {
  const products = await getCatalogue();

  return (
    <main>
      <section className="shell hero">
        <div>
          <div className="eyebrow">YOUR IDEAS. OUR PRINT FLOOR.</div>
          <h1>
            Make it<br />
            <em>real.</em> Make<br />
            it remarkable.
          </h1>
          <p className="hero-copy">
            A considered print partner for bold brands, ambitious events and makers.
            Configure, create and order custom print — all in one place.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-dark" href="/#divisions">
              Explore products <ArrowUpRight size={15} />
            </Link>
            <Link className="btn btn-light" href="/login">
              Customer portal
            </Link>
          </div>
          <p className="mono" style={{ marginTop: 35 }}>
            BUILT FOR MAKING · EST. 2026
          </p>
        </div>

        <div className="hero-art">
          <div className="art-label">DH / PRINT OBJECT 001</div>
          <div className="print-card">
            <small>PRINTED WITH INTENT</small>
            <div className="sticker">
              MAKE<br />GOOD<br />THINGS.
            </div>
            <b>IDEAS INTO OBJECTS</b>
          </div>
          <div className="art-index">01 — 06 / PRODUCT FAMILIES</div>
        </div>
      </section>

      <section className="section shell" id="divisions">
        <div className="section-head">
          <div>
            <div className="eyebrow">THE PRODUCT UNIVERSE</div>
            <h2>Six ways to make<br />your mark.</h2>
          </div>
          <p className="section-intro">
            One flexible platform for six specialist print divisions.
            Choose a product, set your specifications and see your price instantly.
          </p>
        </div>
        <ProductGrid products={products} />
      </section>

      <section className="dark-band">
        <div className="shell">
          <div className="eyebrow">MORE THAN A PRINT SHOP</div>
          <h2>From first sketch to production-ready file.</h2>
          <p>
            Configure with confidence. Design inside the print area.
            Review a proof, approve the right version and follow every job through production.
          </p>
          <div className="stats">
            <div className="stat">
              <b>06</b>
              <span>SPECIALIST DIVISIONS</span>
            </div>
            <div className="stat">
              <b>01</b>
              <span>CONNECTED WORKFLOW</span>
            </div>
            <div className="stat">
              <b>∞</b>
              <span>WAYS TO MAKE IT YOURS</span>
            </div>
          </div>
        </div>
      </section>

      {/* NEW: OUR WORK GALLERY */}
      <WorkGallery />

      {/* EXISTING WORKFLOW SECTION */}
      <section className="section shell" id="workflow">
        <div className="section-head">
          <div>
            <div className="eyebrow">THE WORKFLOW</div>
            <h2>Made simple.<br />Made production-ready.</h2>
          </div>
          <p className="section-intro">
            A clear path from configuring your product to approving the proof
            and getting it made.
          </p>
        </div>

        <div className="product-grid">
          {[
            ['01', 'Configure', 'Choose size, material and quantity. Get a live, transparent price.'],
            ['02', 'Create', 'Upload artwork or use the in-browser design canvas.'],
            ['03', 'Approve', 'Review versioned proofs and approve before production.']
          ].map((x) => (
            <div className="product-card" key={x[0]}>
              <div className="mono">STEP / {x[0]}</div>
              <h3 style={{ marginTop: 28 }}>{x[1]}</h3>
              <p>{x[2]}</p>
              <ArrowRight className="arrow" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
