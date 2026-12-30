// A prewritten critique of an invented shop, so the site works without an API key.
export const SAMPLE_IMAGE = './sample.png';

const sample = {
  score: 23,
  verdict: {
    rare: 'A nice little shop hiding behind a lot of noise.',
    medium: 'Four buttons, fifteen links and no idea what to do next.',
    'well-done': 'The kayak is the only thing here with a clear direction.',
  },
  strength: 'The big orange kayak shows what the shop sells before you read a word.',
  issues: [
    {
      title: 'The headline fades into the sky',
      severity: 'high',
      box: { x: 27.5, y: 11.5, w: 45, h: 11 },
      roast: {
        rare: 'The headline is being very polite. It could stand to speak up.',
        medium: 'White text on pale blue: a headline for people who already know what it says.',
        'well-done': 'You hid the headline in fog, and then it turned out to say "Welcome to our website". Honestly, leave it in the fog.',
      },
      why: 'Pale text on a pale background is hard to read, and unreadable in sunlight or with low vision.',
      fix: 'Use dark text on the light sky, and say what the shop offers, such as "Kayaks to buy or rent".',
      css: '.hero h1,\n.hero p {\n  color: #0b3b3a;\n}',
    },
    {
      title: 'Four buttons all shout at once',
      severity: 'high',
      box: { x: 22.5, y: 36.7, w: 44.3, h: 5.1 },
      roast: {
        rare: 'All four buttons are trying their best. Maybe let one of them lead.',
        medium: 'Four colors, four buttons, and one of them just says "Click here". For what? Nobody knows.',
        'well-done': '"Click here" is what you name a button when you have given up. The other three gave up in different colors.',
      },
      why: 'When every action looks equally important, visitors have to work out the next step themselves.',
      fix: 'Keep "Shop kayaks" as the one solid button. Make rentals a quiet second button and remove the rest.',
      css: '.button-secondary {\n  background: transparent;\n  color: #0b3b3a;\n  border: 2px solid currentColor;\n}',
    },
    {
      title: 'The deposit rules are nearly invisible',
      severity: 'high',
      box: { x: 1.2, y: 90.4, w: 53.3, h: 2.9 },
      roast: {
        rare: 'This matters a lot to customers, so it deserves a bigger voice.',
        medium: 'Losing $200 is explained in 9 pixel gray text. The kayaks float, but this policy sank.',
        'well-done': 'Nine pixels of pale gray to say you keep their $200. That is not fine print, it is a trapdoor.',
      },
      why: 'People who miss this can lose money, and they will feel tricked.',
      fix: 'Show the terms next to the rental price in normal body text, starting with the 4 pm return time.',
      css: '.rental-terms {\n  font-size: 1rem;\n  line-height: 1.5;\n  color: #333;\n}',
    },
    {
      title: 'The menu has fifteen links',
      severity: 'medium',
      box: { x: 13.5, y: 1.3, w: 75.7, h: 4.6 },
      roast: {
        rare: 'Everything is here! Perhaps a little too much of everything.',
        medium: 'There is "Paddles" and "Other Paddles", "Contact" and "Contact 2". The sequel nobody asked for.',
        'well-done': '"Contact 2" suggests the first Contact did not work out. Neither did the other thirteen links.',
      },
      why: 'Near-duplicate links make people compare names instead of finding a kayak.',
      fix: 'Group these into about five links: Kayaks, Gear, Rentals, Lessons and Contact.',
      css: '',
    },
    {
      title: 'Product cards ignore each other',
      severity: 'medium',
      box: { x: 1.2, y: 46, w: 65, h: 30 },
      roast: {
        rare: 'Each card has its own personality. A shared grid would help them get along.',
        medium: 'Three cards, three sizes, three ways to write a price. Someone here was paid by the variation.',
        'well-done': 'These cards look like they arrived separately and are not speaking. The tandem is shouting anyway.',
      },
      why: 'Uneven cards and price formats make the kayaks hard to compare.',
      fix: 'Use equal columns, one image ratio and one price format. Show the tandem price.',
      css: '.products {\n  display: grid;\n  grid-template-columns: repeat(3, 1fr);\n  gap: 1.5rem;\n}\n\n.products img {\n  aspect-ratio: 4 / 3;\n  object-fit: cover;\n}',
    },
    {
      title: 'The popup is hard to close',
      severity: 'medium',
      box: { x: 71.2, y: 85.7, w: 27.5, h: 12.6 },
      roast: {
        rare: 'It is keen, which is sweet. It just needs a proper way to say no.',
        medium: 'Two percent off your second kayak. Truly a deal for the nobody who needs it.',
        'well-done': 'It begs me not to leave, offers 2% off a second kayak, then hides the exit. This is a hostage situation with a dashed border.',
      },
      why: 'A tiny, pale close button is difficult to see and tap, so people leave the site instead.',
      fix: 'Move the signup into the footer. If it must pop up, give it a clear close button of at least 44 pixels.',
      css: '.popup-close {\n  min-width: 44px;\n  min-height: 44px;\n  color: #222;\n}',
    },
  ],
};

export function sampleCritique(doneness) {
  return {
    ...sample,
    verdict: sample.verdict[doneness],
    issues: sample.issues.map((issue) => ({ ...issue, roast: issue.roast[doneness] })),
  };
}
