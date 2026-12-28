import TimelineItem from "@/components/ui/TimelineItem/TimelineItem";
import type { TimelineEvent } from "@/types";
import styles from "./TimelineSection.module.scss";

const timelineEvents: TimelineEvent[] = [
  {
    date: "2026-12-28",
    title: "Registration Opens",
    description: "Sign up, form your team, and gear up for the hackathon.",
  },
  {
    date: "2027-01-27",
    title: "Kickoff and Hacking Begins",
    description: "Inauguration, problem statement and track briefing, then coding begins.",
  },
  {
    date: "2027-01-28",
    title: "Build & Mentor Day",
    description: "Code all day, work with mentors, and meet the judges.",
  },
  {
    date: "2027-01-29",
    title: "Submissions & Round 1",
    description: "Submit your final code. Judges evaluate projects by track in Round 1.",
  },
  {
    date: "2027-01-30",
    title: "Grand Finale & Results",
    description: "Track winners are announced. The top 10 teams compete for the Grand Prize.",
  },
];

export default function TimelineSection() {
  return (
    <section className={styles.timelineSection} aria-labelledby="event-timeline" data-scroll-section="timeline">
      <div className={styles.sectionContent}>
        <h2 id="event-timeline" className={styles.sectionTitle}>Event Timeline</h2>
        <div className={styles.track}>
          <div className={styles.route} aria-hidden="true">
            <div className={styles.line} data-timeline-line />
            <div className={styles.spark} data-timeline-spark />
          </div>
          <ol className={styles.timelineGrid}>
            {timelineEvents.map((event, index) => (
              <TimelineItem key={event.date} {...event} first={index === 0} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
