'use client';

import { ADMIN_API_ENDPOINTS, MISSION_CONTROL_SECTIONS } from '@/lib/config/adminApi';
import type { AdminProfile, MissionControlSectionId } from '@/types/admin';
import styles from '@/app/mission-control-27/mission-control.module.scss';

interface SectionPlaceholderProps {
    section: MissionControlSectionId;
    admin: AdminProfile;
}

const SECTION_ENDPOINTS: Record<MissionControlSectionId, string[]> = {
    overview: [ADMIN_API_ENDPOINTS.overview],
    controls: [ADMIN_API_ENDPOINTS.controls, 'PATCH /admin/controls/:controlKey'],
    tracks: [ADMIN_API_ENDPOINTS.trackAnalytics],
    sheets: [
        ADMIN_API_ENDPOINTS.sheetsSync,
        ADMIN_API_ENDPOINTS.sheetsRetry,
        ADMIN_API_ENDPOINTS.sheetsRetryBulk,
    ],
    activity: [ADMIN_API_ENDPOINTS.activityLogs],
};

export default function SectionPlaceholder({ section, admin }: SectionPlaceholderProps) {
    const meta =
        MISSION_CONTROL_SECTIONS.find((item) => item.id === section) ||
        MISSION_CONTROL_SECTIONS[0];

    return (
        <section className={styles.noticeCard} aria-labelledby="section-scaffold-title">
            <div className={styles.placeholderHeader}>
                <h3 id="section-scaffold-title">{meta.label}</h3>
                <span className={styles.checkpointBadge}>{meta.checkpointLabel}</span>
            </div>

            <p className={styles.placeholderCopy}>
                Administrator session verified via backend allowlist. Interactive{' '}
                <strong>{meta.label}</strong> widgets and live data queries are intentionally
                deferred to <strong>{meta.checkpointLabel}</strong> so no fabricated metrics or
                unbacked controls are displayed.
            </p>

            <div className={styles.metaGrid}>
                <div className={styles.metaTile}>
                    <span>Authorized Administrator</span>
                    <strong>{admin.fullName}</strong>
                    <small>{admin.email}</small>
                </div>

                <div className={styles.metaTile}>
                    <span>Server Role</span>
                    <strong>{admin.role}</strong>
                    <small>Verified on GET {ADMIN_API_ENDPOINTS.me}</small>
                </div>

                <div className={styles.metaTile}>
                    <span>Scheduled API Contract</span>
                    <strong>{SECTION_ENDPOINTS[section].join(' · ')}</strong>
                    <small>Pending backend deployment &amp; {meta.checkpointLabel} UI</small>
                </div>
            </div>
        </section>
    );
}
