import type { Fail, Game } from './game.ts';
import { gift, news } from './journey.ts';

/** One thing from Pim Barrow's cart. `id` is the gift it becomes, `k` its price next to others, `from` the stage it belongs to. */
export interface Ware { id: string; name: string; text: string; k: number; from: number }
const W = (id: string, name: string, k: number, from: number, text: string): Ware => ({ id, name, text, k, from });
export const WARES: Ware[] = [
  W('hat:mushroom', 'A mushroom for an engine', 0.6, 1, 'Found it behind the signal box. It was there first, so be polite.'),
  W('deco:weathercock:1', 'A weathercock for Churnley', 1, 1, 'Points at the weather. What you do about it is your own business.'),
  W('paint:20', 'A tin of moss green paint', 0.8, 2, 'Mixed by my aunt, who has strong feelings about moss.'),
  W('hat:umbrella', 'An umbrella for an engine', 0.7, 2, 'Engines do not mind rain. This one is for people who mind it on their behalf.'),
  W('deco:rowboat:2', 'A rowing boat for Larkwater', 1.2, 2, 'It has never sunk. It has never been in the water either.'),
  W('hat:sunflower', 'A sunflower for an engine', 0.7, 2, 'Turns to face the sun. The engine has to turn with it. Good luck.'),
  W('paint:21', 'A tin of slate paint', 0.8, 2, 'The colour of a roof on a Tuesday.'),
  W('deco:swing:6', 'A swing for Hollow Oak', 1, 3, 'For children. And for anybody who waits until the children have gone home.'),
  W('hat:propeller', 'A propeller for an engine', 0.9, 3, 'It does nothing. It does it very fast.'),
  W('deco:beehives:10', 'Beehives for Damson End', 1.1, 3, 'The bees are included. I could not get them out.'),
  W('hat:boot', 'An old boot for an engine', 0.4, 3, 'Just the one. I am still wearing the other.'),
  W('paint:22', 'A tin of coral paint', 0.8, 3, 'From the seaside. I have not been. I have been near.'),
  W('deco:fountain:2', 'A fountain for Larkwater', 1.6, 3, 'Put a coin in and make a wish. I come by on Fridays for the coins.'),
  W('hat:pumpkin', 'A pumpkin for an engine', 0.7, 3, 'I carved the face myself. It is a self-portrait.'),
  W('paint:26', 'A tin of raspberry paint', 0.8, 3, 'It does not taste of raspberries. I am telling you so that you do not have to find out.'),
  W('hat:frog', 'A frog for an engine', 0.6, 4, 'He likes bridges. He likes them so much that you may have to go back for him.'),
  W('deco:atlas:3', 'A globe for Barley Stoop', 1.1, 4, 'The whole world, with the Vale on it. I drew that part in myself.'),
  W('paint:27', 'A tin of cornflower paint', 0.8, 4, 'Juniper picked the flower. I matched it. It took nine tries and one argument.'),
  W('deco:telescope:12', 'A telescope for Grindle', 1.3, 4, 'You can see three valleys and straight into the postmaster\'s kitchen.'),
  W('hat:cat', 'A cat for an engine', 1, 4, 'She is asleep. She was asleep when I got her. She may be the heaviest sleeper in the Vale.'),
  W('paint:23', 'A tin of mint paint', 0.8, 4, 'Please do not lick the engine. I have had letters.'),
  W('deco:bathtub:11', 'A bathtub for Cold Kettle', 1.2, 4, 'With feet. The miners asked for it. The feet were my idea.'),
  W('hat:cake', 'A birthday cake for an engine', 0.8, 4, 'Every day is some engine\'s birthday. Nobody checks.'),
  W('deco:carousel:5', 'A carousel for Crumpet Green', 1.8, 4, 'Four horses, and one goose who would not leave.'),
  W('hat:gramophone', 'A gramophone for an engine', 1, 4, 'It has one record. It is a recording of a train.'),
  W('deco:snowman:15', 'A snowman for Last Lamp', 1, 5, 'He has lasted eleven winters. Nils talks to him. So do I, now.'),
  W('paint:24', 'A tin of twilight paint', 0.9, 5, 'I only sell it after six.'),
  W('deco:chess:4', 'A chess set for Tumble Mill', 1.4, 5, 'You have to walk to your next move. It makes people think.'),
  W('hat:pineapple', 'A pineapple for an engine', 0.9, 5, 'A captain gave it to me. He said it was a melon that had been struck by lightning.'),
  W('paint:28', 'A tin of liquorice paint', 0.9, 5, 'The blackest black there is. I lost the lid in it.'),
  W('deco:piano:9', 'A piano for Bobbinworth', 1.5, 5, 'It lives outdoors now. It says the acoustics are better and the neighbors are sheep.'),
  W('hat:lighthouse', 'A lighthouse for an engine', 1.2, 5, 'No ship has hit an engine since I started selling these.'),
  W('paint:29', 'A tin of apricot paint', 0.9, 5, 'Like early evening, but in a tin.'),
  W('hat:horseshoe', 'A horseshoe for an engine', 0.8, 5, 'Lucky. The horse has the other three and has never been happier.'),
  W('paint:30', 'A tin of lagoon paint', 0.9, 5, 'The last tin. I say that about all of them, and it is always true.'),
  W('hat:snowglobe', 'A snow globe for an engine', 1.1, 5, 'There is a little valley inside. If you look closely there is a little train.'),
];
export const WARE: Record<string, Ware> = Object.fromEntries(WARES.map((w) => [w.id, w]));
const SCALE = [0, 90, 380, 1500, 6000, 16000, 22000];
/** How long it has to be quiet before he turns up, how long he stays away after a visit, and how long he stays. All in ticks. */
const QUIET = 2700, AWAY = 2400, STAYS = 3300;

/** Pim comes by when nothing new has happened for a while, each time with something nobody has seen before. */
export function runCart(g: Game): void {
  const s = g.s; if (s.cart) { if (s.tick >= s.cart.until) { s.cart = null; s.cartAt = s.tick; } return; }
  if (!g.has('jobs') || s.tick - s.cartAt < AWAY || s.tick - (s.news[s.news.length - 1]?.[0] ?? 0) < QUIET) return;
  const stage = Math.min(6, s.stage), fits = (w: Ware) => w.from <= stage && !s.gifts.includes(w.id) && (!w.id.startsWith('deco') || g.isOpen(+w.id.split(':')[2])), w = WARES.find((v) => fits(v) && !s.cartSeen.includes(v.id)) ?? WARES.find(fits); if (!w) return;
  // What nobody wanted the first time comes round again at a friendlier price.
  const again = s.cartSeen.includes(w.id); if (again) s.cartSeen = [...s.cartSeen.filter((v) => v !== w.id), w.id]; else { s.cartSeen.push(w.id); news(g, `cart:${w.id}`); }
  s.cart = { id: w.id, until: s.tick + STAYS, price: Math.round((SCALE[stage] * w.k * (again ? 0.6 : 1)) / 10) * 10 }; if (again) s.cartAt = s.tick; g.count('carts'); g.events.push({ t: 'cart', id: w.id });
}
export function buyWare(g: Game): Fail | null {
  const c = g.s.cart; if (!c) return 'cannot'; if (!g.spend(c.price)) return 'cash'; g.s.cart = null; g.s.cartAt = g.s.tick; g.count('bought'); gift(g, c.id); return null;
}
