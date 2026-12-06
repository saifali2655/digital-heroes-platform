
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";

export default function Header() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState("customer");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sb = createClient();
    let mounted = true;

    async function loadUser() {
      const { data } = await sb.auth.getUser();

      if (!mounted) return;

      const currentUser = data.user || null;
      setUser(currentUser);

      if (currentUser) {
        const { data: profile } = await sb
          .from("profiles")
          .select("role")
          .eq("id", currentUser.id)
          .maybeSingle();

        if (mounted) {
          setRole(profile?.role || "customer");
        }
      } else {
        setRole("customer");
      }

      if (mounted) setLoading(false);
    }

    loadUser();

    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user || null;

      if (!mounted) return;

      setUser(currentUser);

      if (!currentUser) {
        setRole("customer");
        setLoading(false);
      } else {
        setLoading(true);

        // Load the role after the authentication event.
        Promise.resolve().then(async () => {
          const { data: profile } = await sb
            .from("profiles")
            .select("role")
            .eq("id", currentUser.id)
            .maybeSingle();

          if (mounted) {
            setRole(profile?.role || "customer");
            setLoading(false);
          }
        });
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    const sb = createClient();
    await sb.auth.signOut();
    window.location.href = "/";
  }

  function closeMenu() {
    setOpen(false);
  }

  return (
    <header className="header">
      <Link href="/" className="brand" onClick={closeMenu}>
        <span className="brand-mark">
          <Printer size={18} />
        </span>

        <span>
          DIGITAL<span className="brand-light">HEROES</span>
          <small>PRINT STUDIO</small>
        </span>
      </Link>

      <button
        className="mobile-toggle"
        onClick={() => setOpen(!open)}
        aria-label="Toggle menu"
      >
        {open ? <X /> : <Menu />}
      </button>

      <nav className={open ? "nav nav-open" : "nav"}>
        <Link href="/#work" onClick={closeMenu}>
          Our work
        </Link>

        <Link href="/#divisions" onClick={closeMenu}>
          Divisions
        </Link>

        {user && (
          <>
            <Link href="/dashboard" onClick={closeMenu}>
              My orders
            </Link>

            <Link href="/account" onClick={closeMenu}>
              My account
            </Link>
          </>
        )}

        {user && role === "admin" && (
          <Link href="/admin" onClick={closeMenu}>
            Admin
          </Link>
        )}

        {!loading && (
          user ? (
            <button
              type="button"
              className="nav-cta"
              onClick={() => {
                closeMenu();
                signOut();
              }}
            >
              Sign out <span>↗</span>
            </button>
          ) : (
            <Link
              className="nav-cta"
              href="/login"
              onClick={closeMenu}
            >
              Sign in <span>↗</span>
            </Link>
          )
        )}
      </nav>
    </header>
  );
}
