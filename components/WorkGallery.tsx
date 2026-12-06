
"use client";

import { useState } from "react";

const categories = [
  "All",
  "Labels & Stickers",
  "Race & Event Numbers",
  "MTB Boards",
  "Stamps",
  "Trophies",
  "Laser-cut Work",
];

const samples = [
  {
    id: 1,
    name: "Product Label Collection",
    category: "Labels & Stickers",
    image: "/images/labels-stickers.png",
  },
  {
    id: 2,
    name: "Event Race Numbers",
    category: "Race & Event Numbers",
    image: "/images/race-event-numbers.png",
  },
  {
    id: 3,
    name: "MTB Number Plates",
    category: "MTB Boards",
    image: "/images/mtb-boards.png",
  },
  {
    id: 4,
    name: "Custom Business Stamps",
    category: "Stamps",
    image: "/images/stamps.png",
  },
  {
    id: 5,
    name: "Personalised Trophies",
    category: "Trophies",
    image: "/images/trophies.png",
  },
  {
    id: 6,
    name: "Custom Acrylic Signage",
    category: "Laser-cut Work",
    image: "/images/laser-cut-work.png",
  },
];

export default function WorkGallery() {
  const [activeCategory, setActiveCategory] = useState("All");

  const filteredSamples =
    activeCategory === "All"
      ? samples
      : samples.filter(
          (sample) => sample.category === activeCategory
        );

  return (
    <section className="section shell" id="work">
      <div className="eyebrow">SELECTED WORK / PORTFOLIO</div>

      <div className="section-head">
        <div>
          <h2>
            Made to be seen.
            <br />
            Made to be remembered.
          </h2>
        </div>

        <p className="section-intro">
          Explore illustrative print concepts across our six
          specialist divisions.
        </p>
      </div>

      <div className="gallery-filters">
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setActiveCategory(category)}
            className={`gallery-filter ${
              activeCategory === category ? "active" : ""
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      <div className="gallery-grid">
        {filteredSamples.map((sample) => (
          <article className="gallery-card" key={sample.id}>
            <div className="gallery-image-wrap">
              <img
                src={sample.image}
                alt={`${sample.name} - ${sample.category}`}
                className="gallery-image"
              />
            </div>

            <div className="gallery-caption">
              <div>
                <h3>{sample.name}</h3>
                <p>{sample.category}</p>
              </div>

              <span>
                {String(sample.id).padStart(2, "0")} / 06
              </span>
            </div>
          </article>
        ))}
      </div>

      <p className="gallery-note">
        Illustrative product concepts for portfolio presentation.
        These are not photographs of verified customer orders.
      </p>
    </section>
  );
}
