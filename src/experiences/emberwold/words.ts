import type { Kind } from "./land";
import type { Found } from "./traces";
import { flames } from "./wire";

// Lines cut into the stone, read one at a time as each place wakes.
const story = [
  "We lit this so the dark would have a door.",
  "We kept the lamps. Nobody asked us to be kings.",
  "The sky turned too slowly for us, so we helped it along.",
  "One spring the river came up and asked for the lower rooms.",
  "We gave them to her. She has kept them very well.",
  "After that the deer came indoors, and nobody minded.",
  "Each wheel was made to remember one evening. This one was a Thursday.",
  "The forest was the last thing we built. It has done the best of all.",
  "Some of us went to see where the light goes.",
  "The rest of us went to call them back.",
  "Leave the door. Something small may want to come in.",
  "If the fire knows you, it is because we told it you would come.",
  "We did not finish. We hoped you would like that.",
  "Carry it a little further than we did.",
];
const later = [
  "Still warm.",
  "Here we stopped to look at the moon, and stayed eleven years.",
  "The echo in this room is older than the room.",
  "We planted an oak for every song. Count them.",
  "Rain is the only visitor who never knocks.",
  "Somebody has been here since. They left it kinder.",
  "The stairs are for going up. The view is for coming down slowly.",
  "We taught the bronze to float. The birds were not impressed.",
];
export const reading = (n: number) =>
  n < story.length ? story[n] : later[(n - story.length) % later.length];

export interface Lesson {
  title: string;
  mouse: string;
  touch: string;
}
// What the flame learns as more places wake.
export const lessons: Record<number, Lesson> = {
  1: {
    title: "The flame can carry you",
    mouse: "Send it out, then click again to go to it.",
    touch: "Send it out, then tap again to go to it.",
  },
  2: {
    title: "The flame can grow things",
    mouse: "Let it rest over water and roots will bridge the way. On land, flowers.",
    touch: "Let it rest over water and roots will bridge the way. On land, flowers.",
  },
  3: {
    title: "The flame can turn the sky",
    mouse: "Hold T and the hours hurry by.",
    touch: "Hold the sun button and the hours hurry by.",
  },
  4: {
    title: "The flame goes further now",
    mouse: "Each place you wake lets it fly a little further.",
    touch: "Each place you wake lets it fly a little further.",
  },
};
// The first time two travellers meet.
export const meeting: Lesson = {
  title: "Somebody else is walking here",
  mouse: "Press H and your flame calls to theirs. Side by side, flames fly further.",
  touch: "Tap the flame button to call to them. Side by side, flames fly further.",
};
// Doors that stand by themselves, the first time one is seen from close by.
export const doors: Record<"rift" | "portal", Lesson> = {
  rift: {
    title: "Something has forced this door",
    mouse:
      "When one crouches and glints, parry with R or step aside with C. Light and parries break its shadow: then cut it down with the sword, F, and your spells. Hold E to push the door shut.",
    touch:
      "When one crouches and glints, raise your guard to parry or step aside. Light and parries break its shadow: then cut it down. Rest your flame by the door to shut it.",
  },
  portal: {
    title: "A door with another sky behind it",
    mouse: "Walk through.",
    touch: "Walk through.",
  },
};
export const shutting = ["It is shut.", "Whatever leaned on it has gone back to sleep."] as const;
export const crossing = {
  out: ["Above the weather", "The door behind you goes home."],
  back: ["Back on the ground", ""],
} as const;
export const flameName = (flame: number) =>
  `${flames[flame] === "amber" ? "an" : "a"} ${flames[flame]} flame`;
const small = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
const count = (n: number) => small[n] ?? n.toLocaleString("en");
function ago(seconds: number) {
  const nights = Math.round(seconds / 86400);
  if (seconds < 3600) return "not an hour ago";
  if (nights < 1) return "earlier today";
  if (nights === 1) return "a night ago";
  return `${count(nights)} nights ago`;
}
// What the stones remember of whoever came before.
export function remembered(found: Found | undefined, mine: boolean) {
  if (!found) return "";
  const others = found.n - (mine ? 1 : 0),
    when = ago(Date.now() / 1000 - found.first);
  if (others < 1) return "";
  if (!mine) return `Woken first by ${flameName(found.flame)}, ${when}.`;
  return others === 1
    ? "One other traveller has woken it."
    : `${count(others)[0].toUpperCase()}${count(others).slice(1)} other travellers have woken it.`;
}
export const approach: Record<Kind, string> = {
  valley: "Something sleeps under the arches.",
  castle: "The hall is still waiting.",
  tower: "It used to watch the stars.",
  ring: "Bronze, half buried.",
  cave: "It goes a long way down.",
};
