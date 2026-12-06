
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

export default function AccountPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadProfile() {
      try {
        const sb = createClient();

        const { data: authData, error: authError } =
          await sb.auth.getUser();

        if (authError) throw authError;

        const user = authData.user;

        if (!user) {
          window.location.href = "/login";
          return;
        }

        setEmail(user.email || "");
        setPhone(user.user_metadata?.phone || "");

        const { data: profile, error: profileError } = await sb
          .from("profiles")
          .select("full_name")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        setFullName(
          profile?.full_name ||
          user.user_metadata?.full_name ||
          ""
        );
      } catch (e: any) {
        setError(e.message || "Could not load profile.");
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, []);

  async function updateProfile(e: React.FormEvent) {
    e.preventDefault();

    setSaving(true);
    setMsg("");
    setError("");

    try {
      const sb = createClient();

      const { data: authData, error: authError } =
        await sb.auth.getUser();

      if (authError) throw authError;
      if (!authData.user) throw new Error("Please sign in again.");

      const user = authData.user;

      const { error: profileError } = await sb
        .from("profiles")
        .update({
          full_name: fullName.trim(),
        })
        .eq("id", user.id);

      if (profileError) throw profileError;

      const { error: metadataError } = await sb.auth.updateUser({
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
        },
      });

      if (metadataError) throw metadataError;

      setMsg("Profile updated successfully.");
    } catch (e: any) {
      setError(e.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();

    setMsg("");
    setError("");

    if (newPassword.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setChangingPassword(true);

    try {
      const sb = createClient();

      const { error: passwordError } = await sb.auth.updateUser({
        password: newPassword,
      });

      if (passwordError) throw passwordError;

      setNewPassword("");
      setConfirmPassword("");
      setMsg("Password updated successfully.");
    } catch (e: any) {
      setError(e.message || "Could not update password.");
    } finally {
      setChangingPassword(false);
    }
  }

  if (loading) {
    return (
      <main className="shell">
        <div className="page-top">
          <h1>Loading your profile...</h1>
        </div>
      </main>
    );
  }

  return (
    <main className="shell">
      <div className="page-top">
        <div className="eyebrow">CUSTOMER ACCOUNT</div>
        <h1>Profile & Settings.</h1>
        <p>Manage your personal information and account security.</p>
      </div>

      {msg && <div className="notice">{msg}</div>}
      {error && <div className="error">{error}</div>}

      <section className="panel" style={{ marginBottom: 24 }}>
        <div className="eyebrow">PERSONAL INFORMATION</div>
        <h2 style={{ fontSize: 24, marginTop: 12 }}>
          Your profile
        </h2>

        <form onSubmit={updateProfile}>
          <div className="field">
            <label>Full name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter your full name"
            />
          </div>

          <div className="field">
            <label>Email address</label>
            <input
              type="email"
              value={email}
              disabled
            />
            <small className="muted">
              Email address cannot be changed here.
            </small>
          </div>

          <div className="field">
            <label>Phone number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Enter your phone number"
            />
          </div>

          <button
            className="btn btn-dark"
            type="submit"
            disabled={saving}
          >
            {saving ? "Saving..." : "Save profile"}
          </button>
        </form>
      </section>

      <section className="panel" style={{ marginBottom: 24 }}>
        <div className="eyebrow">ACCOUNT SECURITY</div>
        <h2 style={{ fontSize: 24, marginTop: 12 }}>
          Change password
        </h2>

        <form onSubmit={updatePassword}>
          <div className="field">
            <label>New password</label>
            <input
              type="password"
              minLength={6}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
            />
          </div>

          <div className="field">
            <label>Confirm new password</label>
            <input
              type="password"
              minLength={6}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
            />
          </div>

          <button
            className="btn btn-dark"
            type="submit"
            disabled={changingPassword}
          >
            {changingPassword ? "Updating..." : "Update password"}
          </button>
        </form>
      </section>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 60 }}>
        <Link href="/dashboard" className="btn btn-light">
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
