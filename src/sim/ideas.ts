/** Lasting changes to how the railway works. After each milestone the player picks one of three. */
export interface Idea { id: string; name: string; text: string; icon: string; from?: number }
export const IDEAS: Idea[] = [
  { id: 'sand', name: 'Sand on the rails', text: 'Hills slow your trains by a third less.', icon: 'hill' },
  { id: 'hands', name: 'More hands', text: 'Loading and unloading takes a quarter less time.', icon: 'crane' },
  { id: 'ice', name: 'Ice in every van', text: 'Milk, bread and fruit stay fresh 40% longer.', icon: 'cool' },
  { id: 'dividend', name: 'Thrifty engines', text: 'Trains cost 25% less to run.', icon: 'coin' },
  { id: 'surveyor', name: 'Good survey', text: 'New track, bridges and tunnels cost 20% less.', icon: 'track' },
  { id: 'short', name: 'Light and quick', text: 'Trains of two wagons or fewer run 15% faster.', icon: 'fast' },
  { id: 'long', name: 'The long haul', text: 'Goods that travel more than 20 miles sell for 20% more.', icon: 'map' },
  { id: 'deep', name: 'Deeper wagons', text: 'Every open wagon and van holds one more.', icon: 'open' },
  { id: 'friends', name: 'Good word', text: 'Jobs pay 40% more, and there is room for one more at a time.', icon: 'heart' },
  { id: 'tea', name: 'Tea trolley', text: 'Passengers pay 25% more.', icon: 'people' },
  { id: 'reuse', name: 'Nothing wasted', text: 'Track and trains you remove give back all they cost.', icon: 'undo' },
  { id: 'store', name: 'Bigger sheds', text: 'Every place keeps 60% more goods waiting.', icon: 'shed' },
  { id: 'season', name: 'Almanac', text: 'Goods with a season come in half as fast again, and happenings are known earlier.', icon: 'sun', from: 2 },
  { id: 'express', name: 'Express letters', text: 'Mail pays 40% more.', icon: 'mail', from: 2 },
  { id: 'pass', name: 'Polite drivers', text: 'Trains set off faster and run faster through stations and passing places.', icon: 'loop', from: 2 },
  { id: 'platform', name: 'Folding platforms', text: 'Platforms and station buildings cost 35% less.', icon: 'platform', from: 2 },
  { id: 'winter', name: 'Winter boots', text: 'Snow, mud and wind slow your trains half as much.', icon: 'snow', from: 4 },
  { id: 'local', name: 'Local pride', text: 'Cities pay 15% more for everything.', icon: 'city', from: 4 },
];
export const IDEA: Record<string, Idea> = Object.fromEntries(IDEAS.map((i) => [i.id, i]));
