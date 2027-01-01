/**
 * End-user "What's New" entries — NEWEST FIRST.
 *
 * When you ship user-facing changes, bump `version` (use today's date as
 * YYYY.MM.DD) and add a new entry at the top with plain-language, benefit-focused
 * bullets. The next time each person opens the app, the popup shows every entry
 * newer than what their device last saw — so if several releases stacked up
 * between visits, they see them all at once (tracked per-device in localStorage).
 *
 * Skip adding an entry when a release has nothing a user would notice
 * (refactors, config, infra) — the popup only fires when a newer `version` appears.
 */
export const WHATS_NEW = [
  {
    version: '2027.01.01',
    date: 'January 2027',
    items: [
      'On a household screen, Wander now opens as you when the screen recognizes your face, and goes back to the household when you step away. Your private events stay hidden on the shared screen.',
    ],
  },
  {
    version: '2026.12.29',
    date: 'December 2026',
    items: [
      '🔒 Private events now reach your own Google Calendar, only for the people who can see them.',
      '📅 The calendar sheet now remembers what you chose, including the trip name switch and which calendar, when you come back to it.',
    ],
  },
  {
    version: '2026.12.28',
    date: 'December 2026',
    items: [
      '📅 Your calendar now stays up to date even when Wander is closed: Hive checks your trips every few minutes, including changes your trip-mates make, and keeps your Google Calendar in step. Your earlier choices carry over.',
    ],
  },
  {
    version: '2026.12.27',
    date: 'December 2026',
    items: [
      '🔒 Choose who sees an event: everyone on the trip, only who it’s for, or secret. Private events stay out of everyone else’s plan, changes, alerts and calendar links.',
      'Planning something while someone is busy? Wander now tells you who and when. If it is private, it won’t say what.',
      'Dates, times and buttons no longer run into each other in forms on the phone.',
    ],
  },
  {
    version: '2026.12.26',
    date: 'December 2026',
    items: [
      '🗓️ Getting around a trip is quicker: tap any day on the date strip, or tap the month name to see every day of the trip at once.',
      'The Plan tab now shows the whole trip as one list, so you can see what is coming without going day by day. Tap a date to see that day on the dial.',
    ],
  },
  {
    version: '2026.12.24',
    date: 'December 2026',
    items: [
      '🔗 Send a link to your trip: anyone signed in who opens it can join as a traveler (People tab, Share join link).',
      '🔔 Get trip pings on your phone without opening Hive: Account has a new Phone notifications card.',
    ],
  },
  {
    version: '2026.12.23',
    date: 'December 2026',
    items: [
      '📅 Deleting or changing a plan in Wander now updates your Google Calendar right away, and deleting a whole trip (or leaving it) takes it off your calendar too.',
    ],
  },
  {
    version: '2026.12.23',
    date: 'December 2026',
    items: [
      'If your sign-in has run out you now go straight to the sign-in page instead of an endless loading screen, and a slow connection gives you a Try again button.',
    ],
  },
  {
    version: '2026.12.22.2',
    date: 'December 2026',
    items: [
      'Wander has a new look: black and gold, with clearer words, so it is easy to use at a glance.',
      'Your trip now opens on "Next up", the one thing that is coming next for you, with the whole day laid out under it. Only your events and the ones nobody has taken are highlighted, and you can still see everything.',
      'A new dial shows your day by the hour, so you can see what overlaps.',
      'Simpler tabs on every trip: Plan, Ideas, People and Photos, with the rest under More.',
      'Mark any event as booked so everyone knows it is sorted.',
      'Flights, Friends and Account have been redesigned too, and Wander tells you plainly when something could not load or when an end time is before the start.',
    ],
  },
  {
    version: '2026.12.22',
    date: 'December 2026',
    items: [
      '🗓️ Days that already passed now fold into one row in your itinerary. Tap "Show past days" to bring them back.',
    ],
  },
  {
    version: '2026.12.20',
    date: 'December 2026',
    items: [
      '📅 Automatic calendar sync is now live: while Wander is open, any change to a trip (yours or a trip-mate\u2019s) reaches your Google Calendar within seconds, and Account shows when it last synced.',
    ],
  },
  {
    version: '2026.12.18',
    date: 'December 2026',
    items: [
      '📅 New automatic calendar sync: turn it on once in Account and every trip, with its plans, flights and stays, lands on your Google Calendar and stays up to date. No more adding trips one by one.',
    ],
  },
  {
    version: '2026.12.07.2',
    date: 'December 2026',
    items: [
      '✨ New Ask button: tell Wander about a trip in a sentence or attach a screenshot of a booking, and it drafts the trip, flights and stays for you to confirm. It can also change things ("the movie time moved to 8:15") and answer questions ("when does Zane land?"). Nothing is saved until you tap Confirm.',
    ],
  },
  {
    version: '2026.12.07.1',
    date: 'December 2026',
    items: [
      '🧳 Starting a trip is quicker: just a destination is enough, the name fills itself in, the end date follows the start date, and emoji and timezone tuck away under Customize.',
      '✈️ Adding a flight pre-fills the arrival with the departure time so you only adjust what changed.',
    ],
  },
  {
    version: '2026.12.07',
    date: 'December 2026',
    items: [
      '📅 Subscribe can now add a trip straight to your Google Calendar with one tap, using the account you linked in Hive. It updates whenever you open the trip, and you can leave out the all-day trip-name event.',
    ],
  },
  {
    version: '2026.12.02.1',
    date: 'December 2026',
    items: [
      '🏠 Inside Hive on a laptop, the tabs sit along the top instead of a second side menu next to Hive’s.',
    ],
  },
  {
    version: '2026.12.02',
    date: 'December 2026',
    items: [
      '🖥️ Made for big screens too: on a laptop a side menu replaces the bottom tabs, your trips sit side by side, and a trip keeps its details in a column beside the itinerary.',
      '🌊 A new lagoon-blue accent replaces the gold.',
    ],
  },
  {
    version: '2026.12.01',
    date: 'December 2026',
    items: [
      '✈️ The live flight on the map has a crisper plane icon that points the way it is flying.',
    ],
  },
  {
    version: '2026.11.27',
    date: 'November 2026',
    items: [
      '📱 Tidier on phones and tablets — tapping into a field no longer zooms in, the last item on a page is no longer hidden behind the tab bar, and the bug-report link stays out of the way of your trip.',
    ],
  },
  {
    version: '2026.11.18',
    date: 'November 2026',
    items: [
      '🔒 Fixed an issue where installed Android app users could get signed out roughly once a day.',
    ],
  },
  {
    version: '2026.11.17',
    date: 'November 2026',
    items: [
      '🔌 Account → Connected apps loads again, so you can connect another of your apps (like the Fridge Board) to see your upcoming trips.',
    ],
  },
  {
    version: '2026.11.11',
    date: 'November 2026',
    items: [
      '🗑️ Any traveler on a trip can now delete it from Edit trip → Danger Zone, not just the person who created it.',
    ],
  },
  {
    version: '2026.11.10',
    date: 'November 2026',
    items: [
      '🧳 Removing someone from a trip now tidies up their travel too. Flights and stays that were only theirs are deleted; ones shared with others stay, with just that person taken off. Leftovers from people removed earlier are cleared up the next time a traveler opens the trip.',
    ],
  },
  {
    version: '2026.10.06',
    date: 'October 2026',
    items: [
      '👀 Choose what each observer sees. In Travelers → Observers, tap the line under their name to share all travel or just one person’s, hand-picked flights and stays, and all events, one person’s events or specific ones. Observers no longer see polls, ideas, photos or history.',
    ],
  },
  {
    version: '2026.09.14',
    date: 'September 2026',
    items: [
      '🔌 Account → Connected Apps lets you give another app read-only access to your trips — the dates, and the flights on them. Nothing can be changed with it, and you can disconnect any app at any time. First up: a farm housesitter board that now shows when you are back without anyone retyping a flight time into two apps.',
    ],
  },
  {
    version: '2026.07.27',
    date: 'July 2026',
    items: [
      '💡 Ideas and Polls are now one tab. Float ideas, then bundle your favorites straight into a poll (“A, B or C on Saturday?”) so the group can vote.',
      '🕰️ Every trip now has a History tab — see what changed, who changed it and when, with one-tap Undo for edits to the itinerary, ideas, polls and trip details.',
    ],
  },
  {
    version: '2026.07.26',
    date: 'July 2026',
    items: [
      '🐛 Spot a bug or have an idea? There’s now a “Report a bug or request a feature” link in the footer.',
    ],
  },
]
