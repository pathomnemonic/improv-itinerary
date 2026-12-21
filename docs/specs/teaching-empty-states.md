# Teaching empty states

Empty places that teach by doing: a tiny interactive demo, no coach marks. Builds on `src/ui/states.ts` (`EmptyKind`, `EMPTY_COPY`, `emptyStateHtml`, `emptyArt`).

## Scope: five states
`no-trips`, `empty-day`, `no-documents`, `no-ideas`, `no-tasks`. (`no-lessons` keeps its plain state.)

## Each demo, exactly
- **no-trips:** a looping, silent three step demo drawn in SVG: a booking line is pasted, a stop lands on a day, a day chip fills. The primary button is the existing action. Pressing the demo does nothing; it is not a control.
- **empty-day:** a ghost stop card the person can drag up from a bench of two ghost ideas onto the empty day; on drop it fills with a solid card and the sentence changes to "That's all it takes." The ghost cards are local DOM only and save nothing.
- **no-documents:** a ghost pass on a ghost shelf; tapping it flips it once (the wallet flip, reused) and shows "Your tickets will look like this."
- **no-ideas:** two ghost idea cards; swiping one right shows it sliding to a ghost day.
- **no-tasks:** a ghost check row; tapping its circle fills it with the completion sweep and shows "Done feels like this."

## Rules
- Every demo works by tap or click and keyboard, not by gesture alone; the drag demos also offer a visible "Show me" button that plays it.
- Reduced motion: the demo shows its final frame and the "Show me" button swaps states with no motion.
- Nothing here touches the repo or the store. Ghost elements have `aria-hidden="true"` and the text above them is the accessible content.
- Copy is plain words, no em dashes; spacing and type on tokens; styles in `src/style.css` are mine, you add class names `empty-demo*` only and I fill the rules (list them in the PR).

## Proof
`tests/states-demo.test.ts`: each kind renders its demo, "Show me" plays and ends in the final state, reduced motion path, no network or store call (spy on the repo). `tests/clutter-baseline.json` ratchet unchanged. I judge each in the browser at 390, 820 and 1440 before it lands.
