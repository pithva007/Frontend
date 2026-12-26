"use client";

import ActionConfirmation, { useActionConfirmation } from "@/components/ui/ActionConfirmation/ActionConfirmation";

import { MAX_TEAM_SIZE, teamCapacity } from '@/lib/config/team';
import { useEventStatus } from '@/lib/api/useEventStatus';
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/stores/authStore";
import { getUserProfile } from "@/lib/api/user";
import { getTeam, deleteTeam } from "@/lib/api/team";
import { User, Team, Invitation } from "@/types";
import { getErrorMessage } from "@/lib/utils/errors";
import { getSubmissionView } from "@/lib/api/submissions";
import { linkFields, validateLink } from "@/lib/submissions/validation";
import type { ProjectLinks } from "@/types/submission";
import { ensureCurrentSession, getToken } from "@/lib/auth/token";

import TeamStatus from "@/components/dashboard/TeamStatus";
import TeamCreationModal from "@/components/team/TeamCreationModal";
import TeamCreationForm from "@/components/team/TeamCreationForm";
import InviteForm from "@/components/team/InviteForm";
import InvitationsList from "@/components/team/InvitationsList";
import Starfield from "@/components/ui/Starfield/Starfield";
import RulebookModal from "@/components/dashboard/RulebookModal";
import TeamFlowGuide from "@/components/dashboard/TeamFlowGuide";

import styles from "./dashboard.module.scss";

type DashboardView = "individual" | "team";


export default function DashboardPage() {
    const router = useRouter();
    const { status, failed } = useEventStatus();
    const { isAuthenticated, isLoading, checkAuth, setUser: setAuthUser } = useAuthStore();

    const [user, setUser] = useState<User | null>(null);
    const [profileError, setProfileError] = useState<string | null>(null);
    const [team, setTeam] = useState<Team | null>(null);
    const [teamInvitations, setTeamInvitations] = useState<Invitation[]>([]);
    const [currentView, setCurrentView] = useState<DashboardView>("individual");
    const [teamSubmission, setTeamSubmission] = useState<{
        trackName: string;
        status: "TRACK_SELECTED" | "SUBMITTED";
        links: ProjectLinks | null;
    } | null>(null);
    const [teamAction, setTeamAction] = useState<'create' | 'join'>('create');
    const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
    const [isInviting, setIsInviting] = useState(false);
    const [showRulebook, setShowRulebook] = useState(false);
    const [showTeamGuide, setShowTeamGuide] = useState(false);
    const { requestConfirmation, confirmationProps } = useActionConfirmation(getToken);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [isDeletingTeam, setIsDeletingTeam] = useState(false);

    useLayoutEffect(() => {
        window.scrollTo({ top: 0, behavior: "instant" });
    }, [currentView]);

    useEffect(() => {
        checkAuth();
    }, [checkAuth]);

    const loadData = useCallback(async () => {
        const sessionToken = getToken();
        if (!sessionToken) {
            router.replace("/login");
            return;
        }
        setProfileError(null);
        try {
            const profile = await getUserProfile();
            if (!ensureCurrentSession(sessionToken)) return;
            setUser(profile);
            setAuthUser(profile);

            // Redirect to registration if user hasn't completed registration
            if (profile.registrationStatus === 'PENDING') {
                router.push('/register');
                return;
            }

            if (profile.teamId) {
                try {
                    const teamId = typeof profile.teamId === 'string'
                        ? profile.teamId
                        : profile.teamId.id;
                    const { team: teamData, invitations } = await getTeam(teamId);
                    if (!ensureCurrentSession(sessionToken)) return;
                    setTeam(teamData);
                    setTeamInvitations(invitations || []);
                } catch (teamError) {
                    if (!ensureCurrentSession(sessionToken)) return;
                    console.error('Failed to load team data:', teamError);
                    // User can still see their profile even if team fails to load
                }
            }
        } catch (error) {
            if (!ensureCurrentSession(sessionToken)) return;
            console.error('Failed to load user data:', error);
            setProfileError(getErrorMessage(error));
        }
    }, [router, setAuthUser]);

    useEffect(() => {
        if (isLoading) return;
        if (!isAuthenticated) {
            router.replace("/login");
            return;
        }
        loadData();
    }, [isAuthenticated, isLoading, router, loadData]);

    const currentTeamId = team?.id || team?._id || "";
    const currentTeamCode = team?.teamCode || "";
    const submissionsOpenFlag = status?.submissionsOpen;
    useEffect(() => {
        if (currentView !== "team" || !isAuthenticated || !currentTeamId) {
            setTeamSubmission(null);
            return;
        }
        const sessionToken = getToken();
        if (!sessionToken) return;
        let active = true;
        const controller = new AbortController();

        const loadSubmissionSummary = async () => {
            try {
                const view = await getSubmissionView(sessionToken, controller.signal);
                if (!active || !ensureCurrentSession(sessionToken)) return;
                if (!view.submission || (currentTeamCode && view.team?.teamCode !== currentTeamCode)) {
                    setTeamSubmission(null);
                    return;
                }
                const trackName = view.submission.trackName
                    || view.tracks.find(track => track.id === view.submission?.receipt.trackId)?.name
                    || view.submission.receipt.trackId;
                setTeamSubmission({
                    trackName,
                    status: view.submission.receipt.status,
                    links: view.submission.links,
                });
            } catch {
                if (active && !controller.signal.aborted && ensureCurrentSession(sessionToken)) {
                    setTeamSubmission(null);
                }
            }
        };

        void loadSubmissionSummary();
        window.addEventListener("focus", loadSubmissionSummary);
        return () => {
            active = false;
            controller.abort();
            window.removeEventListener("focus", loadSubmissionSummary);
        };
    }, [currentView, isAuthenticated, currentTeamId, currentTeamCode, submissionsOpenFlag]);

    const handleTeamCreated = (newTeam: Team) => {
        setTeam(newTeam);
        loadData(); // Refresh user data to update teamId
    };

    const handleInviteSuccess = () => {
        // Just refresh data to show new member if they were added instantly
        // or to ensure consistency
        if (team) {
            const teamId = typeof team.id === 'string' ? team.id : team._id;
            if (teamId) {
                getTeam(teamId).then(({ team: updatedTeam, invitations }) => {
                    setTeam(updatedTeam);
                    setTeamInvitations(invitations || []);
                });
            }
        }
    };

    const handleInvitationAccepted = (joinedTeam: Team) => {
        setTeam(joinedTeam);
        loadData(); // Refresh user data
    };

    const handleMemberRemoved = () => {
        if (team) {
            // Refresh team data
            const teamId = team.id || team._id || '';
            if (teamId) {
                getTeam(teamId).then(({ team: updatedTeam, invitations }) => {
                    setTeam(updatedTeam);
                    setTeamInvitations(invitations || []);
                });
            }
        }
    };

    const handleDeleteTeam = async () => {
        setDeleteError(null);
        setIsDeletingTeam(true);
        try {
            await deleteTeam();
            setTeam(null);
            setTeamInvitations([]);
            setTeamAction('create');
            await loadData(); // refresh user state (clears teamId & isTeamLeader)
        } catch (error) {
            console.error('Failed to delete team:', error);
            setDeleteError('Failed to delete the team. ' + getErrorMessage(error));
        } finally {
            setIsDeletingTeam(false);
        }
    };

    if (isLoading || !isAuthenticated || !user || user.registrationStatus === 'PENDING') {
        return (
            <main className={styles.pageContainer}>
                <Starfield />
                <div className={styles.loginWrapper}>
                    <div className={styles.tempMainPanel}>
                        <div className={styles.profileFeedback}>
                            {profileError ? (
                                <>
                                    <p role="alert">{profileError}</p>
                                    <button className={styles.navButton} onClick={loadData}>Try again</button>
                                </>
                            ) : (
                                <p role="status">Loading your dashboard…</p>
                            )}
                        </div>
                    </div>
                </div>
            </main>
        );
    }
    const teamsOpen = status?.teamsOpen === true;
    const capacity = team && teamCapacity(team, teamInvitations);
    const canInvite = user.isTeamLeader && teamsOpen && team?.status === 'OPEN' && !!capacity?.available;

    return (
        <main className={styles.pageContainer}>
            <Starfield />

            <div className={styles.loginWrapper}>
                <div className={styles.tempMainPanel}>
                    <div className={styles.panelContent}>

                        {/* ================= PROFILE VIEW ================= */}
                        {currentView === "individual" && (
                            <div className={styles.profileLayout}>
                                <div className={styles.headerZone}>
                                    <h1 className={styles.title}>
                                        Your Profile
                                    </h1>
                                    <p className={styles.subtitle}>
                                        Welcome back, {user.fullName}!
                                    </p>
                                </div>

                                <div className={styles.bodyZone}>
                                    <div className={styles.avatarZone}>
                                        <div className={styles.avatar}>
                                            {user.profilePicture ? (
                                                <img
                                                    src={user.profilePicture}
                                                    alt={`Profile picture of ${user.fullName}`}
                                                    style={{
                                                        width: '100%',
                                                        height: '100%',
                                                        objectFit: 'cover',
                                                        borderRadius: '14px'
                                                    }}
                                                />
                                            ) : (
                                                user.fullName.charAt(0)
                                            )}
                                        </div>
                                    </div>

                                    <div className={styles.infoZone}>
                                        <div className={styles.infoItem}>
                                            <span className={styles.label}>
                                                Name : <span className={styles.value}>{user.fullName} </span>
                                            </span>
                                        </div>

                                        <div className={styles.infoItem}>
                                            <span className={styles.label}>
                                                Email : <span className={styles.value}>
                                                    {user.email}
                                                </span>
                                            </span>
                                        </div>

                                        <div className={styles.infoItem}>
                                            <span className={styles.label}>
                                                College : <span className={styles.value}>
                                                    {user.college}
                                                </span>
                                            </span>
                                        </div>

                                        {user.branch && (
                                            <div className={styles.infoItem}>
                                                <span className={styles.label}>
                                                    Branch : <span className={styles.value}>
                                                        {user.branch}
                                                    </span>
                                                </span>
                                            </div>
                                        )}

                                        <div className={styles.infoItem}>
                                            <span className={styles.label}>
                                                Graduation : <span className={styles.value}>
                                                    {user.graduationYear}
                                                </span>
                                            </span>
                                        </div>

                                        {user.whatsappNumber && (
                                            <div className={styles.infoItem}>
                                                <span className={styles.label}>
                                                    Phone No : <span className={styles.value}>
                                                        {user.whatsappNumber}
                                                    </span>
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className={styles.footerZone}>
                                    <button
                                        className={styles.navButton}
                                        onClick={() => {
                                            setCurrentView("team");
                                        }}
                                    >
                                        Team Dashboard →
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* ================= TEAM VIEW ================= */}
                        {currentView === "team" && (
                            <div className={styles.teamLayout}>
                                {/* Top Action Buttons */}
                                <div className={styles.topActions}>
                                    <button
                                        className={styles.rulebookButton}
                                        onClick={() => setShowRulebook(true)}
                                    >
                                        Rulebook 📖
                                    </button>
                                    <button
                                        className={styles.guideButton}
                                        onClick={() => setShowTeamGuide(true)}
                                    >
                                        How Teams Work 🔧
                                    </button>
                                </div>

                                <div className={styles.headerZone}>
                                    <h1 className={styles.title}>
                                        Team Dashboard
                                    </h1>
                                    {!team && (
                                        <p className={styles.subtitle}>
                                            You’re not in a team yet
                                        </p>
                                    )}
                                </div>

                                {team ? (
                                    <div className={styles.teamBody}>
                                        <div className={styles.teamMeta}>
                                            <div className={`${styles.teamMetaItem} ${styles.teamMetaNameItem}`}>
                                                <span className={styles.label}>
                                                    Team Name
                                                </span>
                                                <span className={styles.value}>
                                                    {team.name}
                                                </span>
                                            </div>

                                            <div className={styles.teamMetaItem}>
                                                <span className={styles.label}>
                                                    Team Code
                                                </span>
                                                <span className={styles.value}>
                                                    {team.teamCode || 'N/A'}
                                                </span>
                                            </div>

                                            <div className={styles.teamMetaItem}>
                                                <span className={styles.label}>
                                                    Members
                                                </span>
                                                <span className={styles.value}>
                                                    {team.members.length} / {MAX_TEAM_SIZE}{!!capacity?.pending && ` · ${capacity.pending} pending`}
                                                </span>
                                            </div>
                                        </div>

                                        {((canInvite && !isInviting) || (user.isTeamLeader && teamsOpen)) && (
                                            <div className={styles.teamActionButtons}>
                                                {canInvite && !isInviting && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsInviting(true)}
                                                        className={styles.inviteButton}
                                                    >
                                                        Invite Member
                                                    </button>
                                                )}

                                                {user.isTeamLeader && teamsOpen && (
                                                    <button
                                                        type="button"
                                                        onClick={event => requestConfirmation(event.currentTarget, {
                                                            title: 'Delete team?',
                                                            description: `Deleting ${team.name} permanently disbands the team and removes all members.`,
                                                            confirmLabel: 'Delete team',
                                                            destructive: true,
                                                            onConfirm: handleDeleteTeam,
                                                        })}
                                                        className={styles.deleteTeamButton}
                                                        disabled={isDeletingTeam}
                                                    >
                                                        <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <polyline points="3 6 5 6 21 6" />
                                                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                            <path d="M10 11v6M14 11v6" />
                                                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                                        </svg>
                                                        {isDeletingTeam ? 'Deleting...' : 'Delete Team'}
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {teamSubmission && (
                                            <section className={styles.submissionSummaryCard} aria-label="Team submission status">
                                                <div className={styles.submissionSummaryHeader}>
                                                    <h2 className={styles.sectionHeading}>
                                                        {teamSubmission.status === "SUBMITTED" ? "Project Submission" : "Confirmed Track"}
                                                    </h2>
                                                    <span
                                                        className={
                                                            teamSubmission.status === "SUBMITTED"
                                                                ? styles.submissionBadgeSubmitted
                                                                : styles.submissionBadgeSelected
                                                        }
                                                    >
                                                        {teamSubmission.status === "SUBMITTED" ? "Submitted · Locked" : "Track Confirmed"}
                                                    </span>
                                                </div>
                                                <div className={styles.submissionTrackRow}>
                                                    <span className={styles.label}>Selected Track</span>
                                                    <span className={styles.value}>{teamSubmission.trackName}</span>
                                                </div>
                                                {teamSubmission.status === "SUBMITTED" && teamSubmission.links ? (
                                                    <div className={styles.submissionLinksList}>
                                                        {linkFields.map(field => {
                                                            const url = teamSubmission.links?.[field.key] || "";
                                                            const valid = Boolean(url && !validateLink(field.key, url));
                                                            return (
                                                                <div key={field.key} className={styles.submissionLinkRow}>
                                                                    <span className={styles.label}>{field.label}</span>
                                                                    {valid ? (
                                                                        <a
                                                                            href={url}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className={styles.submissionLinkValue}
                                                                            title={url}
                                                                        >
                                                                            {url} ↗
                                                                        </a>
                                                                    ) : (
                                                                        <span className={styles.submissionLinkEmpty}>{url || "—"}</span>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className={styles.submissionSummaryNote}>
                                                        {status?.finalSubmissionsOpen
                                                            ? "Final project submissions are open via the Submissions link in the navbar."
                                                            : "Final project links haven’t been submitted yet. Submissions will open in the navbar when announced."}
                                                    </p>
                                                )}
                                            </section>
                                        )}

                                        {deleteError && <p role="alert" className={styles.actionError}>{deleteError}</p>}

                                        <div className={styles.teamStatusBox}>
                                            {isInviting && canInvite ? (
                                                <InviteForm
                                                    onInviteSuccess={() => {
                                                        setIsInviting(false);
                                                        handleInviteSuccess();
                                                    }}
                                                    onCancel={() => setIsInviting(false)}
                                                />
                                            ) : (
                                                <>
                                                    <div className={styles.rosterHeader}>
                                                        <h2 className={styles.sectionHeading}>Team Roster</h2>
                                                    </div>
                                                    <TeamStatus
                                                        team={team}
                                                        invitations={teamInvitations}
                                                        isLeader={user.isTeamLeader && teamsOpen}
                                                        onMemberRemoved={handleMemberRemoved}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className={styles.emptyTeamBody}>
                                        {!status ? (
                                            <p role="status" className={styles.emptyStateMessage}>
                                                {failed ? "Team status unavailable. Please refresh." : "Checking team status…"}
                                            </p>
                                        ) : !teamsOpen ? (
                                            <div className={styles.lockedBanner}>
                                                Team management is currently locked. No new teams can be created or joined at this time.
                                            </div>
                                        ) : (
                                            <>
                                                <div className={styles.teamModeTabs}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setTeamAction('create')}
                                                        className={teamAction === 'create' ? styles.teamModeTabActive : styles.teamModeTab}
                                                    >
                                                        Create Team
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => setTeamAction('join')}
                                                        className={teamAction === 'join' ? styles.teamModeTabActive : styles.teamModeTab}
                                                    >
                                                        Join Team
                                                    </button>
                                                </div>

                                                <div className={styles.emptyFormWrap}>
                                                    {teamAction === 'create' && (
                                                        <>
                                                            <h2 className={styles.sectionHeading}>Create Team</h2>
                                                            <TeamCreationForm
                                                                onSuccess={handleTeamCreated}
                                                            />
                                                        </>
                                                    )}

                                                    {teamAction === 'join' && (
                                                        <>
                                                            <h2 className={styles.sectionHeading}>Join Team</h2>
                                                            <InvitationsList onInvitationAccepted={handleInvitationAccepted} />
                                                        </>
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}

                                <div className={styles.footerZone}>
                                    <button
                                        className={styles.navButton}
                                        onClick={() => {
                                            setCurrentView("individual");
                                        }}
                                    >
                                        ← My Profile
                                    </button>
                                </div>
                            </div>
                        )}

                    </div>
                </div>
            </div>

            <ActionConfirmation {...confirmationProps} confirmDisabled={!team || !user.isTeamLeader || !teamsOpen || isDeletingTeam} />

            <TeamCreationModal
                isOpen={showCreateTeamModal}
                onClose={() => setShowCreateTeamModal(false)}
                onSuccess={handleTeamCreated}
            />

            {/* Rulebook Modal */}
            <RulebookModal
                isOpen={showRulebook}
                onClose={() => setShowRulebook(false)}
            />

            {/* Team Flow Guide Modal */}
            <TeamFlowGuide
                isOpen={showTeamGuide}
                onClose={() => setShowTeamGuide(false)}
            />
        </main>
    );
}
