
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import AdminProductManager from "@/components/AdminProductManager";

const stages = [
  "quote",
  "order",
  "artwork",
  "proof",
  "production",
  "completed",
];

export default function Admin() {
  const [orders, setOrders] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [msg, setMsg] = useState("Checking administrator access...");
  const [allowed, setAllowed] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [proofOrderId, setProofOrderId] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState("");

  async function load() {
    try {
      const sb = createClient();

      const {
        data: { user },
      } = await sb.auth.getUser();

      if (!user) {
        location.href = "/login";
        return;
      }

      const { data: profile, error: pe } = await sb
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (pe) throw pe;

      if (profile?.role !== "admin") {
        setMsg("Access denied. Admin account required.");
        return;
      }

      setAllowed(true);

      const [o, u] = await Promise.all([
        sb
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false }),
        sb
          .from("profiles")
          .select("id,full_name,role,created_at"),
      ]);

      if (o.error) throw o.error;
      if (u.error) throw u.error;

      setOrders(o.data || []);
      setUsers(u.data || []);

      if (o.data?.length) {
        setProofOrderId((old) => old || o.data[0].id);
      }

      setMsg("");
    } catch (e: any) {
      setMsg(e.message || "Could not load admin data");
    }
  }

  async function refreshOrders() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function update(id: string, status: string) {
    try {
      const response = await fetch("/api/admin/orders/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: id, status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Could not update order status.");

      setOrders((old) => old.map((o) => (o.id === id ? { ...o, status } : o)));
      setMsg("Order status updated. Customer notification was queued when email is configured.");
    } catch (e: any) {
      setMsg(e.message || "Could not update order.");
    }
  }

  async function uploadProof() {
    if (!proofOrderId || !proofFile) {
      setMsg("Please select an order and proof file.");
      return;
    }

    const order = orders.find((o) => o.id === proofOrderId);

    if (!order) {
      setMsg("Selected order not found.");
      return;
    }

    const allowedTypes = ["application/pdf", "image/png", "image/jpeg", "image/svg+xml"];
    if (!allowedTypes.includes(proofFile.type)) {
      setMsg("Proof must be a PDF, PNG, JPG or SVG file.");
      return;
    }
    if (proofFile.size > 20 * 1024 * 1024) {
      setMsg("Proof file must be 20 MB or smaller.");
      return;
    }

    setUploading(true);
    setMsg("");

    try {
      const sb = createClient();

      const { data: previous, error: previousError } = await sb
        .from("proofs")
        .select("version")
        .eq("order_id", order.id)
        .order("version", { ascending: false })
        .limit(1);

      if (previousError) throw previousError;

      const version = (previous?.[0]?.version || 0) + 1;

      const safeName = proofFile.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      const path =
        `${order.customer_id}/${order.id}/proof-v${version}-${Date.now()}-${safeName}`;

      const { error: uploadError } = await sb.storage
        .from("artwork")
        .upload(path, proofFile);

      if (uploadError) throw uploadError;

      const { error: proofError } = await sb
        .from("proofs")
        .insert({
          order_id: order.id,
          version,
          file_path: path,
          status: "pending",
        });

      if (proofError) {
        await sb.storage.from("artwork").remove([path]);
        throw proofError;
      }

      const { error: orderError } = await sb
        .from("orders")
        .update({
          status: "proof",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id);

      if (orderError) throw orderError;

      setOrders((old) =>
        old.map((o) =>
          o.id === order.id ? { ...o, status: "proof" } : o
        )
      );

      setProofFile(null);

      const input = document.getElementById(
        "proof-file"
      ) as HTMLInputElement;

      if (input) input.value = "";

      // Notify the customer after the proof and order status are safely stored.
      await fetch("/api/admin/orders/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, event: "proof_ready" }),
      });
      setMsg(`Proof version ${version} uploaded successfully. Customer notification is sent when email is configured.`);
    } catch (e: any) {
      setMsg(e.message || "Proof upload failed.");
    } finally {
      setUploading(false);
    }
  }

  // Shared download function for both production APIs
  async function downloadFile(
    orderId: string,
    type: "pdf" | "csv"
  ) {
    const key = `${orderId}:${type}`;

    setDownloadingKey(key);
    setMsg("");

    try {
      const endpoint =
        type === "csv"
          ? "/api/production/csv"
          : "/api/production/pdf";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ orderId }),
      });

      if (!response.ok) {
        let errorMessage = "Production download failed.";

        try {
          const result = await response.json();
          errorMessage = result.error || errorMessage;
        } catch {
          // Keep default error
        }

        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;
      link.download =
        type === "csv"
          ? `variable-production-${orderId.slice(0, 8)}.pdf`
          : `production-${orderId.slice(0, 8)}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);

      setMsg(
        type === "csv"
          ? "Variable data production PDF downloaded successfully."
          : "Production PDF downloaded successfully."
      );
    } catch (e: any) {
      setMsg(e.message || "Download failed.");
    } finally {
      setDownloadingKey("");
    }
  }

  const visible = orders.filter((o) => {
    const matchesStatus = filter === "all" || o.status === filter;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      o.id, o.product_name, o.product_slug, o.status, o.payment_status,
    ].some((value) => String(value || "").toLowerCase().includes(query));
    return matchesStatus && matchesSearch;
  });

  return (
    <main className="shell">
      <div className="page-top">
        <div className="eyebrow">
          INTERNAL CONSOLE / PRODUCTION CONTROL
        </div>

        <h1>Production desk.</h1>

        <p>
          Manage orders, upload proofs and control production.
        </p>
      </div>

      {msg && (
        <div className={allowed ? "notice" : "error"}>
          {msg}
        </div>
      )}

      {allowed && (
        <>
          <AdminProductManager />
          <div className="dashboard-grid">
            <div className="metric">
              <b>{orders.length}</b>
              <span>ALL ORDERS</span>
            </div>

            <div className="metric">
              <b>
                {orders.filter((o) => o.status === "production").length}
              </b>
              <span>IN PRODUCTION</span>
            </div>

            <div className="metric">
              <b>
                {orders.filter((o) => o.status === "completed").length}
              </b>
              <span>COMPLETED</span>
            </div>

            <div className="metric">
              <b>
                £
                {orders
                  .reduce((s, o) => s + Number(o.total || 0), 0)
                  .toFixed(2)}
              </b>
              <span>ORDER VALUE</span>
            </div>
          </div>

          {/* PROOF MANAGEMENT */}
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="eyebrow">PROOF MANAGEMENT</div>

            <h2 style={{ fontSize: 23 }}>
              Upload customer proof
            </h2>

            <p>Select an order and upload its proof file.</p>

            <div
              style={{
                display: "grid",
                gap: 12,
                maxWidth: 500,
              }}
            >
              <select
                value={proofOrderId}
                onChange={(e) => setProofOrderId(e.target.value)}
              >
                <option value="">Select order</option>

                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.id.slice(0, 8).toUpperCase()} - {o.product_name}
                  </option>
                ))}
              </select>

              <input
                id="proof-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.svg"
                onChange={(e) =>
                  setProofFile(e.target.files?.[0] || null)
                }
              />

              <button
                className="btn btn-dark"
                onClick={uploadProof}
                disabled={
                  uploading || !proofFile || !proofOrderId
                }
              >
                {uploading ? "Uploading..." : "Upload proof"}
              </button>
            </div>
          </div>

          {/* JOB PIPELINE */}
          <div className="panel" style={{ marginBottom: 18 }}>
            <div className="eyebrow">JOB PIPELINE</div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "14px 0" }}>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order ID, product, status or payment..."
                aria-label="Search orders"
                style={{ flex: "1 1 260px", minWidth: 220 }}
              />
              <button className="btn btn-dark" onClick={refreshOrders} disabled={refreshing}>
                {refreshing ? "Refreshing..." : "Refresh orders"}
              </button>
            </div>

            <div className="tabs">
              {["all", ...stages].map((s) => (
                <button
                  className={`tab ${filter === s ? "active" : ""}`}
                  key={s}
                  onClick={() => setFilter(s)}
                >
                  {s.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>JOB</th>
                    <th>PRODUCT</th>
                    <th>QTY</th>
                    <th>TOTAL</th>
                    <th>PAYMENT</th>
                    <th>CREATED</th>
                    <th>STATUS</th>
                    <th>MOVE JOB</th>
                    <th>PRODUCTION PDF</th>
                    <th>VARIABLE DATA PDF</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map((o) => {
                    const hasCSV =
                      o.configuration?.variable_data?.enabled === true &&
                      !!o.configuration?.variable_data?.csv_path;

                    return (
                      <tr key={o.id}>
                        <td>
                          #{o.id.slice(0, 8).toUpperCase()}
                        </td>

                        <td>{o.product_name}</td>

                        <td>{o.quantity}</td>

                        <td>£{Number(o.total || 0).toFixed(2)}</td>

                        <td>{o.payment_status || "pending"}</td>

                        <td>{o.created_at ? new Date(o.created_at).toLocaleDateString() : "—"}</td>

                        <td>
                          <span className={`status ${o.status}`}>
                            {o.status}
                          </span>
                        </td>

                        <td>
                          <select
                            value={o.status}
                            onChange={(e) =>
                              update(o.id, e.target.value)
                            }
                          >
                            {stages.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td>
                          <button
                            className="btn btn-dark"
                            onClick={() =>
                              downloadFile(o.id, "pdf")
                            }
                            disabled={downloadingKey.startsWith(`${o.id}:`)}
                          >
                            {downloadingKey === `${o.id}:pdf`
                              ? "Generating..."
                              : "Download PDF"}
                          </button>
                        </td>

                        <td>
                          {hasCSV ? (
                            <button
                              className="btn btn-dark"
                              onClick={() =>
                                downloadFile(o.id, "csv")
                              }
                              disabled={downloadingKey.startsWith(`${o.id}:`)}
                            >
                              {downloadingKey === `${o.id}:csv`
                                ? "Generating..."
                                : "Download CSV PDF"}
                            </button>
                          ) : (
                            <span className="muted">
                              No CSV
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {!visible.length && (
                    <tr>
                      <td colSpan={10}>
                        No jobs in this view.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* CUSTOMER DIRECTORY */}
          <div
            className="panel"
            style={{ marginBottom: 70 }}
          >
            <div className="eyebrow">CUSTOMER DIRECTORY</div>

            <h2 style={{ fontSize: 23 }}>
              Registered accounts
            </h2>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>NAME</th>
                    <th>ROLE</th>
                    <th>ACCOUNT ID</th>
                  </tr>
                </thead>

                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.full_name || "Customer"}</td>
                      <td>{u.role}</td>
                      <td>{u.id.slice(0, 12)}...</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
