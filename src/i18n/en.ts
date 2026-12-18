// User facing strings, externalized from day one so localization later is
// translation, not surgery. One locale ships in phase 1.

export const strings = {
  appName: 'Improv Itinerary',
  trips: 'Trips',
  newTrip: 'New trip',
  tripTitle: 'Trip title',
  startDate: 'Start date',
  endDate: 'End date',
  destinations: 'Destinations, separated by commas',
  createTrip: 'Create trip',
  cancel: 'Cancel',
  loadFixture: 'Load the sample Lisbon trip',
  pastePrompt: 'Paste a booking confirmation',
  pastePlaceholder: 'Paste flight or hotel confirmation text here',
  parseButton: 'Find bookings',
  addParsedButton: 'Add these bookings to this trip',
  icsPrompt: 'Or import a calendar file',
  icsNote:
    'Pick a calendar .ics file. Nothing is added until you accept each event.',
  icsAddButton: 'Add',
  icsSkipButton: 'Dismiss',
  icsAllHandled: 'Every event from that file has been handled.',
  connectTitle: 'Connect a calendar or email account',
  connectNote:
    'Not connected yet. For now, paste a confirmation or import a calendar file.',
  shareTargetTitle: 'Add to a trip',
  shareTargetNote:
    'You shared this with Improv Itinerary. Pick the trip it belongs to: what was found in your booking confirmation waits there in the review queue, and nothing is added until you confirm it there.',
  shareTargetEmpty:
    'This is where a share from your mail or browser lands. Share a booking confirmation with Improv Itinerary and what is found in it will be offered here.',
  shareTargetNoTrips: 'Create a trip first, then share the confirmation again.',
  nothingParsed: 'Nothing added yet.',
  noBookingsFound: 'No bookings could be read from that text.',
  cloudParseNote:
    'If this device cannot read text you paste here and your Pro subscription is active, that text may be sent to the cloud for a second attempt.',
  aiPromptTitle: 'Or plan it with your own AI',
  aiPromptNote:
    'Copy this prompt into ChatGPT, Claude, Gemini, or whichever AI chat you use. Plan the trip there; when the plan is settled it hands back a document in this app\'s format. Paste that document into the box above and add its bookings the same way.',
  aiPromptCopy: 'Copy the AI prompt',
  aiPromptCopied: 'Copied. Paste it into your AI chat to start planning.',
  aiPromptShow: 'Show the prompt',
  aiPromptHide: 'Hide the prompt',
  addItemTitle: 'Add a place or activity',
  anchorIt: 'Keep in the day',
  // The bench destination's one name is "Ideas" (the bench key
  // below, the Plan card's bench heading): both buttons that send
  // an item there name it, so the button and the destination
  // share one name (iteration 9, leg D).
  benchIt: 'Move to Ideas',
  startTime: 'Start time',
  endTime: 'End time, optional',
  addAnchor: 'Add a booking',
  bench: 'Ideas',
  // Bookings are Booked plans (core/derive), so the heading names
  // the one concept (iteration 8: "Booked plans and bookings"
  // blurred the term by listing a member as if it were a second
  // class).
  anchors: 'Booked plans',
  today: 'Today',
  plan: 'Itinerary',
  kit: 'Wallet',
  wallet: 'Wallet',
  explore: 'Explore',
  tripTab: 'Trip',
  tasks: 'Checklist',
  checklist: 'Checklist',
  savedIdeas: 'Saved ideas',
  findNew: 'Find new',
  learnShort: 'Learn',
  guideShort: 'Guide',
  benchAndHighlights: 'Saved ideas',
  memories: 'Memories',
  settings: 'Settings',
  checks: 'Checks',
  documents: 'Documents',
  wrapped: 'Trip Wrapped',
  album: 'Album',
  trails: 'Trail and poster',
  learn: 'Learn',
  discover: 'Find new',
  essentials: 'Essentials',
  highlights: 'Highlights',
  packing: 'Packing',
  exports: 'Exports',
  printEssentials: 'Print essentials',
  nextDetail: 'Up next',
  money: 'Money',
  ticket: 'Ticket',
  journeyTitle: 'The rest of the day',
  // The fold over the evening recap, tomorrow's pack and tonight
  // (Today rebuild, Dec 4, 2026): they matter later, not first.
  tonightAndTomorrow: 'Tonight and tomorrow',
  // The heading over the swap decks (iteration 11, leg C): plain
  // words for what the section does. "Swap slots" named the
  // mechanism; the decks swap Ideas into the day's gaps, so the
  // heading says that. The deck's own copy keeps the word slot
  // where a sentence needs it ("fits this slot").
  decksTitle: 'Swap ideas',
  share: 'Share',
  createShareLink: 'Create a share link',
  revokeShareLink: 'Revoke link',
  shareNote:
    'The share view shows where the traveler is and when. Prices, booking references, addresses, and notes are stripped out.',
  runningLate: 'Running late',
  runningLateDone: 'The rest of today was adjusted. Ideas that no longer fit were dropped. Your bookings are unchanged.',
  runningLateNothingChanged: 'You are behind schedule, but nothing on today needed to move.',
  nowAndNext: 'Now and next',
  leaveBy: 'Leave by',
  fitsThisGap: 'From your Ideas, fitting the available time',
  markDone: 'Done',
  // Removing an item is named for what it does (iteration 8, set
  // I judging): "Drop" under a booking read as cancelling the
  // reservation. It never cancels anything; the booking's
  // expansion card carries that note in words.
  drop: 'Remove from itinerary',
  dropConfirm: 'Confirm removal',
  promote: 'Add to the plan',
  demote: 'Move to Ideas',
  // The Plan row's overflow control (iteration 9): the secondary
  // actions live behind it, as they do behind the expansion card's
  // More. One word for the one control, on every surface.
  more: 'More',
  // The booking remove note, word for word the expansion card's:
  // removing a booking from the itinerary never cancels it.
  removeBookingNote:
    'Removing this takes it out of your itinerary. It never cancels the booking.',
  complete: 'Complete',
  dayTimes: 'Day times',
  // The fork's one name (iteration 8, vocabulary pass): the day
  // views have always tagged it "Choice"; Plan and the group
  // votes rows said "Your call" for the same mechanism.
  branchLabel: 'Choice',
  otherBranchCount: 'items sit on the other choice',
  checkDeadline: 'Due',
  costHidden: 'Cost stays private and never appears in the share view.',
};
