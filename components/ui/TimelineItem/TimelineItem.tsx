import type { TimelineEvent } from "@/types";
import styles from "./TimelineItem.module.scss";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export default function TimelineItem({ title, date, description, first }: TimelineEvent & { first: boolean }) {
  const content = (
    <>
      <time className={styles.date} dateTime={date}>{dateFormat.format(new Date(date))}</time>
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.description}>{description}</p>
    </>
  );

  return (
    <li className={styles.timelineItem}>
      <div className={styles.card} data-timeline-card>{content}</div>
      <div className={styles.cover} data-timeline-cover aria-hidden="true">
        {first && content}
      </div>
    </li>
  );
}
