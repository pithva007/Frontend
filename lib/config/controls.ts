import type { ControlKey, ControlMode } from '@/types/admin';

export interface ControlDescriptor {
    key: ControlKey;
    title: string;
    subtitle: string;
    impactByMode: Record<ControlMode, string>;
}

export const CONTROL_ORDER: readonly ControlKey[] = [
    'registration',
    'teamFormation',
    'trackSelection',
    'finalSubmission',
] as const;

export const CONTROL_MODE_LABELS: Record<ControlMode, string> = {
    MANUAL_OPEN: 'Manual Open',
    MANUAL_CLOSED: 'Manual Closed',
    SCHEDULED: 'Scheduled',
};

export const CONTROL_DESCRIPTORS: Record<ControlKey, ControlDescriptor> = {
    registration: {
        key: 'registration',
        title: 'Participant Registration',
        subtitle: 'Controls new individual hackathon registrations on /register and POST /api/register/individual.',
        impactByMode: {
            MANUAL_OPEN:
                'Registrations open immediately (overriding any schedule). Eligible signed-in participants can submit registrations.',
            MANUAL_CLOSED:
                'Registrations close immediately (overriding any schedule). New registration submissions are blocked by the backend while existing registered participants retain access.',
            SCHEDULED:
                'Backend server time automatically opens and closes registrations at the configured UTC timestamps.',
        },
    },
    teamFormation: {
        key: 'teamFormation',
        title: 'Team Formation',
        subtitle: 'Controls creating teams, accepting invitations, and modifying team rosters.',
        impactByMode: {
            MANUAL_OPEN:
                'Team formation opens immediately (overriding any schedule). Registered participants can create, join, and update teams.',
            MANUAL_CLOSED:
                'Team formation locks immediately (overriding any schedule). Creating, joining, or editing teams is blocked by the backend.',
            SCHEDULED:
                'Backend server time automatically opens and locks team formation at the configured UTC timestamps.',
        },
    },
    trackSelection: {
        key: 'trackSelection',
        title: 'Track Selection',
        subtitle: 'Controls team leaders confirming their competition track before project submission.',
        impactByMode: {
            MANUAL_OPEN:
                'Track selection opens immediately (overriding any schedule). Eligible team leaders can confirm their team track.',
            MANUAL_CLOSED:
                'Track selection closes immediately (overriding any schedule). Teams cannot submit new track confirmations; previously confirmed tracks remain intact.',
            SCHEDULED:
                'Backend server time automatically opens and closes track selection at the configured UTC timestamps.',
        },
    },
    finalSubmission: {
        key: 'finalSubmission',
        title: 'Final Project Submission',
        subtitle: 'Controls submitting and editing final project links for teams with a confirmed track.',
        impactByMode: {
            MANUAL_OPEN:
                'Final project submissions open immediately (overriding any schedule). Eligible team leaders can submit and update project links.',
            MANUAL_CLOSED:
                'Final project submissions close immediately (overriding any schedule). New submissions and edits are blocked while previously accepted receipts remain visible.',
            SCHEDULED:
                'Backend server time automatically opens and closes final project submissions at the configured UTC timestamps.',
        },
    },
};
