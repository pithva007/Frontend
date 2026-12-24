"use client";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Header.module.scss";
import { NavItem } from "@/types";
import { useAuthStore } from "@/lib/stores/authStore";
import { reloadSession, TOKEN_KEY } from "@/lib/auth/token";
import { MENTORS_SECTION_ENABLED } from "@/lib/config/mentors";
import { useEventStatus } from "@/lib/api/useEventStatus";

const baseNavItems: NavItem[] = [
  //{ label: 'TRACKS', href: '/tracks' },
  { label: "CONTACT", href: "/contact" },
  { label: "ORGANIZERS", href: "/organizers" },
  ...(MENTORS_SECTION_ENABLED ? [{ label: "MENTORS", href: "/mentors" }] : []),
];

export default function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isAuthenticated, checkAuth, logout } = useAuthStore();
  const pathname = usePathname();
  const { status: eventStatus } = useEventStatus(pathname !== "/2027Panel");
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMobileMenuOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    checkAuth();
    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === TOKEN_KEY || event.key === null)) {
        reloadSession();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [checkAuth]);

  if (pathname === "/2027Panel") return null;

  // Build nav items dynamically based on auth status and live submission stage
  const navItems = [
    ...baseNavItems,
    ...(eventStatus?.submissionsOpen ? [{ label: "SUBMISSIONS", href: "/submissions" }] : []),
    isAuthenticated
      ? { label: "DASHBOARD", href: "/dashboard" }
      : { label: "REGISTER", href: "/register" },
  ];

  const handleLinkMouseMove = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const link = e.currentTarget;
    const rect = link.getBoundingClientRect();

    // Calculate mouse position relative to link center
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const deltaX = (e.clientX - centerX) / rect.width;
    const deltaY = (e.clientY - centerY) / rect.height;

    // Apply parallax transform
    const intensity = 15;
    const offsetX = deltaX * intensity;
    const offsetY = deltaY * intensity;

    link.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
  };

  const handleLinkMouseLeave = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const link = e.currentTarget;
    link.style.transform = "translate(0, 0)";
  };

  const toggleMobileMenu = () => {
    setMobileMenuOpen(!mobileMenuOpen);
  };

  return (
    <header className={`${styles.header} ${pathname.startsWith("/team/") ? styles.teamHeader : ""}`}>
      <div className={styles.container}>
        <Link href="/" className={styles.logo} aria-label="HACKaMINeD home" data-nav-logo>
          {pathname !== "/" && (
            <img
              src="/Hackamined Logo.svg"
              style={{ filter: "invert(1)" }}
              alt="Hackamined"
              className={styles.staticLogo}
            />
          )}
        </Link>

        <nav
          id="primary-navigation"
          aria-label="Main navigation"
          className={`${styles.nav} ${mobileMenuOpen ? styles.mobileOpen : ""}`}
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={styles.navLink}
              onClick={() => setMobileMenuOpen(false)}
              onMouseMove={handleLinkMouseMove}
              onMouseLeave={handleLinkMouseLeave}
            >
              {item.label}
            </Link>
          ))}
          {isAuthenticated && (
            <button
              className={styles.logoutButton}
              onClick={() => {
                setMobileMenuOpen(false);
                logout();
              }}
            >
              LOGOUT
            </button>
          )}
        </nav>

        <button
          className={styles.mobileMenuToggle}
          onClick={toggleMobileMenu}
          ref={toggleRef}
          type="button"
          aria-label="Toggle menu"
          aria-expanded={mobileMenuOpen}
          aria-controls="primary-navigation"
        >
          <span className={mobileMenuOpen ? styles.closeIcon : styles.menuIcon}>
            {mobileMenuOpen ? "✕" : "☰"}
          </span>
        </button>
      </div>
    </header>
  );
}
