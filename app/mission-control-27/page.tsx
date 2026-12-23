import { Suspense } from 'react';
import AdminDashboardGate from '@/components/mission-control/AdminDashboardGate';
import styles from './mission-control.module.scss';

function DashboardSkeleton() {
    return (
        <main className={styles.mcRoot} data-native-cursor>
            <div className={styles.contentArea} style={{ paddingTop: '2.5rem' }}>
                <div className={styles.skeletonCard} role="status" aria-busy="true" aria-label="Loading Mission Control">
                    <div className={styles.skeletonBar} style={{ width: '40%', height: '24px' }} />
                    <div className={styles.skeletonBar} style={{ width: '70%' }} />
                    <div className={styles.skeletonBar} style={{ width: '55%' }} />
                </div>
            </div>
        </main>
    );
}

export default function MissionControlPage() {
    return (
        <Suspense fallback={<DashboardSkeleton />}>
            <AdminDashboardGate />
        </Suspense>
    );
}
