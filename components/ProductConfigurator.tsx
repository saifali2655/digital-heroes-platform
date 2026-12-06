
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { calculatePrice } from "@/lib/pricing";
import type { Product } from "@/lib/products";

type CSVData = {
  headers: string[];
  rows: string[][];
};

const fonts = [
  "Arial",
  "Helvetica",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Impact",
  "Verdana",
];

function parseCSV(text: string): CSVData {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && insideQuotes && next === '"') {
      cell += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === "," && !insideQuotes) {
      row.push(cell.trim());
      cell = "";
    } else if (
      (char === "\n" || char === "\r") &&
      !insideQuotes
    ) {
      if (char === "\r" && next === "\n") i++;
      row.push(cell.trim());

      if (row.some((v) => v !== "")) rows.push(row);

      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (insideQuotes) {
    throw new Error("CSV contains an unclosed quotation mark.");
  }

  row.push(cell.trim());
  if (row.some((v) => v !== "")) rows.push(row);

  if (rows.length < 2) {
    throw new Error("CSV must contain a header and at least one data row.");
  }

  const headers = rows[0].map((h) => h.trim());

  if (headers.some((h) => !h)) {
    throw new Error("Every CSV column must have a header.");
  }

  if (new Set(headers.map((h) => h.toLowerCase())).size !== headers.length) {
    throw new Error("CSV column names must be unique.");
  }

  const dataRows = rows.slice(1);

  if (dataRows.length > 5000) {
    throw new Error("Maximum 5000 CSV records are allowed.");
  }

  for (let i = 0; i < dataRows.length; i++) {
    if (dataRows[i].length !== headers.length) {
      throw new Error(
        `CSV row ${i + 2} has ${dataRows[i].length} columns. Expected ${headers.length}.`
      );
    }
  }

  return { headers, rows: dataRows };
}

const fieldStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
};

const controlRow: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  marginBottom: 8,
};

export default function ProductConfigurator({
  product,
  savedDesignId,
}: {
  product: Product;
  savedDesignId?: string;
}) {
  // Product specifications
  const [width, setWidth] = useState(8);
  const [height, setHeight] = useState(5);
  const [quantity, setQuantity] = useState(100);
  const [material, setMaterial] = useState("standard");

  // Designer settings
  const [art, setArt] = useState("MAKE IT COUNT");
  const [fontFamily, setFontFamily] = useState("Arial");
  const [fontSize, setFontSize] = useState(28);
  const [fontColor, setFontColor] = useState("#171923");
  const [fontWeight, setFontWeight] = useState("bold");
  const [textX, setTextX] = useState(50);
  const [textY, setTextY] = useState(50);
  const [textRotation, setTextRotation] = useState(0);

  // Logo settings
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [logoWidth, setLogoWidth] = useState(22);
  const [logoX, setLogoX] = useState(50);
  const [logoY, setLogoY] = useState(22);

  // Uploads
  const [file, setFile] = useState<File | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<CSVData | null>(null);

  const [busy, setBusy] = useState(false);
  const [savingDesign, setSavingDesign] = useState(false);
  const [message, setMessage] = useState("");

  const supportsCSV = [
    "race-numbers",
    "labels-stickers",
  ].includes(product.slug);

  const pricing = calculatePrice(
    product.slug,
    width,
    height,
    quantity,
    material
  );

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview("");
      return;
    }

    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  // Restore a saved design when the customer chooses Reuse from the dashboard.
  useEffect(() => {
    if (!savedDesignId) return;

    let cancelled = false;

    async function restoreSavedDesign() {
      try {
        const sb = createClient();
        const { data: saved, error } = await sb
          .from("saved_designs")
          .select("*")
          .eq("id", savedDesignId)
          .eq("product_slug", product.slug)
          .single();

        if (error) throw error;
        if (!saved || cancelled) return;

        const design = saved.design || {};
        const designer = design.designer || {};
        setWidth(Number(design.width_cm) || 8);
        setHeight(Number(design.height_cm) || 5);
        setQuantity(Number(design.quantity) || 100);
        setMaterial(design.material || "standard");
        setArt(design.artwork_text || "MAKE IT COUNT");
        setFontFamily(designer.font_family || "Arial");
        setFontSize(Number(designer.font_size) || 28);
        setFontColor(designer.font_color || "#171923");
        setFontWeight(designer.font_weight || "bold");
        setTextX(Number(designer.text_position?.x) || 50);
        setTextY(Number(designer.text_position?.y) || 50);
        setTextRotation(Number(designer.text_rotation) || 0);
        setLogoWidth(Number(designer.logo_width_percent) || 22);
        setLogoX(Number(designer.logo_position?.x) || 50);
        setLogoY(Number(designer.logo_position?.y) || 22);

        if (designer.logo_path) {
          const { data: signed, error: signedError } = await sb.storage
            .from("artwork")
            .createSignedUrl(designer.logo_path, 3600);
          if (!signedError && signed?.signedUrl) {
            const response = await fetch(signed.signedUrl);
            if (response.ok) {
              const blob = await response.blob();
              const restoredFile = new File([blob], "saved-logo", {
                type: blob.type || "image/png",
              });
              if (!cancelled) setLogoFile(restoredFile);
            }
          }
        }

        if (!cancelled) setMessage(`Saved design “${saved.name}” loaded. You can edit it and save it again.`);
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : "Could not load saved design.");
        }
      }
    }

    restoreSavedDesign();
    return () => { cancelled = true; };
  }, [savedDesignId, product.slug]);

  async function saveDesign() {
    setSavingDesign(true);
    setMessage("");
    const uploadedPaths: string[] = [];

    try {
      const sb = createClient();
      const { data: authData, error: authError } = await sb.auth.getUser();
      if (authError) throw authError;
      const user = authData.user;
      if (!user) {
        window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname);
        return;
      }

      const defaultName = `${product.name} - ${new Date().toLocaleDateString()}`;
      const name = window.prompt("Name this saved design:", defaultName)?.trim();
      if (!name) {
        setMessage("Save cancelled. Enter a name to save this design.");
        return;
      }

      let logoPath: string | null = null;
      if (logoFile) {
        const safeName = logoFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        logoPath = `${user.id}/saved-designs/${Date.now()}-${safeName}`;
        const { error: uploadError } = await sb.storage.from("artwork").upload(logoPath, logoFile);
        if (uploadError) throw uploadError;
        uploadedPaths.push(logoPath);
      }

      const design = {
        width_cm: width,
        height_cm: height,
        quantity: pricing.quantity,
        material,
        artwork_text: art,
        designer: {
          version: 1,
          font_family: fontFamily,
          font_size: fontSize,
          font_color: fontColor,
          font_weight: fontWeight,
          text_position: { x: textX, y: textY },
          text_rotation: textRotation,
          logo_path: logoPath,
          logo_position: { x: logoX, y: logoY },
          logo_width_percent: logoWidth,
          canvas_width_cm: width,
          canvas_height_cm: height,
        },
      };

      const { error: insertError } = await sb.from("saved_designs").insert({
        customer_id: user.id,
        product_slug: product.slug,
        name,
        design,
      });
      if (insertError) throw insertError;

      setMessage(`Design “${name}” saved successfully. Open your dashboard to reuse it.`);
    } catch (error) {
      if (uploadedPaths.length) {
        await createClient().storage.from("artwork").remove(uploadedPaths);
      }
      setMessage(error instanceof Error ? error.message : "Could not save design.");
    } finally {
      setSavingDesign(false);
    }
  }

  function handleLogoUpload(selected: File | null) {
    setMessage("");

    if (!selected) {
      setLogoFile(null);
      return;
    }

    const allowed = [
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/svg+xml",
    ];

    if (!allowed.includes(selected.type)) {
      setMessage("Logo must be PNG, JPG, WEBP or SVG.");
      return;
    }

    if (selected.size > 5 * 1024 * 1024) {
      setMessage("Logo must be smaller than 5 MB.");
      return;
    }

    setLogoFile(selected);
  }

  async function handleCSVUpload(selectedFile: File | null) {
    setMessage("");
    setCsvFile(null);
    setCsvData(null);

    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      setMessage("Please upload a CSV file.");
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setMessage("CSV file must be smaller than 5 MB.");
      return;
    }

    try {
      const parsed = parseCSV(await selectedFile.text());

      setCsvFile(selectedFile);
      setCsvData(parsed);
      setQuantity(parsed.rows.length);

      setMessage(
        `${parsed.rows.length} personalised records loaded successfully.`
      );
    } catch (e: unknown) {
      setMessage(
        e instanceof Error ? e.message : "Could not read CSV file."
      );
    }
  }

  async function placeOrder() {
    if (width <= 0 || height <= 0) {
      setMessage("Please enter a valid product size.");
      return;
    }

    if (!Number.isFinite(quantity) || quantity < 1) {
      setMessage("Please enter a valid quantity.");
      return;
    }

    if (csvFile && csvData && quantity !== csvData.rows.length) {
      setMessage("CSV record count and order quantity must match.");
      return;
    }

    if (art.length > 200) {
      setMessage("Artwork text must be 200 characters or fewer.");
      return;
    }

    setBusy(true);
    setMessage("");

    const uploadedPaths: string[] = [];
    let orderCreated = false;

    try {
      const sb = createClient();

      const {
        data: { user },
        error: authError,
      } = await sb.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        location.href =
          "/login?next=" + encodeURIComponent(location.pathname);
        return;
      }

      let artworkPath: string | null = null;
      let csvPath: string | null = null;
      let logoPath: string | null = null;

      // Upload finished artwork
      if (file) {
        const safeName = file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_"
        );

        const path = `${user.id}/${Date.now()}-${safeName}`;

        const { error } = await sb.storage
          .from("artwork")
          .upload(path, file);

        if (error) throw error;

        artworkPath = path;
        uploadedPaths.push(path);
      }

      // Upload designer logo
      if (logoFile) {
        const safeName = logoFile.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_"
        );

        const path =
          `${user.id}/logos/${Date.now()}-${safeName}`;

        const { error } = await sb.storage
          .from("artwork")
          .upload(path, logoFile);

        if (error) throw error;

        logoPath = path;
        uploadedPaths.push(path);
      }

      // Upload CSV
      if (csvFile && csvData) {
        const safeName = csvFile.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_"
        );

        const path =
          `${user.id}/csv/${Date.now()}-${safeName}`;

        const { error } = await sb.storage
          .from("artwork")
          .upload(path, csvFile);

        if (error) throw error;

        csvPath = path;
        uploadedPaths.push(path);
      }

      const configuration = {
        width_cm: width,
        height_cm: height,
        quantity: pricing.quantity,
        material,
        artwork_text: art,

        // Saved designer configuration
        designer: {
          version: 1,
          font_family: fontFamily,
          font_size: fontSize,
          font_color: fontColor,
          font_weight: fontWeight,
          text_position: {
            x: textX,
            y: textY,
          },
          text_rotation: textRotation,
          logo_path: logoPath,
          logo_position: {
            x: logoX,
            y: logoY,
          },
          logo_width_percent: logoWidth,
          canvas_width_cm: width,
          canvas_height_cm: height,
        },

        variable_data: csvFile
          ? {
              enabled: true,
              csv_path: csvPath,
              file_name: csvFile.name,
              row_count: csvData?.rows.length || 0,
              columns: csvData?.headers || [],
              merge_mode: "one_artwork_per_row",
            }
          : {
              enabled: false,
            },
      };

      // Create the order through the server API so the server recalculates
      // pricing instead of trusting totals supplied by the browser.
      const orderResponse = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productSlug: product.slug,
          configuration,
          artworkPath,
        }),
      });

      const orderResult = await orderResponse.json();

      if (!orderResponse.ok || !orderResult.success || !orderResult.id) {
        throw new Error(orderResult.error || "Could not create order.");
      }

      const data = { id: orderResult.id };

      // Keep the order and uploaded artwork if payment is cancelled or fails.
      orderCreated = true;

      // Load Razorpay Checkout.js only when the customer is ready to pay.
      const scriptLoaded = await new Promise<boolean>((resolve) => {
        const scriptUrl = "https://checkout.razorpay.com/v1/checkout.js";
        const existingScript = document.querySelector(
          `script[src="${scriptUrl}"]`
        ) as HTMLScriptElement | null;

        if (existingScript) {
          if ((window as any).Razorpay) {
            resolve(true);
          } else {
            existingScript.addEventListener("load", () => resolve(true), { once: true });
            existingScript.addEventListener("error", () => resolve(false), { once: true });
          }
          return;
        }

        const script = document.createElement("script");
        script.src = scriptUrl;
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
      });

      if (!scriptLoaded) {
        throw new Error("Could not load Razorpay checkout. Please try again.");
      }

      const createResponse = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: data.id }),
      });

      const paymentOrder = await createResponse.json();
      if (!createResponse.ok) {
        throw new Error(paymentOrder.error || "Could not start payment.");
      }

      const RazorpayCheckout = (window as any).Razorpay;
      if (!RazorpayCheckout) {
        throw new Error("Razorpay checkout is unavailable.");
      }

      const checkout = new RazorpayCheckout({
        key: paymentOrder.key,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: "Digital Heroes",
        description: product.name,
        order_id: paymentOrder.orderId,
        handler: async (response: any) => {
          setBusy(true);
          try {
            const verifyResponse = await fetch(
              "/api/razorpay/verify-payment",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderId: data.id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                }),
              }
            );

            const result = await verifyResponse.json();
            if (!verifyResponse.ok || !result.success) {
              throw new Error(result.error || "Payment verification failed.");
            }

            setMessage(
              `Order ${data.id.slice(0, 8).toUpperCase()} paid successfully.`
            );
            setFile(null);
            setLogoFile(null);
            setCsvFile(null);
            setCsvData(null);
          } catch (verificationError: unknown) {
            setMessage(
              verificationError instanceof Error
                ? verificationError.message
                : "Payment verification failed. Contact support before paying again."
            );
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setMessage(
              `Payment cancelled. Order ${data.id.slice(0, 8).toUpperCase()} remains pending in your dashboard.`
            );
            setBusy(false);
          },
        },
        theme: { color: "#171923" },
      });

      checkout.on("payment.failed", (response: any) => {
        setMessage(
          response?.error?.description || "Payment failed. Please try again."
        );
        setBusy(false);
      });

      checkout.open();
    } catch (e: unknown) {
      if (!orderCreated && uploadedPaths.length > 0) {
        await createClient()
          .storage.from("artwork")
          .remove(uploadedPaths);
      }

      setMessage(
        e instanceof Error
          ? e.message
          : "Could not create order. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="form-grid"
      style={{
        alignItems: "start",
        paddingBottom: 70,
      }}
    >
      <section className="panel">
        <div className="eyebrow">01 / SPECIFICATIONS</div>

        <div
          className="form-grid"
          style={{ marginTop: 20 }}
        >
          <div className="field">
            <label>Width (cm)</label>
            <input
              type="number"
              min="1"
              value={width}
              onChange={(e) =>
                setWidth(Math.max(1, Number(e.target.value) || 1))
              }
            />
          </div>

          <div className="field">
            <label>Height (cm)</label>
            <input
              type="number"
              min="1"
              value={height}
              onChange={(e) =>
                setHeight(Math.max(1, Number(e.target.value) || 1))
              }
            />
          </div>
        </div>

        <div className="field">
          <label>Material / Finish</label>
          <select
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
          >
            <option value="standard">Standard matte</option>
            <option value="premium">Premium gloss (+45%)</option>
            <option value="transparent">Transparent (+25%)</option>
          </select>
        </div>

        <div className="field">
          <label>Quantity</label>
          <input
            type="number"
            min="1"
            max="100000"
            value={quantity}
            disabled={!!csvFile}
            onChange={(e) =>
              setQuantity(
                Math.max(
                  1,
                  Math.min(100000, Number(e.target.value) || 1)
                )
              )
            }
          />
          {csvFile && (
            <p className="muted">
              Quantity is controlled by your CSV record count.
            </p>
          )}
        </div>

        <div className="notice">
          {pricing.discountPercent}% volume discount applied automatically.
          VAT estimate shown at 20%.
        </div>

        {/* DESIGNER */}
        <div className="eyebrow" style={{ marginTop: 28 }}>
          02 / WEB-TO-PRINT DESIGNER
        </div>

        <p className="muted">
          Customise your text and logo. Keep all elements inside the
          printable area shown below.
        </p>

        {/* LIVE DESIGN PREVIEW */}
        <div
          style={{
            marginTop: 18,
            marginBottom: 20,
            padding: 16,
            borderRadius: 12,
            background: "#e9ecef",
          }}
        >
          <div
            style={{
              ...controlRow,
              color: "#333",
              fontSize: 12,
            }}
          >
            <b>LIVE PRINT PREVIEW</b>
            <span>{width} × {height} cm</span>
          </div>

          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: `${width} / ${height}`,
              minHeight: 180,
              maxHeight: 380,
              overflow: "hidden",
              background: "#ffffff",
              border: "2px dashed #89919b",
              borderRadius: 5,
              boxShadow: "0 3px 12px rgba(0,0,0,.08)",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: `${logoX}%`,
                top: `${logoY}%`,
                width: `${logoWidth}%`,
                transform: "translate(-50%, -50%)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              {logoPreview && (
                <img
                  src={logoPreview}
                  alt="Uploaded logo preview"
                  style={{
                    width: "100%",
                    maxHeight: 100,
                    objectFit: "contain",
                  }}
                />
              )}
            </div>

            <div
              style={{
                position: "absolute",
                left: `${textX}%`,
                top: `${textY}%`,
                transform: `translate(-50%, -50%) rotate(${textRotation}deg)`,
                maxWidth: "90%",
                overflowWrap: "anywhere",
                textAlign: "center",
                fontFamily,
                fontSize: `clamp(12px, ${fontSize / 4}vw, ${fontSize}px)`,
                color: fontColor,
                fontWeight: fontWeight as React.CSSProperties["fontWeight"],
                lineHeight: 1.15,
              }}
            >
              {art || "Your artwork"}
            </div>
          </div>

          <p
            style={{
              color: "#606975",
              textAlign: "center",
              fontSize: 11,
              marginTop: 9,
            }}
          >
            Preview only · Final production output requires artwork processing.
          </p>
        </div>

        {/* TEXT SETTINGS */}
        <div className="eyebrow">TEXT SETTINGS</div>

        <div className="field">
          <label>Artwork text</label>
          <input
            value={art}
            maxLength={200}
            onChange={(e) => setArt(e.target.value)}
            placeholder="Enter your artwork text"
          />
        </div>

        <div className="form-grid">
          <div className="field">
            <label>Font family</label>
            <select
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
            >
              {fonts.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Font weight</label>
            <select
              value={fontWeight}
              onChange={(e) => setFontWeight(e.target.value)}
            >
              <option value="normal">Regular</option>
              <option value="bold">Bold</option>
            </select>
          </div>
        </div>

        <div className="field">
          <div style={controlRow}>
            <label>Font size</label>
            <b>{fontSize}px</b>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
          />
        </div>

        <div className="field">
          <label>Text colour</label>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <input
              type="color"
              value={fontColor}
              onChange={(e) => setFontColor(e.target.value)}
              style={{ width: 60, height: 42, padding: 3 }}
            />
            <span>{fontColor.toUpperCase()}</span>
          </div>
        </div>

        <div className="field">
          <div style={controlRow}>
            <label>Horizontal position</label>
            <b>{textX}%</b>
          </div>
          <input
            type="range"
            min="5"
            max="95"
            value={textX}
            onChange={(e) => setTextX(Number(e.target.value))}
          />
        </div>

        <div className="field">
          <div style={controlRow}>
            <label>Vertical position</label>
            <b>{textY}%</b>
          </div>
          <input
            type="range"
            min="5"
            max="95"
            value={textY}
            onChange={(e) => setTextY(Number(e.target.value))}
          />
        </div>

        <div className="field">
          <div style={controlRow}>
            <label>Text rotation</label>
            <b>{textRotation}°</b>
          </div>
          <input
            type="range"
            min="-180"
            max="180"
            value={textRotation}
            onChange={(e) => setTextRotation(Number(e.target.value))}
          />
        </div>

        {/* LOGO SETTINGS */}
        <div className="eyebrow" style={{ marginTop: 28 }}>
          LOGO / IMAGE
        </div>

        <div className="field">
          <label>Upload logo (PNG, JPG, WEBP, SVG)</label>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(e) =>
              handleLogoUpload(e.target.files?.[0] || null)
            }
          />
          {logoFile && (
            <p className="muted">Selected logo: {logoFile.name}</p>
          )}
        </div>

        {logoFile && (
          <>
            <div className="field">
              <div style={controlRow}>
                <label>Logo width</label>
                <b>{logoWidth}%</b>
              </div>
              <input
                type="range"
                min="5"
                max="60"
                value={logoWidth}
                onChange={(e) => setLogoWidth(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <div style={controlRow}>
                <label>Logo horizontal position</label>
                <b>{logoX}%</b>
              </div>
              <input
                type="range"
                min="5"
                max="95"
                value={logoX}
                onChange={(e) => setLogoX(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <div style={controlRow}>
                <label>Logo vertical position</label>
                <b>{logoY}%</b>
              </div>
              <input
                type="range"
                min="5"
                max="95"
                value={logoY}
                onChange={(e) => setLogoY(Number(e.target.value))}
              />
            </div>

            <button
              type="button"
              className="btn btn-dark"
              onClick={() => setLogoFile(null)}
            >
              Remove logo
            </button>
          </>
        )}

        {/* FINISHED ARTWORK */}
        <div className="eyebrow" style={{ marginTop: 28 }}>
          FINISHED ARTWORK UPLOAD
        </div>

        <div className="field">
          <label>Upload finished artwork (PDF, SVG, AI, PNG, JPG)</label>
          <input
            type="file"
            accept=".pdf,.svg,.ai,.png,.jpg,.jpeg"
            onChange={(e) =>
              setFile(e.target.files?.[0] || null)
            }
          />
          {file && (
            <p className="muted">Selected file: {file.name}</p>
          )}
        </div>

        {/* CSV VARIABLE DATA */}
        {supportsCSV && (
          <>
            <div className="eyebrow" style={{ marginTop: 28 }}>
              03 / VARIABLE DATA PRINTING
            </div>

            <p className="muted">
              Upload a CSV file containing personalised names,
              numbers or other fields. Each data row is one print record.
            </p>

            <div className="field">
              <label>Upload CSV file</label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) =>
                  handleCSVUpload(e.target.files?.[0] || null)
                }
              />
            </div>

            {csvData && (
              <div className="panel">
                <div className="eyebrow">CSV DATA PREVIEW</div>

                <p>
                  <b>{csvData.rows.length}</b> records loaded
                </p>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {csvData.headers.map((header) => (
                          <th key={header}>{header}</th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {csvData.rows.slice(0, 5).map((row, index) => (
                        <tr key={index}>
                          {row.map((value, cellIndex) => (
                            <td key={cellIndex}>{value}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {csvData.rows.length > 5 && (
                  <p className="muted">
                    Showing first 5 of {csvData.rows.length} records.
                  </p>
                )}

                <button
                  type="button"
                  className="btn btn-dark"
                  onClick={() => {
                    setCsvFile(null);
                    setCsvData(null);
                    setQuantity(100);
                    setMessage("CSV file removed.");
                  }}
                >
                  Remove CSV
                </button>
              </div>
            )}
          </>
        )}

        <button
          type="button"
          className="btn btn-light btn-full"
          disabled={savingDesign || busy}
          onClick={saveDesign}
          style={{ marginBottom: 10 }}
        >
          {savingDesign ? "Saving design..." : "Save design"}
        </button>

        <button
          className="btn btn-dark btn-full"
          disabled={busy}
          onClick={placeOrder}
        >
          {busy ? "Creating order..." : "Place order · continue"} ↗
        </button>

        {message && (
          <div
            className={
              message.startsWith("Order") ||
              message.includes("successfully")
                ? "notice"
                : "error"
            }
          >
            {message}

            {message.startsWith("Order") && (
              <Link href="/dashboard"> Open dashboard →</Link>
            )}
          </div>
        )}
      </section>

      {/* LIVE PRICE */}
      <aside
        className="price-box"
        style={{
          alignSelf: "start",
          height: "fit-content",
          minHeight: 0,
          boxSizing: "border-box",
        }}
      >
        <div className="eyebrow">LIVE PRICE ESTIMATE</div>

        <div className="amount" style={{ marginTop: 15 }}>
          £{pricing.total.toFixed(2)}
        </div>

        <small>VAT-inclusive estimate</small>

        <div style={{ marginTop: 26 }} className="price-row">
          <span>Unit price</span>
          <b>£{pricing.unitPrice.toFixed(2)}</b>
        </div>

        <div className="price-row">
          <span>Quantity</span>
          <b>{pricing.quantity.toLocaleString()}</b>
        </div>

        <div className="price-row">
          <span>Volume discount</span>
          <b>{pricing.discountPercent.toFixed(0)}%</b>
        </div>

        <div className="price-row">
          <span>Subtotal</span>
          <b>£{pricing.subtotal.toFixed(2)}</b>
        </div>

        <div className="price-row">
          <span>VAT estimate (20%)</span>
          <b>£{pricing.tax.toFixed(2)}</b>
        </div>

        <div className="price-row total">
          <span>Total</span>
          <b>£{pricing.total.toFixed(2)}</b>
        </div>

        <p
          className="muted"
          style={{
            color: "#aab0b6",
            marginTop: 22,
          }}
        >
          Final production specification and price are confirmed
          during order review.
        </p>
      </aside>
    </div>
  );
}
