import { gsap } from "gsap";

// The desktop sequence pauses horizontal movement while the deck opens.
// On mobile, account for the pinned intro before measuring the section.
export function animateTimeline(section: HTMLElement, pinnedContainer: HTMLElement, sequence?: gsap.core.Timeline) {
  const list = section.querySelector("ol")!;
  const cards = Array.from(list.children) as HTMLElement[];
  const angles = [0, -5, 5, -8, 8];
  const duration = sequence ? window.innerHeight * 1.4 : 1;
  const timeline = sequence ?? gsap.timeline({
    scrollTrigger: {
      trigger: section,
      pinnedContainer,
      start: "top 38%",
      end: "top 10%",
      scrub: true,
      invalidateOnRefresh: true,
    },
  });
  const start = timeline.duration();

  cards.forEach((card, index) => {
    const angle = angles[index];
    timeline.fromTo(card, {
      "--fold": 1,
      zIndex: cards.length - index,
      rotation: angle,
      x: () => sequence
        ? (list.clientWidth - card.offsetWidth) / 2 - card.offsetLeft + angle * 7
        : angle * 2,
      y: () => (sequence ? 0 : -card.offsetTop) - index * 8,
    }, {
      immediateRender: true,
      "--fold": 0,
      rotation: 0,
      x: 0,
      y: 0,
      duration: duration * 0.56,
      ease: "power2.inOut",
    }, start + index * duration * 0.08);
  });

  timeline.fromTo(list, { "--line": 0 }, {
    "--line": 1,
    duration: duration * 0.55,
    ease: "none",
  }, start + duration * 0.33);
  // Keep the complete row visible for a beat before moving to Sponsors.
  if (sequence) timeline.to(list, { "--line": 1, duration: duration * 0.12 });
  return duration;
}
