'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MISSION_CONTROL_SECTIONS } from '@/lib/config/adminApi';
import type { AdminProfile, MissionControlSectionId } from '@/types/admin';
import styles from '@/app/mission-control-27/mission-control.module.scss';

interface AdminShellProps {
    admin: AdminProfile;
    activeSection: MissionControlSectionId;
    onSelectSection: (section: MissionControlSectionId) => void;
    onReverify: () => void;
    verifying: boolean;
    onLogout: () => void;
    children: ReactNode;
}

function SectionIcon({ id, className }: { id: MissionControlSectionId; className?: string }) {
    switch (id) {
        case 'overview':
            return (
                <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="9" rx="1.5" />
                    <rect x="14" y="3" width="7" height="5" rx="1.5" />
                    <rect x="14" y="12" width="7" height="9" rx="1.5" />
                    <rect x="3" y="16" width="7" height="5" rx="1.5" />
                </svg>
            );
        case 'controls':
            return (
                <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <line x1="4" y1="6" x2="20" y2="6" />
                    <circle cx="9" cy="6" r="2.5" fill="#0b1227" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <circle cx="15" cy="12" r="2.5" fill="#0b1227" />
                    <line x1="4" y1="18" x2="20" y2="18" />
                    <circle cx="11" cy="18" r="2.5" fill="#0b1227" />
                </svg>
            );
        case 'tracks':
            return (
                <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M4 20V10" />
                    <path d="M10 20V4" />
                    <path d="M16 20v-7" />
                    <path d="M22 20H2" />
                </svg>
            );
        case 'sheets':
            return (
                <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <rect x="4" y="3" width="16" height="18" rx="2" />
                    <line x1="4" y1="9" x2="20" y2="9" />
                    <line x1="4" y1="15" x2="20" y2="15" />
                    <line x1="10" y1="9" x2="10" y2="21" />
                </svg>
            );
        case 'activity':
            return (
                <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 8v4l3 2" />
                    <circle cx="12" cy="12" r="9" />
                </svg>
            );
    }
}

export default function AdminShell({
    admin,
    activeSection,
    onSelectSection,
    onReverify,
    verifying,
    onLogout,
    children,
}: AdminShellProps) {
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const menuToggleRef = useRef<HTMLButtonElement>(null);
    const mobileCloseRef = useRef<HTMLButtonElement>(null);
    const currentMeta =
        MISSION_CONTROL_SECTIONS.find((item) => item.id === activeSection) ||
        MISSION_CONTROL_SECTIONS[0];

    const closeMobileNav = () => {
        setMobileNavOpen(false);
        menuToggleRef.current?.focus();
    };

    useEffect(() => {
        if (!mobileNavOpen) return;
        mobileCloseRef.current?.focus();
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileNavOpen(false);
                menuToggleRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [mobileNavOpen]);

    const handleNavigate = (section: MissionControlSectionId) => {
        onSelectSection(section);
        setMobileNavOpen(false);
    };

    return (
        <main className={styles.mcRoot} data-native-cursor>
            <div className={styles.mcShell}>
                {mobileNavOpen && (
                    <button
                        type="button"
                        className={styles.backdrop}
                        aria-label="Close navigation menu"
                        onClick={closeMobileNav}
                    />
                )}

                <aside
                    id="mission-control-sidebar"
                    className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ''}`}
                    aria-label="Mission Control sidebar"
                >
                    <div>
                        <div className={styles.brandRow}>
                            <div className={styles.brandIdentity}>
                                <Image
                                    src="/Hackamined Logo White.svg"
                                    alt="HACKaMINeD Logo"
                                    width={36}
                                    height={36}
                                    className={styles.brandLogo}
                                />
                                <div className={styles.brandText}>
                                    <h1>MISSION CONTROL</h1>
                                    <p>HACKaMINeD 2.0 — 2027</p>
                                </div>
                            </div>

                            <button
                                ref={mobileCloseRef}
                                type="button"
                                className={styles.mobileCloseBtn}
                                aria-label="Close navigation menu"
                                onClick={closeMobileNav}
                            >
                                ✕
                            </button>
                        </div>

                        <nav aria-label="Mission Control sections" className={styles.navList}>
                            {MISSION_CONTROL_SECTIONS.map((item) => {
                                const isActive = item.id === activeSection;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => handleNavigate(item.id)}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={isActive ? styles.navButtonActive : styles.navButton}
                                    >
                                        <span className={styles.navLabelWrap}>
                                            <SectionIcon id={item.id} className={styles.navIcon} />
                                            <span>{item.label}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    <div className={styles.sidebarFooter}>
                        <div className={styles.adminBadgeCard}>
                            <p className={styles.adminName}>{admin.fullName}</p>
                            <p className={styles.adminEmail}>{admin.email}</p>
                            <span className={styles.rolePill}>{admin.role}</span>
                        </div>

                        <button
                            type="button"
                            className={styles.logoutButton}
                            onClick={onLogout}
                        >
                            Logout
                        </button>
                    </div>
                </aside>

                <div className={styles.workspace}>
                    <header className={styles.topBar}>
                        <div className={styles.topBarLeft}>
                            <button
                                ref={menuToggleRef}
                                type="button"
                                className={styles.menuToggle}
                                aria-label="Open navigation menu"
                                aria-expanded={mobileNavOpen}
                                aria-controls="mission-control-sidebar"
                                onClick={() => setMobileNavOpen((prev) => !prev)}
                            >
                                ☰
                            </button>

                            <div className={styles.topBarHeading}>
                                <h2>{currentMeta.label}</h2>
                                <p>{currentMeta.description}</p>
                            </div>
                        </div>

                        <div className={styles.topBarActions}>
                            <span className={styles.verifiedPill}>
                                <span className={styles.statusDot} aria-hidden="true" />
                                Backend Verified
                            </span>

                            <button
                                type="button"
                                className={styles.secondaryBtn}
                                onClick={onReverify}
                                disabled={verifying}
                            >
                                {verifying ? 'Verifying…' : 'Verify Session'}
                            </button>
                        </div>
                    </header>

                    <div className={styles.contentArea}>{children}</div>
                </div>
            </div>
        </main>
    );
}
