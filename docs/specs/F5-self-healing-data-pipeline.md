# F5. Self healing data, pipeline

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** A script and a scheduled job that compare the bundled place hours and venue data against open map data and flag differences for review.

**Build.** `tools/enrich-place-hours*.mjs` already exist; extend them to produce a diff report (`docs/data-drift-report.md`, generated, never auto applied). Free sources only (open map data). A "last verified" date per entry is a request for me to add to the data files, not a model change.

**Free only.** Open data and the traveler's own corrections only. A metered places or reviews source is out: it would break the rule that nothing on the list may cost money to run. Say in the report which open source each field came from.

**Must not.** Overwrite data automatically or call a paid API.

---

