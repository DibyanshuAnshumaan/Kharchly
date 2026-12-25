/**
 * Whether a movement stuttered: more than two in five of its frames came late. `calm` is the time between frames
 * while nothing moves, so a screen that is always slower, such as an iPhone saving its battery, isn't blamed.
 * The first frames don't count: the phone is then still putting the new screen together.
 */
export function stuttered(frames: number[], calm: number): boolean {
  const moving = frames.slice(2);
  if (moving.length < 3 || moving.some((f) => f > 400)) return false; // too little to judge, or the phone was away
  const late = Math.max(calm * 1.7, calm + 9);
  return moving.filter((f) => f > late).length > moving.length * 0.4;
}
