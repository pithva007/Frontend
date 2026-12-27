import { gsap } from "gsap";

const deckAngles = [0, -5, 5, -8, 8];

// The desktop sequence pauses horizontal movement while the deck opens.
// On mobile, account for the pinned intro before measuring the section.
export function animateTimeline(section: HTMLElement, pinnedContainer: HTMLElement, sequence?: gsap.core.Timeline) {
  const list = section.querySelector("ol")!;
  const cards = Array.from(list.children) as HTMLElement[];
  const line = section.querySelector<HTMLElement>("[data-timeline-line]")!;
  const spark = section.querySelector<HTMLElement>("[data-timeline-spark]")!;
  const desktop = !!sequence;
  const duration = desktop ? window.innerHeight * 1.65 : 1;
  const timeline = sequence ?? gsap.timeline({
    scrollTrigger: {
      trigger: section,
      pinnedContainer,
      start: "top 38%",
      end: "top -18%",
      scrub: true,
      invalidateOnRefresh: true,
    },
  });

  const entrance = desktop ? window.innerHeight * 0.55 : 0;
  const start = timeline.duration() + entrance;
  const stagger = duration * 0.11;
  const flight = duration * 0.44;

  cards.forEach((card, index) => {
    const angle = deckAngles[index];
    const takeoff = start + index * stagger;
    const direction = index % 2 === 0 ? 1 : -1;
    const cover = card.querySelector<HTMLElement>("[data-timeline-cover]")!;
    const event = card.querySelector<HTMLElement>("[data-timeline-card]")!;

    // Move along the row while the card lifts and settles. On phones, the
    // queue runs vertically so the arc bends sideways instead.
    const x = () => desktop
      ? (list.clientWidth - card.offsetWidth) / 2 - card.offsetLeft + angle * 7
      : angle * 2;
    const y = () => (desktop ? 0 : -card.offsetTop) - index * 8;
    const arc = desktop ? Math.min(window.innerHeight * 0.075, 52) : 12;

    timeline.fromTo(card, {
      zIndex: cards.length - index,
      rotation: angle,
      x,
      y,
    }, {
      immediateRender: true,
      x: () => x() * 0.42 + (desktop ? 0 : direction * arc),
      y: () => y() * 0.42 + (desktop ? -arc : 0),
      rotation: direction * 9,
      duration: flight * 0.52,
      ease: "power1.out",
    }, takeoff);
    timeline.to(card, {
      x: 0,
      y: 0,
      rotation: 0,
      duration: flight * 0.48,
      ease: "power2.inOut",
    }, takeoff + flight * 0.52);

    // Switch faces at the edge of the turn to keep the text legible.
    timeline.fromTo(cover, { opacity: 1, rotationY: 0, scale: 1 }, {
      rotationY: direction * 90,
      scale: 0.8,
      opacity: 0,
      duration: flight * 0.4,
      ease: "power2.in",
    }, takeoff + flight * 0.1);
    timeline.fromTo(event, { opacity: 0, rotationY: -direction * 90 }, {
      rotationY: 0,
      opacity: 1,
      duration: flight * 0.4,
      ease: "power2.out",
    }, takeoff + flight * 0.5);
  });

  const axis = desktop ? "scaleX" : "scaleY";
  const travel = (cards.length - 1) * stagger;
  const firstLanding = start + flight;
  timeline.fromTo(line, { [axis]: 0 }, {
    [axis]: 1,
    duration: travel,
    ease: "none",
  }, firstLanding);
  timeline.fromTo(spark, { opacity: 0, x: 0, y: 0 }, {
    opacity: 1,
    duration: duration * 0.04,
  }, firstLanding - duration * 0.04);
  timeline.to(spark, {
    x: () => desktop ? line.offsetWidth : 0,
    y: () => desktop ? 0 : line.offsetHeight,
    duration: travel,
    ease: "none",
  }, firstLanding);
  timeline.to(spark, { opacity: 0, duration: duration * 0.12 }, firstLanding + travel);
  return entrance + duration;
}
