import type { Kind } from "./land";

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
export const approach: Record<Kind, string> = {
  valley: "Something sleeps under the arches.",
  castle: "The hall is still waiting.",
  tower: "It used to watch the stars.",
  ring: "Bronze, half buried.",
  cave: "It goes a long way down.",
};
