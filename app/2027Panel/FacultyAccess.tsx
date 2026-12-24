"use client";

import ActionConfirmation, { useActionConfirmation } from "@/components/ui/ActionConfirmation/ActionConfirmation";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Starfield from "@/components/ui/Starfield/Starfield";
import login from "../login/login.module.scss";
import type { FormEvent } from "react";
import { EVENT_STATUS_REFRESH_EVENT } from "@/lib/api/useEventStatus";
import Dashboard from "./Dashboard";
import s from "./admin.module.scss";

export type Team = {
  code: string;
  name: string;
  track: string | null;
  trackId: string | null;
  members: { name: string; email: string; leader: boolean }[];
  links: { label: string; url: string }[] | null;
};
export type Field = "trackSelection" | "finalSubmissions";
export type Overview = {
  faculty: string;
  teams: Team[];
  registrations: number;
  tracks: { id: string; name: string }[];
  controls: {
    registration: boolean;
    trackSelection: boolean;
    finalSubmissions: boolean;
    submissions: boolean;
    revision: number;
    submissionBlock: string | null;
    selectionBlock?: string | null;
    finalBlock?: string | null;
    preparedTracks?: number;
    configuredTracks?: number;
  };
};

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
const api = apiBase ? apiBase + "/admin" : "";

export default function FacultyAccess() {
  // Keep the faculty credential in memory, separate from the participant session.
  const credential = useRef("");
  const current = useRef<AbortController | null>(null);
  const { requestConfirmation, dismissConfirmation, confirmationProps } = useActionConfirmation(() => credential.current);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!api) {
      setError("NEXT_PUBLIC_API_BASE_URL is not configured.");
      return;
    }
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch(api + "/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(fields)),
      });
      if (!response.ok) throw response;
      credential.current = (await response.json()).token;
      await refresh();
    } catch (e) {
      const status = e instanceof Response ? e.status : 0;
      setError(status === 401 ? "Incorrect email or password." :
        status === 429 ? "Too many attempts. Try again in 15 minutes." :
        status === 404 ? "Faculty access is currently unavailable." :
        "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function logout() {
    dismissConfirmation();
    current.current?.abort();
    current.current = null;
    if (api) {
      void fetch(api + "/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + credential.current },
        keepalive: true,
      }).catch(() => setError("Signed out locally. Server session will expire within an hour."));
    }
    credential.current = "";
    setOverview(null);
    setBusy(false);
    setError("");
    setNotice("");
  }
  async function runPrepareTracks() {
    if (!api || !credential.current || current.current) return;
    const request = new AbortController();
    current.current = request;
    const options = {
      signal: request.signal,
      cache: "no-store" as const,
      headers: {
        Authorization: "Bearer " + credential.current,
        "Content-Type": "application/json",
      },
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const prep = await fetch(api + "/tracks/prepare", { ...options, method: "POST" });
      if (!prep.ok) {
        if (prep.status === 401 || prep.status === 403 || prep.status === 404) throw prep;
        const body = await prep.json().catch(() => null);
        setError(body?.message || "Unable to prepare tracks. Check sheet setup and try again.");
        return;
      }
      const prepared = await prep.json();
      const result = await fetch(api + "/dashboard", options);
      if (!result.ok) throw result;
      const data = await result.json();
      if (!request.signal.aborted) {
        setOverview(data);
        const count = Array.isArray(prepared?.tracks) ? prepared.tracks.length : data.controls.preparedTracks ?? 0;
        setNotice(`Prepared ${count} track${count === 1 ? "" : "s"}. You can now open Track selection or Final submissions.`);
        window.dispatchEvent(new Event(EVENT_STATUS_REFRESH_EVENT));
      }
    } catch (e) {
      if (request.signal.aborted) return;
      const status = e instanceof Response ? e.status : 0;
      if (status === 401 || status === 403 || status === 404) {
        dismissConfirmation();
        credential.current = "";
        setOverview(null);
      }
      setError(
        status === 403
          ? "This account does not have faculty access."
          : status === 401
            ? "Session expired. Please sign in again."
            : status === 404
              ? "Faculty access is currently unavailable."
              : "Unable to prepare tracks. Refresh and check your sheet configuration.",
      );
    } finally {
      if (current.current === request) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  async function refresh(change?: {
    field: Field;
    open: boolean;
    revision: number;
  }) {
    if (!api || !credential.current || current.current) return;
    const request = new AbortController();
    current.current = request;
    const options = {
      signal: request.signal,
      cache: "no-store" as const,
      headers: {
        Authorization: "Bearer " + credential.current,
        "Content-Type": "application/json",
      },
    };
    setBusy(true);
    setError("");
    if (change) setNotice("");
    try {
      let conflict = "";
      if (change) {
        const result = await fetch(api + "/controls", {
          ...options,
          method: "PATCH",
          body: JSON.stringify(change),
        });
        if (result.status === 409) conflict = (await result.json()).message;
        else if (!result.ok) throw result;
      }
      const result = await fetch(api + "/dashboard", options);
      if (!result.ok) throw result;
      const data = await result.json();
      if (!request.signal.aborted) {
        setOverview(data);
        setError(conflict);
        if (change && !conflict) {
          window.dispatchEvent(new Event(EVENT_STATUS_REFRESH_EVENT));
        }
      }
    } catch (e) {
      if (request.signal.aborted) return;
      const status = e instanceof Response ? e.status : 0;
      const accessUnavailable = status === 401 || status === 403 || status === 404;
      if (accessUnavailable || !overview) {
        dismissConfirmation();
        credential.current = "";
        setOverview(null);
      }
      setError(
        status === 403
          ? "This account does not have faculty access."
          : status === 401
            ? "Session expired. Please sign in again."
            : status === 404
              ? "Faculty access is currently unavailable."
              : status === 503
                ? "Faculty access or the event database is unavailable."
                : "Unable to verify the latest event state. Refresh before making changes.",
      );
    } finally {
      if (current.current === request) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshRef.current();
    }, 60000);
    const focus = () => void refreshRef.current();
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, []);
  useEffect(() => () => current.current?.abort(), []);
  if (!overview)
    return (
      <main
        className={`${login.pageContainer} ${login.centerContent} ${s.login}`}
        data-native-cursor
      >
        <Starfield />
        <div className={login.tempSignInCard}>
          <div className={login.panelContent}>
            <p className={login.year}>HACKaMINeD 2.0 — 2027</p>
            <p className={login.tagline}>CODE • COMPETE • CONQUER</p>
            <div className={login.formRegion}>
              <h2>Faculty dashboard</h2>
              <form className={s.signIn} onSubmit={signIn} method="post">
                <label>Email address
                  <input name="email" type="email" autoComplete="username" required />
                </label>
                <label>Password
                  <input name="password" type="password" autoComplete="current-password" maxLength={256} required />
                </label>
                <button disabled={busy} type="submit">{busy ? "Signing in…" : "Sign in"}</button>
              </form>
              {error && <p role="alert">{error}</p>}
              <Link className={login.disclaimer} href="/">
                ← Back to Home
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  return (
    <>
      <Dashboard
        overview={overview}
        logout={logout}
        busy={busy}
        error={error}
        notice={notice}
        refresh={() => refresh()}
        prepareTracks={(trigger) => {
          requestConfirmation(trigger, {
            title: "Prepare submission tracks?",
            description: "Validates every configured Google Sheet header, tab, and pin, then registers unprepared tracks in MongoDB without writing to any sheet or resetting existing row counters.",
            confirmLabel: "Prepare tracks",
            onConfirm: () => { void runPrepareTracks(); },
          });
        }}
        toggle={(field, open, trigger) => {
          const subject = field === "trackSelection" ? "track selection" : "final submissions";
          const action = open ? "Open" : "Close";
          const description = field === "trackSelection"
            ? (open
              ? "Eligible team leaders can select a track and the Submissions link will appear in the navbar."
              : "Team leaders will be unable to select a new track.")
            : (open
              ? "Teams that selected a track can submit their project links and the Submissions link will appear in the navbar."
              : "Team leaders will be unable to submit new project links. Existing receipts remain available.");
          requestConfirmation(trigger, {
            title: `${action} ${subject}?`,
            description,
            confirmLabel: `${action} ${subject}`,
            destructive: !open,
            onConfirm: () => { void refresh({ field, open, revision: overview.controls.revision }); },
          });
        }}
      />
      <ActionConfirmation {...confirmationProps} confirmDisabled={busy || !!error} />
    </>
  );
}
