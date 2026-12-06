
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

type AnyRow = Record<string, any>;

export default function Dashboard() {
  const [user, setUser] = useState<AnyRow | null>(null);
  const [orders, setOrders] = useState<AnyRow[]>([]);
  const [proofs, setProofs] = useState<AnyRow[]>([]);
  const [savedDesigns, setSavedDesigns] = useState<AnyRow[]>([]);
  const [events, setEvents] = useState<AnyRow[]>([]);
  const [msg, setMsg] = useState("Loading your workspace...");
  const [busy, setBusy] = useState("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  async function load() {
    try {
      const sb = createClient();

      const { data: authData, error: authError } =
        await sb.auth.getUser();

      if (authError) throw authError;

      const currentUser = authData.user;

      if (!currentUser) {
        window.location.href = "/login";
        return;
      }

      setUser(currentUser);

      const { data: orderRows, error: orderError } = await sb
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (orderError) throw orderError;

      const orderData = orderRows || [];
      setOrders(orderData);

      if (orderData.length) {
        const { data: eventRows, error: eventError } = await sb
          .from("order_events")
          .select("*")
          .in("order_id", orderData.map((o: AnyRow) => o.id))
          .order("created_at", { ascending: false });

        if (eventError) throw eventError;

        setEvents(eventRows || []);
      } else {
        setEvents([]);
      }

      if (orderData.length) {
        const { data: proofRows, error: proofError } = await sb
          .from("proofs")
          .select("*")
          .in("order_id", orderData.map((o: AnyRow) => o.id))
          .order("version", { ascending: false });

        if (proofError) throw proofError;

        const withUrls = await Promise.all(
          (proofRows || []).map(async (p: AnyRow) => {
            if (!p.file_path) {
              return { ...p, previewUrl: "" };
            }

            const { data: signed, error: signedError } =
              await sb.storage
                .from("artwork")
                .createSignedUrl(p.file_path, 3600);

            return {
              ...p,
              previewUrl: signedError ? "" : signed?.signedUrl || "",
            };
          })
        );

        setProofs(withUrls);
      } else {
        setProofs([]);
      }

      const { data: designs, error: designError } = await sb
        .from("saved_designs")
        .select("*")
        .order("created_at", { ascending: false });

      if (designError) throw designError;

      setSavedDesigns(designs || []);
      setMsg("");
    } catch (e: any) {
      setMsg(e.message || "Could not load dashboard");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function signout() {
    const sb = createClient();
    await sb.auth.signOut();
    window.location.href = "/";
  }

  async function reviewProof(
    proof: AnyRow,
    status: "approved" | "changes_requested"
  ) {
    if (!user) return;

    const action = `${proof.id}-${status}`;
    setBusy(action);
    setMsg("");

    try {
      const sb = createClient();

      const { error } = await sb.rpc("customer_review_proof", {
        p_proof_id: proof.id,
        p_status: status,
        p_customer_note: reviewNotes[proof.id] || null,
      });

      if (error) throw error;

      setProofs(old =>
        old.map(p =>
          p.id === proof.id
            ? {
                ...p,
                status,
                customer_note: reviewNotes[proof.id] || null,
              }
            : p
        )
      );

      setMsg(
        status === "approved"
          ? "Proof approved successfully. Production can proceed after admin review."
          : "Change request submitted successfully."
      );
    } catch (e: any) {
      setMsg(
        e.message ||
        "Could not update proof. Please check the database migration."
      );
    } finally {
      setBusy("");
    }
  }

  async function deleteDesign(id: string) {
    if (!window.confirm("Delete this saved design?")) return;

    try {
      const sb = createClient();

      const { error } = await sb
        .from("saved_designs")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setSavedDesigns(old => old.filter(d => d.id !== id));
      setMsg("Saved design deleted.");
    } catch (e: any) {
      setMsg(e.message || "Could not delete saved design.");
    }
  }

  async function reorder(order: AnyRow) {
    if (!user) return;

    const key = `reorder-${order.id}`;
    setBusy(key);

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productSlug: order.product_slug,
          configuration: order.configuration || {},
          artworkPath: order.artwork_path || null,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Could not create reorder.");
      }

      setMsg("Reorder created with freshly calculated pricing.");
      await load();
    } catch (e: any) {
      setMsg(e.message || "Could not create reorder.");
    } finally {
      setBusy("");
    }
  }

  function downloadInvoice(orderId: string) {
    window.open(
      `/api/orders/invoice?orderId=${encodeURIComponent(orderId)}`,
      "_blank"
    );
  }

  const isImage = (path: string) =>
    /\.(jpg|jpeg|png|webp|gif)$/i.test(path);

  const pendingProofs = proofs.filter(p => p.status === "pending");

  return (
    <main className="shell">
      <div className="page-top">
        <div className="eyebrow">CUSTOMER WORKSPACE</div>

        <h1>Your print desk.</h1>

        <p>
          {user
            ? `Welcome, ${user.user_metadata?.full_name || user.email}. Track every job and pick up where you left off.`
            : "Secure customer area"}
        </p>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            marginTop: 18,
          }}
        >
          <Link className="btn btn-dark" href="/account">
            My Profile & Settings ↗
          </Link>

          <Link className="btn btn-light" href="/#divisions">
            New order ↗
          </Link>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="metric">
          <b>{orders.length}</b>
          <span>TOTAL ORDERS</span>
        </div>

        <div className="metric">
          <b>{orders.filter(o => o.status !== "completed").length}</b>
          <span>ACTIVE JOBS</span>
        </div>

        <div className="metric">
          <b>{pendingProofs.length}</b>
          <span>PROOFS TO REVIEW</span>
        </div>

        <div className="metric">
          <b>{orders.filter(o => o.status === "completed").length}</b>
          <span>COMPLETED</span>
        </div>
      </div>

      {msg && <div className="notice">{msg}</div>}

      <section className="panel" style={{ marginBottom: 25 }}>
        <div className="eyebrow">PROOF REVIEW</div>
        <h2 style={{ fontSize: 25 }}>Review your artwork</h2>
        <p>Check the uploaded proof before production begins.</p>

        {!proofs.length && <p>No proofs uploaded yet.</p>}

        {proofs.map(p => {
          const order = orders.find(o => o.id === p.order_id);

          return (
            <div
              key={p.id}
              style={{
                border: "1px solid #ddd",
                padding: 18,
                marginTop: 15,
                borderRadius: 5,
              }}
            >
              <h3>
                Order #{String(p.order_id).slice(0, 8).toUpperCase()}
              </h3>

              <p>
                {order?.product_name || "Print order"} · Proof version{" "}
                {p.version}
              </p>

              <p>
                Status: <strong>{p.status}</strong>
              </p>

              {p.previewUrl ? (
                isImage(p.file_path || "") ? (
                  <a
                    href={p.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img
                      src={p.previewUrl}
                      alt="Customer proof"
                      style={{
                        display: "block",
                        maxWidth: "100%",
                        maxHeight: 400,
                        objectFit: "contain",
                        marginTop: 12,
                        marginBottom: 15,
                      }}
                    />
                  </a>
                ) : (
                  <p>
                    <a
                      href={p.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open proof file ↗
                    </a>
                  </p>
                )
              ) : (
                <p>Proof preview unavailable.</p>
              )}

              {p.customer_note && (
                <p>
                  <strong>Previous note:</strong> {p.customer_note}
                </p>
              )}

              {p.status === "pending" && (
                <>
                  <textarea
                    value={reviewNotes[p.id] || ""}
                    onChange={e =>
                      setReviewNotes(old => ({
                        ...old,
                        [p.id]: e.target.value,
                      }))
                    }
                    placeholder="Optional: explain the changes you need"
                    rows={3}
                    style={{
                      width: "100%",
                      margin: "10px 0",
                      padding: 10,
                    }}
                  />

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      className="btn btn-dark"
                      disabled={!!busy}
                      onClick={() => reviewProof(p, "approved")}
                    >
                      {busy === `${p.id}-approved`
                        ? "Approving..."
                        : "Approve Proof"}
                    </button>

                    <button
                      className="btn btn-light"
                      disabled={!!busy}
                      onClick={() =>
                        reviewProof(p, "changes_requested")
                      }
                    >
                      {busy === `${p.id}-changes_requested`
                        ? "Submitting..."
                        : "Request Changes"}
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </section>

      <section className="panel" style={{ marginBottom: 25 }}>
        <div className="eyebrow">SAVED DESIGNS</div>
        <h2 style={{ fontSize: 25 }}>Your saved work</h2>

        {!savedDesigns.length && (
          <p>
            No saved designs yet. Save a design from a product configurator.
          </p>
        )}

        {savedDesigns.map(d => (
          <div
            key={d.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              borderBottom: "1px solid #ddd",
              padding: "12px 0",
            }}
          >
            <div>
              <strong>{d.name}</strong>
              <div className="muted">
                {d.product_slug} ·{" "}
                {new Date(d.created_at).toLocaleDateString()}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link
                className="btn btn-dark"
                href={`/products/${encodeURIComponent(d.product_slug)}?savedDesign=${encodeURIComponent(d.id)}`}
              >
                Reuse
              </Link>

              <button
                className="btn btn-light"
                onClick={() => deleteDesign(d.id)}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </section>

      <div className="section-head">
        <div>
          <div className="eyebrow">ORDER HISTORY</div>
          <h2 style={{ fontSize: 27 }}>Your jobs</h2>
        </div>

        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Link className="btn btn-dark" href="/#divisions">
            New order ↗
          </Link>

          <Link className="btn btn-light" href="/account">
            My Profile & Settings
          </Link>

          <button className="btn btn-light" onClick={load}>
            Refresh
          </button>

          <button className="btn btn-light" onClick={signout}>
            Sign out
          </button>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 25 }}>
        <div className="eyebrow">ORDER ACTIVITY</div>
        <h2 style={{ fontSize: 25 }}>Recent updates</h2>

        {!events.length && <p>No order activity recorded yet.</p>}

        {events.slice(0, 20).map(event => {
          const relatedOrder = orders.find(
            o => o.id === event.order_id
          );

          const details = event.details || {};

          return (
            <div
              key={event.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
                borderBottom: "1px solid #ddd",
                padding: "12px 0",
              }}
            >
              <div>
                <strong>
                  Order #{String(event.order_id).slice(0, 8).toUpperCase()}
                </strong>

                <div className="muted">
                  {relatedOrder?.product_name || "Print order"} ·{" "}
                  {event.event_type}
                </div>

                {details.old_status && details.new_status && (
                  <div className="muted">
                    {details.old_status} → {details.new_status}
                  </div>
                )}
              </div>

              <small>
                {event.created_at
                  ? new Date(event.created_at).toLocaleString()
                  : ""}
              </small>
            </div>
          );
        })}
      </section>

      <div className="table-wrap" style={{ marginBottom: 80 }}>
        <table>
          <thead>
            <tr>
              <th>ORDER</th>
              <th>PRODUCT</th>
              <th>QUANTITY</th>
              <th>TOTAL</th>
              <th>STATUS</th>
              <th>DATE</th>
              <th>ACTIONS</th>
            </tr>
          </thead>

          <tbody>
            {orders.map(o => (
              <tr key={o.id}>
                <td>#{o.id.slice(0, 8).toUpperCase()}</td>
                <td>{o.product_name}</td>
                <td>{o.quantity}</td>
                <td>£{Number(o.total).toFixed(2)}</td>
                <td>
                  <span className={`status ${o.status}`}>
                    {o.status}
                  </span>
                </td>
                <td>
                  {new Date(o.created_at).toLocaleDateString()}
                </td>
                <td>
                  <div
                    style={{
                      display: "flex",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      className="btn btn-light"
                      onClick={() => downloadInvoice(o.id)}
                    >
                      Invoice PDF
                    </button>

                    <button
                      className="btn btn-dark"
                      disabled={!!busy}
                      onClick={() => reorder(o)}
                    >
                      {busy === `reorder-${o.id}`
                        ? "Creating..."
                        : "Reorder"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {!orders.length && !msg && (
              <tr>
                <td colSpan={7}>
                  No orders yet.{" "}
                  <Link href="/#divisions">
                    Explore products →
                  </Link>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
