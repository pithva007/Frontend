import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'MISSION CONTROL | HACKaMINeD 2.0 — 2027',
    description: 'Restricted organizer administration console for HACKaMINeD 2.0 — 2027.',
    robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: {
            index: false,
            follow: false,
            noimageindex: true,
        },
    },
};

export default function MissionControlLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return <>{children}</>;
}
