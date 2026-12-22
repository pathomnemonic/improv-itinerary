import { buildRibbon } from '../core/trip-ribbon';
import { tripSummaryRows } from '../core/trip-summary';
import { tripRibbonHtml } from './trip-ribbon';
import { SETTINGS_GROUPS, applySettingsGroup, isSettingsGroup, settingsHubHtml, type SettingsGroupKey } from './settings-groups';
import { mountScrubber } from './scrubber';
import { anchorForDeadline, checkIsOpen, checkWhoLine, overdue } from '../core/checks';
import { wireInviteCodes } from './invite-qr';
import { mountPlanDetail } from './plan-detail';
import { dryTheInk } from './fresh-ink';
import { waxSealHtml } from './wax-seal';
import { glanceCardFor } from '../core/glance-card';
import { glanceCardHtml } from './glance-card';
import { glanceStripFor } from './glance-strip';
import { isPlannerKey, stepId } from '../core/planner-keys';
import type { Repo } from '../services/repo';
import type { SqliteRecoveryInfo } from '../services/store';
import type { ParseService, ParseOutcome } from '../services/parse';
import { WebBatteryService, type LocateService, type NotifyService } from '../services/capabilities';
import { renderBatteryReport } from './battery-report';
import {
  applyChangedConfirmation,
  applyParsedBookings,
  findChangedReimportItem,
} from '../parse/apply';
import { planReplanForChangedConfirmation } from '../services/apply-changed';
import { reviewFlagsFor } from '../parse/review-flags';
import { keptBackDiffs, reimportBookingLabel } from '../parse/reimport-diff';
import type { ParsedBooking, ParsedTier1Booking } from '../parse/tier1';
import { tier1BookingDate } from '../parse/tier1';
import { parseIcs, distinctUids, type IcsEvent } from '../parse/ics';
import { applyCalendarEvents } from '../parse/apply-ics';
import { looksLikeTruncatedJson } from '../parse/itinerary-json';
import type { CalendarSyncProposalRecord } from '../services/calendar-sync';
import { downloadCalendar, exportTripCalendar } from '../services/calendar-export';
import { exportTrip } from '../core/trip-export';
import { downloadFile } from './download-file';
import { wireSegmentedGroups } from './segmented';
import {
  defaultStatementCurrency,
  parseStatementCsv,
  planStatementImport,
  statementReviewLines,
  tripCurrencies,
  type StatementImportPlan,
} from '../core/statement';
import { applyStatementImport } from '../parse/apply-statement';
import {
  looksLikeItineraryDocument,
  parseItineraryDocument,
  type ParsedItineraryDocument,
} from '../parse/doc-import';
import { applyDocumentImport } from '../parse/apply-doc';
import { parseShareTargetParams, sharedText } from '../parse/share-target';
import { safeStatusHtml, currentOnline } from './safe-status';
import { showUndoBar } from './undo-bar';
import { showToast } from './toast';
import { renderInlineConfirm } from './inline-confirm';
import { attachLongPressMenu, type LongPressAction } from './long-press-menu';
import { chromeIntact, routeExpectsTabBar, RESTORE_DELAY_MS } from './chrome-restore';
import { registerAppStateChange } from '../services/auth-native';
import { attachSwipe } from './swipe-row';
import { attachShortcuts } from './shortcuts';
import { attachCompleteMotion } from './complete-motion';
import { attachDaySwipe } from './day-swipe';
import { attachStopLadder } from './stop-ladder';
import { wholeDayLabel } from '../core/day-fold';
import { cityCenter } from '../core/city-center';
import { sunPosition, skyLook, type SkyLook } from '../core/sun';
import { itemCoords } from '../core/item-coords';
import { presenceFor, presenceLine, leaveNowFrom, leaveNowLine, type Fix, type StopPoint } from '../core/stop-presence';
import { chooseMode, nextMode, modeFoldsDay, MODE_LABEL, type ModeChoice, type TodayMode } from '../core/today-mode';
import { arrivalKey, markSeen, shouldRise } from '../core/arrival-ceremony';
import { askThenRun } from './permission-ask';
import { attachDayCollapse, dayCollapseButtonHtml, isDayCollapsed } from './day-collapse';
import { attachScrollBar } from './scroll-bar';
import { playHaptic, tickHaptic } from '../services/haptics-capacitor';
import { navDirection } from './nav-direction';
import { routeReturn } from '../core/route-return';
import { applyKindForm, bookingFormHtml, kindFieldsHtml } from './booking-fields-form';
import { isBookingKind } from '../core/booking-fields';
import { attachReorder } from './reorder-drag';
import { attachRetimeDrag } from './retime-drag';
import { wireCaptureExtras } from './capture-extras';
import { mountPointHome } from './point-home';
import { attachShakeUndo } from './shake-undo';
import { attachFaceDownQuiet } from './face-down';
import { openMarksSheet } from './marks-sheet';
import { gestureHelpHtml, showHintOnce, wireGestureHelp } from './gesture-help';
import { tripPhase } from '../core/trip-phase';
import { authoredDayOrder } from '../core/day-order';
import { consequenceOf } from '../core/consequence';
import { inboxLine, openDecisions } from '../core/decision-inbox';
import { phraseLine, phraseOfDay } from '../core/phrase-of-day';
import { updateSpine } from './trip-spine';
import { applyDisplayPrefs } from './display-prefs';
import { attachPullDown } from './pull-down';
import { attachPinchZoom } from './pinch-zoom';
import { attachDayDrop } from './day-drop';
import { tripIdentity } from '../core/trip-identity';
import { moneyFxSectionHtml as buildFxSectionHtml, moneyOverviewHtml as buildOverviewHtml, moneyExpensesSectionHtml as buildExpensesSectionHtml, moneyBudgetSectionHtml as buildBudgetSectionHtml, moneySplitSectionHtml as buildSplitSectionHtml, companionDisplayName, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from './money-view';
import { applyHiddenCards, attachCardMute, hiddenCardsHtml, wireHiddenCards } from './card-mute';
import { attachStopPeek } from './stop-peek';
import { attachPeek } from './peek';
import { openFormSheet } from './form-sheet';
import { CAPTURE_STRINGS, captureSheetHtml, classifyCapture } from './capture';
import { handPickerHtml, isHand, readHand, setHand } from './handedness';
import { locationCardHtml, locationEnabled, setLocationEnabled } from './location-settings';
import { energyMeterHtml } from './energy-meter';
import { loadEnergyScale, openEnergyHelp } from './energy-help';
import { Capacitor } from '@capacitor/core';
import { buildArrivalCards, scheduledArrivals, type Arrival } from '../core/arrival';
import { ArrivalService } from '../services/arrival';
import { arrivalBannerHtml, arrivalStackHtml, mountArrivalStack } from './arrival';
import { dayLoad } from '../core/energy';
import { benchContextForDay } from '../core/bench-context';
import { buildStatusMessage } from '../core/status-share';
import { decodeJsonFragment } from '../core/family-link';
import { smsUrl, validateLocationPayload } from '../core/location-share';
import { LinkRelay, LocationShareService } from '../services/location-share';
import { AiReplanController, aiReplanButtonHtml, aiReplanHtml } from './ai-replan';
import { ReplanService } from '../services/replan';
import { createSupabaseClient as createReplanClient } from '../services/supabase-client';
import { flashNotice, locationErrorHtml, locationViewHtml, openShareSheet, readShareRecipient } from './location-share';
import { buildShareContext, momentFor, walkEtaMin } from './location-share-context';
import { applyCalm, calmPickerHtml, isCalmChoice, readCalm, setCalm } from './calm-mode';
import { askTrip } from '../core/ask';
import { checkFromChore, choresIn } from '../core/chores';
import { checkAssignHtml } from './check-assign';
import { checkToItem, firstFreeSlot, itemCanBecomeCheck, itemToCheck, reserveTimeForCheck } from '../core/transition-items';
import { dedupeChecks } from '../core/check-dedupe';
import { linkifySegments } from './expansion';
import { linkLabel } from './linked-text';
import { startTour, closeTour } from './sample-tour';
import { buildPrep, tripStage } from '../core/trip-stage';
import { afterHtml, prepHtml } from './today-stage';
import { placeIdeaFromShare, type SharedPlaceIdea } from '../parse/share-place';
import { aiPromptText } from '../parse/ai-prompt';
import { dataSectionHtml, wireDataSettings } from './data-settings';
import { createBackup, restoreBackup } from '../services/backup';
import { createVaultBackup, restoreVaultBackup } from '../services/vault-backup';
import { findSafetyCopy, nativeSafetyFs, restoreSafetyCopy } from '../services/safety-copy';
import { safetyRestoreHtml, wireSafetyRestore } from './safety-restore';
import { copyText, importHubHtml, showCutOffNote, wireImportHub } from './import-hub';
import { mount as mountGuide } from './guide';
import { sampleTripDisplay, tripShortName, visibleTripsForHome } from './trip-visibility';
import { timeOfDayBand } from './today-tint';
import { isPlaceholderTrip } from '../core/placeholder';
import { icon, type IconName } from './icons';
import { emptyStateHtml, mountOfflineChip, paintFirstSkeleton } from './states';
import { mountEmptyDemos } from './empty-demos';
import { mountTripTint } from './trip-tint-mount';
import {
  canDemote,
  dayTimesLabel,
  deriveDaySpan,
  deriveDayTimes,
  gapsForDay,
  leaveByMin,
  nextAnchor,
  overloadWarning,
  timedItems,
  visibleUnderBranch,
} from '../core/derive';
import {
  flaggedBookingsNotice,
  resolveBranch,
  swapBranchResolution,
  type BranchResolutionUndo,
} from '../core/branches';
import { firstBranchPrompt, freshUnresolvedBranch } from '../core/branch-decisions';
import {
  dayPivotBranch,
  derivePivotState,
  evaluatePivot,
  expirePivot,
  flipPivot,
  initialPivotState,
  isPivotBranch,
  markPivotResolutionSeen,
  pivotSides,
  pivotUndoGate,
  pivotWeatherWarning,
  pivotWindow,
  resolvePivotNow,
  type PivotState,
} from '../core/pivot';
import type { HourlyForecastSnapshot } from '../core/forecast';
import { applyPivotResolution, undoPivotResolution } from '../services/pivot';
import {
  pivotCardHtml,
  pivotOptionSummaries,
  SECOND_PIVOT_NOTE,
  type PivotCardView,
} from './pivot-card';
import {
  buildTodayHeader,
  mount as mountTodayHeader,
  type TodayHeaderFacts,
} from './today-header';
import { assertShareSafe, sanitizeTripForShare } from '../core/share';
import {
  addDays,
  dateLabel,
  dateLabelWithYear,
  daysBetween,
  durationWords,
  labelToMinutes,
  minutesToLabel,
  nowMinutes,
  todayIso,
} from '../core/time';
import type { Branch, Check, Companion, Day, EmergencyContact, GuideNote, Item, ShareLink, Trip, VoteChoice } from '../core/types';
import { newId, newShareToken } from '../core/types';
import { familyViewHtml, familyErrorHtml } from './family-view';
import { mountFamilyBuilder } from './family-builder';
import { decodeFamilyPayload } from '../core/family-link';
import { avatarChosen, readLook, saveLook } from './avatar';
import { avatarPickerHtml, wireAvatarPicker } from './avatar-picker';
import { loadProfile, profileCardHtml, profileStore, profileService, profileStatusLine, setProfileAdoptedHandler } from './profile';
import { toRemoteId } from '../services/id-map';
import { memberLabel } from '../core/profile';
import { hydrateVoices, mascotGlyph, voiceNoteHtml } from './mascot';
const shareFromName = (): string | null => profileService().get().name.trim().split(/\s+/)[0] || null;
/** Pacing from the profile service (the account value), falling back to
 *  the device store for cold starts before the first sync. */
const currentPacing = (): import('../core/leaveby').Pacing => profileService().get().pacing || readPacing();
import {
  OWNER_COMPANION_ID,
  branchOptionSubjectId,
  effectiveVotes,
  suggestWinner,
  talliesFor,
} from '../core/votes';
import { strings as s } from '../i18n/en';
import { buildSearchIndex, searchTrip } from '../core/search';
import { checksDueOn, dueTodayLabel } from '../core/day-context';
import { stayCheckOutsForDay, stayNightLabel, stayPresenceForDay, stayingAtLine, type StayPresence } from '../core/stay-days';
import { mountSearchView } from './search';
import { attachOverlayBehavior, type OverlayHandle } from './modal';
import { mount as mountBehindSchedule } from './behind-schedule-card';
import { planAlerts } from '../core/alerts';
import { dispatchAlerts } from '../services/alert-dispatch';
import { mount as mountVault } from './vault';
import { mountWallet, walletItemIdsFor } from './wallet-deck';
import { mountWindowSeat } from './window-seat';
import { walletEntries } from './wallet';
import type { LockableVaultService } from '../services/vault-lock';
import { isWalletDocument } from '../core/wallet';
import { wireBundledModelSettings } from './bundled-model-settings';
import { cloudParseSectionHtml } from './pro-settings';
import { proUpgradeHtml } from './pro-upgrade';
import type { ProController } from '../services/pro-controller';
import {
  markOnboardingSeen,
  markSampleDeclined,
  shouldOfferSample,
  shouldShowOnboarding,
  wireOnboarding,
} from './onboarding';
import {
  diagnosticsSectionHtml,
  feedbackSectionHtml,
  wireProductSettings,
  type ProductSettingsDeps,
} from './product-settings';
import {
  buildGlance,
  glanceClockFor,
  selectGlanceTrip,
  type Glance,
} from '../core/glance';
import { clearGlance, publishGlance } from '../services/widget-bridge';
import { buildWatchPlan, watchFaceAt, type WatchPlan } from '../core/watch';
import { clearFollow, clearWatchPlan, publishWatchPlan } from '../services/watch-bridge';
import { endLiveActivity, syncLiveActivity } from '../services/live-activity-bridge';
import { readGlanceHideTitles, setGlanceHideTitles } from './glance-settings';
import { getErrorLog } from '../services/error-log';
import type { FeedbackService } from '../services/feedback';
import { SIGNED_OUT_PRO, type ProState } from '../services/pro';
import { getBundledModelManager } from '../services/bundled-model-native';
import type { VaultService } from '../services/vault';
import { buildDayRecap, buildRecapMoney, recapInProgress, recapLine } from '../core/recap';
import {
  buildReadinessNext,
  type ReadinessNext,
  type ReadinessNextInput,
} from '../core/readiness-next';
import { buildWrapped, wrappedLines } from '../core/wrapped';
import { buildTomorrowPack, packSummary } from '../core/tomorrow-pack';
import {
  buildFamilyEdition,
  buildInfographicEdition,
  exportsSummaryLines,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  matchingSharePreset,
  renderShareItineraryText,
  sharePresetSelection,
  SHARE_SECTIONS,
  type SharePresetId,
  type ShareSectionId,
  type ShareSelection,
} from '../core/editions';
import { renderInfographicSvg } from '../core/infographic';
import {
  createEditionShareLink,
  editionPayloadFromLink,
  editionShareView,
  isEditionLink,
  type EditionKind,
} from '../core/edition-links';
import {
  familyEditionGoogleDoc,
  safetyBuddyEditionGoogleDoc,
  type GoogleDocFile,
} from '../core/google-doc';
import { COUNTRY_PHRASES, countryKey, phrasesForPlace } from '../data/phrases';
import { mount as mountEveningRecap } from './evening-recap';
import { mount as mountWrapped } from './wrapped';
import { mount as mountTomorrowPack } from './tomorrow-pack';
import { prepareTomorrowBundle } from '../services/tomorrow-bundle';
import { mount as mountTonightCard } from './tonight-card';
import { mount as mountSurvival } from './survival';
import { moneyChartHtml } from './money-chart';
import { printPickerHtml, printSheetHtml, sectionsForEdition, type PrintEditionId, type PrintSectionId } from './print-editions';
import { embassiesForCountry } from '../data/embassies';
import { mount as mountEssentialsSafety } from './essentials-safety';
import { mount as mountWhereAmI } from './where-am-i';
import { buildNowView } from '../core/now-mode';
import { needsCheckForItem, needsCheckForParsedBooking } from '../core/needs-check';
import { whereAmIAnchorForItem } from '../core/where-am-i';
import { catalogPlaceForItem, type GeoPoint } from '../core/location-line';
import { greetingFor } from '../core/greeting';
import { seasonNote } from '../core/season-note';
import { categoryOf, CATEGORY_LABEL } from '../core/item-category';
import { benchFolded, formatTemp, getPrefs, loadPrefs, resetPrefs, setPrefs } from '../core/prefs';
import { celebrationsOn, momentCard, puffOnce } from './moments';
import { conflictsFor } from '../core/group-conflicts';
import { geographyFindings, lintDay } from '../core/plan-lint';
import { dateGuard } from '../core/date-guard';
import { jetLagFor, jetLagPlanFor } from '../core/jet-lag';
import { generateFlightCheckins } from '../core/flight-checkin-gen';
import { flightCarbon, tripCarbonTotal } from '../core/carbon';
import { compensationForItem, parseDelayMinutes, parseCancellation, withDelayMinutes, withCancellation } from '../core/compensation';
import { mealFindings } from '../core/meal-gaps';
import { headsUpCard } from './heads-up';
import { windowSeatCard } from './sky-view';
import { filmRollCard } from './film-roll';
import { citySkylineHtml } from './city-skyline';
import { filmRollFor } from '../core/film-roll';
import { windowSeatFor } from '../core/sky-view';
import { whatIfCard } from './what-if-card';
import { budgetForecastCard, saveTripBudget } from './budget-forecast';
import { readTripBudget } from './budget-forecast';
import { moneyCustomsCard } from './money-customs';
import { moneyCustomsFor } from '../data/money-customs';
import { passportCard } from './passport-card';
import { collectPassport } from '../core/passport-collection';
import { passportCollectionView } from './passport-collection';
import { packingAdviceCard } from './packing-advice';
import { packingAdvice } from '../core/packing-advice';
import { accessSettingsHtml, tuningSettingsHtml, wireTuningSettings } from './tuning-settings';
import { permissionsCenterHtml, readPermissionStates, wirePermissionsCenter } from './permissions-center';
import { suggestPrefs, type PrefSuggestion } from '../core/learned-prefs';
import { awardsFor, postcardsFor } from '../core/postcards';
import { buildTripBook, type BookPage, type PageForDayCtx } from '../core/trip-book';
import { renderBookPage, cleanupBookPageUrls } from './trip-book-pages';
import { renderZine } from './zine-print';
import { airportsFor, type AirportCard } from '../data/airports';
import { BrowserPhotoTextReader } from '../services/photo-text';
import { getHomeCountry, isDomesticTrip, isHomePlace, loadHome, saveHome } from '../core/home';
import { gazetteerCountries } from '../data/gazetteer';
import { dayMood, isDayFinished } from '../core/day-wrap';
import { cityReadiness, cityStays, nextCityToPrepare } from '../core/city-readiness';
import { ESSENTIALS_CONTENT, contentForPlace, essentialsForCountry, essentialsForTrip, uncoveredForTrip } from '../data/essentials-content';
import { buildOfflineContract } from '../core/offline-contract';
import { type InstalledPackRecord, countriesForTrip, installedPackForCountry, packStateForCountry, topicBodyText, topicFromPack } from '../core/data-pack';
import { DataPackService, dataPackStorageFromStore, dataPacksEnabled } from '../services/data-packs';
import { dataPackReadinessChips, renderFactsSurface, renderOfferSheet, renderReadinessSurface, renderRemovalConfirm, renderUpdatedLine } from '../ui/data-pack-offer';
import { benchRankingGap, DEFAULT_BENCH_DURATION_MIN, rankBench, stayForDay, type BenchContext } from '../core/bench';
import { placeHoursLabel } from '../core/place-hours';
import {
  JOURNEY_STRINGS,
  dayZoneFor,
  heroAccentIndex,
  heroPhotoFor,
  journeyTreatmentFor,
  mount as mountJourney,
  placePhotoFor,
  transferModeFor,
  tripCoverPhotoFor,
} from './journey';
import { mountDayView, mount as mountDayList } from './day-list';
import { mountGalleryImport } from './gallery-import';
import { readPkpass } from '../parse/pkpass';
import { PluginMediaLibrary } from '../services/media-library';
import { setOfflineTilesFromPack } from './offline-tiles';
import { checkFlights, configuredFlightStatusProvider } from '../services/flight-status';
import { isTextLikeShareFile, takeNativeShares } from '../services/share-inbox';
import { fixedBadgeHtml } from './fixed-badge';
import {
  adjustAppliedHtml,
  adjustChooseHtml,
  adjustSheetHtml,
  adjustHeroHtml,
  adjustReviewHtml,
  type AdjustApplied,
  type AdjustState,
} from './adjust-day';
import {
  IMPORTANCE_LABEL,
  TIME_FLEX_LABEL,
  importanceOf,
  proposeAdjustment,
  timeFlexOf,
  type Situation,
} from '../core/adjust-day';
import { infoTiles, noteBullets, notesHtml, tilesHtml, whereLine } from './info-tiles';
import { blockHeightPx, cueForGap, gapHtml, gapsBetween } from './plan-timeline';
import { resolveVariant } from './variants';
import {
  branchAfterPlacement,
  branchDeckInput,
  branchDeckTallies,
  branchVoteSubjectId,
  mount as mountSwapDeck,
} from './swap-deck';
import { mount as mountBranchFork } from './branch-fork';
import { mount as mountIdeaList } from './idea-list';
import { mount as mountFreeTime } from './free-time';
import {
  canStayLonger,
  mount as mountExpansion,
  mountTransferDetail,
  type ExpansionOptions,
  type OwnPhoto,
} from './expansion';
import { buildPlaceViewData, mount as mountPlaceView } from './place-view';
import { flightTimeLabel, mount as mountTicket } from './ticket';
import {
  buildMoneyView,
  formatCents,
  perPersonTotals,
  settleShare,
  splitSharesForSplit,
  unsettleShare,
} from '../core/money';
import {
  withCardFee,
  normalizeCardFeePercent,
  makeFxRate,
  normalizeCurrencyCode,
  rateFor,
  withHomeCurrency,
  withRate,
  withoutRate,
} from '../core/fx';
import {
  buildExpenseShares,
  expensesToCsv,
  parseAmountToCents,
} from '../core/expenses';
import { buildBudgetView, type BudgetView } from '../core/budget';
import { convertCentsEcb, type EcbRateTable } from '../core/ecb';
import { resolveServerShare } from '../services/server-share';
import { ensureEcbRates, fetchEcbText, type EcbFetcher, type EcbRatesResult } from '../services/ecb-rates';
import { downloadExpensesCsv } from '../services/expense-export';
import type { Expense, ExpenseCategory, ExpenseShareMode } from '../core/types';
import { ENTRY_RULES } from '../data/entry-rules';
import { mount as mountEntryCards, linkedCheckFor } from './entry-cards';
import type { EntryCardInput } from './entry-cards';
import {
  entryEvents,
  generateReadiness,
  readinessForCountry,
  type EntryEvent,
} from '../core/readiness-gen';
import {
  generateFamilyReadiness,
  overallFamilyReadiness,
  countriesWithoutReadiness,
  readinessGapLine,
  checksForFamily,
} from '../core/readiness-families-gen';
import {
  ALL_FAMILIES,
  FREE_FAMILIES,
  FAMILY_LABELS,
  type ReadinessFamily,
} from '../data/readiness-rules';
import { buildReadinessContext } from '../core/replan-readiness-context';
import { READINESS_RULES } from '../data/readiness-rules';

const READINESS_RULES_IDS_SET = new Set(READINESS_RULES.map((r) => r.id));
import { mount as mountLegCard } from './leg-card';
import { cityForDay, evaluateJit, type JitCityNote } from '../core/jit';
import { mountPhotoFinder } from './photo-finder';
import { deviceZone, utcToLocalInZone } from '../core/tz';
import { cityNotePinHtml, cityNotePins, type CityNotePin } from './city-note-pin';
import {
  reflowDay,
  stayLongerUndoEntries,
  undoReflow,
  type ReflowResult,
  type ReflowUndo,
} from '../core/reflow';
import { buildPlanB } from '../core/plan-b';
import { assessBehindSchedule } from '../core/behind-schedule';
import { assembleRecovery } from '../core/recovery';
import {
  DAYPART_LABEL,
  DAYPARTS,
  buildForkFromPicks,
  forkOfferGroups,
  undoForkPatches,
} from '../core/daypart';
import { cutOrderEntries, moveInCutOrder, hasCutOrderSignal } from '../core/cut-order';
import { benchOverflowLine, benchOverflowSummary, buildItinerary } from '../core/builder';
import { lodgingBlockHtml } from './builder-lodging';
import {
  BUILDER_STEPS,
  builderContinueHtml,
  builderStepHeadingHtml,
} from './builder-steps';
import { browseStaysUrl } from '../data/lodging-areas';
import {
  PLACE_CANDIDATES,
  DISH_SEEDS,
  candidateForTitle,
  candidatesForCity,
  shortNameForTitle,
  type DishSeed,
} from '../data/places';
import { DISH_RECORDS, dishesForCity } from '../data/dishes';
import { resolveTravelMin, resolveTravelTime } from '../services/travel-time';
import {
  catalogCoordsForItem,
  createDefaultTravelTimeProvider,
} from '../services/travel-time-osrm';
import {
  PACING_LABELS,
  PACINGS,
  placeQueryFor,
} from '../core/leaveby';
import { readPacing, setPacing } from './pacing-settings';
import { clearWeather, setWeather } from './weather-ambience';
import { weatherMood } from '../core/weather-mood';
import { clearHabits, readHabits, writeHabits } from './skip-habits-store';
import { habitsSummary, recordKept, recordSkips } from '../core/skip-habits';
import { applyTheme, isThemeChoice, readTheme, setTheme, themePickerHtml } from './theme-settings';
import {
  NOTIFICATION_TOGGLE_GROUPS,
  clearSafetyStateForTrip,
  readSafetyState,
  recordSafetyCheckIn,
  writeSafetyConfig,
} from './push-settings';
import {
  DEFAULT_DELIVERY_SETTINGS,
  isUrgentPushCategory,
} from '../core/notification-customization';
import type { PushShareService } from '../services/push-share';
import { renderTripSummaryCardPng } from '../services/push-share';
import { shareBlobFile, shareText } from '../services/push-share/share';
import { onAppUrlOpen, onNotificationRoute } from '../services/push-share/push';
import { daySnapshotLines } from '../core/day-snapshot';
import { formatTrackDistance, trackDistanceKm, trackRecordId, type DayTrackRecord, type TrackPoint } from '../core/day-track';
import {
  buildFogCellsRecord,
  computeTripCounts,
  decodeCells,
  fogCellsRecordId,
  isDayWalking,
  mergeIntoKept,
  type FogCellsRecord,
  type KeptCoverageRecord,
} from '../core/fog-grid';
import {
  backgroundExplanationCopy,
  backgroundStateRecordId,
  checkForStall,
  checkLowBattery,
  clearWhileRecordingCopy,
  currentDayId,
  drainNativeQueue,
  isInsideWindow,
  runConsentFlow,
  serviceNotificationCopy,
  stateLabel,
  tripDeleteAskCopy,
  type BackgroundStateRecord,
  type RecordingMode,
} from '../services/background-recording';
import { createProductionBridges } from '../services/background-geolocation-native';
import { createDisclosureSheet } from './disclosure-sheet';
import { safetyConfigured } from '../core/push-events';
import { buildGhostTrail } from '../core/trails';
import { buildLinePoster } from '../core/line-poster';
import { buildLifeline } from '../core/lifeline';
import { mount as mountLifeline } from './lifeline';
import { mount as mountTrails } from './trails';
import { mount as mountTrailExchange } from './trail-exchange-view';
import { stampsFor, stampToCelebrate, type Stamp } from '../core/stamps';
import { mountStamps } from './stamps';
import { cityKey as trailCityKey } from '../core/trails';
import { buildAlbum } from '../core/album';
import { LICENSE_LEDGER, sizedPhotoRef } from '../data/license-ledger';
import { mount as mountAlbum } from './album';
import { mount as mountLearn } from './learn';
import { mount as mountHighlights } from './highlights';
import { mount as mountPacking } from './packing';
import { mount as mountForecastChip } from './forecast-chip';
import { buildGpx, parseGpxTrack, mergeImportedTrack } from '../core/gpx-track';
import { buildFootprint } from '../core/footprint';
import { mount as mountFootprint } from './footprint';
import { mountTripHealth } from './trip-health-card';
import { mountTripProof } from './trip-proof-card';
import type { ProofInput } from '../core/trip-proof';
import { LAST_GOOD_KEY } from '../services/forecast-last-good';
import { LastGoodForecastStore } from '../services/forecast-last-good';
import { RoutedForecastProvider } from '../services/weather';
import {
  buildDepartureReadiness,
  isReadinessWindow,
  readinessSummary,
  resolveDepartureReadiness,
} from '../core/departure-readiness';
import { packSizeLabel } from '../core/offline-pack';
import {
  countryCodeForPlace,
  holidayContextForDay,
} from '../core/holidays';
import { NagerHolidayProvider } from '../services/holidays';
import { transitLegBetween } from '../core/gtfs';
import { gtfsFeedForCity } from '../data/gtfs-registry';
import { GtfsFeedService } from '../services/gtfs-feed';
import { liveCardHtml, stepsHtml } from './navigate';
import { follow, offRouteVerdict } from '../core/navigation';
import { announce, initialAnnouncerState } from '../core/voice-guide';
import { initialTurnHapticState, turnHaptic } from '../core/turn-haptics';
import { buildRideLinks } from '../core/ride-links';
import { buildCareQuery, careFallbackResult, parseCareResponse } from '../core/care-finder';
import type { RouteStep } from '../services/day-route';
import { OSRM_DEFAULT_BASE_URL } from '../services/travel-time-osrm';
import { mountDayMap, type DayMapHandle } from './day-map';
import { defaultDayMapAdapterFactory } from './day-map-maplibre';
import { adjustDayHandoff, tripCheckHandoff } from '../parse/ai-handoff';
import { LiveTransitService, liveLegLine, replanDelayMin } from '../services/transit-live';
import { promoteHighlight } from '../core/highlights';
import { distanceFrom, ideasForDay, planPosition, scheduleIdea } from '../core/idea-suggest';
import { buildPackingItem } from '../core/packing';
import { buildEmergencyContact, formatEmergencyContacts } from '../core/emergency-contacts';
import { formatLocalWallClockISO, openPhoto, type PhotoRecord } from '../services/photos';
import { setItemPhotos } from '../data/item-photos';
import { rankPhotoMatchSuggestions } from '../core/photo-match';
import type { Disruption, DisruptionPlan, RefillOffer } from '../core/disruption';
import {
  placeRefillOffer,
  undoRefillPlacement,
  type RefillPlacementUndo,
} from '../services/apply-refill';
import {
  planMultiDayDisruption,
  type MultiDayDisruptionPlan,
} from '../core/multiday-disruption';
import {
  applyDisruptionPlan,
  applyMultiDayDisruptionPlan,
  undoDisruptionPlan,
} from '../services/apply-disruption';
import {
  reflowUndoFromEntry,
  unifiedEntryForReflowUndo,
  type UnifiedUndoEntry,
} from '../core/undo';
import { undoLastUnifiedFromHistory } from '../services/undo-history';
import type { EditRecordChange, EditUndoPayload } from '../core/edit-undo';
import {
  buildDisruptionChangeReview,
  buildRouteOptimizationChangeReview,
  buildStayChangeReview,
  buildWeatherSwapReview,
  type ChangeReview,
} from '../core/change-review';
import { proposeReplacement, gapForDropped, type ReplanProposal } from '../core/replan';
import {
  buildDayStops,
  haversineCostMatrix,
  optimizeDayOrder,
} from '../core/day-map';
import { walkingEstimate, walkingLabel } from '../core/place-distance';
import { editChange } from '../core/edit-undo';
import {
  buildSharedBestOrderProposal,
  classifyDayItems,
  activePlanProposals,
  activeTodayProposals,
  registerPlanProposal,
  registerTodayProposal,
  consumeProposal,
  reanchorUnorderables,
  type PlanBestOrderProposal,
  type BelowThresholdResult,
} from '../core/plan-best-order';
import { recordEditUndo } from '../services/apply-edit-undo';
import {
  DayRouteService,
  createDefaultDayRouteService,
} from '../services/day-route';
import { forecastContextWeather, planWeatherSwaps } from '../core/weather-swap';
import {
  applyWeatherSwap,
  undoWeatherSwap,
  type WeatherSwapUndo,
} from '../services/apply-weather-swap';
import { renderChangeReview } from './change-review';
import { markChangedItem } from './changed-mark';
import type { AccountSyncController } from '../services/account-sync';
import type { CollaborationService } from '../services/collaboration';
import {
  canDeleteComment,
  commentsForDay,
  commentsForItem,
  type TripComment,
  type TripRole,
} from '../core/collaboration';
import {
  activityHtml,
  commentsHtml,
  membersHtml,
  presenceHtml,
} from './collab-panel';
import {
  clearModeOverridesForTrip,
  isKeepItSimpleEnabled,
  isLowPowerEnabled,
  mount as mountNowScreen,
  setLowPowerEnabled,
} from './now-screen';
import { tonightRegistry } from '../services/tonight';
import { mount as mountStartup } from './startup';
import { benchItemForCandidate, primaryCity, startupFlowActive, startupNeeded, type StartupStep } from '../core/startup';
import { dayItemForCandidate, similarPlaces } from '../core/discover';
import { hasEnrichmentContent } from '../core/place-enrichment';
import { PlaceEnrichmentService } from '../services/place-enrichment';
import { mount as mountDiscover, removeDiscoverSelection } from './discover';
import {
  addStartupManualBooking,
  applyStartupPaste,
  completeStartup,
  ensureStartupTrip,
  startupPasteNote,
} from '../services/startup-flow';

/**
 * The scroll behavior for a programmatic scrollIntoView
 * (accessibility iteration 9, confirmed finding). An explicit
 * behavior of 'smooth' in JavaScript overrides the stylesheet's
 * scroll-behavior, so the stylesheet's prefers-reduced-motion
 * block (which sets scroll-behavior to auto) never reaches these
 * calls: a traveler who asked their system for reduced motion
 * still got a smooth animated scroll. The behavior is therefore
 * chosen here, at the call sites, following the same matchMedia
 * pattern ui/expansion.ts uses for its Done flash. 'auto' is the
 * instant behavior, and it also defers to the stylesheet, whose
 * reduced motion block already pins it to auto.
 */
export function preferredScrollBehavior(): ScrollBehavior {
  const w = globalThis as { matchMedia?: (q: string) => { matches: boolean } };
  const reduced =
    typeof w.matchMedia === 'function' &&
    w.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduced ? 'auto' : 'smooth';
}

/**
 * Whether a keyboard is plausible on this device, read the same
 * matchMedia way as preferredScrollBehavior above: a fine pointer
 * (mouse, trackpad, a tablet with a keyboard case) is the signal.
 * Keyboard hint text renders only where this holds; on a touch only
 * phone the hint names a key the traveler cannot press.
 */
export function hasFinePointer(): boolean {
  const w = globalThis as { matchMedia?: (q: string) => { matches: boolean } };
  return typeof w.matchMedia === 'function' && w.matchMedia('(pointer: fine)').matches;
}

const AUTHOR = 'local';

const DEFAULT_LEAVE_BUFFER = 30;

function renderSeqStale(at: number, now: number): boolean {
  return at !== now;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function planHintSeen(): boolean {
  try {
    return localStorage.getItem('improv-itinerary.plan-hint') === 'seen';
  } catch {
    return true;
  }
}

function timeRange(item: Item): string {
  if (item.startMin === null) return 'No set time';
  if (item.endMin !== null && item.endMin !== item.startMin) {
    return minutesToLabel(item.startMin) + ' to ' + minutesToLabel(item.endMin);
  }
  return minutesToLabel(item.startMin);
}

// The item Today's detail view opens on after This went wrong on the
// Now screen: the anchor the Now screen actually displayed, carried
// across the re render as a pending item id, wins over the ordinary
// next derivation (derive.nextAnchor). The two derivations disagree
// in proven cases: an untimed anchor Now fell back to is invisible
// to nextAnchor (timed only), and a done timed item that has not yet
// ended is picked by nextAnchor but was correctly skipped by Now.
// When the carried item no longer exists on the day, the ordinary
// derivation stands. Exported for the regression tests.
export function detailItemForWentWrong(
  pendingItemId: string | null,
  items: readonly Item[],
  fallback: Item | null,
): Item | null {
  if (pendingItemId) {
    const pending = items.find((i) => i.id === pendingItemId);
    if (pending) return pending;
  }
  return fallback;
}

// The readiness assembly renderToday uses for the evening recap.
// The readiness derivation is about TOMORROW's day, so the branches
// it must see are tomorrow's branches, loaded here from the repo for
// the next day record (the same nextDay the tomorrow bundle is
// prepared for). Today's branches, which renderToday also loads for
// the Now mount and Today's own visibility, are a different list: a
// branch member on tomorrow's chosen option whose branch was loaded
// from today would look provisional and be skipped. When there is no
// next day the trip ends, so no branch load happens at all and the
// builder reports the trip ends case. Exported for the wiring tests:
// the full renderToday mount is not reachable in the node test suite
// (no DOM), so this seam is the layer the wiring is pinned at.
export async function buildReadinessNextForTomorrow(
  repo: Pick<Repo, 'listBranches'>,
  input: Omit<ReadinessNextInput, 'branches'>,
  nextDay: Day | undefined,
): Promise<ReadinessNext> {
  const branches = nextDay ? await repo.listBranches(nextDay.id) : [];
  return buildReadinessNext({ ...input, branches });
}

/**
 * The recovery block for a route whose trip (or ticket) no longer
 * exists: a plain explanation and a way back, never a dead end.
 * A missing trip returns to the trip list; a missing ticket on a
 * trip that does exist returns to that trip. Exported for tests.
 */
export function notFoundHtml(kind: 'trip' | 'ticket', tripId?: string): string {
  if (kind === 'ticket') {
    return (
      '<main><section class="card not-found"><h1>Ticket not found.</h1>' +
      '<p class="muted">This ticket is not on the trip anymore. It may have been dropped, or the link may be out of date.</p>' +
      '<p><a class="button" href="#/trip/' +
      esc(tripId ?? '') +
      '">Back to the trip</a></p></section></main>'
    );
  }
  return (
    '<main><section class="card not-found"><h1>Trip not found.</h1>' +
    '<p class="muted">This trip is not on this device anymore. It may have been deleted, or the link may be out of date.</p>' +
    '<p><a class="button" href="#/">Back to trips</a></p></section></main>'
  );
}

/**
 * The Today fallback for a trip that exists but has no days yet:
 * what belongs here, and the one action that fills it. Days are
 * added from the trip in Plan, so the action returns there; the
 * trip list stays one tap behind it. Exported for tests.
 */
export function noDaysHtml(tripId: string): string {
  return (
    '<main><section class="card empty-state"><h1>No days in this trip yet.</h1>' +
    '<p class="muted">Today shows the day you are on, with its stops and times. Days appear here once you add them in Plan.</p>' +
    '<p><a class="button" href="#/trip/' +
    esc(tripId) +
    '">Back to the trip</a> <a class="button" href="#/">Back to trips</a></p></section></main>'
  );
}

/**
 * The line shown after an undo that skipped items: an item edited
 * since the change was applied is left exactly as the traveler
 * last left it, and the undo must say so, naming what it left,
 * instead of reading as a restore that silently did nothing (or
 * only part of its work). Null when nothing was skipped: a clean
 * undo needs no notice. Exported for tests.
 */
export function undoSkipNoticeLine(
  changeLabel: string,
  skippedTitles: string[],
  restoredCount: number,
): string | null {
  if (skippedTitles.length === 0) return null;
  const names =
    skippedTitles.length === 1
      ? skippedTitles[0]
      : skippedTitles.length === 2
        ? skippedTitles[0] + ' and ' + skippedTitles[1]
        : skippedTitles.slice(0, -1).join(', ') +
          ', and ' +
          skippedTitles[skippedTitles.length - 1];
  const left =
    skippedTitles.length === 1 ? ' was left as it is.' : ' were left as they are.';
  return (
    changeLabel +
    (restoredCount > 0 ? ' was partly undone. ' : ' was not undone. ') +
    names +
    ' changed since then and' +
    left
  );
}

/** The six tabs: Trips (home), Today, Itinerary (key plan), Wallet, Explore, Trip. */
type TabKey = 'home' | 'today' | 'plan' | 'wallet' | 'explore' | 'trip';

/** A note as safe HTML: text escaped, https links tappable.
 *  Item 1 (Defect 31): anchor text is a short readable label
 *  (linkLabel from linked-text.ts), never the raw URL. */
function linkifyHtml(text: string): string {
  return linkifySegments(text)
    .map((seg) =>
      seg.kind === 'link'
        ? '<a href="' + esc(seg.url) + '" target="_blank" rel="noopener noreferrer">' + esc(linkLabel(seg.url)) + '</a>'
        : esc(seg.text),
    )
    .join('');
}

const SHARE_INACTIVE_NOTE =
  'The link may have been revoked or expired, or the address may be incomplete. Until online sharing is switched on, a share link opens only on the device that made it, so it will not open in another browser or on someone else\u2019s phone. Ask the traveler for a fresh link. Or ask for the text or a print instead.';
const SHARE_LOCAL_ONLY_LINE =
  'Online sharing is not switched on yet, so this link opens only on this device. To send the plan to someone now, use Download the text or Print or save as PDF in Exports.';
export class App {
  private repo: Repo;
  private parser: ParseService;
  private locate: LocateService;
  private arrivalSvc: ArrivalService | null = null;
  private arrivalWatch: ReturnType<typeof setInterval> | null = null;

  private arrivals(): ArrivalService {
    if (!this.arrivalSvc) {
      const none = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
      const kv = typeof localStorage === 'undefined' ? none : localStorage;
      this.arrivalSvc = new ArrivalService(kv, this.notifyService, () => Date.now(), Capacitor.isNativePlatform());
    }
    return this.arrivalSvc;
  }

  /** Pinned stops on the days that belong to a city: they place its centre. */
  private cityPoints(days: Day[], items: Item[], city: string): { lat: number; lng: number }[] {
    const ids = new Set(
      days.filter((d) => cityForDay(d, items.filter((i) => i.dayId === d.id))?.city.toLowerCase() === city.toLowerCase()).map((d) => d.id),
    );
    return items.filter((i) => ids.has(i.dayId) && i.coords).map((i) => ({ lat: (i.coords as { lat: number }).lat, lng: (i.coords as { lng: number }).lng }));
  }

  /** Check both arrival triggers for a trip; opens nothing by itself. */
  private async checkArrival(tripId: string): Promise<void> {
    try {
      const trip = await this.repo.getTrip(tripId);
      if (!trip || trip.fixture) return;
      const days = await this.repo.listDays(tripId);
      const items = await this.repo.listTripItems(tripId);
      const p = await this.measuredPosition(true);
      const fired = await this.arrivals().check({
        trip,
        days,
        items,
        fix: p ? { lat: p.lat, lng: p.lng } : null,
        todayIso: todayIso(),
        cityExtra: (city) => this.cityPoints(days, items, city),
      });
      if (fired && this.route()[2] === 'today') await this.render();
    } catch (err) {
      // Arrival mode never breaks the screen it runs behind; the reason
      // is kept in the on device error log instead of being swallowed.
      getErrorLog().record('error', err, 'checkArrival');
    }
  }

  private startArrivalWatch(tripId: string): void {
    if (this.arrivalWatch !== null) return;
    this.arrivalWatch = setInterval(() => {
      const r = this.route();
      if (r[0] === 'trip' && r[1]) void this.checkArrival(r[1]);
      else void this.checkArrival(tripId);
    }, 60_000);
  }

  private locShare: LocationShareService | null = null;
  private shareWatch: ReturnType<typeof setInterval> | null = null;

  /** The one location sharing service: a session lives on this device only. */
  private locationShare(): LocationShareService {
    if (!this.locShare) {
      const base = /^https?:$/.test(location.protocol)
        ? location.origin + location.pathname
        : String((import.meta as { env?: Record<string, string> }).env?.VITE_PUBLIC_APP_URL ?? location.origin + location.pathname);
      // A device with no storage keeps nothing: sharing still works, it just is not remembered.
      const none = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
      const kv = typeof localStorage === 'undefined' ? none : localStorage;
      this.locShare = new LocationShareService(kv, new LinkRelay(base));
    }
    return this.locShare;
  }

  /** While a share is on and the app is open: stop it on time or on arrival. */
  private startShareWatch(): void {
    if (this.shareWatch !== null) return;
    this.shareWatch = setInterval(() => {
      void (async () => {
        const svc = this.locationShare();
        if (!svc.current()) {
          if (this.shareWatch !== null) clearInterval(this.shareWatch);
          this.shareWatch = null;
          return;
        }
        const p = await this.measuredPosition(false);
        const why = svc.check(p ? { lat: p.lat, lng: p.lng, accuracyM: p.accuracyM, atISO: new Date().toISOString() } : null);
        if (why) {
          flashNotice(why === 'arrived' ? 'You have arrived. Location sharing has stopped.' : 'Location sharing has ended.');
          await this.render();
        }
      })();
    }, 60_000);
  }
  private notifyService: NotifyService;
  private vault: VaultService;
  private account: AccountSyncController | null;
  private pushShare: PushShareService | null;
  // The push settings card's last word (a registration result or a
  // preference failure), shown until the next action there.
  private pushMessage = '';
  // Day snapshot share links created this session, by day id, so the
  // day card can offer the link again and revoke it. The foundation
  // row is the record; this map is only the session's handle on it.
  private dayShareLinks = new Map<string, { id: string; token: string; path: string }>();
  // Battery levels the traveler typed into the fog battery check, by
  // trip id, held for this session only. The background recording state
  // record's shape is settled and gains no fields, so typed levels are
  // never written into it; they live here and are gone with the session.
  private batteryTypedLevels = new Map<string, { start: number | null; end: number | null }>();
  // The safety card's last word on the trip hub.
  private safetyMessage = '';
  /** Collaboration foundation (parity build step 1): membership,
   *  comments, presence, invite links. Null when the build has no
   *  account connection wired; every surface then simply omits its
   *  collaboration sections. */
  private collab: CollaborationService | null;
  private feedback: FeedbackService | null;
  private proController: ProController | null;
  private showUpgradeOnSettings = false;
  private settingsMessage = '';
  private mounts: { destroy(): void }[] = [];
  private enrichmentService: PlaceEnrichmentService | null = null;
  private renderSeq = 0;
  // Chrome restoration (defect 7 fix): a debounced render that
  // fires after any flow that left the main UI returns. Overlapping
  // resume events (deep link + auth state change + visibility change
  // + online) coalesce to one render, and the delay gives the
  // browser a
  // frame to finish its own resumption housekeeping before the
  // DOM write.
  private chromeRestoreTimer: ReturnType<typeof setTimeout> | null = null;
  // The glance republish coalescer: renders arrive in bursts (an
  // edit, its re render, a sync pull's re render), and each one
  // wants the widget payload fresh. One publish in flight at a
  // time, with a single trailing rerun when renders overlapped it,
  // so the last state always lands without a publish per render.
  private glancePublishInFlight = false;
  private glancePublishQueued = false;
  private root: HTMLElement;
  private parsed: ParsedBooking[] = [];
  // The current parse's non legacy readings (trains, events): shown
  // in the review with their flags, never offered to apply, because
  // apply cannot store them yet. Cleared with the rest of the queue.
  private parsedExtras: ParsedTier1Booking[] = [];
  // Set by a parse-add whose paste had bookings kept back as changed
  // reimports: one plain line on that trip's page saying the edited
  // copies were kept and the new copies were not added, so the skip
  // is never silent (and a partly applied paste says so, which is
  // what ties a torn multi booking paste's halves together). In
  // memory only, in the buildBenchNotice style.
  private parseChangedNotice: { tripId: string; line: string; details: string[] } | null = null;
  // Set by the automatic dedupe (Defect 27 follow up) when duplicate
  // copies left over from a doubled import are removed on trip open or
  // after an import into a trip. Session only, in the buildBenchNotice
  // style: one plain line at the top of the trip's Plan view, dismissed
  // with "Got it", and a reload simply drops it.
  private dedupeNotice: { tripId: string; line: string } | null = null;
  private importUndo: { tripId: string; undo: () => Promise<number> } | null = null;
  // Trip ids already deduped in this session, so the trip-open cleanup
  // runs once per opening and not on every render or tab switch.
  private dedupedTripIds = new Set<string>();
  // The store recovery signal, read once by main.ts right after
  // store.init() and passed in at construction (recoveryInfo caller
  // fix, spec 2.2): non null only when the store started empty
  // because its persisted bytes were unreadable, or opened fine but
  // could not write back. Session only, in the parseChangedNotice
  // style: dismissal below writes nothing to the store, and the
  // Settings copy stays for the whole session even after the home
  // card is dismissed.
  private recoveryNotice: SqliteRecoveryInfo | null = null;
  private recoveryNoticeDismissed = false;
  // A changed confirmation the traveler applied from the review whose
  // new times move the rest of its day later: the disruption replan
  // computed for it, waiting as a change review beside the parse
  // changed notice until the traveler applies or cancels it. Session
  // only, like the notice above.
  private changedReplan: {
    tripId: string;
    dayId: string;
    plan: DisruptionPlan;
    review: ChangeReview;
    target: Item;
    dayItems: Item[];
  } | null = null;
  // The replan engine's pending proposal for one dropped or skipped
  // stop on Today, held until the traveler applies or cancels it.
  // Session only, like the notice above.
  private replanProposal: {
    tripId: string;
    dayId: string;
    proposal: ReplanProposal;
  } | null = null;
  // Bookings whose changed confirmation apply is in flight, claimed
  // synchronously at click time so a double click cannot apply the
  // same change twice (see the parse-apply-changed action).
  private changedApplyInFlight = new Set<ParsedBooking>();
  // The trip the current parse results belong to. Parse results are
  // offered only on that trip's page: showing trip A's bookings with an
  // add button for trip B would file them into the wrong trip.
  private parseTripId: string | null = null;
  private parseOutcome: ParseOutcome | null = null;
  // The source text the current parse results were read from, kept so
  // the review step can flag what the parser is unsure of (an arrival
  // day the text never states, for one) via parse/review-flags.
  private parsedSourceText = '';
  // Calendar file import offers: events parsed from an .ics file, waiting
  // in the same review queue as pasted bookings. Parsing adds nothing to
  // any trip; an event leaves the queue only when the traveler adds it
  // (applyCalendarEvents) or dismisses it. Handled uids are remembered so
  // a re-render keeps the queue honest.
  private icsEvents: IcsEvent[] = [];
  private icsNotes: string[] = [];
  private icsHandled = new Set<string>();
  // The Calendar sync card's last word (a refresh summary or an add
  // failure), shown on the Settings card until the next action there.
  private calSyncMessage = '';
  // Calendar event adds in flight, by uid, claimed synchronously at
  // click time so a double fire cannot apply the same event twice
  // (see the ics-add action). icsHandled alone cannot close that
  // window: it is only marked after the apply await lands, and
  // applyCalendarEvents reads the trip's items once at its start,
  // so two concurrent applies of one event both pass its duplicate
  // check and both save.
  private icsAddInFlight = new Set<string>();
  // Bank statement import (Money view): the last picked CSV's text and
  // the review plan built from it. Parsing and planning save nothing;
  // only the review's Confirm action writes, through
  // applyStatementImport. The currency is the traveler's choice for the
  // whole file, defaulting to the trip's first currency.
  private statementText = '';
  private statementFileName = '';
  private statementPlan: StatementImportPlan | null = null;
  private statementError: string | null = null;
  private statementTripId: string | null = null;
  private statementCurrencyChoice: string | null = null;
  // Document trip import (Home): an itinerary document parsed and
  // waiting on its single review before it becomes a trip. Parsing
  // saves nothing; only the review's Import action writes, through
  // applyDocumentImport. The in flight flag is claimed synchronously
  // at tap time, in the icsAddInFlight style, so a double tap cannot
  // build the same trip twice.
  private docImport: ParsedItineraryDocument | null = null;
  private docImportInFlight = false;
  // The shared text a share target arrival was already parsed for, so a
  // re-render of the receive route does not parse the same share twice.
  private shareParsedKey = '';
  // A trip whose delete is waiting out the undo window: hidden from Home,
  // removed for good when the bar closes (see undo-bar.ts).
  private pendingTripDelete: string | null = null;
  // Home has been through its once per launch check for a trip under way.
  private launchRouted = false;
  // A day the traveler is peeking at from Today (not the real today).
  private dayPreview: { tripId: string; date: string } | null = null;
  // Adjust my day: the open panel, and the last applied change with its undo.
  private adjust: AdjustState | null = null;
  // AI replan on the Adjust my day panel (decisions 0002 and 0003); one mount.
  private aiReplan = new AiReplanController({
    service: new ReplanService({ transport: (createReplanClient()?.functions as import('../services/replan').ReplanTransport | undefined) ?? null, isOnline: () => getPrefs().cloudReplan && (typeof navigator === 'undefined' ? true : navigator.onLine !== false) }),
    listItems: (dayId) => this.repo.listItems(dayId),
    listChecks: (tripId) => this.repo.listChecks(tripId),
    saveItems: async (its) => { for (const it of its) await this.repo.saveItem(it); },
    copy: (t) => copyText(t),
    readClipboard: async () => { try { return (await (navigator as { clipboard?: { readText?: () => Promise<string> } }).clipboard?.readText?.()) ?? null; } catch { return null; } },
    rerender: () => this.render(),
    notice: (t) => flashNotice(t),
  });
  private adjustApplied: (AdjustApplied & { undo: import('../core/reflow').ReflowUndo }) | null = null;
  private adjustOverlay: OverlayHandle | null = null;
  private tripMenuDetach: (() => void) | null = null;
  private journeyMenuDetach: (() => void) | null = null;
  // The Itinerary day to scroll to once it renders.
  private scrollToDay: string | null = null;
  // The country whose Essentials block to scroll to once it renders,
  // named by the country pin's deep link (the essentials route's
  // country segment). Consumed at the end of the same render, after
  // the scroll to top reset, exactly like the day scroll above.
  private scrollToCountry: string | null = null;
  /** Essentials country picker: '' means this trip's countries. */
  private essentialsPick = '';
  /** Print and save: the chosen edition and, for Pick, the ticked sections. */
  private printEdition: PrintEditionId = 'essentials';
  private printCustom: Partial<Record<PrintSectionId, boolean>> = { lost: true, bookings: true };
  private shareIdea: SharedPlaceIdea | null = null;
  // The trip whose day view the traveler asked to see before it starts or
  // after it ends (Preview day one, Look back at the last day).
  private todayPreviewTripId: string | null = null;
  // Files that arrived through the native share extension and are not
  // text the parser can read (a photo, a PDF pass). They are named in
  // the share view; the drain that produced them is one time, so the
  // names are kept here for the life of the view.
  private shareNativeFiles: File[] = [];
  private anchorFormDay: string | null = null;
  private addItemOpenDay: string | null = null;
  // What the traveler typed into a day's add box, kept across the re
  // render that opening the anchor form causes, so the title they typed
  // is still there when the form appears.
  private addTitleDrafts = new Map<string, string>();
  private promoteItemId: string | null = null;
  // Drop is destructive, so its button arms before it applies: the
  // first tap on an item's Drop sets this id and re renders the button
  // in its armed state; only a second tap on that same item's armed
  // button drops it. Any other action clears the arm.
  private dropArmId: string | null = null;
  // The Plan row whose overflow is open (iteration 9): a row's
  // secondary actions (Move to Ideas, Remove from itinerary) live
  // behind its More control, closed by default; this id is the one
  // row showing them. Session only, like the drop arm above.
  private planOverflowId: string | null = null;
  // Itinerary stops the traveler has opened (collapsed is the default).
  private planOpen = new Set<string>();
  // The stop the desktop detail pane is reading; survives a re-render so an armed drop or a promote form stays in view.
  private planDetailSel: string | null = null;
  // Defect 30: the substitute chip's open state on Plan.
  private substituteOpenId: string | null = null;
  private substituteTargetId: string | null = null;
  // Defect 30: the swap arm on Plan (two-tap confirm, like dropArmId).
  private swapArmId: string | null = null;
  // Items with a ticket document in the wallet (their ticket tile reads done).
  private walletItemIds = new Set<string>();
  // Every item of the trip being rendered: ideas suggested for a day can live on another.
  private planAllItems: Item[] = [];
  private planDays: Day[] = [];
  // Bench picks whose daypart prompt the traveler answered "Not sure
  // yet": the prompt collapses to a quiet "Add a time of day" on
  // their card for this session. Session only, like the promote and
  // drop states above; the pick itself is untouched.
  private daypartSkipped = new Set<string>();
  // Group trips: which companion new votes and splits are recorded for.
  // The owner (OWNER_COMPANION_ID, shown as "You") is the default.
  private voteAsCompanionId: string = OWNER_COMPANION_ID;
  // Set by the Money view's "Add companions" action: after the Trip
  // tab renders, scroll its companions card into view once.
  private scrollToCompanions = false;
  // Set by the builder's submit when picks overflowed to the bench:
  // the summary line for the trip just built, shown once at the top of
  // its trip view until the traveler dismisses it. In memory only; a
  // reload simply drops it, the bench items themselves are saved.
  private buildBenchNotice: { tripId: string; line: string } | null = null;
  // Set by the Money view's fx-save when a typed rate was not usable
  // (zero, negative, or non numeric): one plain line in the Exchange
  // rates section saying the previous rate was kept (or that no rate
  // was set). In memory only, cleared by the next fx save or clear,
  // in the same transient notice style as buildBenchNotice above.
  private fxRateNotice: string | null = null;
  // The ECB rate feed seam (money completion): injected so tests can
  // serve a fixture table; the app uses the live ECB documents.
  private ecbFetcher: EcbFetcher;
  // Set by an expense add whose split did not resolve (custom shares
  // that do not add up, percents that do not make 100): one plain
  // line in the Expenses section. In memory only, like fxRateNotice.
  private expenseError: string | null = null;
  // Set by a Tomorrow pack resolve that kept and flagged bookings on
  // the losing option: the notice naming them, shown in the pack area
  // for that trip and day until a later pack resolve replaces it.
  // In memory only, like buildBenchNotice.
  private packFlaggedNotice: { tripId: string; dayId: string; line: string } | null = null;
  // Pack resolves currently in flight, by branch id: a second click
  // on a stale pack card while the first resolve is still saving is
  // dropped synchronously, before any await can interleave it.
  private packResolveInFlight = new Set<string>();
  // Running late reflows currently in flight, by day id: a second tap
  // while the first reflow is still saving is dropped synchronously,
  // before any await can interleave it and double log the events or
  // double record the undo entry.
  private runningLateInFlight = new Set<string>();
  // The exact undo records of branch resolutions applied this session,
  // keyed by trip, day, and branch: a resolution can be swapped only
  // from its record (core swapBranchResolution), the same session only
  // standard as the stay longer and disruption undos above. A branch
  // with no record here (it may have been resolved in an earlier
  // session, or selected in Plan, which writes the selection only and
  // keeps no record) is not offered a swap, and the recap says no
  // exact undo record is available instead.
  private branchResolutionUndo = new Map<string, BranchResolutionUndo>();
  // Weather pivot session state (core/pivot.ts), keyed by branch id:
  // the fork's phase and front side, the forecast snapshots fetched
  // for it this session (the settling rule compares updates across
  // time, so they accumulate), the titles of bookings its resolution
  // kept and flagged, and a transient notice (a refused undo's
  // reason). Session only, like the branch undo records above: a
  // reload derives the state from the branch record itself, and a
  // resolution from an earlier session offers no undo, since its
  // moment was never recorded.
  private pivotStates = new Map<string, PivotState>();
  private pivotSnapshots = new Map<string, HourlyForecastSnapshot[]>();
  private pivotFlagged = new Map<string, string[]>();
  private pivotNotices = new Map<string, string>();
  // The last refused branch swap's reason, keyed by trip, day, and
  // branch: a refused swap surfaces its reason in the recap prompt
  // (and the pack notice) on the re render, instead of silently
  // re rendering with no trace of why nothing happened.
  private branchSwapNotice: { tripId: string; dayId: string; branchId: string; line: string } | null = null;
  private lateMessage = '';
  // The trip and day the running late message belongs to: it renders
  // only on that day's Today view, never on another trip's.
  private lateMessageTripId: string | null = null;
  private lateMessageDayId: string | null = null;
  // The anchor the Now screen displayed when the traveler tapped
  // This went wrong, remembered across the re render that leaving
  // low power causes: Today's detail view opens on exactly this
  // item (detailItemForWentWrong), not on a fresh next derivation.
  // Consumed by the first Today render that resolves it.
  private wentWrongItemId: string | null = null;
  // The last hash rendered, so an action re render on the same route
  // keeps the traveler's scroll position instead of jumping to the top.
  private lastHash = '';
  // Scroll position per history entry, so returning lands where you left.
  private scrollByEntry = new Map<string, number>();
  private entryKey: string | null = null;
  private entryCounter = 0;
  // The default travel time provider is OSRM routing over OpenStreetMap
  // data (free sources first). It only answers through the seam when
  // both ends of a leg resolve to catalog coordinates; every other leg
  // resolves to unknown, never a guess.
  private travelTime = createDefaultTravelTimeProvider();
  // The day route service (parity build step 2): OSRM routed lines
  // and tables for the day map, cached on device by stop sequence.
  private dayRoute: DayRouteService = createDefaultDayRouteService();
  // Walking routes for the step by step guide: the same free router, its foot profile.
  private walkRoute: DayRouteService = new DayRouteService((url, init) => fetch(url, init), {
    baseUrl: OSRM_DEFAULT_BASE_URL.replace(/routed-car$/, 'routed-foot'),
  });
  // Walking routes for Adjust my day. The public foot routing server answers
  // on the "driving" path segment; the profile is chosen by the host.
  private footRoute: DayRouteService = new DayRouteService((url, init) => fetch(url, init), {
    baseUrl: 'https://routing.openstreetmap.de/routed-foot',
  });
  // The forecast provider behind the weather seam: the geography
  // routed composite (services/weather.ts RoutedForecastProvider),
  // which serves US days from the National Weather Service and every
  // other day, plus any NWS failure, from Open-Meteo. One instance
  // for the app, so its per place and date cache is shared by the
  // Today and Plan headers. Keep it simple pauses its fetching
  // through the provider's own isPaused check, read from the device
  // local setting at call time.
  private forecast = new RoutedForecastProvider(undefined, {
    isPaused: () => isKeepItSimpleEnabled(),
    lastGood: new LastGoodForecastStore(typeof localStorage !== 'undefined' ? localStorage : null),
  });
  // Public holidays by country and year (Nager.Date, free, no key):
  // one instance so its per country and year cache is shared across
  // the day cards of a render.
  private holidays = new NagerHolidayProvider(undefined, { storage: typeof localStorage !== 'undefined' ? localStorage : null });
  // GTFS transit feeds for the registry cities (services/gtfs-feed.ts):
  // one instance so a city's feed is fetched once per session.
  private transit = new GtfsFeedService(undefined, {
    onError: (message) => getErrorLog().record('error', new Error(message), 'transit'),
  });
  // Live transit (open GTFS Realtime feeds). The web build reads only feeds a
  // browser may fetch; the native build reads all of them.
  private liveTransit = new LiveTransitService((url, init) => fetch(url, init), Capacitor.isNativePlatform());
  /** Minutes a live feed says today's transit is running late, per day id. */
  private liveDelayByDay = new Map<string, number>();
  // The last stay longer reflow applied on Today, so it can be undone
  // exactly (undoReflow) from the same view.
  private stayUndo: { tripId: string; dayId: string; undo: ReflowUndo; historyId?: string } | null =
    null;
  // The last disruption applied on Today, with its exact undo record.
  private disruptionUndo: {
    tripId: string;
    dayId: string;
    undo: ReflowUndo;
    historyId?: string;
  } | null = null;
  // The change reviews of the last applied stay longer and disruption,
  // kept beside their undo records so the applied state renders with
  // the same summary language the proposal showed. Session only.
  private stayAppliedReview: ChangeReview | null = null;
  private disruptionAppliedReview: ChangeReview | null = null;
  // Freed time refill offers from the last applied cancellation on a
  // day, and the one placement made from them (the offers are
  // alternatives for the one freed span, so at most one placement).
  // Session only, scoped to their trip and day like disruptionUndo,
  // and cleared whenever disruptionUndo is cleared.
  private disruptionRefill: { tripId: string; dayId: string; offers: RefillOffer[] } | null =
    null;
  private disruptionRefillPlaced: {
    tripId: string;
    dayId: string;
    itemId: string;
    title: string;
    startMin: number;
    endMin: number;
    undo: RefillPlacementUndo;
  } | null = null;
  // The last weather swap applied on Today, with its exact undo
  // record and the applied state's change review, session only,
  // scoped to its trip and day like disruptionUndo above.
  private weatherSwapUndo: {
    tripId: string;
    dayId: string;
    undo: WeatherSwapUndo;
  } | null = null;
  private weatherSwapAppliedReview: ChangeReview | null = null;
  // The last undo on a day that skipped items (edited since the
  // change was applied): one plain line naming what was left as it
  // is, shown on that day in Today and on its Plan card until the
  // next undo on the day replaces or clears it. In memory only, in
  // the buildBenchNotice style.
  private undoSkipNotice: { tripId: string; dayId: string; line: string } | null = null;
  // The album view's private content toggle: private items and their
  // photos stay out of the book until the traveler includes them.
  private albumIncludePrivate = false;
  // The exports view's Share my itinerary selections, per trip. The
  // family preset is the pre filled default; any toggle change is kept
  // across the re renders the controls themselves cause.
  private shareSelections = new Map<string, ShareSelection>();
  // The exports view's Safety buddy "Hide booking references" checkbox,
  // per trip. Unchecked by default: the buddy edition carries references
  // unless the traveler turns this on for that trip. Session only, like
  // the share selections above; it feeds the on card preview, the
  // Google Docs file, and the buddy live link payload alike.
  private buddyStripSelections = new Map<string, boolean>();
  // The exports view's edition share command failure notice: one plain
  // line shown beside the edition's Create / Revoke button on the next
  // render, naming that nothing was created or revoked and the action
  // can be retried, or that the edition was withheld for safety. Session
  // only, cleared by the next successful command on the same trip.
  private editionShareNotice: { tripId: string; line: string } | null = null;
  // Edition share creates in flight, keyed by trip id and edition
  // kind, claimed synchronously at activation time so a double fire
  // cannot create two live links for one edition (see the
  // edition-share-create action).
  private editionShareInFlight = new Set<string>();
  // The exports view's emergency contacts card: the contact whose edit
  // form is open, if any. Session only; the contacts themselves are in
  // the store through the repo.
  private editingEmergencyContactId: string | null = null;
  // Startup flow session state (first launch, no trip yet): the current
  // screen, the catalog picks tapped on screen 4, and how many bookings
  // the paste path has found this session. Session only; everything
  // real is in the store through services/startup-flow.ts.
  private startupStep: StartupStep = 'start';
  private startupPickedIds = new Set<string>();
  // Defect 3 fix: when set, the post-startup sign-up-vs-sign-in screen
  // renders for this trip instead of navigating to Today. Cleared when
  // the traveler signs in, signs up, or skips.
  private postStartupTripId: string | null = null;
  private startupFoundCount = 0;
  private startupPasteAttempted = false;
  private startupNote = '';

  // fix/apply-actions-double-submit: in-flight guards for apply
  // actions that previously had none. Each is claimed synchronously
  // on the first activation and released in finally when the apply
  // settles, so a double tap is dropped before any await can
  // interleave it.
  private stayApplyInFlight = false;
  private disruptionApplyInFlight = false;
  private weatherSwapApplyInFlight = false;
  // Refill adds in flight, by offer item id, in the icsAddInFlight style.
  private refillAddInFlight = new Set<string>();

  constructor(
    root: HTMLElement,
    repo: Repo,
    parser: ParseService,
    locate: LocateService,
    notifyService: NotifyService,
    vault: VaultService,
    account: AccountSyncController | null = null,
    pushShare: PushShareService | null = null,
    collab: CollaborationService | null = null,
    feedback: FeedbackService | null = null,
    ecbFetcher: EcbFetcher = fetchEcbText,
    recovery: SqliteRecoveryInfo | null = null,
    proController: ProController | null = null,
    forecast: RoutedForecastProvider | null = null,
  ) {
    this.root = root;
    loadPrefs();
    applyDisplayPrefs();
    loadEnergyScale();
    loadHome();
    // The walking backpacker hops when tapped. A little treat, nothing depends on it.
    root.addEventListener?.('click', (ev) => {
      const walker = (ev.target as Element | null)?.closest?.('.journey__walker');
      if (!walker) return;
      walker.classList.remove('journey__walker--hop');
      void (walker as HTMLElement).offsetWidth;
      walker.classList.add('journey__walker--hop');
      const quips = ['Onward!', 'Snack break soon?', 'Best day ever, probably.', 'I packed light. Mostly.', 'Are we there yet? Kidding.', 'Nice shoes, by the way.'];
      flashNotice(quips[Math.floor(Math.random() * quips.length)] as string);
    });
    setProfileAdoptedHandler((p) => void this.applyAdoptedProfile(p));
    this.repo = repo;
    this.parser = parser;
    this.locate = locate;
    this.notifyService = notifyService;
    this.vault = vault;
    this.account = account;
    this.pushShare = pushShare;
    this.collab = collab;
    this.feedback = feedback;
    this.ecbFetcher = ecbFetcher;
    this.recoveryNotice = recovery;
    this.proController = proController ?? null;
    // Forecast provider override (tests inject a mock); when null the
    // field initializer's routed provider stands, unchanged.
    if (forecast !== null) this.forecast = forecast;
    if (typeof root.addEventListener === 'function') this.wireSwipeRows();
    if (typeof root.addEventListener === 'function') attachPeek(root);
    if (typeof root.addEventListener === 'function') this.wireFxAutoSave();
    if (typeof root.addEventListener === 'function') attachCompleteMotion(root);
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('toggle', (e) => {
        const d = e.target as HTMLDetailsElement | null;
        if (!d?.classList?.contains('day-bench')) return;
        const id = d.dataset.day ?? '';
        if (d.open) this.benchOpen.add(id);
        else this.benchOpen.delete(id);
      }, true);
    }
    if (typeof root.addEventListener === 'function') {
      // A light tick under the thumb when switching tabs (native only).
      root.addEventListener('click', (e) => {
        // Shared element: the tapped trip's title glides into the trip page header.
        const tripTitle = (e.target as HTMLElement | null)?.closest?.('.trip-row__link')?.querySelector?.('.trip-row__title');
        if (tripTitle) (tripTitle as HTMLElement).style.viewTransitionName = 'trip-title';
        if ((e.target as HTMLElement | null)?.closest?.('.tab-bar__link')) void tickHaptic();
      });
    }
    if (typeof root.addEventListener === 'function') attachDaySwipe(root);
    if (typeof root.addEventListener === 'function') attachDayCollapse(root);
    if (typeof root.addEventListener === 'function') attachStopLadder(root);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') attachScrollBar(window, root, '.plan-bar');
    if (typeof root.addEventListener === 'function') attachShakeUndo(root);
    attachFaceDownQuiet();
    if (typeof root.addEventListener === 'function') attachCardMute(root, () => void this.render());
    if (typeof root.addEventListener === 'function') attachPinchZoom(root);
    if (typeof root.addEventListener === 'function') attachPullDown(root, '[data-action="adjust-open"]');
    // A2: the long press menu on Journey stop cards and Today List
    // rows, through the same helper the trip cards use. actionsFor
    // follows the Plan peek's set (peekActionsFor): a booking, and a
    // stop that is no longer planned, only ever opens; a bench item
    // leads with Put on the day; Remove arms the two step Drop, whose
    // confirm step renders on the stop's Plan row.
    if (typeof root.addEventListener === 'function') {
      this.journeyMenuDetach = attachLongPressMenu(root, {
        rowSelector: 'article.journey__stop[data-item-id], li.day-list__row[data-item-id]',
        affordanceSelector: '[data-stop-more]',
        actionsFor: (row) => {
          const id = row.dataset.itemId ?? '';
          if (!id) return [];
          const item = this.planAllItems.find((i) => i.id === id);
          if (!item) return [];
          const open: LongPressAction = {
            label: 'Open',
            action: () => {
              row.querySelector<HTMLElement>('button.journey__stop-select, button.day-list__row-select')?.click();
            },
          };
          if (item.kind === 'booking' || item.status !== 'planned') return [open];
          const dispatch = (action: string): void => {
            const d = document.createElement('div').dataset;
            d.action = action;
            d.item = id;
            void this.handleAction(d, row);
          };
          const actions: LongPressAction[] = [open];
          if (item.kind === 'bench') {
            actions.push({ label: 'Put on the day', action: () => dispatch('item-promote') });
          } else if (canDemote(item)) {
            actions.push({ label: 'Move to ideas', action: () => dispatch('item-demote') });
          }
          actions.push({ label: 'Remove', danger: true, action: () => dispatch('item-drop') });
          return actions;
        },
      });
    }
    if (typeof root.addEventListener === 'function') attachStopPeek(root, (id) => this.planAllItems.find((i) => i.id === id), {
      days: (id) => {
        const it = this.planAllItems.find((i) => i.id === id);
        return it ? this.planDays.filter((d) => d.tripId === it.tripId).map((d) => ({ id: d.id, label: dateLabel(d.date) })) : [];
      },
      move: (id, dayId) => void this.moveStopToDay(id, dayId),
    });
    if (typeof root.addEventListener === 'function') attachDayDrop(root, (id, dayId) => void this.moveStopToDay(id, dayId));
    if (typeof root.addEventListener === 'function') {
      attachRetimeDrag(root, {
        itemsFor: (id) => {
          const it = this.planAllItems.find((i) => i.id === id);
          return it ? this.planAllItems.filter((i) => i.dayId === it.dayId) : [];
        },
        onCommit: (id, startMin, endMin) => {
          const it = this.planAllItems.find((i) => i.id === id);
          if (!it) return;
          void (async () => {
            await this.repo.saveItemUndoable({ ...it, startMin, endMin }, 'Stop moved');
            await this.render();
          })();
        },
      });
    }
    if (typeof root.addEventListener === 'function') {
      attachReorder(root, '.cut-order > li', '.cut-order__handle', {
        onMove: (row, steps) => {
          const d = row.dataset;
          if (!d.trip || !d.day || !d.item) return;
          void this.moveCutOrder(d.trip, d.day, d.item, steps);
        },
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      // Remember which itinerary stops are open across re-renders. The toggle
      // event does not bubble, so listen in the capture phase.
      document.addEventListener(
        'toggle',
        (e) => {
          const el = e.target as HTMLElement | null;
          if (!el || !el.classList?.contains('plan-row__details')) return;
          const id = el.dataset.item;
          if (!id) return;
          if ((el as HTMLDetailsElement).open) this.planOpen.add(id);
          else this.planOpen.delete(id);
        },
        true,
      );
      attachShortcuts(document, root, () => {
        const tripId = /^#\/trip\/([^/]+)/.exec(location.hash)?.[1];
        if (tripId && !document.querySelector('.capture-sheet')) this.openCapture(tripId, document.activeElement as HTMLElement);
      });
    }
  }

  // The recovery notice card (spec 2.3), built once for both
  // render paths that show it (trips home and Settings) so the two
  // copies can never drift. Existing card/notice classes only, a
  // real heading element, no pure white surface. This must never
  // throw: callers also guard, and on any failure the surfaces
  // render without the card.
  private recoveryNoticeHtml(): string {
    const info = this.recoveryNotice;
    if (!info) return '';
    const when = new Date(info.quarantinedAtISO).toLocaleString();
    const size = info.byteLength + (info.byteLength === 1 ? ' byte' : ' bytes');
    if (info.reason === 'engine-load-failed') {
      return (
        '<section class="card recovery-notice import-notice"><h2>The app could not load the part that reads and saves your trips.</h2>' +
        '<p>Your saved trips are still on this device and nothing was damaged. The app opened empty for this visit only, and anything you change now will not be saved. Closing and reopening the app usually fixes this.</p>' +
        '<p><button class="btn-tertiary" data-action="recovery-dismiss">Dismiss</button></p></section>'
      );
    }
    if (info.reason === 'persist-failed') {
      return (
        '<section class="card recovery-notice import-notice"><h2>Your trips are safe, but saving ran into a problem.</h2>' +
        '<p>Your data opened fine and everything is here. Writing it back failed, usually meaning the device is out of storage, at ' +
        esc(when) +
        '. New changes may not be saved until there is room.</p>' +
        '<p><button class="btn-tertiary" data-action="recovery-dismiss">Dismiss</button></p></section>'
      );
    }
    return (
      '<section class="card recovery-notice import-notice"><h2>Your saved trips could not be read.</h2>' +
      '<p>The saved trip data on this device was damaged and could not be opened, so the app started empty. The damaged data was set aside, not deleted, at ' +
      esc(when) +
      ' (' +
      esc(size) +
      ').</p>' +
      '<p>If you were signed in with sync on, your synced trips will come back on their own. Trips and details that only lived on this device cannot be brought back from inside the app yet.</p>' +
      '<p>The app works normally now.</p>' +
      '<p>If you saved a backup file, open Settings, then Back up your trips, then Restore from a backup file.</p>' +
      '<p><button class="btn-tertiary" data-action="recovery-dismiss">Dismiss</button></p></section>'
    );
  }

  // Guarded accessor for the two render paths: a notice render
  // failure must never break startup or the surface itself.
  private safeRecoveryNoticeHtml(): string {
    try {
      return this.recoveryNoticeHtml();
    } catch {
      return '';
    }
  }

  // The lazy place enrichment service, built on first use: its
  // cache is the repo's device local settings records, so enriched
  // facts persist on this device and never sync.
  private placeEnrichment(): PlaceEnrichmentService {
    if (!this.enrichmentService) {
      this.enrichmentService = new PlaceEnrichmentService({
        cache: {
          get: (candidateId) => this.repo.getPlaceEnrichment(candidateId),
          save: (record) => this.repo.savePlaceEnrichment(record),
        },
      });
    }
    return this.enrichmentService;
  }

  start(): void {
    mountOfflineChip();
    // Chrome restoration listeners (defect 7 fix): every flow that
    // leaves the main UI and returns must restore the full app
    // chrome. The listeners here cover every documented category.
    this.wireResumeListeners();
    // A move between screens cross fades with a small rise (View
    // Transitions API, skipped under reduced motion and where the
    // browser lacks it). Data driven re-renders do not animate.
    let lastHash = location.hash;
    // Tapping the tab you are already on goes back to the top of it. When
    // the tab is showing one of its own sub pages the link navigates to
    // the tab root as usual.
    document.addEventListener('click', (ev) => {
      const link = (ev.target as Element | null)?.closest?.('a.tab-bar__link--active') as HTMLAnchorElement | null;
      if (!link || ev.defaultPrevented) return;
      if (link.getAttribute('href') !== location.hash) return;
      ev.preventDefault();
      window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
    });
    window.addEventListener('hashchange', () => {
      if (this.entryKey !== null) {
        this.scrollByEntry.set(this.entryKey, window.scrollY);
        if (this.scrollByEntry.size > 60) {
          const oldest = this.scrollByEntry.keys().next().value;
          if (oldest !== undefined) this.scrollByEntry.delete(oldest);
        }
      }
      document.documentElement.dataset.navDir = navDirection(lastHash, location.hash);
      lastHash = location.hash;
      const doc = document as Document & {
        startViewTransition?: (cb: () => Promise<void>) => {
          ready?: Promise<unknown>;
          finished?: Promise<unknown>;
          updateCallbackDone?: Promise<unknown>;
        };
      };
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (typeof doc.startViewTransition === 'function' && !reduced) {
        const transition = doc.startViewTransition(() => this.render());
        // A quick second tap skips the first transition, which rejects
        // its promises with an AbortError. The skip is harmless (the
        // render still ran), so never let it surface as an unhandled
        // rejection.
        const quiet = (): void => undefined;
        transition?.ready?.catch(quiet);
        transition?.finished?.catch(quiet);
        transition?.updateCallbackDone?.catch(quiet);
      } else {
        void this.render();
      }
    });
    void this.render();
    void this.syncProfile();
    window.addEventListener('online', () => void this.syncProfile());
    window.addEventListener('online', () => void this.aiReplan.retryWaiting());
    setInterval(() => void this.aiReplan.retryWaiting(), 60_000);
    this.account?.onAuthStateChange(() => void this.syncProfile());
    // Push taps and universal links land on in app routes: a day
    // snapshot link (/d/<token>) opens the read only snapshot view, a
    // push data route (/trip/<id>) opens the trip. Native only; the
    // shared client package no-ops on web, and a failure here must
    // never break startup.
    if (this.pushShare) {
      const routes = {
        '/d/': (path: string) => {
          location.hash = '#/d/' + path.slice(3);
        },
        '/trip/': (path: string) => {
          location.hash = '#' + path;
        },
        // The native share extension opens the app on this route
        // after depositing its files in the share inbox.
        '/share-target': () => {
          location.hash = '#/share-target';
        },
      };
      void onAppUrlOpen(routes).catch(() => undefined);
      void onNotificationRoute(routes).catch(() => undefined);
    }
    // Calendar sync refreshes on app open, in the background: a slow
    // or dead feed must never delay the first screen. Proposals it
    // files are persisted, so they are waiting on the trip page and
    // in Settings whenever the traveler gets there; the re render
    // only saves them a trip when they are already looking.
    this.refreshCalendarFeedsInBackground();
    // The widget bridge refresh rides app open the same way: the
    // native widgets read what this publishes, and a failure here
    // must never delay or break the first screen.
    this.republishGlance();
  }

  // Background calendar refresh. Also run after a trip is created or imported, so an event that was
  // filed in the inbox before its trip existed is offered to the new trip without waiting for a
  // feed change or the next app open.
  private refreshCalendarFeedsInBackground(): void {
    void (async () => {
      try {
        const svc = this.repo.calendarSync();
        if ((await svc.listFeeds()).length === 0) return;
        const trips = await this.repo.listTrips();
        await svc.refreshAll(trips);
        await this.render();
      } catch {
        // A failed background refresh is recorded on the feed itself (lastError); never breaks the app.
      }
    })();
  }

  private route(): string[] {
    return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  }

  /**
   * Keep it simple's pauses, applied from the device local setting
   * on every render, so every toggle path (the Now screen switch,
   * the Today quick bar, a fresh launch with the mode left on) lands
   * on the same state: account sync attempts pause in the syncing
   * store, and the Tonight registry stops checking its sources.
   * Forecast fetching pauses inside the provider itself. Idempotent:
   * setting the same pause state again changes nothing.
   */
  private applyKeepItSimplePauses(): void {
    const on = isKeepItSimpleEnabled();
    this.account?.setSyncPaused(on);
    tonightRegistry.setPaused(on);
  }

  private lastTripId: string | null = null;
  /** Which export cards the traveler has open, kept across the re-renders their choices cause. */
  private exportsOpen = new Set<string>();
  /** Day ids whose folded Ideas the traveler opened. */
  private benchOpen = new Set<string>();
  private safetyCopyDeclined = false;

  async render(): Promise<void> {
    this.renderSeq++;
    const renderSeqAtEntry = this.renderSeq;
    this.applyKeepItSimplePauses();
    // Every mutation path (edits, reflows, sync pulls, trip
    // changes) ends in a render, and the repo already reflects the
    // change by the time render runs: republishing here keeps the
    // home screen widgets in step with the app during a session,
    // not only at the next launch.
    this.republishGlance();
    for (const m of this.mounts) m.destroy();
    this.mounts = [];
    const parts = this.route();
    if (parts[0] === 'trip' && parts[1]) this.lastTripId = parts[1];
    if (parts[0] === 'trip' && parts[1]) this.mounts.push(mountTripTint(this.root, parts[1]));
    if (parts[0] === 'trip' && parts[1]) void this.repo.getTrip(parts[1]).then((t) => updateSpine(t ?? null), () => undefined);
    else updateSpine(null);
    if (parts[0] === 'trip' && parts[1] && !this.dedupedTripIds.has(parts[1])) {
      const tripIdForDedupe = parts[1];
      this.dedupedTripIds.add(tripIdForDedupe);
      void (async () => {
        try {
          const { dedupeImportedItems } = await import('../parse/apply-plan');
          const removed = await dedupeImportedItems(this.repo, tripIdForDedupe);
          if (removed > 0) {
            this.dedupeNotice = {
              tripId: tripIdForDedupe,
              line: 'Removed ' + removed + ' duplicate ' + (removed === 1 ? 'copy' : 'copies') + ' left over from importing the same itinerary more than once.',
            };
            await this.render();
          }
        } catch {
          // A cleanup failure never takes the surface down.
        }
      })();
    }
    if (!(parts[0] === 'trip' && parts[2] === 'today')) {
      // Fog of war records only while Today is open: leaving the
      // route stops any running track recording.
      void import('../services/track-recording')
        .then((m) => m.stopRecording())
        .catch(() => undefined);
      this.dayPreview = null;
      // A look at the day view outside the trip lasts only while you are
      // on Today: leaving it and coming back shows the overview again.
      this.todayPreviewTripId = null;
      this.adjust = null;
      this.adjustApplied = null;
    }
    // The weather backdrop belongs to Today and the Itinerary only.
    if (!(parts[0] === 'trip' && (!parts[2] || parts[2] === 'today'))) clearWeather();
    paintFirstSkeleton(this.root, parts);
    if (parts[0] === 'welcome') {
      this.renderOnboarding();
    } else if (parts.length === 0 && shouldShowOnboarding()) {
      // First run on a fresh install: the walkthrough stands in
      // for the (empty) home screen until it is finished or
      // skipped. It marks itself seen, and this branch stops
      // firing; an install with trips is never interrupted. The
      // trip check awaits, so the entry generation is re checked
      // after it: a newer render that started meanwhile owns the
      // screen and this one writes nothing.
      const trips = await this.repo.listTrips();
      if (renderSeqAtEntry !== this.renderSeq) return;
      if (trips.length === 0) {
        this.renderOnboarding();
      } else {
        await this.renderHome();
      }
    } else if (parts[0] === 'f' && parts[1]) {
      // A family link: no account, no stored data; the link carries everything.
      try {
        const payload = await decodeFamilyPayload(decodeURIComponent(parts.slice(1).join('/')));
        if (renderSeqAtEntry !== this.renderSeq) return;
        this.root.innerHTML = familyViewHtml(payload, Date.now());
      } catch {
        this.root.innerHTML = familyErrorHtml();
      }
    } else if (parts[0] === 'l' && parts[1]) {
      // A location link: no account, nothing stored; the snapshot rides in the link.
      try {
        const payload = validateLocationPayload(await decodeJsonFragment(decodeURIComponent(parts.slice(1).join('/'))));
        if (renderSeqAtEntry !== this.renderSeq) return;
        this.root.innerHTML = locationViewHtml(payload, Date.now());
      } catch {
        this.root.innerHTML = locationErrorHtml();
      }
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'go' && parts[3]) {
      await this.renderNavigate(parts[1], parts[3]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'arrive') {
      const trip = await this.repo.getTrip(parts[1]);
      if (!trip) {
        this.root.innerHTML = notFoundHtml('trip');
      } else {
        const days = await this.repo.listDays(trip.id);
        const items = await this.repo.listTripItems(trip.id);
        const active = this.arrivals().active(trip.id);
        const arrivalList = scheduledArrivals(trip, days, items);
        const nowMs = Date.now();
        const pick =
          active ??
          [...arrivalList].filter((a) => a.atMs <= nowMs).sort((a, b) => b.atMs - a.atMs)[0] ??
          arrivalList[0];
        if (!pick) {
          this.root.innerHTML = notFoundHtml('trip');
        } else {
          const hotel = items
            .filter((i) => i.kind === 'booking' && i.booking?.subtype === 'hotel' && i.booking.address && cityForDay(days.find((d) => d.id === i.dayId) as Day, items.filter((x) => x.dayId === i.dayId))?.city.toLowerCase() === pick.city.toLowerCase())
            .sort((a, b) => a.sortOrder - b.sortOrder)[0];
          const p = await this.measuredPosition(true);
          const cards = buildArrivalCards({
            tripId: trip.id,
            city: pick.city,
            guide: await this.repo.listGuideNotes(trip.id),
            fix: p ? { lat: p.lat, lng: p.lng } : null,
            now: new Date(),
            dateIso: todayIso(),
            stay: hotel?.booking ? { title: hotel.title, address: hotel.booking.address } : null,
            directionsUrl: (q) => this.locate.directionsUrl(q),
            extraPoints: this.cityPoints(days, items, pick.city),
          });
          if (renderSeqAtEntry !== this.renderSeq) return;
          this.root.innerHTML = arrivalStackHtml(pick.city, trip.id, cards);
          this.mounts.push(mountArrivalStack(this.root));
        }
      }
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'family') {
      const trip = await this.repo.getTrip(parts[1]);
      if (!trip) {
        this.root.innerHTML = notFoundHtml('trip');
      } else {
        mountFamilyBuilder(this.root, {
          trip,
          days: await this.repo.listDays(trip.id),
          items: await this.repo.listTripItems(trip.id),
          storage: profileStore(),
          // A native wrapper's own address (capacitor://) means nothing to family:
          // use the hosted web build's address when one is configured.
          baseUrl: /^https?:$/.test(location.protocol)
            ? location.origin + location.pathname
            : String((import.meta as { env?: Record<string, string> }).env?.VITE_PUBLIC_APP_URL ?? location.origin + location.pathname),
        });
      }
    } else if (parts[0] === 'passport') {
      await this.renderPassportBook();
    } else if (parts[0] === 'traveler') {
      this.renderTravelerSetup();
    } else if (parts[0] === 'glance') {
      await this.renderGlance();
    } else if (this.postStartupTripId && parts.length === 0) {
      await this.renderPostStartupAuth();
    } else if (parts[0] === 'start') {
      await this.renderStartup();
    } else if (parts[0] === 'build') {
      await this.renderBuilder();
    } else if (parts[0] === 'settings') {
      await this.renderSettings();
    } else if (parts[0] === 'd' && parts[1]) {
      await this.renderDaySnapshot(parts[1]);
    } else if (parts[0] === 'share' && parts[1]) {
      await this.renderShare(parts[1]);
    } else if (parts[0] === 'share-target') {
      await this.renderShareTarget();
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'today') {
      await this.renderToday(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'checks') {
      await this.renderChecks(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'vault') {
      await this.renderVault(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'wallet') {
      await this.renderWallet(parts[1], parts[3] ?? null);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'postcards') {
      await this.renderPostcards(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'book') {
      await this.renderTripBook(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'wrapped') {
      await this.renderWrapped(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'readiness' && parts[3]) {
      await this.renderReadinessFamily(parts[1], parts[3] as ReadinessFamily);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'essentials') {
      await this.renderEssentials(parts[1], parts[3] ?? null);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'exports') {
      await this.renderExports(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'money') {
      await this.renderMoney(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'album') {
      await this.renderAlbum(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'trails') {
      await this.renderTrails(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'footprint') {
      await this.renderFootprint(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'learn') {
      await this.renderLearn(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'highlights') {
      await this.renderHighlights(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'discover') {
      await this.renderDiscover(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'packing') {
      await this.renderPacking(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'import') {
      await this.renderAddImport(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'guide') {
      await this.renderGuide(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'kit') {
      await this.renderKit(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'trip') {
      await this.renderTripHub(parts[1]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'ticket' && parts[3]) {
      await this.renderTicket(parts[1], parts[3]);
    } else if (parts[0] === 'trip' && parts[1] && parts[2] === 'offline') {
      // The arrival card's "Save an offline map" lands on the Offline pack section itself.
      await this.renderTrip(parts[1]);
      // The page keeps filling in after the first render (map, cards), so settle on the section a few times.
      const toPack = () => this.root.querySelector<HTMLElement>('.offline-pack')?.scrollIntoView?.({ behavior: 'auto', block: 'start' });
      toPack();
      for (const ms of [250, 700, 1500]) setTimeout(() => { if (location.hash.endsWith('/offline')) toPack(); }, ms);
    } else if (parts[0] === 'trip' && parts[1]) {
      await this.renderTrip(parts[1]);
    } else {
      await this.renderHome();
    }
    hydrateVoices(this.root);
    if (location.hash !== this.lastHash) {
      this.lastHash = location.hash;
      // Coming back lands where you left: a history entry visited before
      // keeps its scroll position; a fresh navigation starts at the top.
      const hasHistory = typeof history !== 'undefined';
      const key = hasHistory ? (history.state as { k?: string } | null)?.k : undefined;
      const saved = key !== undefined ? this.scrollByEntry.get(key) : undefined;
      if (key !== undefined && saved !== undefined) {
        this.entryKey = key;
        window.scrollTo(0, saved);
      } else {
        window.scrollTo(0, 0);
        this.entryKey = 'e' + ++this.entryCounter + '-' + Math.random().toString(36).slice(2, 7);
        try {
          if (hasHistory) history.replaceState({ ...(history.state ?? {}), k: this.entryKey }, '');
        } catch {
          /* a sandboxed frame; the entry just starts at the top next time */
        }
      }
    }
    if (this.scrollToDay) {
      const id = this.scrollToDay;
      this.scrollToDay = null;
      document.getElementById('day-' + id)?.scrollIntoView({ behavior: preferredScrollBehavior() });
    }
    if (this.scrollToCountry) {
      const wanted = countryKey(this.scrollToCountry);
      this.scrollToCountry = null;
      if (wanted) {
        // The named country's own block on the Essentials page: its
        // safety section when it has one, else its entry card (both
        // carry the country as a data attribute, and the safety
        // section stands first in the page). The fold is the
        // countryKey one, so a pin's spelling and the content's
        // spelling meet ('Turkey' the pin, 'Türkiye' the content).
        const target = Array.from(this.root.querySelectorAll('[data-country]')).find(
          (el) => countryKey((el as HTMLElement).dataset.country ?? '') === wanted,
        );
        target?.scrollIntoView({ behavior: preferredScrollBehavior() });
      }
    }
  }

  // Swipe shortcuts for list rows. Rows are built in several places (HTML
  // strings and DOM mounts), so the gesture attaches lazily the first time
  // a pointer reaches a row. The row's own buttons stay as the keyboard
  // and screen reader path; the swipe just presses them.
  // The capture box: see ui/capture.ts. It only routes; the existing paste
  // box and search do the real work, so every safeguard on them still applies.
  private openCapture(tripId: string, opener: HTMLElement): void {
    const host = document.createElement('div');
    host.innerHTML = captureSheetHtml();
    const sheet = host.firstElementChild as HTMLElement;
    document.body.appendChild(sheet);
    const text = sheet.querySelector('.capture-sheet__text') as HTMLTextAreaElement;
    const go = sheet.querySelector('.capture-sheet__go') as HTMLButtonElement;
    const note = sheet.querySelector('.capture-sheet__note') as HTMLElement;
    let overlay: { close: () => void } | null = null;
    const close = (): void => {
      sheet.remove();
      overlay?.close();
    };
    overlay = attachOverlayBehavior(sheet, { onClose: close, opener, initialFocus: text });
    text.addEventListener('input', () => {
      const value = text.value.trim();
      go.disabled = value.length === 0;
      if (!value) {
        note.textContent = '';
        return;
      }
      const kind = classifyCapture(value);
      go.textContent = kind === 'booking' ? CAPTURE_STRINGS.bookingGo : CAPTURE_STRINGS.searchGo;
      note.textContent = kind === 'booking' ? CAPTURE_STRINGS.bookingNote : CAPTURE_STRINGS.searchNote;
    });
    wireCaptureExtras(sheet, text, note);
    // The photo control follows the extras pattern: it is rendered
    // hidden and revealed only when this device can read text from
    // a photo, so a device that cannot is never offered the button.
    // The availability check on selection below stays, as does its
    // plain note, for any path that still reaches it.
    const photoControl = sheet.querySelector('.capture-sheet__photo') as HTMLElement | null;
    if (photoControl && new BrowserPhotoTextReader().available()) photoControl.hidden = false;
    sheet.querySelector('.capture-sheet__photo-input')?.addEventListener('change', (ev) => {
      const file = (ev.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new BrowserPhotoTextReader();
      if (!reader.available()) {
        note.textContent = 'This device cannot read text from a photo yet. Open the photo, use your phone\'s copy text, and paste it here.';
        return;
      }
      note.textContent = 'Reading the photo...';
      void reader.read(file).then(
        (found) => {
          if (!found.trim()) {
            note.textContent = 'No text found in that photo. Try a closer, brighter shot.';
            return;
          }
          text.value = found;
          text.dispatchEvent(new Event('input'));
          note.textContent = 'Check the words below. You will review everything before anything is added.';
        },
        () => {
          note.textContent = 'That photo could not be read. Try again, or paste the text.';
        },
      );
    });
    sheet.querySelector('.capture-sheet__close')?.addEventListener('click', close);
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) close();
    });
    go.addEventListener('click', () => {
      const value = text.value.trim();
      if (!value) return;
      const kind = classifyCapture(value);
      close();
      location.hash = kind === 'booking' ? '#/trip/' + tripId + '/import' : '#/trip/' + tripId;
      this.fillWhenReady(kind === 'booking' ? '#paste-box' : '.search__input', value);
    });
  }

  // After navigating, wait for the target field to exist, then fill it.
  private fillWhenReady(selector: string, value: string): void {
    let tries = 0;
    const tick = (): void => {
      const field = this.root.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null;
      if (field) {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.scrollIntoView?.({ block: 'center' });
        field.focus();
        return;
      }
      if (++tries < 30) window.setTimeout(tick, 100);
    };
    window.setTimeout(tick, 100);
  }

  // One undoable change for a whole drag: the same move the Earlier and
  // Later buttons make, applied `steps` times (negative is earlier).
  /** Moves a stop to another day, keeping its time, as one undoable change. Bookings stay put. */
  private async moveStopToDay(itemId: string, dayId: string): Promise<void> {
    const it = this.planAllItems.find((i) => i.id === itemId);
    if (!it || it.kind === 'booking' || it.dayId === dayId) return;
    await this.repo.saveItemUndoable({ ...it, dayId }, 'Stop moved to another day');
    await this.render();
  }

  private async moveCutOrder(tripId: string, dayId: string, itemId: string, steps: number): Promise<void> {
    const original = (await this.repo.listDays(tripId)).find((d) => d.id === dayId);
    if (!original) return;
    const dayItems = await this.repo.listItems(dayId);
    const branches = await this.repo.listBranches(dayId);
    const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visibleItems = visibleUnderBranch(dayItems, selections);
    let day = original;
    const dir = steps < 0 ? -1 : 1;
    for (let i = 0; i < Math.abs(steps); i++) {
      day = moveInCutOrder(day, visibleItems, itemId, dir);
    }
    if (day !== original) await this.repo.saveDayUndoable(day, 'Day order changed');
    await this.render();
  }

  /** Exchange rates commit when you leave a field, like a phone setting. The
   *  Save button still works. Focus is put back on the field you moved to. */
  private wireFxAutoSave(): void {
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLElement | null;
      if (!el?.matches?.('.fx-rate-input, #fx-home, #fx-fee')) return;
      setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const key = active?.id
          ? '#' + active.id
          : active?.classList?.contains('fx-rate-input') && active.dataset.currency
            ? '.fx-rate-input[data-currency="' + active.dataset.currency + '"]'
            : null;
        void this.handleAction({ action: 'fx-save' } as DOMStringMap, el).then(() => {
          if (key) this.root.querySelector<HTMLElement>(key)?.focus();
        });
      }, 0);
    });
  }

  private wireSwipeRows(): void {
    this.root.addEventListener('pointerover', (e) => {
      const row = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        'li.today-checks__item:not(.swipe-row), li.packing__item:not(.swipe-row), li.idea-list__row:not(.swipe-row), li.plan-row:not(.swipe-row)',
      );
      if (!row) return;
      const press = (sel: string) => () => row.querySelector<HTMLButtonElement>(sel)?.click();
      const mirror = readHand() === 'left';
      if (row.classList.contains('idea-list__row')) {
        attachSwipe(row, { onRight: press('.idea-list__add'), mirror });
      } else if (row.classList.contains('packing__item')) {
        attachSwipe(row, { onRight: press('.packing__toggle'), onLeft: press('.packing__remove'), mirror });
      } else if (row.classList.contains('plan-row')) {
        // A1: Plan stop rows. The primary swipe performs the row's
        // own primary act (Promote for bench, Done for scheduled; a
        // booking only ever opens). The secondary presses the row's
        // Drop button, arming the two step consequence step, never
        // an instant delete.
        const itemId = row.querySelector<HTMLElement>('.plan-row__details')?.dataset.item ?? '';
        const planned = !row.classList.contains('done') && !row.classList.contains('dropped');
        const isBench = row.classList.contains('plan-row--bench');
        const isBooking = row.classList.contains('plan-row--booking');
        const done = (): void => {
          const d = document.createElement('div').dataset;
          d.action = 'item-done';
          d.item = itemId;
          void this.handleAction(d, row);
        };
        attachSwipe(row, {
          onRight: !planned || isBooking ? undefined : isBench ? press('.bench-place') : done,
          onLeft: row.querySelector('[data-action="item-drop"]') ? press('[data-action="item-drop"]') : undefined,
          mirror,
        });
      } else {
        attachSwipe(row, { onRight: press('.today-checks__complete'), mirror });
      }
    });
  }

  // ---------- Home ----------

  // ---------- Startup flow ----------

  // First launch only: when no trip exists, home is the startup flow
  // (mockups/ui-startup.html). Screens 1 to 4 render through
  // ui/startup.ts; screen 5 is the real Today view, which completing
  // the flow lands on. All writes go through services/startup-flow.ts
  // onto the real parser, catalog, and store machinery.
  private async renderStartup(): Promise<void> {
    const seq = this.renderSeq;
    const trips = await this.repo.listTrips();
    if (seq !== this.renderSeq) return;
    if (!startupFlowActive(trips.length, this.startupStep)) {
      await this.renderHome();
      return;
    }
    // An empty database with a saved copy in the app's own folder usually means the phone cleared
    // the app's storage. Offer the trips back before anything that would start a new one.
    if (trips.length === 0 && !this.safetyCopyDeclined) {
      const fs = await nativeSafetyFs();
      const found = fs ? await findSafetyCopy(fs).catch(() => null) : null;
      if (seq !== this.renderSeq) return;
      if (found) {
        this.root.innerHTML = safetyRestoreHtml(found);
        wireSafetyRestore(this.root, {
          restore: () => restoreSafetyCopy(this.repo.rawStore(), found),
          done: () => void this.render(),
          skip: () => {
            this.safetyCopyDeclined = true;
            void this.render();
          },
        });
        return;
      }
    }
    const trip = trips[0] ?? null;
    const days = trip ? await this.repo.listDays(trip.id) : [];
    if (seq !== this.renderSeq) return;
    const items = trip ? await this.repo.listTripItems(trip.id) : [];
    if (seq !== this.renderSeq) return;
    const city = trip ? primaryCity(trip.destinations, items) : null;
    const candidates = city ? candidatesForCity(city).slice(0, 8) : [];
    this.root.innerHTML = '<main><div id="startup-root"></div></main>';
    const el = this.root.querySelector('#startup-root');
    if (!el) return;
    const go = (step: StartupStep) => {
      this.startupStep = step;
      void this.render();
    };
    const finish = async (pickIds: readonly string[]) => {
      const current = (await this.repo.listTrips())[0];
      if (!current) return;
      const done = await completeStartup(this.repo, current.id, pickIds, AUTHOR);
      this.startupStep = 'start';
      this.startupPickedIds = new Set();
      // Defect 3 fix: after the trip exists, offer sign up versus sign in
      // instead of going straight to Today. The user has gotten value
      // (their trip exists) so now is the right time to offer an account.
      this.postStartupTripId = done.trip.id;
      await this.render();
    };
    this.mounts.push(
      mountStartup(el as HTMLElement, {
        step: this.startupStep,
        trip,
        days,
        items,
        city,
        candidates,
        pickedIds: this.startupPickedIds,
        foundCount: this.startupFoundCount,
        pasteAttempted: this.startupPasteAttempted,
        note: this.startupNote,
        onStart: () => go('add'),
        onSignIn: () => {
          // Defect 3 fix: sign in is no longer offered before the trip exists.
          // This callback is kept for interface compatibility but does nothing
          // during startup. Sign in is offered after the trip is built.
          location.hash = '#/settings';
        },
        onAiImport: () => {
          // The AI route from the startup flow: ensure a trip exists
          // (the import hub writes into it), then land on the import
          // page where the import hub with its AI prompt is the lead.
          void (async () => {
            const made = await ensureStartupTrip(this.repo, AUTHOR);
            this.startupStep = 'start';
            location.hash = '#/trip/' + made.id + '/import';
          })();
        },
        onPaste: (text) => {
          void (async () => {
            if (!text.trim()) {
              this.startupNote = 'Nothing pasted yet. The box is optional: skip for now works too.';
              await this.render();
              return;
            }
            const result = await applyStartupPaste(this.repo, this.parser, text, AUTHOR);
            this.startupPasteAttempted = true;
            this.startupFoundCount += result.applied.items.length;
            this.startupNote = startupPasteNote(result.applied);
            await this.render();
          })();
        },
        onManual: (subtype) => {
          void (async () => {
            const added = await addStartupManualBooking(this.repo, { subtype }, AUTHOR);
            // Manual adds do not touch startupFoundCount: that count is
            // the paste card's badge, and a hand added booking is not a
            // paste find.
            this.startupNote = 'Added: ' + added.item.title + '. Refine its times any time in Plan.';
            await this.render();
          })();
        },
        onSeeAnchors: () => {
          void (async () => {
            await ensureStartupTrip(this.repo, AUTHOR);
            go('anchors');
          })();
        },
        onSkipBookings: () => {
          void (async () => {
            await ensureStartupTrip(this.repo, AUTHOR);
            go('anchors');
          })();
        },
        onPickPlaces: () => go('pick'),
        onAddLater: () => {
          void finish([]);
        },
        onTogglePick: (id) => {
          if (this.startupPickedIds.has(id)) this.startupPickedIds.delete(id);
          else this.startupPickedIds.add(id);
          void this.render();
        },
        onBuildFirstDay: () => {
          void finish([...this.startupPickedIds]);
        },
        onSkipPicks: () => {
          void finish([]);
        },
      }),
    );
  }

  // Defect 3 fix: the post-trip sign-up-vs-sign-in screen. Shown after
  // the startup flow completes and a trip exists. The user has gotten
  // value (their trip is built); now they are offered the choice to
  // sign up or sign in. Skipping goes straight to Today.
  private async renderPostStartupAuth(): Promise<void> {
    const tripId = this.postStartupTripId;
    if (!tripId) {
      await this.renderHome();
      return;
    }
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.postStartupTripId = null;
      await this.renderHome();
      return;
    }
    const account = this.account;
    // If no account system or already signed in, skip straight to Today.
    if (!account || account.currentUser()) {
      this.postStartupTripId = null;
      location.hash = '#/trip/' + tripId + '/today';
      return;
    }

    function esc(text: string): string {
      return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    this.root.innerHTML =
      '<main class="post-startup-auth"><section class="card"><h1>Your trip is ready</h1>' +
      '<p>' + esc(trip.title) + ' is saved on this device.</p>' +
      '<p>Sign up to sync your trip across devices, or sign in if you already have an account.</p>' +
      '<div class="post-startup-auth__forms">' +
      '<form id="post-auth-password" class="password-form"><label>Email ' +
      '<input name="email" type="email" required autocomplete="email" /></label>' +
      '<label>Password <input name="password" type="password" required autocomplete="current-password" /></label>' +
      '<p class="settings-actions"><button type="submit" class="btn-primary" data-signup="1">Sign up</button> ' +
      '<button type="submit" class="btn-secondary">Sign in</button></p></form>' +
      '<form id="post-auth-magic" class="magic-link-form"><label>Email ' +
      '<input name="email" type="email" required autocomplete="email" /></label>' +
      '<button type="submit" class="btn-secondary">Email me a sign in link</button></form>' +
      '<p class="muted">The link signs you in on this device, no password needed.</p>' +
      '<p class="settings-actions"><button type="button" class="btn-secondary" data-action="post-auth-google">Sign in with Google</button> ' +
      '<button type="button" class="btn-secondary" data-action="post-auth-apple">Sign in with Apple</button></p>' +
      '</div>' +
      '<p id="post-auth-message" class="warn"></p>' +
      '<p><button type="button" class="btn-tertiary" data-action="post-auth-skip">Not now</button></p>' +
      '<p class="muted">You can always sign up later in Settings.</p>' +
      '</section></main>';

    const msgEl = this.root.querySelector('#post-auth-message') as HTMLElement;
    const goToTrip = (): void => {
      this.postStartupTripId = null;
      location.hash = '#/trip/' + tripId + '/today';
    };

    // Skip: go straight to Today
    this.root.querySelector('[data-action="post-auth-skip"]')?.addEventListener('click', goToTrip);

    // Password form: sign up is the primary, sign in is the secondary
    const passwordForm = this.root.querySelector('#post-auth-password') as HTMLFormElement | null;
    passwordForm?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void (async () => {
        const data = new FormData(passwordForm);
        const email = String(data.get('email') ?? '');
        const password = String(data.get('password') ?? '');
        const submitter = (ev as SubmitEvent).submitter as HTMLElement | null;
        const signUp = submitter?.dataset.signup === '1';
        try {
          if (signUp) {
            await account.signUpWithPassword(email, password);
            if (account.currentUser()) {
              goToTrip();
              return;
            }
            msgEl.textContent = 'Account created. Check your email to confirm it, then sign in.';
          } else {
            await account.signInWithPassword(email, password);
            goToTrip();
          }
        } catch (e) {
          msgEl.textContent =
            e instanceof Error ? e.message : signUp ? 'The account could not be created.' : 'Sign in failed.';
        }
      })();
    });

    // Magic link form
    const magicForm = this.root.querySelector('#post-auth-magic') as HTMLFormElement | null;
    magicForm?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void (async () => {
        const email = String(new FormData(magicForm).get('email') ?? '');
        try {
          await account.signInWithMagicLink(email);
          msgEl.textContent = 'Check your email for the sign in link.';
        } catch (e) {
          msgEl.textContent = e instanceof Error ? e.message : 'The sign in link could not be sent.';
        }
      })();
    });

    // Google
    this.root.querySelector('[data-action="post-auth-google"]')?.addEventListener('click', () => {
      void (async () => {
        try {
          await account.signInWithGoogle();
          if (account.currentUser()) goToTrip();
        } catch (e) {
          msgEl.textContent = e instanceof Error ? e.message : 'Google sign in could not be started.';
        }
      })();
    });

    // Apple
    this.root.querySelector('[data-action="post-auth-apple"]')?.addEventListener('click', () => {
      void (async () => {
        try {
          await account.signInWithApple();
          if (account.currentUser()) goToTrip();
        } catch (e) {
          msgEl.textContent = e instanceof Error ? e.message : 'Apple sign in could not be started.';
        }
      })();
    });
  }

  private async renderHome(): Promise<void> {
    const seq = this.renderSeq;
    const trips = (await this.repo.listTrips()).filter((t) => t.id !== this.pendingTripDelete);
    if (seq !== this.renderSeq) return;
    // The flow owns home until it finishes, not only until a trip
    // exists: step 2 creates the trip (paste, manual add, skip), and
    // routing on trip count alone bounced those exits straight here,
    // to the trip list, so steps 3 to 5 never rendered.
    if (startupFlowActive(trips.length, this.startupStep)) {
      await this.renderStartup();
      return;
    }
    // QA and proof fixture trips never list on Home (UI phase 3):
    // they are capture and test scaffolding sharing the store.
    const visibleTrips = visibleTripsForHome(trips);
    // Opening the app mid trip lands on Today, once per launch: nobody
    // should have to pick a tab for the obvious next thing. Only when
    // exactly one trip is under way, so there is no guess to get wrong.
    if (!this.launchRouted) {
      this.launchRouted = true;
      const under = visibleTrips.filter((t) => tripStage(t, todayIso()) === 'during');
      if (under.length === 1 && !this.route().length) {
        // The hash change renders Today; Home paints meanwhile, so
        // nothing is ever blank.
        location.hash = '#/trip/' + under[0].id + '/today';
      }
    }
    const GEAR = icon('settings');
    // Real destination covers (iteration 4, item 3): a trip card
    // shows the first ledger photo from the trip's own places under
    // the existing bottom scrim; the color gradient remains only
    // when the trip has no photo at all. The photo credit rides on
    // its own card, in the photo's top corner (iteration 7, shell
    // leg): one pooled line under the whole list left no way to
    // tell which credit belonged to which trip.
    const tripRowList = await Promise.all(
      visibleTrips.map(async (t) => {
        const display = sampleTripDisplay(t);
        const identity = tripIdentity(t);
        let items: Item[] = [];
        try {
          items = await this.repo.listTripItems(t.id);
        } catch {
          items = [];
        }
        const cover = tripCoverPhotoFor(t, items);
        const creditHtml = cover
          ? '<span class="trip-row__credit">Photo: ' + esc(cover.credit + ' · ' + cover.license) + '</span>'
          : '';
        return (
          '<li class="trip-row"><a class="trip-row__link" href="#/trip/' +
          t.id +
          '/today"><span class="trip-row__cover' +
          (cover ? ' trip-row__cover--photo' : ' trip-row__cover--id trip-id--' + identity.pattern) +
          '"' +
          (cover ? '' : ' style="--id-hue:' + identity.hue + ';--id-hue2:' + identity.hue2 + '"') +
          ' aria-hidden="true">' +
          (cover
            ? '<img class="trip-row__cover-img" src="' +
              esc(sizedPhotoRef(cover.imageRef, 960)) +
              '" alt="" loading="lazy" />'
            : '<span class="trip-row__monogram">' + esc(identity.monogram) + '</span>') +
          '</span><span class="trip-row__body"><span class="trip-row__title">' +
          esc(display.title) +
          '</span>' +
          (display.sample ? '<span class="trip-row__sample">Sample trip</span>' : '') +
          '<span class="muted trip-row__meta">' +
          dateLabel(t.startDate) +
          ' to ' +
          dateLabel(t.endDate) +
          ' · ' +
          esc(t.destinations.join(', ')) +
          '</span></span>' +
          creditHtml +
          '<span class="trip-row__chevron" aria-hidden="true">›</span></a>' +
          '<button type="button" class="trip-row__more" data-action="trip-delete-ask" data-trip="' +
          esc(t.id) +
          '" aria-label="Delete ' +
          esc(display.title) +
          '" title="Delete this trip">Delete</button>' +
          '<button type="button" class="trip-row__actions" data-trip-menu="' +
          esc(t.id) +
          '" aria-label="Actions for ' +
          esc(display.title) +
          '" title="Trip actions">Actions</button></li>'
        );
      }),
    );
    if (seq !== this.renderSeq) return;
    const tripRows = tripRowList.join('');
    this.root.innerHTML =
      '<header class="home-head"><h1>' +
      s.appName +
      '</h1><a class="icon-btn" href="#/settings" aria-label="Settings" title="Settings">' +
      GEAR +
      '</a></header><main>' +
      (this.recoveryNoticeDismissed ? '' : this.safeRecoveryNoticeHtml()) +
      (this.docImport ? this.docImportReviewHtml(this.docImport) : '') +
      '<section class="card"><h2>' +
      s.trips +
      '</h2>' +
      (visibleTrips.length ? '<ul class="plain">' + tripRows + '</ul><p class="home-passport"><a href="#/passport">Your passport</a></p>' : emptyStateHtml('no-trips', { showAction: false }) + (shouldOfferSample() ? '<p><button type="button" class="btn-tertiary" data-action="load-fixture">Look around with a sample trip</button></p>' : '')) +
      // The two ways in differ, and the screen says how (iteration
      // 7, shell leg): New trip opens a short form and starts a
      // blank trip; the step by step path is the guided builder,
      // which lays out days from picked cities and places. The
      // guided path carries the primary treatment and the blank
      // path the secondary (iteration 8, shell and review leg):
      // the guided builder is the product's distinctive promise,
      // so the filled style sits on it, not on the blank start.
      '<section class="card" id="past-trips-section"></section>' +
      '<div class="home-create">' +
      // The AI route leads: it is the most accurate way to get a whole
      // trip, so it carries the primary treatment (Dec 5, 2026). It
      // opens the import sheet, where the traveler plans a new trip or
      // converts one they already have.
      '<div class="home-create__path home-create__path--lead"><button class="btn-primary" data-action="doc-import-open">Plan or import with your AI</button>' +
      '<span class="muted home-create__note">Your AI builds the whole trip. Recommended.</span></div>' +
      '<div class="home-create__path"><a class="button btn-secondary" href="#/build">Build step by step</a>' +
      '<span class="muted home-create__note">Pick cities and places.</span></div>' +
      '<div class="home-create__path"><button class="btn-secondary" data-action="new-trip-open">' +
      s.newTrip +
      '</button><span class="muted home-create__note">Just a title and dates.</span></div></div></section>' +
      '<div class="sheet" id="trip-sheet" hidden><div class="sheet__scrim" data-sheet-close></div><div class="sheet__panel" role="dialog" aria-modal="true" aria-label="' +
      s.newTrip +
      '"><div class="sheet__handle" aria-hidden="true"></div><h2>' +
      s.newTrip +
      '</h2><form id="trip-form">' +
      '<label>' +
      s.tripTitle +
      ' <input name="title" required autocomplete="off" /></label>' +
      '<label>' +
      s.startDate +
      ' <input name="start" type="date" required autocomplete="off" /></label>' +
      '<label>' +
      s.endDate +
      ' <input name="end" type="date" required autocomplete="off" /></label>' +
      '<label>' +
      s.destinations +
      ' <input name="destinations" autocomplete="off" /></label>' +
      '<button type="submit" class="btn-primary">' +
      s.createTrip +
      '</button><p id="trip-form-error" class="warn"></p></form><div class="sheet__template"><p class="muted">Or start from a template</p><p><button type="button" data-action="load-fixture">' +
      s.loadFixture +
      '</button></p></div><p><button type="button" class="btn-secondary" data-sheet-close>' +
      s.cancel +
      '</button></p></div></div>' +
      '<div class="sheet" id="doc-import-sheet" hidden><div class="sheet__scrim" data-doc-sheet-close></div><div class="sheet__panel" role="dialog" aria-modal="true" aria-label="Import a trip"><div class="sheet__handle" aria-hidden="true"></div><h2>Import a trip</h2>' +
      importHubHtml() +
      '<p><button type="button" class="btn-secondary" data-doc-sheet-close>' +
      s.cancel +
      '</button></p></div></div></main>';
    mountEmptyDemos(this.root);
    this.bindCommon();
    // B8: trip cards carry the long-press menu with the actions the
    // card already offers (open the trip, delete it), opened from the
    // visible Actions button on the cover. The card's tap through to
    // the trip and its Delete in words button stay exactly as they were.
    const tripListEl = this.root.querySelector('ul.plain') as HTMLElement | null;
    if (tripListEl) {
      this.tripMenuDetach?.();
      this.tripMenuDetach = attachLongPressMenu(tripListEl, {
        rowSelector: 'li.trip-row',
        affordanceSelector: '[data-trip-menu]',
        actionsFor: (row) => {
          const btn = row.querySelector<HTMLElement>('[data-trip-menu]');
          const id = btn?.dataset.tripMenu ?? '';
          if (!id) return [];
          return [
            { label: 'Open trip', action: () => { location.hash = '#/trip/' + id + '/today'; } },
            {
              label: 'Delete',
              danger: true,
              action: () => {
                const d = document.createElement('div').dataset;
                d.action = 'trip-delete-ask';
                d.trip = id;
                void this.handleAction(d, row);
              },
            },
          ];
        },
      });
    }
    // A cover photo that fails to load removes itself, so the card
    // falls back to its gradient instead of a broken image.
    this.root
      .querySelectorAll<HTMLImageElement>('.trip-row__cover-img')
      .forEach((img) => img.addEventListener('error', () => img.remove()));
    const form = this.root.querySelector('#trip-form') as HTMLFormElement | null;
    form?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      // One trip per submit: a second submit while the day saves are
      // in flight would create a duplicate trip (the builder form's
      // guard, applied here too).
      const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement | null;
      if (submitBtn?.disabled) return;
      if (submitBtn) submitBtn.disabled = true;
      void this.createTrip(new FormData(form), form ?? undefined);
    });
    const sheet = this.root.querySelector('#trip-sheet') as HTMLElement | null;
    const panel = this.root.querySelector('.sheet__panel') as HTMLElement | null;
    const openBtn = this.root.querySelector('[data-action="new-trip-open"]') as HTMLElement | null;
    // The sheet claims modal behavior (role dialog, aria-modal),
    // so it keeps the shared contract (ui/modal.ts): focus moves
    // into the panel on open, Tab cycles inside it, Escape
    // closes, and closing returns focus to the New trip button.
    let sheetOverlay: OverlayHandle | null = null;
    const closeSheet = (): void => {
      if (sheet) sheet.hidden = true;
      sheetOverlay?.close();
      sheetOverlay = null;
    };
    openBtn?.addEventListener('click', () => {
      if (!sheet || !panel) return;
      sheet.hidden = false;
      sheetOverlay = attachOverlayBehavior(panel, {
        onClose: closeSheet,
        opener: openBtn,
      });
    });
    this.root.querySelectorAll('[data-sheet-close]').forEach((el) => {
      el.addEventListener('click', closeSheet);
    });
    // The document import sheet keeps the same modal contract as
    // the trip sheet (ui/modal.ts), with its own close attribute so
    // the two sheets never close each other.
    const docSheet = this.root.querySelector('#doc-import-sheet') as HTMLElement | null;
    const docPanel = docSheet?.querySelector('.sheet__panel') as HTMLElement | null;
    const docOpenBtn = this.root.querySelector(
      '[data-action="doc-import-open"]',
    ) as HTMLElement | null;
    let docSheetOverlay: OverlayHandle | null = null;
    const closeDocSheet = (): void => {
      if (docSheet) docSheet.hidden = true;
      docSheetOverlay?.close();
      docSheetOverlay = null;
    };
    docOpenBtn?.addEventListener('click', () => {
      if (!docSheet || !docPanel) return;
      docSheet.hidden = false;
      docSheetOverlay = attachOverlayBehavior(docPanel, {
        onClose: closeDocSheet,
        opener: docOpenBtn,
      });
    });
    this.root.querySelectorAll('[data-doc-sheet-close]').forEach((el) => {
          el.addEventListener('click', closeDocSheet);
        });
        // F2 item 97: Duplicate form handler is on the class (showDuplicateForm).
    // F2: Past trips archive and search
    {
      const archiveMount = this.root.querySelector('#past-trips-section') as HTMLElement | null;
      if (archiveMount) {
        const todayStr = todayIso();
        const pastTrips = visibleTrips
          .filter((t) => t.endDate < todayStr)
          .sort((a, b) => b.endDate.localeCompare(a.endDate));
        if (pastTrips.length > 0) {
          const heading = document.createElement('h2');
          heading.textContent = 'Past trips';
          archiveMount.appendChild(heading);

          const searchBox = document.createElement('input');
          searchBox.type = 'search';
          searchBox.className = 'archive__search';
          searchBox.placeholder = 'Search past trips';
          searchBox.setAttribute('autocomplete', 'off');
          archiveMount.appendChild(searchBox);

          const resultsDiv = document.createElement('div');
          resultsDiv.className = 'archive__results';
          archiveMount.appendChild(resultsDiv);

          const listEl = document.createElement('ul');
          listEl.className = 'plain archive__list';
          for (const t of pastTrips) {
            const li = document.createElement('li');
            li.className = 'archive__row';
            const link = document.createElement('a');
            link.href = '#/trip/' + t.id + '/today';
            link.className = 'archive__link';
            link.textContent = t.title + ' · ' + t.startDate + ' to ' + t.endDate;
            li.appendChild(link);

            // F2 item 97: Duplicate action
            const dupBtn = document.createElement('button');
            dupBtn.type = 'button';
            dupBtn.className = 'btn-secondary archive__duplicate';
            dupBtn.textContent = 'Duplicate';
            dupBtn.addEventListener('click', () => {
              this.showDuplicateForm(t.id, t.title);
            });
            li.appendChild(dupBtn);

            listEl.appendChild(li);
          }
          archiveMount.appendChild(listEl);

          // Search handler
          let archiveIndices: Map<string, ReturnType<typeof buildSearchIndex>> | null = null;
          const buildIndices = async () => {
            if (archiveIndices) return archiveIndices;
            const map = new Map<string, ReturnType<typeof buildSearchIndex>>();
            for (const t of pastTrips) {
              const days = await this.repo.listDays(t.id);
              const items = await this.repo.listTripItems(t.id);
              const checks = await this.repo.listChecks(t.id);
              map.set(t.id, buildSearchIndex(days, items, checks));
            }
            archiveIndices = map;
            return map;
          };
          searchBox.addEventListener('input', async () => {
            const q = searchBox.value.trim();
            resultsDiv.replaceChildren();
            if (!q) return;
            const indices = await buildIndices();
            for (const t of pastTrips) {
              const idx = indices.get(t.id);
              if (!idx) continue;
              const groups = searchTrip(idx, q);
              if (groups.length === 0) continue;
              const tripHead = document.createElement('h3');
              tripHead.textContent = t.title;
              resultsDiv.appendChild(tripHead);
              for (const group of groups) {
                for (const result of group.results) {
                  const p = document.createElement('p');
                  const link = document.createElement('a');
                  link.href = group.dayId
                    ? '#/trip/' + t.id + '/day/' + group.dayId
                    : '#/trip/' + t.id + '/today';
                  link.textContent =
                    result.title +
                    (group.date ? ' (day ' + group.date + ')' : '');
                  p.appendChild(link);
                  resultsDiv.appendChild(p);
                }
              }
            }
          });
        }
      }
    }
    const docError = this.root.querySelector('#doc-import-error') as HTMLElement | null;
    wireImportHub(this.root, {
      repo: this.repo,
      author: AUTHOR,
      onDeduped: (tripId, removed) => {
        this.dedupeNotice = {
          tripId,
          line: 'Removed ' + removed + ' duplicate ' + (removed === 1 ? 'copy' : 'copies') + ' left over from importing the same itinerary more than once.',
        };
      },
      onImported: (tripId) => {
        void playHaptic('done');
        closeDocSheet();
        this.dedupedTripIds.add(tripId);
        location.hash = '#/trip/' + tripId;
      },
      onOtherText: (text) => {
        if (looksLikeTruncatedJson(text)) {
          showCutOffNote(this.root, this.root.querySelector('#doc-import-text') as HTMLTextAreaElement | null);
          return;
        }
        const parsed = parseItineraryDocument(text);
        if (!parsed.startDate || !parsed.endDate) {
          // No trip dates, but a single booking confirmation (a saved .eml, a pasted
          // email) states its own dates: read it with the tier 1 parser and open a
          // trip around those dates with the draft waiting for review.
          void this.tripFromBookingText(text).then((made) => {
            if (made) {
              closeDocSheet();
              return;
            }
            // Nothing readable at all: say so plainly instead of asking for dates.
            if (docError) {
              docError.textContent =
                'No trip dates or bookings were found in that text, so nothing was imported. It needs a date range, dated day headings, or a booking confirmation. Tip: copy our prompt above into your AI and paste its answer here.';
            }
          });
          return;
        }
        this.docImport = parsed;
        closeDocSheet();
        void this.render();
      },
    });
  }

  /** A booking confirmation with no trip around it: tier 1 reads it, a trip is opened over its own
   *  dates, and the draft waits on that trip's review card (nothing is added until Add is tapped). */
  private async tripFromBookingText(text: string): Promise<boolean> {
    const outcome = await this.parser.parse(text);
    const found = [...outcome.bookings, ...outcome.extras];
    if (found.length === 0) return false;
    const dates: string[] = [];
    for (const b of found) {
      try {
        dates.push(tier1BookingDate(b as Parameters<typeof tier1BookingDate>[0]));
        const out = (b as { checkOutDate?: string }).checkOutDate;
        if (out) dates.push(out);
      } catch {
        // a shape with no date contributes none
      }
    }
    const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (valid.length === 0) return false;
    this.parseOutcome = outcome;
    this.parsed = outcome.bookings;
    this.parsedExtras = outcome.extras;
    this.parsedSourceText = text;
    this.parseTripId = null;
    const form = new FormData();
    form.set('title', 'Trip from your booking');
    form.set('start', valid[0]);
    form.set('end', valid[valid.length - 1]);
    form.set('destinations', '');
    await this.createTrip(form);
    return true;
  }

  private async createTrip(data: FormData, form?: HTMLFormElement): Promise<void> {
    const start = String(data.get('start'));
    const end = String(data.get('end'));
    // A reversed range would save a trip with no days at all:
    // daysBetween is a signed difference, so the day loop below
    // would run zero times and land the traveler on the no days
    // page. Refuse it plainly and save nothing; the submit button
    // is re enabled so the dates can be corrected and retried.
    if (daysBetween(start, end) < 0) {
      const errorEl = form?.querySelector('#trip-form-error');
      if (errorEl) {
        errorEl.textContent =
          'The end date is before the start date, so no trip was saved. Fix the dates and try again.';
      }
      const submitBtn = form?.querySelector('button[type="submit"]') as HTMLButtonElement | null;
      if (submitBtn) submitBtn.disabled = false;
      return;
    }
    const trip: Trip = {
      id: newId('trip'),
      title: String(data.get('title')),
      startDate: start,
      endDate: end,
      destinations: String(data.get('destinations') ?? '')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean),
      createdBy: AUTHOR,
      createdAtISO: new Date().toISOString(),
    };
    await this.repo.saveTrip(trip);
    this.refreshCalendarFeedsInBackground();
    const count = Math.min(daysBetween(start, end), 120);
    for (let i = 0; i <= count; i++) {
      await this.repo.saveDay({
        id: newId('day'),
        tripId: trip.id,
        date: addDays(start, i),
        title: '',
        note: '',
      });
    }
    location.hash = '#/trip/' + trip.id;
  }

  // The document import's one review: what the document says the
  // trip is, what was found in it, and what could not be placed,
  // listed plainly. Nothing here is a form: the only actions are
  // Import and Cancel. The unparsed lines are named so the traveler
  // knows they ride along as a note on the first day rather than
  // vanishing.
  private docImportReviewHtml(parsed: ParsedItineraryDocument): string {
    const entryCount = parsed.days.reduce((n, d) => n + d.items.length, 0);
    const notedDayCount = parsed.days.filter((d) => d.notes.length > 0).length;
    let out =
      '<section class="card doc-import"><h2>Import this trip? <span class="import-hub__badge">Beta</span></h2>' +
      '<p class="muted">Read straight from a document, so some notes and details may be missing. For the most complete import, run it through your AI with our prompt and paste the reply.</p>' +
      '<p><strong>' +
      esc(parsed.title) +
      '</strong><br/><span class="muted">' +
      (parsed.startDate ? dateLabel(parsed.startDate) : '') +
      ' to ' +
      (parsed.endDate ? dateLabel(parsed.endDate) : '') +
      (parsed.destinations.length
        ? ' · ' + esc(parsed.destinations.join(', '))
        : '') +
      '</span></p>' +
      '<ul class="plain doc-import__found">' +
      '<li>' +
      parsed.days.length +
      (parsed.days.length === 1 ? ' day' : ' days') +
      ' with entries</li>' +
      '<li>' +
      entryCount +
      (entryCount === 1 ? ' entry' : ' entries') +
      '</li>' +
      '<li>' +
      parsed.bookings.length +
      (parsed.bookings.length === 1 ? ' booking' : ' bookings') +
      ' (flights, stays, and the like, with their references)</li>' +
      (notedDayCount > 0
        ? '<li>Notes carried onto ' +
          notedDayCount +
          (notedDayCount === 1 ? ' day' : ' days') +
          '</li>'
        : '') +
      '</ul>';
    if (parsed.notes.length > 0) {
      out +=
        '<ul class="plain doc-import__notes">' +
        parsed.notes.map((n) => '<li class="muted">' + esc(n) + '</li>').join('') +
        '</ul>';
    }
    if (parsed.unparsed.length > 0) {
      out +=
        '<h3>Not placed</h3><p class="muted">These lines did not fit any day. They are saved as a note on the first day, so nothing is lost.</p><ul class="plain doc-import__unparsed">' +
        parsed.unparsed
          .map(
            (line) =>
              '<li>' + esc(line.length > 160 ? line.slice(0, 160) + '…' : line) + '</li>',
          )
          .join('') +
        '</ul>';
    }
    out +=
      '<p><button class="btn-primary" data-action="doc-import-confirm">Import ' +
      esc(parsed.title) +
      '</button> <button class="btn-secondary" data-action="doc-import-cancel">Cancel</button></p></section>';
    return out;
  }

  // ---------- Product layer: walkthrough and glance ----------

  // The first run's sample trip: load the demo trip, show its day (even
  // outside its dates), and walk the five tabs with a pointer each.
  private async startSampleTour(): Promise<void> {
    // Defect 15 fix: do NOT mark onboarding seen eagerly here.
    // Mark it only when the tour ends (close or make real), so the
    // sample cannot be lost by one stray tap.
    const [{ buildDemoFixture }, { importFixture }] = await Promise.all([
      import('../data/fixture-demo'),
      import('../data/import-fixture'),
    ]);
    const fixture = buildDemoFixture();
    const existing = await this.repo.getTrip(fixture.trip.id);
    if (!existing) await importFixture(this.repo, fixture);
    const base = '#/trip/' + fixture.trip.id;
    this.todayPreviewTripId = fixture.trip.id;
    startTour(
      (route) => {
        location.hash = base + route;
      },
      () => {
        // The tour ended (close or make real): now mark seen.
        markOnboardingSeen();
        closeTour();
        location.hash = '#/';
      },
    );
  }

  /** First run, after the tour: pick who walks the journey. */
  private renderTravelerSetup(): void {
    const look = readLook();
    this.root.innerHTML =
      '<main class="onboarding traveler-setup"><p class="onboarding__brand">Improv Itinerary</p>' +
      '<section class="card onboarding__card"><h1 class="onboarding__title">Pick your traveler</h1>' +
      '<p class="onboarding__body">This is who walks your day on the journey view. You can change it any time in Settings.</p>' +
      avatarPickerHtml(look) +
      '<p class="onboarding__actions"><button type="button" class="btn-primary" id="traveler-go">Continue</button></p></section></main>';
    wireAvatarPicker(this.root, look);
    this.root.querySelector('#traveler-go')?.addEventListener('click', () => {
      // Continuing without touching anything keeps the default, and counts as chosen.
      const cur = this.root.querySelector<HTMLInputElement>('input[name="avatar"]:checked')?.value;
      const skin = this.root.querySelector<HTMLInputElement>('input[name="skin"]:checked')?.value;
      void profileService().update({ avatar: cur ?? look.avatar, skin: skin ?? look.skin });
      location.hash = '#/';
    });
  }

  private renderOnboarding(): void {
    const state = { index: 0 };
    wireOnboarding(
      this.root,
      state,
      () => {
        markOnboardingSeen();
        if (!avatarChosen()) {
          location.hash = '#/traveler';
        } else if (this.route()[0] === 'welcome') {
          location.hash = '#/';
        } else {
          void this.render();
        }
      },
      () => void this.startSampleTour(),
    );
  }

  /** Publish the current glance for the native widgets, or clear
   *  it when sync is on and nobody is signed in: a signed out
   *  session's trips are not the home screen's business, and the
   *  payload must never linger from a previous account. Coalesced
   *  (see the fields): renders call this freely. Best effort, per
   *  the bridge's own contract; it never throws. */
  private republishGlance(): void {
    if (this.glancePublishInFlight) {
      this.glancePublishQueued = true;
      return;
    }
    this.glancePublishInFlight = true;
    void (async () => {
      try {
        const account = this.account;
        if (account && account.isEnabled() && !account.currentUser()) {
          await clearGlance();
          await clearWatchPlan();
          await clearFollow();
          await endLiveActivity();
        } else {
          const glance = await this.computeGlance();
          await publishGlance(glance);
          const plan = await this.computeWatchPlan();
          await publishWatchPlan(plan);
          if (plan) {
            await syncLiveActivity(watchFaceAt(plan, Date.now()));
          } else {
            await endLiveActivity();
          }
        }
      } catch {
        // Best effort, per the bridge's own contract.
      }
      this.glancePublishInFlight = false;
      if (this.glancePublishQueued) {
        this.glancePublishQueued = false;
        this.republishGlance();
      }
    })();
  }

  /**
   * Schedule a chrome restoration render. Called by every listener
   * that detects a return to the main UI from an external flow.
   * Debounced: overlapping calls within RESTORE_DELAY_MS coalesce
   * to one render, so the storm of events that fires on a sign in
   * return (deep link, auth state change, visibility change, focus,
   * online) produces exactly one DOM write.
   *
   * The delay also lets the browser finish its own post resume
   * housekeeping (compositor, layout, style recalc) before the
   * render writes the DOM, avoiding the timeout abort the
   * diagnostics log showed.
   */
  private restoreChrome(): void {
    if (this.chromeRestoreTimer !== null) clearTimeout(this.chromeRestoreTimer);
    this.chromeRestoreTimer = setTimeout(() => {
      this.chromeRestoreTimer = null;
      // Only re render if the chrome is actually broken: a return
      // that left the DOM intact (the common case for file pickers
      // and permission dialogs) skips the render entirely.
      if (!chromeIntact(this.root)) {
        void this.render();
      } else if (routeExpectsTabBar(location.hash) && !this.root.querySelector('.tab-bar')) {
        // The route expects a tab bar but it is missing: the
        // specific defect 7 symptom. Force a render.
        void this.render();
      }
    }, RESTORE_DELAY_MS);
  }

  /**
   * Wire every listener that detects a return to the main UI from
   * an external flow. Each flow that leaves the UI is listed in
   * the inventory (tests/chrome-restore.test.ts); every listener
   * category is documented here.
   *
   * Category A — app leaves foreground entirely:
   *   visibilitychange, Capacitor appStateChange, window focus
   *   Covers: OAuth sign in, magic link, task switcher, contacts
   *   picker, photo/file pickers on some devices.
   *
   * Category B — OS modal overlay:
   *   visibilitychange (some devices), window focus
   *   Covers: permission dialogs, keyboard (via resize below).
   *
   * Category C — opens external app:
   *   visibilitychange, window focus
   *   Covers: share sheet, directions, external browser, WebView.
   *
   * Category D — keyboard open/close:
   *   resize (the viewport changes)
   *   Covers: soft keyboard show/hide on mobile.
   */
  private wireResumeListeners(): void {
    // 1. Document visibility change — the broadest signal. Fires
    // when the app moves between foreground and background on every
    // platform, covering Categories A, B, and C.
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.restoreChrome();
        }
      });
    }

    // 2. Window focus — fires when the window regains focus after
    // a share sheet, permission dialog, or external app. On some
    // devices this fires instead of or in addition to
    // visibilitychange.
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', () => {
        this.restoreChrome();
      });
    }

    // 3. Capacitor appStateChange — the native signal for
    // foreground/background transitions. Fires on iOS and Android
    // when the app becomes active. On web this is a no op (the
    // visibilitychange listener covers it).
    const unsubAppState = registerAppStateChange((isActive) => {
      if (isActive) {
        this.restoreChrome();
      }
    });

    // E7: lock the vault when the app moves to the background. The
    // lockable service is detected the way the vault view detects it,
    // since App.vault is typed as the plain VaultService.
    const unsubVaultBgLock = registerAppStateChange((isActive) => {
      if (!isActive) {
        const lockable = this.vault as Partial<LockableVaultService>;
        if (
          typeof lockable.isUnlocked === 'function' &&
          typeof lockable.lock === 'function' &&
          lockable.isUnlocked()
        ) {
          lockable.lock();
        }
      }
    });
    void unsubVaultBgLock;
    // The unsubscribe is not needed for the app's lifetime, but
    // keeping the reference prevents the listener from being
    // garbage collected on some engines.
    void unsubAppState;

    // 4. Window resize — fires when the soft keyboard opens or
    // closes on mobile, changing the viewport height. The chrome
    // is not removed by the keyboard, but on some devices the
    // resize triggers a layout that can interact badly with an
    // in flight render. The restore ensures the final state is
    // correct.
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        this.restoreChrome();
      });
    }
  }

  /** Today's glance from the repo, in the trip's own terms: the
   *  same computation the web glance page renders and the widget
   *  bridge publishes for the native widgets. "Today" and the
   *  minute of the day are read in the selected trip's zone (the
   *  day zone derivation Today itself uses), not the device zone:
   *  item times are stored in trip local terms, and a phone that
   *  has not switched zones yet must not pick the wrong day. The
   *  trip choice itself is core's selectGlanceTrip, the one
   *  buildGlance makes, so the records loaded here are always the
   *  records the glance describes. */
  private async computeGlance(): Promise<Glance | null> {
    const trips = await this.repo.listTrips();
    const hideTitles = readGlanceHideTitles();
    const now = new Date();
    const loadFor = async (tripId: string): Promise<{ days: Day[]; items: Item[] }> => ({
      days: await this.repo.listDays(tripId),
      items: await this.repo.listTripItems(tripId),
    });
    // First pass in device terms finds the trip and the records
    // its zone is derived from.
    const deviceClock = glanceClockFor(now, null);
    const first = selectGlanceTrip(trips, deviceClock.todayISO);
    if (!first) return buildGlance(trips, [], [], deviceClock.todayISO, deviceClock.nowMin, { hideTitles });
    let { days, items } = await loadFor(first.trip.id);
    const probeDay =
      days.find((d) => d.date === deviceClock.todayISO) ?? days[0];
    const zone = probeDay
      ? dayZoneFor(probeDay, items, first.trip.destinations)
      : null;
    const clock = glanceClockFor(now, zone);
    // The zone's today can name a different trip at a boundary
    // (the trip starts tomorrow at home, today where it happens):
    // load that trip's records instead, so the glance describes
    // the trip its own selection names.
    const second = selectGlanceTrip(trips, clock.todayISO);
    if (second && second.trip.id !== first.trip.id) {
      ({ days, items } = await loadFor(second.trip.id));
    }
    const finalTrip = trips.find((t) => items.length > 0 && t.id === items[0].tripId) ?? first.trip;
    const todayDay = days.find((d) => d.date === clock.todayISO) ?? null;
    this.glanceStripSource = todayDay
      ? { dateISO: clock.todayISO, items: items.filter((i) => i.dayId === todayDay.id), zone: dayZoneFor(todayDay, items, finalTrip.destinations) }
      : null;
    return buildGlance(trips, days, items, clock.todayISO, clock.nowMin, { hideTitles });
  }

  private async computeWatchPlan(): Promise<WatchPlan | null> {
    const trips = await this.repo.listTrips();
    const hideTitles = readGlanceHideTitles();
    const now = new Date();
    const loadFor = async (tripId: string): Promise<{ days: Day[]; items: Item[] }> => ({
      days: await this.repo.listDays(tripId),
      items: await this.repo.listTripItems(tripId),
    });
    const deviceClock = glanceClockFor(now, null);
    const first = selectGlanceTrip(trips, deviceClock.todayISO);
    if (!first) return null;
    let { days, items } = await loadFor(first.trip.id);
    const probeDay =
      days.find((d) => d.date === deviceClock.todayISO) ?? days[0];
    const zone = probeDay
      ? dayZoneFor(probeDay, items, first.trip.destinations)
      : null;
    if (!zone) return null;
    const clock = glanceClockFor(now, zone);
    const second = selectGlanceTrip(trips, clock.todayISO);
    if (second && second.trip.id !== first.trip.id) {
      ({ days, items } = await loadFor(second.trip.id));
    }
    return buildWatchPlan(trips, days, items, clock.todayISO, now.toISOString(), { zone, hideTitles });
  }

  private glanceStripSource: { dateISO: string; items: Item[]; zone: string | null } | null = null;

  private async renderGlance(): Promise<void> {
    const glance = await this.computeGlance();
    void publishGlance(glance);
    const clock = glanceClockFor(new Date(), null);
    const src = this.glanceStripSource;
    const stripHtml = src && glance && glance.state === 'today' ? glanceStripFor(src, clock.nowMin) : '';
    // "Open the app to see today" is the widget's line; on this page the app is already open.
    const shown = glance && glance.state === 'missing-day' ? { ...glance, statusLine: 'No plan for this day yet' } : glance;
    const card = glanceCardHtml(glanceCardFor(shown, { nowMin: clock.nowMin })) + stripHtml;
    const body = glance
      ? card +
        '<p><a class="settings-link" href="#/trip/' +
        glance.tripId +
        '/today">Open today<span class="settings-link__arrow" aria-hidden="true">›</span></a></p>'
      : card;
    this.root.innerHTML =
      '<header class="settings-head"><a href="#/">' +
      s.appName +
      '</a><h1>Today at a glance</h1></header><main class="glance-page">' +
      '<section class="glance-card">' +
      body +
      '</section></main>';
  }

  // ---------- Settings ----------

  // Account sync lives here, and nowhere else: the toggle, the sign in
  // methods (email and password, email magic link, Google, Apple), and
  // sign out. With the toggle off the app is local only and makes no
  // network calls: the sign in forms are not even shown.
  // The traveler's position, or null. `auto` reads happen only when they have
  // turned location on in Settings; an explicit tap (auto false) may ask.
  private async measuredPosition(auto: boolean): Promise<{ lat: number; lng: number; accuracyM?: number } | null> {
    if (auto && !locationEnabled()) return null;
    const read = async (): Promise<{ lat: number; lng: number; accuracyM?: number } | null> => {
      const positionFn = (this.locate as { currentPosition?: unknown }).currentPosition;
      if (typeof positionFn !== 'function') return null;
      try {
        return await (positionFn as () => Promise<{ lat: number; lng: number; accuracyM?: number } | null>).call(this.locate);
      } catch {
        return null;
      }
    };
    return auto ? read() : this.positionInContext(read);
  }

  // An explicit tap that needs the phone's position: say what location is for first, and only then let
  // the system ask. A no (or a system block) is not an error: the caller gets no fix and carries on.
  private async positionInContext<T>(read: () => Promise<T | null>): Promise<T | null> {
    let got: T | null = null;
    await askThenRun('location', async () => {
      got = await read();
      return got !== null;
    });
    return got;
  }

  private async learnedSuggestions(): Promise<PrefSuggestion[]> {
    try {
      const all: Item[] = [];
      for (const t of await this.repo.listTrips()) all.push(...(await this.repo.listTripItems(t.id)));
      return suggestPrefs(all, getPrefs());
    } catch {
      return [];
    }
  }

  /** The trip whose bottom bar Settings carries: the one last opened, else the most recent. */
  private async settingsNavTripId(): Promise<string | null> {
    try {
      if (this.lastTripId && (await this.repo.getTrip(this.lastTripId))) return this.lastTripId;
      const trips = await this.repo.listTrips();
      return trips.length > 0 ? trips[trips.length - 1].id : null;
    } catch {
      return null;
    }
  }

  private async renderSettings(): Promise<void> {
    const tuneSuggestions = await this.learnedSuggestions();
    const permStates = await readPermissionStates();
    const account = this.account;
    let body: string;
    if (!account) {
      body = '<p class="muted">Your trips are kept on this device.</p>';
    } else {
      const enabled = account.isEnabled();
      const user = account.currentUser();
      const parts: string[] = [];
      parts.push(
        '<label class="settings-toggle"><input type="checkbox" class="switch" id="sync-toggle"' +
          (enabled ? ' checked' : '') +
          ' /> Account sync</label>' +
          '<p class="muted">' +
          (enabled
            ? 'Sync is on. Your trips, days, plans, bookings, choices, tasks, and trip activity sync to your account when you are signed in and online. Documents, photos, companions, votes, emergency contacts, and app settings never sync. They stay on this device only.'
            : 'Sync is off. Everything stays on this device and nothing is sent anywhere.') +
          '</p>',
      );
      if (enabled) {
        if (user) {
          parts.push(
            '<p class="settings-signed-in">Signed in as ' +
              esc(user.email ?? user.displayName ?? 'your account') +
              '.</p>' +
              '<p class="settings-actions"><button class="btn-primary" data-action="sync-now">Sync now</button> ' +
              '<button class="btn-secondary" data-action="sign-out">Sign out</button></p>' +
              '<p class="muted">Signing out stops sync. Your trips stay on this device.</p>',
          );
        } else {
          parts.push(
            '<form id="password-form" class="password-form"><label>Email ' +
              '<input name="email" type="email" required autocomplete="email" /></label>' +
              '<label>Password <input name="password" type="password" required autocomplete="current-password" /></label>' +
              '<p class="settings-actions"><button type="submit" class="btn-primary" data-signup="1">Sign up</button> ' +
              '<button type="submit" class="btn-secondary">Sign in</button></p></form>' +
              '<form id="magic-link-form" class="magic-link-form"><label>Email ' +
              '<input name="email" type="email" required autocomplete="email" /></label>' +
              '<button type="submit" class="btn-secondary">Email me a sign in link</button></form>' +
              '<p class="muted">The link signs you in on this device, no password needed.</p>' +
              '<p class="settings-actions"><button type="button" class="btn-secondary" data-action="sign-in-google">Sign in with Google</button> ' +
              '<button type="button" class="btn-secondary" data-action="sign-in-apple">Sign in with Apple</button></p>',
          );
        }
      }
      if (this.settingsMessage) {
        parts.push('<p class="warn">' + esc(this.settingsMessage) + '</p>');
      }
      body = parts.join('');
    }
    // Pro state for the cloud reading section: the fleet's one
    // question, asked fresh on each Settings render. A failed read
    // degrades to the checking state, never to a false Pro.
    let proState: ProState | null = null;
    if (account) {
      try {
        proState = await account.myPro();
      } catch {
        proState = null;
      }
    } else {
      proState = SIGNED_OUT_PRO;
    }
    const productDeps: ProductSettingsDeps = {
      feedback: this.feedback,
      userId: () => this.account?.currentUser()?.id ?? null,
      errorLog: getErrorLog(),
    };
    const pacing = profileService().get().pacing || readPacing();
    const pacingRadios = PACINGS.map(
      (p) =>
        '<label class="settings-toggle pacing-option"><input type="radio" class="pacing-option__radio" name="pacing" value="' +
        p +
        '"' +
        (p === pacing ? ' checked' : '') +
        ' /> ' +
        esc(PACING_LABELS[p]) +
        '</label>',
    ).join('');
    const settingsParts = this.route();
    const settingsGroup: SettingsGroupKey | null = isSettingsGroup(settingsParts[1]) ? settingsParts[1] : null;
    const settingsGroupMeta = SETTINGS_GROUPS.find((g) => g.key === settingsGroup);
    const settingsNavTripId = await this.settingsNavTripId();
    this.root.innerHTML =
      '<header class="settings-head">' +
      (settingsGroupMeta
        ? '<a href="#/settings" class="settings-head__back">\u2039 Settings</a><h1>' + settingsGroupMeta.title + '</h1>'
        : '<a href="' + (settingsNavTripId ? '#/trip/' + esc(settingsNavTripId) + '/trip' : '#/') + '">' + (settingsNavTripId ? '\u2039 More' : s.appName) + '</a><h1>Settings</h1>') +
      '</header><main class="settings-page"><div data-settings-always>' +
      this.safeRecoveryNoticeHtml() +
      '</div>' + settingsHubHtml() +
      profileCardHtml(loadProfile(profileStore()), profileService().get().homeCurrency || null, profileService().status(), gazetteerCountries()) +
      '<section class="card settings-card settings-card--traveler"><h2>Your traveler</h2><p class="muted">Who walks your day. Friends on shared trips see it by your name.</p>' + avatarPickerHtml({ avatar: profileService().get().avatar || readLook().avatar, skin: profileService().get().skin || readLook().skin } as import('./avatar').AvatarLook) + '</section>' +
      '<section class="card settings-card settings-card--appearance"><h2>Appearance</h2>' +
      '<p class="muted">Pick the colors that read best where you are. Stored on this device only.</p>' +
      '<div class="theme-options" role="radiogroup" aria-label="Color scheme">' +
      themePickerHtml(readTheme()) +
      '</div></section>' +
      '<section class="card settings-card settings-card--calm"><h2>Calm mode</h2>' +
      '<p class="muted">Quiet screens for a tired traveler: no animation, softer colours. Stored on this device only.</p>' +
      '<div class="calm-options" role="radiogroup" aria-label="Calm mode">' +
      calmPickerHtml(readCalm()) +
      '</div></section>' +
      '<section class="card settings-card settings-card--hand"><h2>Which hand?</h2>' +
      '<p class="muted">Sets which way you swipe a row to finish it. Stored on this device only.</p>' +
      '<div class="calm-options" role="radiogroup" aria-label="Which hand">' +
      handPickerHtml(readHand()) +
      '</div></section>' +
      locationCardHtml(locationEnabled()) +
      '<section class="card settings-card settings-card--account"><h2>Account</h2>' +
      body +
      '</section>' +
      accessSettingsHtml() +
      tuningSettingsHtml(tuneSuggestions) +
      permissionsCenterHtml(permStates) +
      hiddenCardsHtml() +
      gestureHelpHtml() +
      '<section class="card settings-card settings-card--home"><h2>Where is home?</h2>' +
      '<p class="muted">Trips that stay in your home country skip phrase packs, entry forms and passport reminders. Stored on this device only.</p>' +
      '<select id="home-country" aria-label="Home country" autocomplete="off"><option value="">Not set</option>' +
      gazetteerCountries().map((c) => '<option value="' + esc(c) + '"' + (c === getHomeCountry() ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
      '</select></section>' +
      '<section class="card settings-card settings-card--pacing"><h2>Travel pacing</h2>' +
      '<p class="muted">How much breathing room leave by times include. ' +
      'Bookings and travel time never change.</p>' +
      '<div class="pacing-options">' +
      pacingRadios +
      '</div>' +
      (habitsSummary(readHabits())
        ? '<p class="muted habits-line">' + esc(habitsSummary(readHabits()) as string) + ' Adjust my day offers those first. Kept on this device. <button type="button" class="btn-tertiary" data-action="reset-skip-habits">Forget this</button></p>'
        : '') +
      '</section>' +
      '<section class="card settings-card settings-card--glance"><h2>Home screen widget</h2>' +
      '<p class="muted">The widget shows your trip, the day count, and what is next, on the home ' +
      'screen where anyone holding the phone can see it. Plan titles are yours and can carry ' +
      'addresses or references, so you can keep them off the widget: it will show a plain label ' +
      'and the time instead. Stored on this device only.</p>' +
      '<label class="settings-toggle"><input type="checkbox" class="switch" id="glance-hide-titles"' +
      (readGlanceHideTitles() ? ' checked' : '') +
      ' /> Hide plan titles on the widget</label>' +
      '</section>' +
      '<section class="card settings-card settings-card--bundled-model"><div id="bundled-model-body"></div></section>' +
      '<section class="card settings-card settings-card--cloud-parse">' +
      cloudParseSectionHtml(proState) +
      '</section>' +
      '<section class="card settings-card settings-card--email-forwarding" id="email-forwarding-mount"><p class="muted">Loading...</p></section>' +
      '<div id="pro-upgrade-mount"></div>' +
      '<section class="card settings-card settings-card--calendar-sync"><h2>Calendar sync</h2><div id="calendar-sync-body"><p class="muted">Loading…</p></div></section>' +
      '<section class="card settings-card settings-card--notifications"><h2>Notifications</h2><div id="push-share-body"><p class="muted">Loading…</p></div></section>' +
      '<section class="card settings-card settings-card--feedback"><details><summary class="settings-link settings-link">Help and feedback<span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div>' +
      feedbackSectionHtml(productDeps) +
      '</div></details></section>' +
      '<section class="card settings-card settings-card--diagnostics"><details><summary class="settings-link settings-link">Diagnostics<span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div>' +
      diagnosticsSectionHtml(productDeps) +
      '</div></details></section>' +
      '<section class="card settings-card settings-card--data"><details><summary class="settings-link settings-link">Backup, erase and delete<span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div>' +
      dataSectionHtml({ canDeleteServerData: !!account && account.canDeleteMyAppData() }) +
      '</div></details></section>' +
      '<section class="card settings-card settings-card--link"><p><a class="settings-link" href="privacy.html">Privacy policy<span class="settings-link__arrow" aria-hidden="true">›</span></a></p><p><a class="settings-link" href="terms.html">Terms of use<span class="settings-link__arrow" aria-hidden="true">›</span></a></p></section></main>' +
      (settingsNavTripId ? this.tabBar(settingsNavTripId, 'trip') : '');
    const settingsMain = this.root.querySelector<HTMLElement>('main.settings-page');
    if (settingsMain) applySettingsGroup(settingsMain, settingsGroup);
    this.root.querySelectorAll('input[name="theme"]').forEach((el) => {
      el.addEventListener('change', () => {
        const value = (el as HTMLInputElement).value;
        if (isThemeChoice(value)) {
          setTheme(value);
          applyTheme(value);
        }
      });
    });
    const locBox = this.root.querySelector<HTMLInputElement>('#location-share');
    locBox?.addEventListener('change', () => {
      const status = this.root.querySelector('#location-status');
      if (!locBox.checked) {
        setLocationEnabled(false);
        if (status) status.textContent = 'Location is off.';
        return;
      }
      if (status) status.textContent = 'Asking your phone for permission…';
      void this.measuredPosition(false).then((fix) => {
        if (fix) {
          setLocationEnabled(true);
          if (status) status.textContent = 'On. Your position is used on this device only.';
        } else {
          locBox.checked = false;
          setLocationEnabled(false);
          if (status) status.textContent = 'No location was shared. You can allow it in your phone settings and try again.';
        }
      });
    });
    this.root.querySelectorAll('input[name="hand"]').forEach((el) => {
      el.addEventListener('change', () => {
        const value = (el as HTMLInputElement).value;
        if (isHand(value)) setHand(value);
      });
    });
    this.root.querySelectorAll('input[name="calm"]').forEach((el) => {
      el.addEventListener('change', () => {
        const value = (el as HTMLInputElement).value;
        if (isCalmChoice(value)) {
          setCalm(value);
          applyCalm(value);
        }
      });
    });
    wirePermissionsCenter(this.root, () => { void this.renderSettings(); });
    wireTuningSettings(this.root, () => { void playHaptic('done'); void this.renderSettings(); }, tuneSuggestions);
    // Email forwarding settings: load state and render into the mount.
    void (async () => {
      try {
        const { getEmailForwardingState, emailForwardingSectionHtml, wireEmailForwardingSettings } = await import('./email-forwarding-settings');
        const efState = await getEmailForwardingState(proState);
        const mount = this.root.querySelector('#email-forwarding-mount');
        if (mount) {
          mount.innerHTML = emailForwardingSectionHtml(efState);
          void wireEmailForwardingSettings(mount as HTMLElement, () => void this.renderSettings());
        }
      } catch {
        const mount = this.root.querySelector('#email-forwarding-mount');
        if (mount) mount.innerHTML = '<h2>Email forwarding</h2><p class="muted">Could not load email forwarding settings.</p>';
      }
    })();
    wireGestureHelp(this.root);
    wireHiddenCards(this.root, () => void this.renderSettings());
    this.root.querySelector('#home-country')?.addEventListener('change', (ev) => {
      const v = (ev.target as HTMLSelectElement).value;
      saveHome(v === '' ? null : v);
    });
    this.root.querySelectorAll('input[name="pacing"]').forEach((el) => {
      el.addEventListener('change', () => {
        const value = (el as HTMLInputElement).value;
        if (value === 'plenty' || value === 'balanced' || value === 'tight') {
          void profileService().update({ pacing: value });
        }
      });
    });
    const glanceHideTitles = this.root.querySelector(
      '#glance-hide-titles',
    ) as HTMLInputElement | null;
    glanceHideTitles?.addEventListener('change', () => {
      if (!setGlanceHideTitles(glanceHideTitles.checked)) {
        // The choice did not save: show what is actually in force.
        glanceHideTitles.checked = readGlanceHideTitles();
      }
      // The payload already on the home screen is rewritten in
      // the new shape at once, not at the next publish.
      this.republishGlance();
    });
    this.wireProfileSettings();
    wireAvatarPicker(this.root, { avatar: profileService().get().avatar || readLook().avatar, skin: profileService().get().skin || readLook().skin } as import('./avatar').AvatarLook, (l) => void profileService().update({ avatar: l.avatar, skin: l.skin }));
    wireBundledModelSettings(this.root, getBundledModelManager());
    // fix/settings-load-failure-class (Defect 8): each async
    // settings section is wrapped independently so a failure in one
    // never blocks the others or the synchronous wiring below them.
    // A failed section renders its own controls with defaults and a
    // retry button instead of a dead banner.
    try {
      await this.wireCalendarSyncSettings();
    } catch {
      const calHost = this.root.querySelector('#calendar-sync-body');
      if (calHost) {
        calHost.innerHTML =
          '<p class="muted">Calendar sync settings could not be loaded. Your feeds and events are still on this device.</p>' +
          '<p><button type="button" class="btn-secondary" data-action-retry="calendar-sync">Try again</button></p>';
        calHost.querySelector('[data-action-retry="calendar-sync"]')?.addEventListener('click', () => {
          void this.render();
        });
      }
    }
    try {
      await this.wirePushShareSettings();
    } catch {
      const pushHost = this.root.querySelector('#push-share-body');
      if (pushHost) {
        pushHost.innerHTML =
          '<p class="muted">Notification settings could not be loaded. You can try again, or the defaults will be used.</p>' +
          '<p><button type="button" class="btn-secondary" data-action-retry="push-share">Try again</button></p>';
        pushHost.querySelector('[data-action-retry="push-share"]')?.addEventListener('click', () => {
          void this.render();
        });
      }
    }
    wireProductSettings(this.root, productDeps);
    wireDataSettings(this.root, {
      backup: {
        create: () => createBackup(this.repo.rawStore()),
        restore: async (text) => {
          const r = await restoreBackup(this.repo.rawStore(), text);
          if (r.ok && r.added > 0) setTimeout(() => void this.render(), 0);
          return r;
        },
        save: async (filename, json) => {
          const ok = downloadFile(filename, json, 'application/json');
          if (!ok) throw new Error('Download is not available here.');
        },
      },
      vaultBackup: {
        create: (pass) => createVaultBackup(this.vault, this.repo.rawStore(), pass),
        restore: (text, pass) => restoreVaultBackup(this.vault, text, pass),
        save: async (filename, json) => {
          const ok = downloadFile(filename, json, 'application/json');
          if (!ok) throw new Error('Download is not available here.');
        },
      },
      canDeleteServerData: !!account && account.canDeleteMyAppData(),
      deleteServerData: async () => {
        if (!account) throw new Error('No account');
        return account.deleteMyAppData();
      },
    });
    // Pro upgrade surface: rendered on demand from the show-upgrade action,
    // or when the proController has products loaded.
    const upgradeMount = this.root.querySelector('#pro-upgrade-mount');
    if (upgradeMount && this.proController) {
      if (this.showUpgradeOnSettings || this.proController.products.length > 0) {
        this.showUpgradeOnSettings = false;
        if (this.proController.products.length === 0) {
          void this.proController.loadProducts().then(() => {
            const el = this.root.querySelector('#pro-upgrade-mount');
            if (el && this.proController) el.innerHTML = proUpgradeHtml(this.proController);
          });
        }
        upgradeMount.innerHTML = proUpgradeHtml(this.proController);
      }
    }
    if (!account) return;
    const toggle = this.root.querySelector('#sync-toggle') as HTMLInputElement | null;
    toggle?.addEventListener('change', () => {
      void (async () => {
        this.settingsMessage = '';
        try {
          await account.setEnabled(toggle.checked);
        } catch (e) {
          this.settingsMessage = e instanceof Error ? e.message : 'Sync could not be changed.';
        }
        await this.render();
      })();
    });
    const form = this.root.querySelector('#magic-link-form') as HTMLFormElement | null;
    form?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void (async () => {
        const email = String(new FormData(form).get('email') ?? '');
        try {
          await account.signInWithMagicLink(email);
          this.settingsMessage = 'Check your email for the sign in link.';
        } catch (e) {
          this.settingsMessage = e instanceof Error ? e.message : 'The sign in link could not be sent.';
        }
        await this.render();
      })();
    });
    const passwordForm = this.root.querySelector('#password-form') as HTMLFormElement | null;
    passwordForm?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void (async () => {
        const data = new FormData(passwordForm);
        const email = String(data.get('email') ?? '');
        const password = String(data.get('password') ?? '');
        const submitter = (ev as SubmitEvent).submitter as HTMLElement | null;
        const signUp = submitter?.dataset.signup === '1';
        try {
          if (signUp) {
            await account.signUpWithPassword(email, password);
            this.settingsMessage = account.currentUser()
              ? ''
              : 'Account created. Check your email to confirm it, then sign in.';
          } else {
            await account.signInWithPassword(email, password);
            this.settingsMessage = '';
          }
        } catch (e) {
          this.settingsMessage =
            e instanceof Error ? e.message : signUp ? 'The account could not be created.' : 'Sign in failed.';
        }
        await this.render();
      })();
    });
    const oauthButtons: Array<[string, () => Promise<void>, string]> = [
      ['sign-in-google', () => account.signInWithGoogle(), 'Google sign in could not be started.'],
      ['sign-in-apple', () => account.signInWithApple(), 'Apple sign in could not be started.'],
    ];
    for (const [action, start, fallback] of oauthButtons) {
      this.root.querySelector('[data-action="' + action + '"]')?.addEventListener('click', () => {
        void (async () => {
          this.settingsMessage = '';
          try {
            await start();
          } catch (e) {
            this.settingsMessage = e instanceof Error ? e.message : fallback;
          }
          // Chrome restoration (defect 7 fix): the system browser
          // return can leave the DOM in a partial state from
          // overlapping renders. The explicit render here, plus the
          // resume listeners, ensures at least one complete render
          // writes the full page.
          this.restoreChrome();
          await this.render();
        })();
      });
    }
    this.root.querySelector('[data-action="sign-out"]')?.addEventListener('click', () => {
      void (async () => {
        this.settingsMessage = '';
        try {
          await account.signOut();
          // The glance payload lives outside the app, on the home
          // screen: it goes when the account does, rather than
          // lingering until some later publish replaces it.
          await clearGlance();
          await clearWatchPlan();
          await clearFollow();
          await endLiveActivity();
          // Session scoped working state goes with the session: a later
          // sign in on this tab must not meet the earlier session's share
          // links, battery readings, or pivot and branch state, and the
          // arrival watch stops instead of firing on a signed out tab.
          this.dayShareLinks.clear();
          this.batteryTypedLevels.clear();
          this.branchResolutionUndo.clear();
          this.pivotStates.clear();
          this.pivotSnapshots.clear();
          this.pivotFlagged.clear();
          activePlanProposals.clear();
          activeTodayProposals.clear();
          if (this.arrivalWatch !== null) {
            clearInterval(this.arrivalWatch);
            this.arrivalWatch = null;
          }
        } catch (e) {
          this.settingsMessage = e instanceof Error ? e.message : 'Sign out failed.';
        }
        await this.render();
      })();
    });
    this.root.querySelector('[data-action="sync-now"]')?.addEventListener('click', () => {
      void (async () => {
        await account.syncNow();
        await this.render();
      })();
    });
  }

  // ---------- Push notification settings ----------

  // The Notifications card: per category toggles stored server side
  // (public.notification_preferences, so the dispatcher honors them
  // even for events already queued) and this device's registration.
  // Without an account there is nothing to register or store, and
  // the card says so plainly.
  //
  // fix/settings-load-failure-class (Defect 8): preferences now fall
  // back to defaults per category on any read failure (the service
  // itself catches per category), so the toggles always render with
  // working controls. A notice appears when defaults are in use and
  // a retry re renders the whole Settings page.
  private async wirePushShareSettings(): Promise<void> {
    const body = this.root.querySelector('#push-share-body');
    if (!body) return;
    const svc = this.pushShare;
    if (!svc || !svc.available()) {
      body.innerHTML =
        '<p class="muted">Reminders are delivered by this device.</p>';
      return;
    }
    const user = this.account?.currentUser() ?? null;
    if (!user) {
      body.innerHTML =
        '<p class="muted">Sign in to use remote notifications. They are how the app reaches you about a disruption on your trip when you are not looking at it. Nothing is sent until you sign in and turn a category on.</p>';
      return;
    }
    // fix/settings-load-failure-class (Defect 8): preferences fall
    // back to defaults on failure so the toggles always render. The
    // service's own per category catch means prefs is always a
    // complete record when the user is signed in; it is null only
    // when the gateway or user is genuinely unavailable.
    let prefs: Awaited<ReturnType<PushShareService['preferences']>> = null;
    let prefsLoadFailed = false;
    try {
      prefs = await svc.preferences();
    } catch {
      prefs = null;
    }
    if (!prefs) {
      // Build a full defaults record so the toggles still render.
      // The traveler sees every category at its compiled default and
      // a notice that the server values could not be read.
      prefsLoadFailed = true;
      prefs = {} as Record<import('../core/push-events').PushCategory, boolean>;
      for (const group of NOTIFICATION_TOGGLE_GROUPS) {
        for (const c of group.categories) {
          (prefs as Record<string, boolean>)[c] = true;
        }
      }
    }
    // Customization layer (Dec 3, 2026): delivery modes, quiet hours
    // and digest settings, and per trip mutes. Each load falls back
    // to the pre customization default on failure, so the card still
    // renders its toggles exactly as before.
    let modes: Awaited<ReturnType<PushShareService['deliveryModes']>> = null;
    try {
      modes = await svc.deliveryModes();
    } catch {
      modes = null;
    }
    let delivery: Awaited<ReturnType<PushShareService['deliverySettings']>> = null;
    try {
      delivery = await svc.deliverySettings();
    } catch {
      delivery = null;
    }
    const settings = delivery ?? DEFAULT_DELIVERY_SETTINGS;
    let mutes: Awaited<ReturnType<PushShareService['tripMutes']>> = null;
    try {
      mutes = await svc.tripMutes();
    } catch {
      mutes = null;
    }
    const trips = await this.repo.listTrips().catch(() => []);
    // fix/settings-load-failure-class (Defect 8): a notice at the
    // top of the card when the server read failed, with a retry
    // button that re renders the whole Settings page.
    const loadFailedNotice = prefsLoadFailed
      ? '<p class="muted">Notification settings could not be loaded from the server, so the defaults are shown. Changes you make here will still be saved.</p>' +
        '<p><button type="button" class="btn-secondary" data-action-retry="push-share">Try again</button></p>'
      : '';
    const groups = NOTIFICATION_TOGGLE_GROUPS.map((group) => {
      const enabled = group.categories.every((c) => prefs[c]);
      return (
        '<label class="settings-toggle"><input type="checkbox" class="switch push-toggle" data-group="' +
        group.id +
        '"' +
        (enabled ? ' checked' : '') +
        ' /> ' +
        esc(group.label) +
        '</label><p class="muted">' +
        esc(group.note) +
        '</p>'
      );
    }).join('');
    // How each group arrives: right away, or held for the daily
    // digest. The safety group gets no choice: urgent categories
    // always arrive right away, digest or quiet hours regardless.
    const modeRows = NOTIFICATION_TOGGLE_GROUPS.map((group) => {
      if (group.categories.every((c) => isUrgentPushCategory(c))) {
        return (
          '<p class="muted">' +
          esc(group.label) +
          ' always arrive right away. Safety alerts are never held or batched.</p>'
        );
      }
      const mode = modes?.[group.categories[0]] ?? 'instant';
      return (
        '<p><label>How ' +
        esc(group.label.toLowerCase()) +
        ' arrive <select class="push-mode" autocomplete="off" data-group="' +
        group.id +
        '"><option value="instant"' +
        (mode === 'instant' ? ' selected' : '') +
        '>Right away</option><option value="digest"' +
        (mode === 'digest' ? ' selected' : '') +
        '>In the daily digest</option></select></label></p>'
      );
    }).join('');
    const quietBlock =
      '<label class="settings-toggle"><input type="checkbox" class="switch" id="push-quiet-enabled"' +
      (settings.quietHoursEnabled ? ' checked' : '') +
      ' /> Quiet hours</label>' +
      '<p><label>From <input type="time" id="push-quiet-start" autocomplete="off" value="' +
      esc(settings.quietStart ?? '22:00') +
      '" /></label> <label>to <input type="time" id="push-quiet-end" autocomplete="off" value="' +
      esc(settings.quietEnd ?? '07:00') +
      '" /></label></p>' +
      '<p class="muted">During quiet hours, notifications are held until the window ends. Safety alerts always come through right away.</p>' +
      '<p><label>Daily digest time <input type="time" id="push-digest-time" autocomplete="off" value="' +
      esc(settings.digestTime) +
      '" /></label></p>' +
      '<p class="muted">The digest time only matters for categories set to the daily digest above.</p>';
    const muteBlock =
      trips.length === 0
        ? ''
        : '<p class="muted">Mute a trip to silence its remote notifications without changing the toggles above.</p>' +
          trips
            .map((t) => {
              const muted = (mutes ?? []).some(
                (m) => m.tripId === toRemoteId(t.id) && m.category === 'all',
              );
              return (
                '<label class="settings-toggle"><input type="checkbox" class="switch push-mute" data-trip="' +
                esc(t.id) +
                '"' +
                (muted ? ' checked' : '') +
                ' /> Mute: ' +
                esc(t.title) +
                '</label>'
              );
            })
            .join('');
    body.innerHTML =
      loadFailedNotice +
      groups +
      modeRows +
      quietBlock +
      muteBlock +
      '<p class="settings-actions"><button type="button" class="btn-secondary" data-action="push-register">Enable notifications on this device</button></p>' +
      '<p class="muted">Notifications carry no booking details on the lock screen. The detail waits inside the app.</p>' +
      (this.pushMessage ? '<p class="warn">' + esc(this.pushMessage) + '</p>' : '');
    // fix/settings-load-failure-class (Defect 8): retry button wiring.
    body.querySelector('[data-action-retry="push-share"]')?.addEventListener('click', () => {
      void this.render();
    });
    body.querySelectorAll('.push-toggle').forEach((el) => {
      el.addEventListener('change', () => {
        void (async () => {
          const group = NOTIFICATION_TOGGLE_GROUPS.find(
            (g) => g.id === (el as HTMLElement).dataset.group,
          );
          if (!group) return;
          this.pushMessage = '';
          if ((el as HTMLInputElement).checked) {
            // Value first: what the reminders are for, and what still works if you say no.
            const asked = await askThenRun('notifications', async () => true, (line) => { this.pushMessage = line; });
            if (!asked.ok) {
              (el as HTMLInputElement).checked = false;
              await this.render();
              return;
            }
          }
          try {
            for (const category of group.categories) {
              await svc.setPreference(category, (el as HTMLInputElement).checked);
            }
          } catch (e) {
            this.pushMessage =
              e instanceof Error ? e.message : 'The setting could not be saved.';
          }
          await this.render();
        })();
      });
    });
    body.querySelectorAll('.push-mode').forEach((el) => {
      el.addEventListener('change', () => {
        void (async () => {
          const group = NOTIFICATION_TOGGLE_GROUPS.find(
            (g) => g.id === (el as HTMLElement).dataset.group,
          );
          if (!group) return;
          this.pushMessage = '';
          try {
            const mode = (el as HTMLSelectElement).value === 'digest' ? 'digest' : 'instant';
            for (const category of group.categories) {
              await svc.setDeliveryMode(category, mode);
            }
          } catch (e) {
            this.pushMessage =
              e instanceof Error ? e.message : 'The setting could not be saved.';
          }
          await this.render();
        })();
      });
    });
    const saveDeliverySettings = () => {
      void (async () => {
        const start = body.querySelector<HTMLInputElement>('#push-quiet-start');
        const end = body.querySelector<HTMLInputElement>('#push-quiet-end');
        const digest = body.querySelector<HTMLInputElement>('#push-digest-time');
        const enabled = body.querySelector<HTMLInputElement>('#push-quiet-enabled');
        if (!start || !end || !digest || !enabled) return;
        this.pushMessage = '';
        try {
          await svc.setDeliverySettings({
            quietHoursEnabled: enabled.checked,
            quietStart: start.value || settings.quietStart,
            quietEnd: end.value || settings.quietEnd,
            // The window and the digest are wall clock times on the
            // traveler's own clock: save the device's zone with them.
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
            digestTime: digest.value || settings.digestTime,
          });
        } catch (e) {
          this.pushMessage =
            e instanceof Error ? e.message : 'The setting could not be saved.';
        }
        await this.render();
      })();
    };
    for (const id of ['#push-quiet-enabled', '#push-quiet-start', '#push-quiet-end', '#push-digest-time']) {
      body.querySelector(id)?.addEventListener('change', saveDeliverySettings);
    }
    body.querySelectorAll('.push-mute').forEach((el) => {
      el.addEventListener('change', () => {
        void (async () => {
          const tripId = (el as HTMLElement).dataset.trip;
          if (!tripId) return;
          this.pushMessage = '';
          try {
            await svc.setTripMuted(tripId, (el as HTMLInputElement).checked);
          } catch (e) {
            this.pushMessage =
              e instanceof Error ? e.message : 'The setting could not be saved.';
          }
          await this.render();
        })();
      });
    });
    body.querySelector('[data-action="push-register"]')?.addEventListener('click', () => {
      void (async () => {
        this.pushMessage = '';
        try {
          const result = await svc.registerDevice();
          this.pushMessage = result
            ? 'This device is registered for notifications.'
            : 'Notifications were not enabled on this device. On the web build there is no remote push; the app keeps working as it is.';
        } catch (e) {
          this.pushMessage =
            e instanceof Error ? e.message : 'Registration could not be completed.';
        }
        await this.render();
      })();
    });
  }

  // ---------- Calendar sync settings ----------

  // The Calendar sync card's body: attached feeds with their last
  // sync, the add form, the waiting change reviews, and the calendar
  // inbox. Rendered and wired as its own unit so every action can
  // refresh just this card's contents through a full re render.
  //
  // fix/settings-load-failure-class (Defect 8): the initial data
  // load is wrapped so a failure renders the add form with an empty
  // feed list and a retry button, instead of an unhandled rejection
  // that kills the rest of the Settings page wiring.
  private async wireCalendarSyncSettings(): Promise<void> {
    const host = this.root.querySelector('#calendar-sync-body');
    if (!host) return;
    const svc = this.repo.calendarSync();
    let feeds: Awaited<ReturnType<typeof svc.listFeeds>> = [];
    let trips: Awaited<ReturnType<typeof this.repo.listTrips>> = [];
    let inbox: Awaited<ReturnType<typeof svc.listInbox>> = [];
    let proposals: Awaited<ReturnType<typeof svc.listProposals>> = [];
    let calSyncLoadFailed = false;
    try {
      [feeds, trips, inbox, proposals] = await Promise.all([
        svc.listFeeds(),
        this.repo.listTrips(),
        svc.listInbox(),
        svc.listProposals(),
      ]);
    } catch {
      calSyncLoadFailed = true;
      // Fall back: trips at least come from the local store and
      // rarely fail on their own, so try them alone.
      try {
        trips = await this.repo.listTrips();
      } catch {
        trips = [];
      }
    }
    const tripName = (id: string | null): string =>
      id === null
        ? 'Any trip the dates fall in'
        : (trips.find((t) => t.id === id)?.title ?? 'A trip that is gone');
    const tripOptions = (selected: string): string =>
      '<option value="">Any trip the dates fall in</option>' +
      trips
        .map(
          (t) =>
            '<option value="' +
            t.id +
            '"' +
            (t.id === selected ? ' selected' : '') +
            '>' +
            esc(t.title) +
            '</option>',
        )
        .join('');
    const parts: string[] = [];
    // fix/settings-load-failure-class (Defect 8): a notice and retry
    // when the initial load failed, ahead of the form that always renders.
    if (calSyncLoadFailed) {
      parts.push(
        '<p class="muted">Calendar sync data could not be loaded. Your feeds are still on this device. You can add a new feed or try loading again.</p>' +
        '<p><button type="button" class="btn-secondary" data-action-retry="calendar-sync">Try again</button></p>',
      );
    }
    parts.push(
      '<p class="muted">Attach a calendar feed (the secret ICS link Google Calendar, Apple Calendar, and Outlook each publish) and the app keeps it in step: on every open it checks the feed, and anything new, changed, or removed arrives as a change review on the trip. Nothing lands on a plan without your say. Feeds stay on this device only.</p>',
    );
    if (feeds.length === 0 && !calSyncLoadFailed) {
      parts.push('<p class="muted">No calendar feeds attached yet.</p>');
    } else if (feeds.length > 0) {
      parts.push(
        '<ul class="plain">' +
          feeds
            .map((f) => {
              const status = f.lastError
                ? '<span class="warn">' + esc(f.lastError) + '</span>'
                : f.lastSyncAtISO
                  ? 'Last synced ' +
                    esc(new Date(f.lastSyncAtISO).toLocaleString()) +
                    (f.lastSummary ? ' — ' + esc(f.lastSummary) : '')
                  : 'Not synced yet.';
              return (
                '<li><strong>' +
                esc(f.label) +
                '</strong> · ' +
                esc(tripName(f.tripId)) +
                '<br /><span class="muted">' +
                status +
                '</span> <button type="button" class="btn-secondary" data-calsync-refresh="' +
                f.id +
                '">Refresh</button> <button type="button" class="btn-tertiary" data-calsync-remove="' +
                f.id +
                '">Remove</button></li>'
              );
            })
            .join('') +
          '</ul>',
      );
    }
    parts.push(
      '<form id="calsync-add-form" class="calsync-add-form"><label>Name ' +
        '<input name="label" type="text" placeholder="My calendar" autocomplete="off" /></label>' +
        '<label>Feed link <input name="url" type="url" required placeholder="https://…/basic.ics" autocomplete="off" /></label>' +
        '<label>Attach to <select name="tripId" autocomplete="off">' +
        tripOptions('') +
        '</select></label>' +
        '<p class="settings-actions"><button type="submit" class="btn-primary">Add feed</button></p></form>',
    );
    if (this.calSyncMessage) {
      parts.push('<p class="warn">' + esc(this.calSyncMessage) + '</p>');
    }
    if (proposals.length > 0) {
      const byTrip = new Map<string, number>();
      for (const p of proposals) byTrip.set(p.tripId, (byTrip.get(p.tripId) ?? 0) + 1);
      parts.push(
        '<p>' +
          [...byTrip.entries()]
            .map(
              ([tripId, count]) =>
                count +
                (count === 1 ? ' change review' : ' change reviews') +
                ' waiting on <a href="#/trip/' +
                tripId +
                '">' +
                esc(trips.find((t) => t.id === tripId)?.title ?? 'a trip') +
                '</a>',
            )
            .join('<br />') +
          '</p>',
      );
    }
    if (inbox.length > 0) {
      parts.push('<h3>Calendar inbox</h3>');
      parts.push(
        '<p class="muted">Events that fall outside every trip. Place one on a trip, or ignore it and it will not be offered again unless it changes.</p>',
      );
      parts.push(
        '<ul class="plain">' +
          inbox
            .map((entry) => {
              const e = entry.stored.event;
              const when =
                e.startMin === null
                  ? dateLabel(e.dateIso) + ', all day'
                  : dateLabel(e.dateIso) + ', ' + minutesToLabel(e.startMin);
              return (
                '<li><strong>' +
                esc(e.summary) +
                '</strong>, ' +
                esc(when) +
                ' · from ' +
                esc(entry.feedLabel) +
                ' <select aria-label="Place this event on a trip" autocomplete="off" data-calsync-place-trip="' +
                entry.feedId +
                ':' +
                esc(e.uid) +
                '">' +
                trips
                  .map((t) => '<option value="' + t.id + '">' + esc(t.title) + '</option>')
                  .join('') +
                '</select> <button type="button" class="btn-secondary" data-calsync-place="' +
                entry.feedId +
                ':' +
                esc(e.uid) +
                '">Place</button> <button type="button" class="btn-tertiary" data-calsync-ignore="' +
                entry.feedId +
                ':' +
                esc(e.uid) +
                '">Ignore</button></li>'
              );
            })
            .join('') +
          '</ul>',
      );
    }
    host.innerHTML = parts.join('');

    // fix/settings-load-failure-class (Defect 8): retry button wiring.
    host.querySelector('[data-action-retry="calendar-sync"]')?.addEventListener('click', () => {
      void this.render();
    });

    const addForm = host.querySelector('#calsync-add-form') as HTMLFormElement | null;
    addForm?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void (async () => {
        const data = new FormData(addForm);
        try {
          const feed = await svc.addFeed({
            label: String(data.get('label') ?? ''),
            url: String(data.get('url') ?? ''),
            tripId: String(data.get('tripId') ?? '') || null,
          });
          this.calSyncMessage = '';
          // A new feed syncs at once, so its first review or inbox
          // entries are already waiting when the card re renders.
          await svc.refreshFeed(feed.id, trips);
        } catch (e) {
          this.calSyncMessage =
            e instanceof Error ? e.message : 'That feed could not be added.';
        }
        await this.render();
      })();
    });
    host.querySelectorAll('[data-calsync-refresh]').forEach((el) => {
      el.addEventListener('click', () => {
        void (async () => {
          this.calSyncMessage = '';
          const feedId = (el as HTMLElement).dataset.calsyncRefresh!;
          const result = await svc.refreshFeed(feedId, trips);
          this.calSyncMessage = result.summary;
          await this.render();
        })();
      });
    });
    host.querySelectorAll('[data-calsync-remove]').forEach((el) => {
      el.addEventListener('click', () => {
        void (async () => {
          this.calSyncMessage = '';
          await svc.removeFeed((el as HTMLElement).dataset.calsyncRemove!);
          await this.render();
        })();
      });
    });
    host.querySelectorAll('[data-calsync-place]').forEach((el) => {
      el.addEventListener('click', () => {
        void (async () => {
          this.calSyncMessage = '';
          const key = (el as HTMLElement).dataset.calsyncPlace!;
          const feedId = key.slice(0, key.indexOf(':'));
          const uid = key.slice(key.indexOf(':') + 1);
          const select = host.querySelector(
            '[data-calsync-place-trip="' + CSS.escape(key) + '"]',
          ) as HTMLSelectElement | null;
          if (select && select.value) {
            await svc.placeInboxEvent(feedId, uid, select.value, this.repo, AUTHOR);
          }
          await this.render();
        })();
      });
    });
    host.querySelectorAll('[data-calsync-ignore]').forEach((el) => {
      el.addEventListener('click', () => {
        void (async () => {
          this.calSyncMessage = '';
          const key = (el as HTMLElement).dataset.calsyncIgnore!;
          const feedId = key.slice(0, key.indexOf(':'));
          const uid = key.slice(key.indexOf(':') + 1);
          await svc.ignoreInboxEvent(feedId, uid);
          await this.render();
        })();
      });
    });
  }

  // ---------- Builder flow ----------

  // Four steps on one page: pick cities with nights, pick sights and
  // dishes per city, pick where to stay per city, then buildItinerary
  // assembles an ordinary trip. Steps 2 and 3 sections show only for
  // cities picked in step 1. Presentation carries a clear progression
  // (ui/builder-steps.ts): every section is labelled "Step N of 4"
  // with its name, steps 1 to 3 carry one continuation button to the
  // next step, and step 4's one continuation is the submit itself.
  private async renderBuilder(): Promise<void> {
    const cities: { city: string; country: string }[] = [];
    for (const c of PLACE_CANDIDATES) {
      if (!cities.some((x) => x.city === c.city)) {
        cities.push({ city: c.city, country: c.country });
      }
    }
    // The dish universe: the curated seeds plus the merged panel
    // records, one entry per country, city, and dish.
    const dishUniverse: DishSeed[] = [];
    const dishSeen = new Set<string>();
    const addDish = (d: DishSeed): void => {
      const key = (d.country + '|' + d.city + '|' + d.dish).toLowerCase();
      if (dishSeen.has(key)) return;
      dishSeen.add(key);
      dishUniverse.push(d);
    };
    for (const d of DISH_SEEDS) addDish(d);
    for (const d of DISH_RECORDS) addDish(d);
    // fix/builder-dish-identity: dishesFor maps every rendered dish
    // to its canonical dishUniverse entry by the universe key
    // (country|city|dish), so a checkbox value is always a valid
    // universe index and a dish with no universe entry is never
    // rendered with value -1.
    const dishUniverseIndex = new Map<string, number>();
    for (let i = 0; i < dishUniverse.length; i++) {
      const key = (dishUniverse[i].country + '|' + dishUniverse[i].city + '|' + dishUniverse[i].dish).toLowerCase();
      dishUniverseIndex.set(key, i);
    }
    const dishesFor = (city: string): { dish: DishSeed; index: number }[] => {
      const fromRecords = dishesForCity(city);
      const merged: { dish: DishSeed; index: number }[] = [];
      const seen = new Set<string>();
      for (const d of [...fromRecords, ...dishUniverse.filter((x) => x.city === city)]) {
        const dedupeKey = (d.country + '|' + d.dish).toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const universeKey = (d.country + '|' + d.city + '|' + d.dish).toLowerCase();
        const idx = dishUniverseIndex.get(universeKey);
        // A dish with no universe entry is never rendered: its
        // checkbox would carry value -1 and submission could
        // never select it.
        if (idx === undefined) continue;
        merged.push({ dish: dishUniverse[idx], index: idx });
      }
      return merged;
    };

    const cityRows = cities
      .map(
        (c) =>
          '<p class="builder-city"><label><input type="checkbox" name="city" value="' +
          esc(c.city) +
          '" /> ' +
          esc(c.city) +
          ', ' +
          esc(c.country) +
          '</label> <label class="muted">nights <input type="number" name="nights-' +
          esc(c.city) +
          '" min="1" max="30" value="2" autocomplete="off" /></label></p>',
      )
      .join('');
    const pickSections = cities
      .map((c) => {
        const sights = candidatesForCity(c.city)
          .map(
            (p) =>
              '<label class="builder-pick"><input type="checkbox" name="pick" value="' +
              p.id +
              '" /> ' +
              esc(p.name) +
              ' <span class="muted">about ' +
              durationWords(p.estimatedDurationMin) +
              ' · ' +
              esc(p.idealTimeOfDay) +
              '</span></label>',
          )
          .join('');
        const dishes = dishesFor(c.city)
          .map(
            (entry) =>
              '<label class="builder-pick"><input type="checkbox" name="dish" value="' +
              entry.index +
              '" /> ' +
              esc(entry.dish.dish) +
              ' <span class="muted">' +
              esc(entry.dish.venueArchetype) +
              '</span></label>',
          )
          .join('');
        return (
          '<fieldset class="builder-picks" data-city-picks="' +
          esc(c.city) +
          '" hidden><legend>' +
          esc(c.city) +
          ': sights and dishes</legend>' +
          (sights || '<p class="muted">No sights in the catalog yet.</p>') +
          (dishes || '') +
          '</fieldset>'
        );
      })
      .join('');

    const lodgingSections = cities
      .map((c) => lodgingBlockHtml(c.city, c.country))
      .join('');

    this.root.innerHTML =
      '<header><a href="#/">' +
      s.appName +
      '</a><h1>Build a trip</h1></header><main>' +
      '<form id="builder-form">' +
      '<section class="card builder-step" id="' + BUILDER_STEPS[0].anchorId + '" tabindex="-1">' +
      builderStepHeadingHtml(BUILDER_STEPS[0]) +
      '<label>Trip title <input name="title" required autocomplete="off" /></label>' +
      '<label>Start date <input name="start" type="date" required autocomplete="off" /></label>' +
      cityRows +
      builderContinueHtml(BUILDER_STEPS[0]) +
      '</section>' +
      '<section class="card builder-step" id="' + BUILDER_STEPS[1].anchorId + '" tabindex="-1">' +
      builderStepHeadingHtml(BUILDER_STEPS[1]) +
      '<p class="muted">Pick a city above and its sights and dishes appear here. Anything that does not fit a day lands in Ideas.</p>' +
      pickSections +
      builderContinueHtml(BUILDER_STEPS[1]) +
      '</section>' +
      '<section class="card builder-step" id="' + BUILDER_STEPS[2].anchorId + '" tabindex="-1">' +
      builderStepHeadingHtml(BUILDER_STEPS[2]) +
      '<p class="muted">For each city, the area that best fits a first stay, and a link out to browse lodging there. Book anywhere you like, then add the reservation to the trip once you have it.</p>' +
      lodgingSections +
      builderContinueHtml(BUILDER_STEPS[2]) +
      '</section>' +
      '<section class="card builder-step" id="' + BUILDER_STEPS[3].anchorId + '" tabindex="-1">' +
      builderStepHeadingHtml(BUILDER_STEPS[3]) +
      '<p id="builder-error" class="warn"></p>' +
      '<button type="submit" class="builder-submit btn-primary">Build the trip</button></section>' +
      '</form></main>';

    const form = this.root.querySelector('#builder-form') as HTMLFormElement | null;
    if (!form) return;
    // Step continuations: one per step, moving to the next step's
    // section on this same page. Presentation only; no state changes.
    form.querySelectorAll('[data-builder-continue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = (btn as HTMLElement).getAttribute('data-builder-target') ?? '';
        const target = form.querySelector('#' + targetId) as HTMLElement | null;
        if (!target) return;
        if (typeof target.scrollIntoView === 'function') target.scrollIntoView();
        target.focus();
      });
    });
    form.querySelectorAll('input[name="city"]').forEach((box) => {
      box.addEventListener('change', () => {
        const city = (box as HTMLInputElement).value;
        const section = form.querySelector('[data-city-picks="' + city + '"]') as HTMLElement | null;
        if (section) section.hidden = !(box as HTMLInputElement).checked;
        const lodging = form.querySelector('[data-city-lodging="' + city + '"]') as HTMLElement | null;
        if (lodging) lodging.hidden = !(box as HTMLInputElement).checked;
      });
    });
    form.querySelectorAll('[data-homebase-input]').forEach((input) => {
      input.addEventListener('input', () => {
        const el = input as HTMLInputElement;
        const city = el.getAttribute('data-homebase-input') ?? '';
        const link = form.querySelector('[data-browse-link="' + city + '"]') as HTMLAnchorElement | null;
        if (!link) return;
        const area = el.value.trim() || city;
        link.href = browseStaysUrl(area, city);
        link.textContent = 'Browse stays in ' + area;
      });
    });
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      // One build per submit: a second submit while the saves are in
      // flight would create a duplicate trip.
      const submitBtn = form.querySelector('button[type="submit"]') as HTMLButtonElement | null;
      if (submitBtn?.disabled) return;
      if (submitBtn) submitBtn.disabled = true;
      void (async () => {
        const data = new FormData(form);
        const chosenCities = data
          .getAll('city')
          .map((v) => String(v))
          .map((city) => {
            const found = cities.find((c) => c.city === city);
            const nights = Number(data.get('nights-' + city) ?? 2);
            const homeBaseArea = String(data.get('homebase-' + city) ?? '').trim();
            return {
              city,
              country: found?.country ?? '',
              nights: Number.isFinite(nights) && nights > 0 ? Math.floor(nights) : 2,
              homeBase: homeBaseArea ? { areaName: homeBaseArea } : null,
            };
          });
        const errorEl = this.root.querySelector('#builder-error');
        if (chosenCities.length === 0) {
          if (errorEl) errorEl.textContent = 'Pick at least one city.';
          return;
        }
        const pickIds = new Set(data.getAll('pick').map((v) => String(v)));
        const dishIdx = new Set(data.getAll('dish').map((v) => Number(v)));
        const result = buildItinerary({
          title: String(data.get('title') ?? 'My trip'),
          createdBy: AUTHOR,
          createdAtISO: new Date().toISOString(),
          startDate: String(data.get('start')),
          cities: chosenCities,
          picks: PLACE_CANDIDATES.filter((p) => pickIds.has(p.id)),
          dishes: dishUniverse.filter((_, i) => dishIdx.has(i)),
          makeId: newId,
        });
        await this.repo.saveTrip(result.trip);
        for (const day of result.days) await this.repo.saveDay(day);
        for (const item of result.items) await this.repo.saveItem(item);
        // Anything the build could not fit is on the bench; say so on
        // the trip view the build lands on, instead of letting the
        // overflow pass silently.
        const overflowLine = benchOverflowLine(benchOverflowSummary(result));
        this.buildBenchNotice = overflowLine
          ? { tripId: result.trip.id, line: overflowLine }
          : null;
        location.hash = '#/trip/' + result.trip.id;
      })();
    });
  }

  // ---------- App chrome: the five tabs and their section strips ----------
  //
  // Navigation: five bottom tabs. Today is the live day. Itinerary
  // is the plan and builder, with the bench as a section. Wallet
  // (Kit) groups Tasks (checks, readiness, packing), Documents,
  // Essentials, and Money. Explore holds Highlights and Learn. Trip holds companions and group votes,
  // Share my itinerary and exports, Memories, and Settings. Every
  // older route keeps working; the tabs and strips are presentation
  // over the same routes, never a second copy of a feature.

  // Small line icons beside the tab labels (Nov 28, 2026: the real
  // app captures showed a text only bar reading as unfinished).
  // Inline SVG in current color, so the active tab's amber carries
  // the icon as well as the word.
  private static readonly TAB_ICONS: Record<TabKey, string> = {
    home: icon('home', { size: 19 }),
    today: icon('today', { size: 19 }),
    plan: icon('plan', { size: 19 }),
    wallet: icon('wallet', { size: 19 }),
    explore: icon('explore', { size: 19 }),
    trip: icon('trip', { size: 19 }),
  };

  private tabBarOverdueCount = 0;
  private tabBarHasNextPass = false;

  private tabBar(tripId: string, active: TabKey): string {
    const tab = (
      key: TabKey,
      href: string,
      label: string,
    ): string =>
      '<a class="tab-bar__link' +
      (active === key ? ' tab-bar__link--active' : '') +
      '" href="' +
      href +
      '"' +
      (active === key ? ' aria-current="page"' : '') +
      '>' +
      App.TAB_ICONS[key] +
      label +
      '</a>';
    return (
      '<div class="tab-bar-spacer" aria-hidden="true"></div>' +
      // The round Add or ask button lives on the two screens where the
      // right edge is clear (Today, Itinerary). Elsewhere it would cover
      // row actions; the Trip tab has the same entry as a row, and the n
      // key opens it on any screen.
      (active === 'today' || active === 'plan'
        ? '<button type="button" class="capture-fab" data-action="capture-open" data-trip="' +
          esc(tripId) +
          '" aria-label="' +
          CAPTURE_STRINGS.fab +
          '">+</button>'
        : '') +
      '<nav class="tab-bar" aria-label="Trip sections">' +
      tab('home', '#/', s.trips) +
      tab('today', '#/trip/' + tripId + '/today', s.today + (this.tabBarOverdueCount > 0 ? ' <span class="tab-bar__badge" aria-label="' + this.tabBarOverdueCount + ' overdue">' + this.tabBarOverdueCount + '</span>' : '')) +
      tab('plan', '#/trip/' + tripId, s.plan) +
      tab('wallet', '#/trip/' + tripId + '/kit', s.wallet + (this.tabBarHasNextPass ? ' <span class="tab-bar__badge tab-bar__badge--dot" aria-label="Next pass ready"></span>' : '')) +
      tab('explore', '#/trip/' + tripId + '/highlights', s.explore) +
      tab('trip', '#/trip/' + tripId + '/trip', s.tripTab) +
      '</nav>'
    );
  }

  private safeStatus(): string {
    return safeStatusHtml({ online: currentOnline(), lastSyncISO: null, nowISO: new Date().toISOString() });
  }

  // One strip builder for every tab's sections.
  private strip(
    label: string,
    active: string,
    items: ReadonlyArray<readonly [string, string, string]>,
  ): string {
    return (
      '<nav class="section-strip" aria-label="' +
      label +
      '">' +
      items
        .map(
          ([key, href, text]) =>
            '<a class="section-strip__link' +
            (active === key ? ' section-strip__link--active' : '') +
            '" href="' +
            href +
            '"' +
            (active === key ? ' aria-current="page"' : '') +
            '>' +
            text +
            '</a>',
        )
        .join('') +
      '</nav>'
    );
  }

  // The Explore tab's sections: saved ideas (the bench with
  // Highlights), Find new (Discover), Learn the trip, and the Guide.
  private planStrip(tripId: string, active: 'bench' | 'learn' | 'discover' | 'guide'): string {
    return this.strip(s.explore, active, [
      ['bench', '#/trip/' + tripId + '/highlights', s.savedIdeas],
      ['discover', '#/trip/' + tripId + '/discover', s.findNew],
      ['learn', '#/trip/' + tripId + '/learn', s.learnShort],
      ['guide', '#/trip/' + tripId + '/guide', s.guideShort],
    ]);
  }

  // The Wallet tab's sections: Documents (tickets first), Essentials,
  // Money.
  private kitStrip(tripId: string, active: 'documents' | 'essentials' | 'money'): string {
    return this.strip(s.wallet, active, [
      ['documents', '#/trip/' + tripId + '/vault', s.documents],
      ['essentials', '#/trip/' + tripId + '/essentials', s.essentials],
      ['money', '#/trip/' + tripId + '/money', s.money],
    ]);
  }

  // The Trip tab's list pages: Checklist and Packing.
  // The Trip tab: every button on one screen. Links go straight there; the
  // rest open their section under the grid.
  private tripTiles(tripId: string): string {
    const id = esc(tripId);
    // Each tile carries a small coloured icon: the Trip tab is a launcher, so it should be quick to
    // scan by shape and colour as well as by word. The words stay, so nothing depends on colour.
    const face = (ico: IconName, hue: number, label: string): string =>
      '<span class="hub-tile__ico" style="--hue:' + hue + '">' + icon(ico) + '</span><span class="hub-tile__label">' + label + '</span>';
    const link = (href: string, ico: IconName, hue: number, label: string): string =>
      '<a class="hub-tile" href="' + href + '">' + face(ico, hue, label) + '</a>';
    const open = (sec: string, ico: IconName, hue: number, label: string): string =>
      '<button type="button" class="hub-tile" data-hub-open="' + sec + '" aria-expanded="false">' + face(ico, hue, label) + '</button>';
    return (
      '<nav class="hub-tiles" aria-label="Trip">' +
      link('#/trip/' + id + '/checks', 'check', 145, 'To do') +
      '<button type="button" class="hub-tile" data-action="capture-open" data-trip="' + id + '">' + face('ask', 265, 'Add or ask') + '</button>' +
      link('#/trip/' + id + '/import', 'plus', 18, 'Add to trip') +
      link('#/trip/' + id + '/wrapped', 'story', 330, 'Trip story') +
      open('photos', 'camera', 195, 'Photos') +
      open('people', 'people', 40, 'People') +
      open('safety', 'essentials', 8, 'Safety') +
      open('calendar', 'calendar', 215, 'Calendar') +
      open('share', 'share', 285, 'Share') +
      open('memories', 'heart', 345, 'Memories') +
      open('manage', 'sliders', 165, 'Manage') +
      link('#/settings', 'settings', 230, 'Settings') +
      '</nav>'
    );
  }

  private tripStrip(tripId: string, active: 'tasks' | 'packing'): string {
    return this.strip(s.tripTab, active, [
      ['tasks', '#/trip/' + tripId + '/checks', s.checklist],
      ['packing', '#/trip/' + tripId + '/packing', s.packing],
    ]);
  }

  // Today shows the day you are on. A one day peek ahead is allowed, but it
  // says plainly that the Itinerary is the place to browse the days.
  private peekButton(days: readonly Day[], viewedDate: string, previewing: boolean): string {
    if (previewing) {
      return '<button class="today-quickbar__btn" data-action="today-peek-back">Back to today</button>';
    }
    const next = days.find((d) => d.date > viewedDate);
    if (!next) return '';
    const d = new Date(viewedDate + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    const tomorrow = d.toISOString().slice(0, 10) === next.date;
    return (
      '<button class="today-quickbar__btn" data-action="today-peek" data-date="' +
      esc(next.date) +
      '">' +
      (tomorrow ? 'Tomorrow' : 'Next day') +
      ' ›</button>'
    );
  }

  private previewBanner(tripId: string, day: Day, previewing: boolean): string {
    if (!previewing) return '';
    return voiceNoteHtml(
      'waiting',
      '<p><b>Looking ahead at ' +
        esc(dateLabel(day.date)) +
        '.</b> Today is for the day you are on. To browse the plan, use the Itinerary.</p><p>' +
        '<button type="button" class="btn-primary" data-action="peek-itinerary" data-trip="' +
        esc(tripId) +
        '" data-day="' +
        esc(day.id) +
        '">Open this day in Itinerary</button> ' +
        '<button type="button" class="btn-tertiary" data-action="today-peek-back">Back to today</button></p>',
      'peek-banner',
    );
  }

  // The "Before you go" list derived from the trip's own data (documents in
  // the vault, bookings): shown on the Checklist page, summarized on the
  // Itinerary. Empty outside the readiness window.
  private async readinessCard(
    trip: Trip,
    days: Day[],
    allItems: Item[],
  ): Promise<{ html: string; summary: string; pct: number } | null> {
    if (!isReadinessWindow(trip, todayIso())) return null;
    const vaultDocs = await Promise.resolve()
      .then(() => this.vault.list({ tripId: trip.id }))
      .catch(() => []);
    let readinessHtml = '';
      const manualDone = await this.repo.readinessManualDone(trip.id);
      const rawReadiness = buildDepartureReadiness({
        trip,
        days,
        items: allItems,
        documents: vaultDocs,
      });
      const manualIds = new Set(
        rawReadiness.filter((e) => e.state === 'manual').map((e) => e.id),
      );
      const readinessEntries = resolveDepartureReadiness(rawReadiness, manualDone);
      const readinessRow = (entry: (typeof readinessEntries)[number]): string => {
        const isDone = entry.state === 'done';
        const toggle = manualIds.has(entry.id)
          ? '<button class="today-checks__complete checks-row__toggle' +
            (isDone ? ' btn-secondary' : '') +
            '" data-action="readiness-toggle" data-trip="' +
            trip.id +
            '" data-entry="' +
            esc(entry.id) +
            '" data-done="' +
            (isDone ? '0' : '1') +
            '">' +
            (isDone ? 'Reopen' : 'Done') +
            '</button>'
          : '';
        return (
          '<li class="today-checks__item checks-row' +
          (isDone ? ' checks-row--done done' : '') +
          '"><span class="today-checks__title checks-row__title">' +
          esc(entry.label) +
          '</span>' +
          (entry.evidence
            ? '<span class="today-checks__meta checks-row__meta">' + esc(entry.evidence) + '</span>'
            : '') +
          toggle +
          '</li>'
        );
      };
      // What still needs you leads; what is already proven folds away.
      const pending = readinessEntries.filter((e) => e.state !== 'done');
      const proven = readinessEntries.filter((e) => e.state === 'done');
      const pct = readinessEntries.length
        ? Math.round((proven.length / readinessEntries.length) * 100)
        : 100;
      readinessHtml =
        '<section class="card departure-readiness"><h2>Before you go</h2>' +
        '<p class="muted">' +
        esc(readinessSummary(readinessEntries)) +
        '. Items tick themselves off when the trip data proves them.</p>' +
        '<span class="readiness-meter" role="progressbar" aria-label="Ready for the trip" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
        pct +
        '"><span class="readiness-meter__fill" style="width:' +
        pct +
        '%"></span></span>' +
        (!pending.length && proven.length && celebrationsOn()
          ? momentCard({ pose: 'cheer', title: "You're all set.", detail: 'Everything we can check is in place. Have a great trip.' }).outerHTML
          : '') +
        (pending.length
          ? '<ul class="today-checks__list plain">' + pending.map(readinessRow).join('') + '</ul>'
          : '') +
        (proven.length
          ? '<details class="readiness-done"><summary>Ready (' +
            proven.length +
            ')</summary><ul class="today-checks__list plain">' +
            proven.map(readinessRow).join('') +
            '</ul></details>'
          : '') +
        '</section>';
        return { html: readinessHtml, summary: readinessSummary(readinessEntries), pct };
  }

  // ---------- Trip view with day cards (the Plan tab) ----------

  private async renderTrip(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const allItems = await this.repo.listTripItems(tripId);
    this.planAllItems = allItems;
    this.planDays = days;
    const walletDocs = await Promise.resolve()
      .then(() => this.vault.list({ tripId: trip.id }))
      .catch(() => []);
    this.walletItemIds = new Set(
      walletDocs
        .filter((d) => isWalletDocument(d))
        .flatMap((d) => [d.itemId, d.linkedItemId ?? null])
        .filter((x): x is string => typeof x === 'string'),
    );
    // Opening a trip runs the readiness generator: entry checks are
    // created from the itinerary itself and stale ones retired.
    const checks = await this.ensureReadiness(trip, days, allItems);
    const pins = new Map<string, { event: EntryEvent; ready: number; total: number }>();
    for (const event of entryEvents(days, allItems)) {
      const count = readinessForCountry(checks, event.country);
      pins.set(event.dayId, { event, ready: count.ready, total: count.total });
    }
    // City safety note pins: the first day in each city carries that
    // city's Essentials safety notes at the top of its day card.
    const cityPins = cityNotePins(days, allItems);
    // Simple view (the shared low power mode, toggled by the plan
    // controls button below): while it is on, each day renders as
    // the plain day list instead of its rich card, the same list
    // Today shows in this mode. The mounts land after the HTML,
    // below. Without this branch the button changed nothing on
    // this view: the flag was set and the same cards came back.
    const simpleView = isLowPowerEnabled();
    const cards: string[] = [];
    for (const day of days) {
      const pin = pins.get(day.id);
      if (pin) cards.push(this.countryPin(trip, pin.event, pin.ready, pin.total));
      cards.push(
        simpleView
          ? this.simpleDaySection(day)
          : await this.dayCard(
              trip,
              day,
              stayPresenceForDay(day, days, allItems),
              cityPins.get(day.id) ?? null,
              stayCheckOutsForDay(day, allItems),
            ),
      );
    }
    // ----- Readiness summary card (Package 5) -----
    const familySummary = overallFamilyReadiness(checks, trip.id);
    const entryCount = readinessForCountry(checks, '').total === 0
      ? checks.filter((c) => c.generated === true && c.tripId === trip.id && c.sourceRef !== undefined && !READINESS_RULES_IDS_SET.has(c.sourceRef)).length
      : 0;
    if (familySummary.size > 0) {
      let summaryRows = '';
      for (const family of ALL_FAMILIES) {
        const fc = familySummary.get(family);
        if (!fc) continue;
        const pctDone = fc.total > 0 ? Math.round((fc.ready / fc.total) * 100) : 100;
        summaryRows +=
          '<li class="readiness-family-row">' +
          '<a class="readiness-family-link" href="#/trip/' + esc(trip.id) + '/readiness/' + esc(family) + '">' +
          '<span class="readiness-family-label">' + esc(FAMILY_LABELS[family]) + '</span>' +
          '<span class="readiness-family-count muted">' + fc.ready + ' of ' + fc.total + ' ready</span>' +
          '<span class="readiness-meter readiness-meter--small" role="progressbar" aria-label="' + esc(FAMILY_LABELS[family]) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pctDone + '">' +
          '<span class="readiness-meter__fill" style="width:' + pctDone + '%"></span></span>' +
          '</a></li>';
      }
      if (summaryRows) {
        const totalAll = [...familySummary.values()].reduce((s, v) => s + v.total, 0);
        const readyAll = [...familySummary.values()].reduce((s, v) => s + v.ready, 0);
        // Defect 13: suppress the "0 of 0" readiness card when the
        // trip has no readiness items at all (a placeholder trip or a
        // trip with no entry rules). A zero total is not a readiness
        // achievement; it is an empty state.
        if (totalAll > 0) {
          cards.push(
            '<section class="card readiness-summary-card">' +
            '<h2>Trip Readiness</h2>' +
            '<p class="muted">' + readyAll + ' of ' + totalAll + ' items ready across all families.</p>' +
            '<ul class="readiness-family-list plain">' + summaryRows + '</ul>' +
            '</section>',
          );
        }
      }
    }

    {
      // R66-1: say so for a country with no readiness list, so silence is not read as "nothing to check".
      const gapLine = readinessGapLine(countriesWithoutReadiness(days, allItems.filter((i) => i.tripId === trip.id)));
      if (gapLine) cards.push('<section class="card readiness-gap-card"><h2>Not covered yet</h2><p class="muted">' + esc(gapLine) + '</p></section>');
    }

    // To-dos that landed in the days (an import, or typed in): offer to
    // move them to the Checklist, where they belong, in one tap.
    const chores = choresIn(allItems);
    const choresDismissed = chores.length
      ? await this.repo.isChoresNoticeDismissed(trip.id)
      : false;
    const choresNotice = chores.length && !choresDismissed
      ? '<section class="card chores-notice import-notice"><p><b>' +
        chores.length +
        (chores.length === 1 ? ' to-do is' : ' to-dos are') +
        ' in your days.</b> They fit better on your Checklist.</p><ul class="plain">' +
        chores.slice(0, 4).map((c) => '<li>' + esc(c.title) + '</li>').join('') +
        '</ul><p><button class="btn-primary" data-action="chores-move" data-trip="' +
        esc(trip.id) +
        '">Move to Checklist</button> <button class="btn-tertiary" data-action="chores-dismiss" data-trip="' +
        esc(trip.id) +
        '">Dismiss</button></p></section>'
      : '';
    // The builder's bench overflow notice, when this trip was just
    // built with overflow: one plain line at the top, dismissible.
    const benchNotice =
      this.buildBenchNotice && this.buildBenchNotice.tripId === trip.id
        ? '<section class="card build-bench-notice import-notice"><p>' +
          esc(this.buildBenchNotice.line) +
          '</p><p><button class="btn-tertiary" data-action="build-bench-dismiss">Got it</button></p></section>'
        : '';
    const changedNotice =
      this.parseChangedNotice && this.parseChangedNotice.tripId === trip.id
        ? '<section class="card parse-changed-notice import-notice"><p>' +
          esc(this.parseChangedNotice.line) +
          '</p>' +
          (this.parseChangedNotice.details.length
            ? '<ul class="plain">' +
              this.parseChangedNotice.details
                .map((line) => '<li class="muted">' + esc(line) + '</li>')
                .join('') +
              '</ul>'
            : '') +
          '<p><button class="btn-tertiary" data-action="parse-changed-dismiss">Got it</button></p></section>'
        : '';
    const dedupeNotice =
      this.dedupeNotice && this.dedupeNotice.tripId === trip.id
        ? '<section class="card dedupe-notice import-notice"><p>' +
          esc(this.dedupeNotice.line) +
          '</p><p><button class="btn-tertiary" data-action="dedupe-notice-dismiss">Got it</button></p></section>'
        : '';
    const importUndoNotice =
      this.importUndo && this.importUndo.tripId === trip.id
        ? '<section class="card import-notice import-undo"><p>Added to this trip. Not what you wanted?</p><p><button class="btn-secondary" data-action="import-undo">Undo this import</button> <button class="btn-tertiary" data-action="import-undo-dismiss">Keep it</button></p></section>'
        : '';
    // The replan offer for an applied changed confirmation, mounted
    // as a change review into this placeholder after the HTML lands.
    const changedReplanHtml =
      this.changedReplan && this.changedReplan.tripId === trip.id
        ? '<section class="card changed-replan"><div id="changed-replan"></div></section>'
        : '';
    // Calendar sync proposals waiting on this trip, each mounted as
    // a change review into its placeholder after the HTML lands.
    // Persisted by the sync service, so a refresh on app open leaves
    // them here until the traveler applies or dismisses each one.
    const calSyncProposals = await this.repo.calendarSync().listProposals(trip.id);
    // Push producers on the events this page already computes: a
    // waiting calendar sync proposal is a replan ready for review
    // (notify the owner), and a configured safety schedule may have
    // a missed check in (notify the buddy). Both run in the
    // background; dedupe keys make every re render free, and an
    // unsynced trip simply produces nothing.
    if (this.pushShare) {
      const svc = this.pushShare;
      void (async () => {
        for (const proposal of calSyncProposals) {
          await svc.notifyProposalReady(trip.id, proposal.id).catch(() => undefined);
        }
        const safety = readSafetyState(trip.id);
        if (safetyConfigured(safety.config)) {
          await svc
            .sweepMissedCheckIns({
              tripId: trip.id,
              config: safety.config,
              tripDates: days.map((d) => d.date),
              lastCheckInISO: safety.lastCheckInISO,
              nowISO: new Date().toISOString(),
            })
            .catch(() => undefined);
        }
      })();
    }
    const calSyncHtml = calSyncProposals
      .map(
        (p) =>
          '<section class="card calsync-review"><div id="calsync-proposal-' +
          p.id +
          '"></div></section>',
      )
      .join('');
    // Departure readiness, in the window before the trip: the
    // checklist is derived from the trip's own data on every render
    // (core/departure-readiness.ts); only the hand ticks are stored.
    // The vault read goes through a promise conversion so a vault
    // that cannot list (a stub, a locked vault) reads as no
    // documents instead of breaking the trip page render.
    const vaultDocs = await Promise.resolve()
      .then(() => this.vault.list({ tripId: trip.id }))
      .catch(() => []);
    // Backup plans: what the traveler dropped lives here instead of being
    // deleted, with a way to put each back. Shown only when there is one.
    const droppedItems = allItems.filter((i) => i.status === 'dropped');
    const backupHtml = droppedItems.length
      ? '<section class="card backup-plans"><h2>Backup plans</h2><p class="muted">Dropped from the plan, kept here. Put one back if the day changes.</p><ul class="plain">' +
        droppedItems
          .map((i) => {
            const day = days.find((d) => d.id === i.dayId);
            return (
              '<li><span>' + esc(i.title) + (day ? ' <span class="muted">' + esc(dateLabel(day.date)) + '</span>' : '') +
              '</span> <button class="btn-tertiary" data-action="restore-item" data-trip="' + esc(trip.id) + '" data-item="' + esc(i.id) + '" aria-label="Put back ' + esc(i.title) + '">Put back</button></li>'
            );
          })
          .join('') +
        '</ul></section>'
      : '';
    const readiness = await this.readinessCard(trip, days, allItems);
    const readinessHtml = readiness
      ? '<a class="card readiness-summary" href="#/trip/' + esc(trip.id) + '/checks"><span class="readiness-summary__text"><b>Before you go</b> ' +
        esc(readiness.summary) +
        '</span><span class="readiness-meter" aria-hidden="true"><span class="readiness-meter__fill" style="width:' +
        readiness.pct +
        '%"></span></span><span class="readiness-summary__go">See your to-dos ›</span></a>'
      : '';
    // The trip's offline pack: status and the download/remove
    // actions. Opening a pack is a local read (services/offline-
    // packs.ts), so this renders with the network off too.
    const existingPack = await this.repo
      .offlinePacks()
      .openPack(trip.id)
      .catch(() => null);
    const offlinePackHtml =
      '<section class="card offline-pack"><h2>Offline pack</h2>' +
      (existingPack
        ? '<p class="muted">Downloaded ' +
          esc(dateLabel(existingPack.builtAtISO.slice(0, 10))) +
          (existingPack.tiles.length > 0
            ? ': the trip, its place details, ' + existingPack.tilesStored + ' of ' + existingPack.tiles.length + ' map tiles, about '
            : ': the trip and its place details, about ') +
          esc(packSizeLabel(existingPack.storedBytes)) +
          '.</p>' +
          (existingPack.tilesNote ? '<p class="muted">' + esc(existingPack.tilesNote) + '</p>' : '') +
          '<p><button class="btn-secondary" data-action="offline-pack-download" data-trip="' +
          trip.id +
          '">Download again</button> <button class="btn-tertiary" data-action="offline-pack-remove" data-trip="' +
          trip.id +
          '">Remove pack</button></p>'
        : '<p class="muted">Save this trip and its map for no signal.</p>' +
          (vaultDocs.length > 0
            ? '<p class="muted">Documents to include:</p>' +
              vaultDocs
                .map(
                  (doc) =>
                    '<label class="offline-doc"><input type="checkbox" class="offline-doc-choice" value="' +
                    esc(doc.id) +
                    '" /> ' +
                    esc(doc.name) +
                    '</label>',
                )
                .join('') +
              ''
            : '') +
          '<p><button class="btn-secondary" data-action="offline-pack-download" data-trip="' +
          trip.id +
          '">Download offline pack</button></p>') +
      '<p class="muted">' +
      esc('Map data © OpenStreetMap contributors.') +
      '</p></section>';
    // A finished trip opens to its book: the album banner leads the
    // page, ahead of the planner cards.
    const albumBanner =
      trip.endDate < todayIso()
        ? '<section class="card album-banner"><h2>' +
          s.album +
          '</h2><p class="muted">This trip is finished, so it opens to its album: your photos first, then the days as they happened, including which swaps won.</p>' +
          '<p><a class="button" href="#/trip/' +
          trip.id +
          '/album">Open the album</a></p></section>'
        : '';
    // Review flags: what the parser is unsure of, listed under each
    // booking before the traveler confirms. Information only; the
    // confirm flow is unchanged.
    const reviewFlags = reviewFlagsFor(
      [...this.parsed, ...this.parsedExtras],
      this.parsedSourceText,
      {
        existingItems: allItems,
        dateByDayId: new Map(days.map((d) => [d.id, d.date])),
      },
    );
    const flagsHtml = (b: ParsedTier1Booking): string => {
      const own = reviewFlags.filter((f) => f.booking === b);
      // Parsed versus confirmed (core/needs-check.ts, the shared
      // derivation the item expansion and the Now gate also use):
      // one summary line naming the high consequence fields that
      // still need a check for this booking, labels only.
      const needs = needsCheckForParsedBooking(b, this.parsedSourceText);
      const needsHtml = needs.hasNeedsCheck
        ? '<p class="muted needs-check">Needs a check: ' +
          esc(needs.fields.map((f) => f.label).join(', ')) +
          '.</p>'
        : '';
      const flagsList = own.length
        ? '<ul class="plain">' +
          own
            .map(
              (f) =>
                '<li class="muted">' +
                esc(f.message) +
                // The reimport difference lines on a changed
                // reimport flag (parse/reimport-diff.ts): the
                // material differences, stored value to new value,
                // plus the retention line.
                (f.details?.length
                  ? '<ul class="plain">' +
                    f.details.map((line) => '<li>' + esc(line) + '</li>').join('') +
                    '</ul>'
                  : '') +
                // The source excerpt, openable from the disputed
                // field's flag: the booking's own lines of the
                // paste, so the reading can be checked against the
                // words it was read from.
                (f.sourceExcerpt
                  ? '<details class="flag-source"><summary>See the source</summary><pre>' +
                    esc(f.sourceExcerpt) +
                    '</pre></details>'
                  : '') +
                '</li>',
            )
            .join('') +
          '</ul>'
        : '';
      return needsHtml + flagsList;
    };
    const parsedDateByDayId = new Map(days.map((d) => [d.id, d.date]));
    const parsedList = this.parsed
      .map((b, idx) => {
        // A changed reimport (flagged already-on-trip-changed, its
        // difference lines rendered by flagsHtml above the button)
        // offers the explicit apply: the traveler confirms the new
        // details into the stored booking, in place, instead of the
        // default keep back. The flag also fires for an identity
        // matching retime (same date, route, and flight number, new
        // times), which the duplicate first gate in apply keeps back
        // as a duplicate and applyChangedConfirmation cannot target:
        // the button is offered only when a changed target actually
        // exists, so it never renders as a dead button.
        const changedApplyBtn =
          reviewFlags.some(
            (f) => f.booking === b && f.kind === 'already-on-trip-changed',
          ) &&
          findChangedReimportItem(b, allItems, parsedDateByDayId) !== null
            ? '<p><button class="btn-primary" data-action="parse-apply-changed" data-trip="' +
              trip.id +
              '" data-index="' +
              idx +
              '">Apply the new times</button></p>'
            : '';
        if (b.kind === 'flight') {
          return (
            '<li>' +
            esc(b.flightNumber) +
            ' ' +
            esc(b.fromCity) +
            ' to ' +
            esc(b.toCity) +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.departMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        if (b.kind === 'train' || b.kind === 'transport') {
          const serviceNumber = b.kind === 'train' ? b.trainNumber : b.serviceNumber;
          const fromName = b.kind === 'train' ? b.fromStation : b.fromName;
          const toName = b.kind === 'train' ? b.toStation : b.toName;
          return (
            '<li>' +
            (serviceNumber ? esc(serviceNumber) + ' ' : '') +
            esc(fromName) +
            ' to ' +
            esc(toName) +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.departMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        if (b.kind === 'event') {
          return (
            '<li>' +
            esc(b.title) +
            (b.venue ? ', ' + esc(b.venue) : '') +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.startMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        return (
          '<li>' +
          esc(b.propertyName) +
          ', ' +
          dateLabel(b.checkInDate) +
          ' to ' +
          dateLabel(b.checkOutDate) +
          ', ' +
          b.nights +
          ' nights' +
          (b.reference ? ', ref ' + esc(b.reference) : '') +
          flagsHtml(b) +
          changedApplyBtn +
          '</li>'
        );
      })
      .join('');
    // Extras render in the same review list with their flags.
    // Tier 1 readings are all applicable bookings since the
    // simulated traveler fixes (Nov 30, 2026), so this list is
    // empty in practice; it stays as the rendering seam for any
    // future shape apply cannot store yet.
    const extrasList = this.parsedExtras
      .map((b) => {
        if (b.kind === 'train') {
          return (
            '<li>' +
            esc(b.operator) +
            (b.trainNumber ? ' ' + esc(b.trainNumber) : '') +
            ' ' +
            esc(b.fromStation) +
            ' to ' +
            esc(b.toStation) +
            ', ' +
            dateLabel(b.dateIso) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            '</li>'
          );
        }
        if (b.kind === 'event') {
          return (
            '<li>' +
            esc(b.title) +
            (b.venue ? ', ' + esc(b.venue) : '') +
            ', ' +
            dateLabel(b.dateIso) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            '</li>'
          );
        }
        return '';
      })
      .join('');
    this.root.innerHTML =
      '<header><a class="back-link" href="#/">‹ All trips</a><h1 class="title-edit"><span class="title-edit__text">' +
      esc(trip.title) +
      '</span><button type="button" class="pencil-btn" data-action="edit-title" data-kind="trip" data-trip="' +
      esc(trip.id) +
      '" aria-label="Rename this trip">' +
      icon('pencil', { size: 18 }) +
      '</button></h1>' +
      (trip.destinations.length > 0
        ? '<p class="trip-meta">' +
          esc(trip.destinations.join(' · ')) +
          ' — ' +
          dateLabel(trip.startDate) +
          ' to ' +
          dateLabel(trip.endDate) +
          '</p>'
        : '') +
      '</header><main>' +
      '<div class="plan-bar"><p class="plan-controls"><button class="btn-tertiary" data-action="plan-search">Search</button> <button class="btn-tertiary" data-action="low-power">' +
      icon('eye', { size: 18 }) +
      (simpleView ? 'Full view' : 'Simple view') +
      '</button>' +
      (simpleView
        ? ''
        : ' <button class="btn-tertiary" data-action="plan-expand-all">' +
          (this.planOpen.size > 0 ? 'Collapse all' : 'Expand all') +
          '</button>') +
      '</p>' +
      (simpleView
        ? ''
        : '<nav class="plan-day-rail" aria-label="Jump to a day">' +
          days
            .map(
              (d) =>
                '<button type="button" class="plan-day-rail__day' +
                (d.date === todayIso() ? ' plan-day-rail__day--today' : '') +
                '" data-action="plan-jump" data-day="' +
                esc(d.id) +
                '">' +
                esc(dateLabel(d.date)) +
                '</button>',
            )
            .join('') +
          '</nav>') +
      '</div>' +
      (simpleView || planHintSeen() ? '' : '<p class="plan-hint"><span>Tap any stop to open it. Everything about it is inside.</span> <button class="btn-tertiary" data-action="plan-hint-dismiss">Got it</button></p>') +
      '<div id="trip-search"></div>' +
      (simpleView ? '' : tripRibbonHtml(buildRibbon(trip, days, allItems, todayIso()))) +
      choresNotice +
      benchNotice +
      changedNotice +
      dedupeNotice +
      importUndoNotice +
      changedReplanHtml +
      '<div class="plan-split">' +
      (simpleView
        ? ''
        : '<nav class="plan-rail-pane" id="plan-rail-pane" aria-label="Days of the trip">' +
          days
            .map(
              (d) =>
                '<button type="button" class="plan-rail-pane__day' +
                (d.date === todayIso() ? ' plan-rail-pane__day--today' : '') +
                '" data-action="plan-jump" data-day="' + esc(d.id) + '" tabindex="-1">' +
                '<span class="plan-rail-pane__date">' + esc(dateLabel(d.date)) + '</span>' +
                (d.title ? '<span class="plan-rail-pane__title">' + esc(d.title) + '</span>' : '') +
                '</button>',
            )
            .join('') +
          '</nav>') +
      '<div class="plan-days">' + cards.join('') + '</div>' +
      '<aside class="plan-map-pane" id="plan-map-pane" aria-label="Map of the day" hidden><h2 class="plan-map-pane__title" id="plan-map-title"></h2><div id="plan-map-host"></div><div id="plan-detail-host"></div></aside></div>' +
      '<div class="plan-after">' +
      readinessHtml +
      calSyncHtml +
      backupHtml +
      albumBanner +
      '</div>' +
      offlinePackHtml +
      '<div class="plan-tools plan-tools--collapsed"><a class="plan-tools__entry" href="#/trip/' + trip.id + '/import">Add to trip</a></div>' +
      '</main>' +
      this.tabBar(trip.id, 'plan');
    this.bindCommon();
    // Simple view: mount the plain day list into each day's host,
    // the same list Today mounts in this mode. Picking a stop
    // leaves the mode and re renders the full itinerary, the same
    // exit Today's list offers.
    if (simpleView) {
      for (const day of days) {
        const simpleEl = this.root.querySelector('#simple-day-' + day.id);
        if (!simpleEl) continue;
        const dayItems = allItems.filter((i) => i.dayId === day.id);
        const branches = await this.repo.listBranches(day.id);
        const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
        this.mounts.push(
          mountDayList(simpleEl as HTMLElement, {
            day,
            items: visibleUnderBranch(dayItems, selections),
            branches,
            destinations: trip.destinations,
            nowMin: nowMinutes(),
            isToday: day.date === todayIso(),
            stayPresence: stayPresenceForDay(day, days, allItems),
            stayCheckOuts: stayCheckOutsForDay(day, allItems),
            onSelect: () => {
              setLowPowerEnabled(false);
              void this.render();
            },
          }),
        );
      }
    }
    // Mount the pending changed confirmation replan review, if any.
    const changedReplanEl = this.root.querySelector('#changed-replan');
    if (changedReplanEl && this.changedReplan && this.changedReplan.tripId === trip.id) {
      const pending = this.changedReplan;
      changedReplanEl.appendChild(
        renderChangeReview(pending.review, {
          onApply: () => {
            void (async () => {
              const undo = await applyDisruptionPlan(this.repo, pending.dayItems, pending.plan);
              await this.repo
                .undoHistory()
                .record(
                  unifiedEntryForReflowUndo(trip.id, 'disruption', 'Disruption change', undo),
                );
              this.notifyReflowApplied(trip, 'changed-' + pending.dayId + '-' + new Date().toISOString());
              this.changedReplan = null;
              await this.render();
            })();
          },
          onCancel: () => {
            this.changedReplan = null;
            void this.render();
          },
        }),
      );
    }
    // Mount the waiting calendar sync reviews, if any.
    for (const proposal of calSyncProposals) {
      const el = this.root.querySelector('#calsync-proposal-' + proposal.id);
      if (!el) continue;
      el.appendChild(
        renderChangeReview(proposal.review, {
          applyLabel: 'Apply to this trip',
          cancelLabel: 'Dismiss',
          onApply: () => {
            void (async () => {
              await this.repo
                .calendarSync()
                .acceptProposal(proposal.id, this.repo, AUTHOR);
              await this.render();
            })();
          },
          onCancel: () => {
            void (async () => {
              await this.repo.calendarSync().dismissProposal(proposal.id);
              await this.render();
            })();
          },
        }),
      );
    }
    // One forecast chip per day header, for that day's place. The weather
    // backdrop follows the day in the middle of the screen.
    const dayForecasts = new Map<string, ReturnType<typeof weatherMood>>();
    let activeDayId: string | null = days[0]?.id ?? null;
    const showActiveWeather = (): void => {
      if (this.route()[0] !== 'trip' || (this.route()[2] && this.route()[2] !== 'today')) return;
      const m = activeDayId ? dayForecasts.get(activeDayId) : null;
      if (m) setWeather(m);
    };
    for (const day of days) {
      const forecastEl = this.root.querySelector('#forecast-' + day.id);
      if (forecastEl) {
        this.mounts.push(
          mountForecastChip(forecastEl as HTMLElement, {
            provider: this.forecast,
            place: cityForDay(day, allItems)?.city ?? null,
            dateISO: day.date,
            onForecast: (f) => {
              dayForecasts.set(day.id, weatherMood(f));
              if (day.id === activeDayId) showActiveWeather();
            },
          }),
        );
      }
    }
    if (typeof IntersectionObserver !== 'undefined' && days.length > 1) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const id = (e.target as HTMLElement).id.replace(/^day-/, '');
            if (id && id !== activeDayId) {
              activeDayId = id;
              // A day with no forecast keeps the last weather out: show none.
              if (dayForecasts.get(id)) showActiveWeather();
              else clearWeather();
            }
          }
        },
        { rootMargin: '-45% 0px -50% 0px' },
      );
      for (const day of days) {
        const sec = this.root.querySelector('#day-' + day.id);
        if (sec) io.observe(sec);
      }
      this.mounts.push({ destroy: () => io.disconnect() });
    }
    // Holiday context per day header, filled in the background: one
    // fetch per country and year (the provider caches), the line
    // names the day's public holiday, and a booked place on a
    // holiday gets a closure flag on its day card. A day with no
    // holiday, or a country the catalog cannot place, stays blank.
    void (async () => {
      const byKey = new Map<string, ReturnType<NagerHolidayProvider['holidaysFor']>>();
      for (const day of days) {
        const lineEl = this.root.querySelector('#holiday-' + day.id);
        const flagsEl = this.root.querySelector('#holiday-flags-' + day.id);
        if (!lineEl || !flagsEl) continue;
        const city = cityForDay(day, allItems)?.city ?? null;
        const code = city ? countryCodeForPlace(city) : null;
        if (!code) continue;
        const year = Number(day.date.slice(0, 4));
        const key = code + '|' + year;
        if (!byKey.has(key)) {
          byKey.set(key, this.holidays.holidaysFor(code, year));
        }
        const holidays = await byKey.get(key);
        if (!lineEl.isConnected || !holidays) continue;
        const context = holidayContextForDay({
          day,
          items: allItems.filter((i) => i.dayId === day.id),
          holidays,
        });
        if (context.contextLine) {
          lineEl.textContent = context.contextLine;
        }
        if (context.closureFlags.length > 0) {
          flagsEl.innerHTML = context.closureFlags
            .map((flag) => '<p class="warn">' + esc(flag.line) + '</p>')
            .join('');
        }
      }
    })();
    this.mountPlanMap(days, allItems, trip);
    // Transit legs per day, filled in the background: only for a
    // registry city with an openly published GTFS feed. Consecutive
    // timed stops on the day that both resolve to catalog places get
    // the feed's own leg (line name, nearest stops, headway) under
    // the day header. No feed, or no shared route, leaves the day
    // exactly as it was: current behavior untouched.
    void (async () => {
      for (const day of days) {
        const host = this.root.querySelector('#transit-' + day.id);
        if (!host) continue;
        const city = cityForDay(day, allItems)?.city ?? null;
        if (!city || gtfsFeedForCity(city) === null) continue;
        const feed = await this.transit.feedForCity(city);
        if (!feed || !host.isConnected) continue;
        const stops: Array<{
          item: (typeof allItems)[number];
          lat: number;
          lng: number;
          endMin: number;
        }> = [];
        for (const i of allItems
          .filter(
            (x) =>
              x.dayId === day.id &&
              x.status === 'planned' &&
              x.kind !== 'bench' &&
              x.startMin !== null,
          )
          .sort((a, b) => (a.startMin as number) - (b.startMin as number))) {
          const place = catalogPlaceForItem(i);
          if (!place || place.lat === null || place.lng === null) continue;
          stops.push({
            item: i,
            lat: place.lat,
            lng: place.lng,
            endMin: i.endMin ?? (i.startMin as number),
          });
        }
        const lines: string[] = [];
        const clock = (sec: number): string => {
          const d = new Date(sec * 1000);
          return minutesToLabel(d.getHours() * 60 + d.getMinutes());
        };
        for (let k = 0; k + 1 < stops.length && lines.length < 3; k++) {
          const from = stops[k];
          const to = stops[k + 1];
          const leg = transitLegBetween(
            feed,
            { lat: from.lat, lng: from.lng },
            { lat: to.lat, lng: to.lng },
            from.endMin * 60,
          );
          if (leg) {
            lines.push(leg.line);
            // Live times for the leg, or one plain line saying it is the timetable.
            const startSec = Math.floor(Date.parse(day.date + 'T00:00:00') / 1000) + from.endMin * 60;
            const live = await this.liveTransit.forLeg(city, leg, startSec);
            const extra = liveLegLine(live, clock);
            if (extra) lines.push(extra);
            const late = replanDelayMin(live);
            if (late > 0) this.liveDelayByDay.set(day.id, Math.max(this.liveDelayByDay.get(day.id) ?? 0, late));
          }
        }
        if (lines.length > 0 && host.isConnected) {
          host.innerHTML = lines
            .map((line) => '<p class="transit-leg muted">' + esc(line) + '</p>')
            .join('');
        }
      }
    })();
    // Calendar file wiring removed: no #ics-file element renders on the
    // Plan page (it lives in renderAddImport's calendar step). The
    // renderAddImport wiring for #ics-file stays.
    // A trip that is under way opens on today, not on day one, and the day chips scroll so
    // today's chip is in view. Only on a fresh arrival: a deliberate jump keeps its own target.
    {
      const todayDay = days.find((d) => d.date === todayIso());
      if (todayDay && !this.scrollToDay && location.hash !== this.lastHash) this.scrollToDay = todayDay.id;
      const rail = this.root.querySelector<HTMLElement>('.plan-day-rail');
      const chip = rail?.querySelector<HTMLElement>('.plan-day-rail__day--today');
      if (rail && chip) rail.scrollLeft = Math.max(0, chip.offsetLeft - (rail.clientWidth - chip.offsetWidth) / 2);
    }
    const searchEl = this.root.querySelector('#trip-search');
    if (searchEl) {
      const allChecks = await this.repo.listChecks(tripId);
      this.mounts.push(
        mountSearchView(searchEl as HTMLElement, {
          index: buildSearchIndex(days, allItems, allChecks),
          ask: (q) => askTrip(buildSearchIndex(days, allItems, allChecks), q, todayIso()),
          onSelect: (dayId, itemId) => {
            if (itemId) {
              const itemEl = document.getElementById('item-' + itemId);
              if (itemEl) {
                itemEl.scrollIntoView({ behavior: preferredScrollBehavior() });
                itemEl.classList.add('plan-item--highlight');
                return;
              }
            }
            if (dayId) {
              document.getElementById('day-' + dayId)?.scrollIntoView({ behavior: preferredScrollBehavior() });
            }
          },
        }),
      );
    }
  }

  // ---------- Kit tab ----------

  // The Kit tab's home: the four sections it groups, each one tap
  // away, each keeping its own view and route. Tasks carries the
  // packing list beside the checks, so it is linked here too.
  private async renderKit(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const section = (
      href: string,
      title: string,
      line: string,
      extra = '',
      modifier = '',
    ): string =>
      '<section class="card hub-card' +
      (modifier ? ' hub-card--' + modifier : '') +
      '"><h2>' +
      title +
      '</h2><p class="muted">' +
      line +
      '</p><p><a class="button" href="' +
      href +
      '">Open ' +
      title +
      '</a>' +
      extra +
      '</p></section>';
    this.root.innerHTML =
      '<header><h1>' +
      s.wallet +
      '</h1><p class="tab-sub muted">Tickets, documents, essentials and money.</p></header><main>' +
      this.safeStatus() +
      '<div id="kit-wallet"></div>' +
      section(
        '#/trip/' + trip.id + '/vault',
        s.documents,
        'Tickets, bookings and passes, kept offline.',
        ' <a class="hub-card__extra-link" href="#/trip/' + trip.id + '/wallet">Ticket wallet</a>',
        'documents',
      ) +
      section(
        '#/trip/' + trip.id + '/essentials',
        s.essentials,
        'Emergency numbers and safety notes.',
        '',
        'essentials',
      ) +
      section(
        '#/trip/' + trip.id + '/money',
        s.money,
        'Totals, what is due, and splitting costs.',
        '',
        'money',
      ) +
      '</main>' +
      this.tabBar(trip.id, 'wallet');
    this.bindCommon();
    // The soonest tickets, right here: a wallet shows its passes first. The
    // stack appears only when the trip has tickets to show.
    const seq = this.renderSeq;
    const kitEl = this.root.querySelector('#kit-wallet') as HTMLElement | null;
    if (kitEl) {
      try {
        const [items, days] = await Promise.all([this.repo.listTripItems(trip.id), this.repo.listDays(trip.id)]);
        const ids = await walletItemIdsFor(this.vault, trip.id, items, days);
        if (ids.size > 0 && seq === this.renderSeq) {
          const handle = await mountWallet(kitEl, { tripId: trip.id, vault: this.vault, items, days, onUnlocked: () => void this.render() });
          if (seq !== this.renderSeq) handle.destroy();
          else this.mounts.push(handle);
        }
      } catch {
        // The tiles below still work without the stack.
      }
    }
  }

  // ---------- Trip tab ----------

  // The Trip tab's home: the group (companions and the votes they
  // have cast on the plan's choices), sharing (live share links and
  // the exports view), the Memories, and Settings. Choices are still
  // voted on inline in the Plan, where the decision lives; this is
  // the overview of where the group stands.
  // Every item of a trip, day by day.
  private async allTripItems(tripId: string): Promise<Item[]> {
    const days = await this.repo.listDays(tripId);
    const lists = await Promise.all(days.map((d) => this.repo.listItems(d.id)));
    return lists.flat();
  }

  // Loads the photos downloaded from Wikimedia Commons for this trip into
  // the day views' lookup, one per item, each with its credit and licence.
  private async refreshItemPhotos(tripId: string): Promise<void> {
    const next = new Map<string, import('../core/album').LicenseLedgerEntry>();
    try {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        for (const record of await this.repo.listPhotosForTrip(tripId)) {
          if (!record.sourceUrl || next.has(record.itemId)) continue;
          try {
            const blob = await openPhoto(this.vault, record);
            next.set(record.itemId, {
              imageRef: URL.createObjectURL(blob),
              license: record.license ?? '',
              credit: record.credit ?? 'Wikimedia Commons contributor',
              sourceUrl: record.sourceUrl,
              place: record.name,
            });
          } catch {
            // A photo that cannot be read is skipped, never fatal.
          }
        }
      }
    } catch {
      // No photos is a fine state.
    }
    setItemPhotos(next);
  }

  private async renderTripHub(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const companions = await this.repo.listCompanions(tripId);
    const companionsHtml = this.companionsCard(trip, companions);
    // Votes only matter with companions: a solo traveler sees no empty card.
    const votesHtml = companions.length > 0 ? await this.groupVotesHtml(trip) : '';
    // Photos your AI pointed to on Wikimedia Commons that are not on this
    // device yet. Nothing is downloaded until the traveler taps the button.
    const pendingPhotos = await this.repo.pendingCommonsPhotos(tripId, await this.allTripItems(tripId)).catch(() => []);
    // One Photos card: your own photos first, then the ones your AI found.
    const aiPhotosHtml = pendingPhotos.length
      ? '<div class="photos-card__ai"><h3>Photos your AI found</h3><p class="muted">' +
        pendingPhotos.length + (pendingPhotos.length === 1 ? ' photo is' : ' photos are') +
        ' ready for your places. They download from Wikimedia Commons, with credit, and stay on this device.</p><p><button class="btn-secondary" data-action="commons-photos" data-trip="' + esc(trip.id) + '">Download photos</button></p><p class="muted" id="commons-photos-status" role="status"></p></div>'
      : '';
    const photosCardHtml = '';
    const galleryCardHtml =
      '<section class="card hub-card photos-card"><h2>Photos</h2><ol class="photos-card__steps"><li>Choose photos from your gallery.</li><li>We match each to a place by when and where it was taken.</li><li>Check the matches, then they go on your stops and into your recap.</li></ol><p class="muted">Nothing leaves this device.</p><div id="gallery-import"></div>' + aiPhotosHtml + '</section>';
    // Safety check ins (push and share build): the traveler may name
    // one trip member as their safety buddy for push, with the times
    // they plan to check in. The configuration is device local; the
    // alerts themselves ride the foundation outbox, and only ever
    // fire where this card is configured.
    const safetyState = readSafetyState(tripId);
    const safetyMembers = this.account
      ? await this.account.listTripMembers(tripId).catch(() => [])
      : [];
    const myUserId = this.account?.currentUser()?.id ?? null;
    const safetyFaces = await profileService().faces(toRemoteId(tripId));
    const buddyOptions = safetyMembers
      .filter((m) => m.userId !== myUserId)
      .map(
        (m) =>
          '<option value="' +
          esc(m.userId) +
          '"' +
          (safetyState.config.buddyUserId === m.userId ? ' selected' : '') +
          '>' +
          esc(memberLabel(safetyFaces.get(m.userId), m.userId, null)) +
          ' · ' +
          esc(m.role) +
          '</option>',
      )
      .join('');
    const safetyHtml =
      '<section class="card hub-card safety-card"><h2>Safety check ins</h2>' +
      (this.pushShare && myUserId
        ? '<label class="settings-toggle"><input type="checkbox" class="switch" id="safety-enabled"' +
          (safetyState.config.enabled ? ' checked' : '') +
          ' /> Alert my safety buddy if I miss a check in</label>' +
          '<p class="muted">Your buddy must be a trip member with an account. If you do not check in by a planned time plus the grace minutes, they get one alert per missed time. Buddies without accounts keep getting the safety buddy edition instead.</p>' +
          '<p><label>Buddy <select id="safety-buddy" autocomplete="off"><option value="">Choose a member</option>' +
          buddyOptions +
          '</select></label></p>' +
          '<p><label>Check in times (24h, comma separated) <input id="safety-due" type="text" autocomplete="off" value="' +
          esc(safetyState.config.dueTimes.join(', ')) +
          '" placeholder="21:00" /></label></p>' +
          '<p><label>Grace minutes <input id="safety-grace" type="number" min="5" max="720" autocomplete="off" value="' +
          safetyState.config.graceMin +
          '" /></label></p>' +
          '<p class="settings-actions"><button class="btn-primary" data-action="safety-save" data-trip="' +
          trip.id +
          '">Save</button> ' +
          '<button class="btn-secondary" data-action="safety-checkin" data-trip="' +
          trip.id +
          '">Check in now</button> ' +
          '<button class="btn-danger" data-action="safety-help" data-trip="' +
          trip.id +
          '">Ask buddy for help</button></p>' +
          (safetyState.lastCheckInISO
            ? '<p class="muted">Last check in: ' + esc(safetyState.lastCheckInISO) + '</p>'
            : '') +
          (this.safetyMessage ? '<p class="warn">' + esc(this.safetyMessage) + '</p>' : '')
        : '<p class="muted">Safety check in alerts need an account and a synced trip, so your buddy can be reached. The safety buddy edition on the exports page works without either.</p>' +
          '<p class="hub-card__action"><a class="button" href="#/trip/' +
          trip.id +
          '/exports">Open the safety buddy edition</a></p>') +
      '</section>';
    // Active share links for this trip, each with its revoke button.
    // Revoked links stay in the record (findShareLink excludes them)
    // but are not listed again.
    const activeShareLinks = (await this.repo.listShareLinks(tripId)).filter((l) => !l.revoked);
    const shareLinksHtml = activeShareLinks.length
      ? '<ul class="plain share-links">' +
        activeShareLinks
          .map(
            (l) =>
              '<li class="share-links__row">' + waxSealHtml() + '<a class="share-links__link" href="#/share/' +
              esc(l.token) +
              '">#/share/' +
              esc(l.token) +
              '</a> <button class="btn-danger share-revoke" data-action="share-revoke" data-trip="' +
              trip.id +
              '" data-link="' +
              l.id +
              '">' +
              s.revokeShareLink +
              '</button></li>',
          )
          .join('') +
        '</ul>'
      : '';
    // Fog upgrade: this trip's recorded counts, from the stored
    // day tracks of its days. Counts only: how far was recorded,
    // and on how many days. Shown in the Manage card below.
    const hubTracks: { points: { lat: number; lng: number; t: number }[] }[] = [];
    for (const hubDay of await this.repo.listDays(trip.id)) {
      const hubTrack = await this.repo.rawStore().get<{
        id: string;
        points: { lat: number; lng: number; t: number }[];
      }>('settings', trackRecordId(hubDay.id));
      if (hubTrack) hubTracks.push(hubTrack);
    }
    const hubCounts = computeTripCounts(hubTracks);
    const hubCountsHtml =
      hubCounts.daysWithRecordings > 0
        ? '<p class="muted">Recorded on this trip: ' +
          esc(formatTrackDistance(hubCounts.totalDistanceKm)) +
          ' over ' +
          hubCounts.daysWithRecordings +
          (hubCounts.daysWithRecordings === 1 ? ' day' : ' days') +
          '.</p>'
        : '';
    // Fog slice 2: the footprint link rides the same condition as
    // the counts line, directly under it in the Manage card.
    const hubFootprintLinkHtml =
      hubCounts.daysWithRecordings > 0
        ? '<p><a href="#/trip/' + esc(trip.id) + '/footprint">See the trip footprint</a></p>'
        : '';
    const memoryLink = (href: string, label: string): string =>
      '<li><a href="' + href + '">' + label + '</a></li>';
    this.root.innerHTML =
      '<header class="trip-hub-head"><h1>' +
      s.tripTab +
      '</h1><p class="tab-sub muted">' +
      esc(trip.title) +
      ': people, lists, memories and settings.</p></header><main class="trip-hub">' +
      this.safeStatus() +
      this.tripTiles(trip.id) +
      '<div class="hub-sec" data-sec="photos" hidden>' + photosCardHtml + galleryCardHtml + '</div>' +
      '<div class="hub-sec" data-sec="people" hidden>' + companionsHtml + votesHtml + '<div id="hub-collab"></div></div>' +
      '<div class="hub-sec" data-sec="safety" hidden>' + safetyHtml + '<div id="hub-passport"></div></div>' +
      '<div class="hub-sec" data-sec="calendar" hidden><section class="card hub-card hub-card--calendar"><h2>Put it on your calendar</h2><p class="muted">Download your plan as a calendar file (.ics). Open it on your phone or computer to add every booking and plan to Apple Calendar, Google Calendar or Outlook. Open it again after changes and events update instead of doubling.</p><p><button class="btn-primary" data-action="export-calendar" data-trip="' + trip.id + '">Download calendar file</button></p><p class="muted">It is a copy of the plan today. It does not update by itself.</p></section></div>' +
      '<div class="hub-sec" data-sec="share" hidden><section class="card share-card"><h2>' +
      s.share +
      '</h2><p class="muted family-card__lead">The easiest way for family: a link that opens with no account. You choose what is in it, down to single plans and words to leave out.</p><p><a class="btn-primary" href="#/trip/' + esc(trip.id) + '/family">Make a link for family</a></p><p class="muted">' +
      s.shareNote +
      '</p><p class="muted share-honesty">A copy you download or send cannot be revoked. Only the link can.</p><p><button class="btn-primary" data-action="share-create" data-trip="' +
      trip.id +
      '">' +
      s.createShareLink +
      '</button></p><div id="share-out" class="share-out"></div>' +
      shareLinksHtml +
      '<p><button class="btn-secondary" data-action="trip-card-share" data-trip="' +
      trip.id +
      '">Share trip summary card</button></p>' +
      '<p><a class="button" href="#/trip/' +
      trip.id +
      '/exports">Share my itinerary and exports</a></p></section></div>' +
      '<div class="hub-sec" data-sec="memories" hidden><div id="hub-stamps"></div><section class="card hub-card hub-card--memories"><h2>' +
      s.memories +
      '</h2><ul class="plain hub-links">' +
      memoryLink('#/trip/' + trip.id + '/album', s.album) +
      memoryLink('#/trip/' + trip.id + '/postcards', 'Postcards and awards') +
      memoryLink('#/trip/' + trip.id + '/book', 'Trip book') +
      memoryLink('#/trip/' + trip.id + '/wrapped', s.wrapped) +
      memoryLink('#/trip/' + trip.id + '/trails', s.trails) +
      '</ul></section></div>' +
      '<div class="hub-sec" data-sec="manage" hidden><div id="hub-proof"></div><div id="hub-health"></div><div id="hub-cities"></div><section class="card hub-card hub-card--manage"><h2>Manage this trip</h2>' +
      hubCountsHtml +
      hubFootprintLinkHtml +
      '<p><button type="button" class="btn-secondary" data-action="export-trip" data-trip="' +
      esc(trip.id) +
      '">Download trip</button></p><div class="trip-delete" data-trip-delete="' +
      esc(trip.id) +
      '"><button type="button" class="btn-tertiary btn-danger" data-action="trip-delete-ask" data-trip="' +
      esc(trip.id) +
      '" data-then="home">Delete this trip</button></div></section></div>' +
      '</main>' +
      this.tabBar(trip.id, 'trip');
    this.bindCommon();
    // B3: each section opens adjacent to the tile that summoned it, as an
    // accordion under that tile's row of the grid. The section div is moved
    // into the DOM right after the tile, so it appears where the tile lives.
    this.root.querySelectorAll<HTMLElement>('[data-hub-open]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const want = tile.dataset.hubOpen ?? '';
        const sec = this.root.querySelector<HTMLElement>('.hub-sec[data-sec="' + want + '"]');
        const already = sec ? !sec.hidden : false;
        this.root.querySelectorAll<HTMLElement>('.hub-sec').forEach((s) => {
          s.hidden = true;
        });
        this.root.querySelectorAll<HTMLElement>('[data-hub-open]').forEach((t) =>
          t.setAttribute('aria-expanded', 'false'),
        );
        if (!already && sec) {
          // Move the section to sit right after this tile in the DOM
          tile.insertAdjacentElement('afterend', sec);
          sec.hidden = false;
          tile.setAttribute('aria-expanded', 'true');
          sec.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' });
        }
      });
    });
    const galleryHost = this.root.querySelector<HTMLElement>('#gallery-import');
    if (galleryHost) {
      const galleryDays = await this.repo.listDays(trip.id);
      const galleryItems = await this.allTripItems(trip.id);
      const dispose = mountGalleryImport(galleryHost, {
        days: galleryDays,
        items: galleryItems,
        attach: (itemId, file, meta) => this.repo.attachPhoto(this.vault, itemId, file, meta),
        onDone: () => void this.refreshItemPhotos(trip.id),
        library: new PluginMediaLibrary(),
        tripId: trip.id,
        tripDates: galleryDays.length ? { first: galleryDays[0].date, last: galleryDays[galleryDays.length - 1].date } : undefined,
      });
      this.mounts.push({ destroy: dispose } as unknown as (typeof this.mounts)[number]);
    }
    void this.mountCollabMembers(trip);
    this.root.querySelector('#hub-passport')?.appendChild(passportCard(trip, () => void this.render()));
    void this.mountStampPage(trip);
    void this.mountCityReadiness(trip);
    void this.mountDataPackOffer(trip);
    const proofHost = this.root.querySelector<HTMLElement>('#hub-proof');
    if (proofHost) mountTripProof(proofHost, () => this.gatherTripProof(trip));
    const healthHost = this.root.querySelector<HTMLElement>('#hub-health');
    if (healthHost) {
      mountTripHealth(healthHost, trip.id, async () => ({ days: await this.repo.listDays(trip.id), items: await this.allTripItems(trip.id) }), todayIso(), (dayId) => {
        this.scrollToDay = dayId;
        location.hash = '#/trip/' + trip.id;
      });
    }
    const voteAsEl = this.root.querySelector('#vote-as') as HTMLSelectElement | null;
    voteAsEl?.addEventListener('change', () => {
      this.voteAsCompanionId = voteAsEl.value;
      void this.render();
    });
    if (this.scrollToCompanions) {
      this.scrollToCompanions = false;
      document.getElementById('companions-card')?.scrollIntoView({ behavior: preferredScrollBehavior() });
    }
  }

  // The group votes overview for the Trip tab: every decision branch
  // on the trip that has drawn a vote, with the tally per option and
  // the group's current pick. Voting itself stays inline in the Plan
  // day cards and swap decks, at the decision.
  private async groupVotesHtml(trip: Trip): Promise<string> {
    const days = await this.repo.listDays(trip.id);
    const votes = effectiveVotes(await this.repo.listVotes(trip.id));
    const nameById = new Map((await this.repo.listCompanions(trip.id)).map((c) => [c.id, c.name]));
    const nameOf = (id: string): string => (id === OWNER_COMPANION_ID ? 'You' : nameById.get(id) ?? 'Someone');
    const allBranches: Branch[] = [];
    for (const d of days) allBranches.push(...(await this.repo.listBranches(d.id)));
    const open = openDecisions(allBranches, votes, nameOf);
    const inboxHtml =
      open.length > 0
        ? '<div class="group-votes__inbox"><p><strong>' + esc(inboxLine(open)) + '</strong></p><ul class="plain">' +
          open.map((d) => '<li>' + esc(d.title) + ' <span class="muted">' + (d.state === 'waiting' ? 'waiting for votes' : d.state === 'tied' ? 'tied' : 'split') + '</span></li>').join('') +
          '</ul></div>'
        : '';
    if (votes.length === 0) {
      return (
        '<section class="card hub-card group-votes"><h2>Group votes</h2>' + inboxHtml +
        '<p class="muted group-votes__empty">No votes yet. When companions weigh in on the choices in the plan, the tallies gather here.</p></section>'
      );
    }
    const rows: string[] = [];
    for (const day of days) {
      const branches = await this.repo.listBranches(day.id);
      for (const b of branches) {
        const subjectIds = b.options.map((o) => branchOptionSubjectId(b.id, o.id));
        const tallies = talliesFor(votes, subjectIds);
        const cast = subjectIds.reduce((n, id) => {
          const t = tallies.get(id);
          return n + (t ? t.up + t.down : 0);
        }, 0);
        if (cast === 0) continue;
        const winner = suggestWinner(votes, subjectIds);
        const options = b.options
          .map((o) => {
            const subjectId = branchOptionSubjectId(b.id, o.id);
            const t = tallies.get(subjectId);
            const tallyText = t ? t.up + ' up · ' + t.down + ' down' : '0 up · 0 down';
            const pickTag = winner === subjectId ? ' <span class="tag group-votes__pick">Group pick</span>' : '';
            return '<li class="group-votes__option">' + esc(o.label) + ' <span class="muted group-votes__tally">' + tallyText + '</span>' + pickTag + '</li>';
          })
          .join('');
        const conflicts = conflictsFor(votes, b.options.map((o) => ({ subjectId: branchOptionSubjectId(b.id, o.id), label: o.label })), nameOf);
        const conflictHtml = conflicts.length
          ? '<ul class="plain group-votes__conflicts">' + conflicts.map((c) => '<li>' + esc(c.text) + '</li>').join('') + '</ul>'
          : '';
        rows.push(
          '<li class="group-votes__row"><span class="group-votes__branch"><span class="muted">' +
            dateLabel(day.date) +
            ' · ' +
            s.branchLabel +
            ': </span>' +
            esc(b.label) +
            '</span><ul class="plain group-votes__options">' +
            options +
            '</ul>' +
            conflictHtml +
            '</li>',
        );
      }
    }
    const body = rows.length
      ? '<ul class="plain group-votes__rows">' + rows.join('') + '</ul>'
      : '<p class="muted">Votes so far are on Ideas for the day. Their tallies stay with those Ideas in Today and the Plan.</p>';
    return '<section class="card hub-card group-votes"><h2>Group votes</h2>' + inboxHtml + body + '</section>';
  }

  // The calendar file half of the import review queue: a file picker
  // plus the events the last picked file offered, each with its own Add
  // and Dismiss. Events the traveler has handled leave the list; when
  // every event is handled the queue says so instead of going blank.
  private icsOffersHtml(trip: Trip): string {
    const pending = this.icsEvents.filter((e) => !this.icsHandled.has(e.uid));
    let out =
      '<div class="ics-offers"><h3>' +
      s.icsPrompt +
      '</h3><p class="muted">' +
      s.icsNote +
      '</p><p><label class="btn-secondary import-hub__file-label">Choose a calendar file<input type="file" id="ics-file" accept=".ics,text/calendar" class="sr-only" /></label></p>';
    for (const note of this.icsNotes) {
      out += '<p class="muted">' + esc(note) + '</p>';
    }
    if (this.icsEvents.length > 0 && pending.length === 0) {
      out += '<p class="muted">' + s.icsAllHandled + '</p>';
    }
    if (pending.length > 0) {
      out +=
        '<ul class="plain">' +
        pending
          .map((e) => {
            const when =
              e.startMin === null
                ? dateLabel(e.dateIso) +
                  (e.endDateIso > e.dateIso
                    ? ' to ' + dateLabel(e.endDateIso)
                    : '') +
                  ', all day'
                : dateLabel(e.dateIso) +
                  ', ' +
                  minutesToLabel(e.startMin) +
                  (e.endMin !== null && e.endMin !== e.startMin
                    ? ' to ' + minutesToLabel(e.endMin)
                    : '');
            return (
              '<li><strong>' +
              esc(e.summary) +
              '</strong>, ' +
              esc(when) +
              (e.location ? ' · ' + esc(e.location) : '') +
              (e.timeNote
                ? '<br /><span class="muted">' + esc(e.timeNote) + '</span>'
                : '') +
              ' <button class="btn-primary" data-action="ics-add" data-trip="' +
              trip.id +
              '" data-uid="' +
              esc(e.uid) +
              '">' +
              s.icsAddButton +
              '</button> <button class="btn-tertiary" data-action="ics-skip" data-uid="' +
              esc(e.uid) +
              '">' +
              s.icsSkipButton +
              '</button></li>'
            );
          })
          .join('') +
        '</ul>';
    }
    return out + '</div>';
  }

  // The companion this device is currently voting and splitting as: the
  // selected companion, falling back to the owner when the selection is
  // stale (the companion was removed) or none was made.
  private actingCompanionId(companions: Companion[]): string {
    if (this.voteAsCompanionId === OWNER_COMPANION_ID) return OWNER_COMPANION_ID;
    return companions.some((c) => c.id === this.voteAsCompanionId)
      ? this.voteAsCompanionId
      : OWNER_COMPANION_ID;
  }

  private wireProfileSettings(): void {
    const name = this.root.querySelector('#profile-name') as HTMLInputElement | null;
    const passport = this.root.querySelector('#profile-passport') as HTMLInputElement | null;
    const cur = this.root.querySelector('#profile-currency') as HTMLInputElement | null;
    const status = this.root.querySelector('#profile-status');
    const say = (st: ReturnType<typeof profileService>['status'] extends () => infer R ? R : never): void => {
      if (status) status.textContent = profileStatusLine(st) + '';
    };
    const save = async (): Promise<void> => {
      say(await profileService().update({ name: name?.value.trim() ?? '', passport: passport?.value.trim() ?? '' }));
    };
    name?.addEventListener('change', () => void save());
    passport?.addEventListener('change', () => void save());
    cur?.addEventListener('change', async () => {
      const code = cur.value.trim().toUpperCase();
      if (code !== '' && !/^[A-Z]{3}$/.test(code)) return;
      say(await profileService().update({ homeCurrency: code }));
      // The FX record is the adoption mirror: kept in step so money
      // computations that read it between boots see the latest value.
      const fx = await this.repo.getFxSettings();
      await this.repo.saveFxSettings({ ...fx, homeCurrency: code === '' ? null : code });
    });
  }

  /** The account copy replaced the device copy: the device caches that read it follow. */
  private async applyAdoptedProfile(p: import('../core/profile').AccountProfile): Promise<void> {
    if (p.avatar && p.skin) saveLook({ avatar: p.avatar as ReturnType<typeof readLook>['avatar'], skin: p.skin });
    setPacing(p.pacing);
    if (p.homeCurrency) {
      const fx = await this.repo.getFxSettings();
      if (fx.homeCurrency !== p.homeCurrency) await this.repo.saveFxSettings({ ...fx, homeCurrency: p.homeCurrency });
    }
  }

  /** Reconcile the profile with the account: at start, on sign in, and when the network returns. */
  private async syncProfile(): Promise<void> {
    const svc = profileService();
    // Device settings made before profiles lived on the account seed it once.
    const mine = svc.get();
    const look = readLook();
    const seed: Partial<import('../core/profile').AccountProfile> = {};
    if (mine.avatar === '' && look.chosen) Object.assign(seed, { avatar: look.avatar, skin: look.skin });
    if (mine.pacing === 'balanced' && readPacing() !== 'balanced' && mine.updatedAt === '') seed.pacing = readPacing();
    const fx = await this.repo.getFxSettings();
    if (mine.homeCurrency === '' && fx.homeCurrency) seed.homeCurrency = fx.homeCurrency;
    if (Object.keys(seed).length > 0) await svc.update(seed);
    const before = JSON.stringify(svc.get());
    await svc.sync();
    if (JSON.stringify(svc.get()) !== before && /^settings/.test(this.route()[0] ?? '')) void this.render();
  }

  private companionName(companions: Companion[], companionId: string): string {
    return companionDisplayName(companions, companionId);
  }

  // Group trips card: who is travelling, who this device acts as, and an
  // honest note about the boundary. Companions are local records; share
  // links stay view only, so nobody joins, votes, or splits through a
  // link. Nothing here sends an invite.
  private companionsCard(trip: Trip, companions: Companion[]): string {
    const acting = this.actingCompanionId(companions);
    const rows = companions
      .map(
        (c) =>
          '<li class="companion-row"><span class="companion-row__name">' +
          esc(c.name) +
          '</span> <button class="btn-tertiary companion-row__remove" data-action="companion-remove" data-companion="' +
          c.id +
          '">Remove</button></li>',
      )
      .join('');
    const options =
      '<option value="' +
      OWNER_COMPANION_ID +
      '"' +
      (acting === OWNER_COMPANION_ID ? ' selected' : '') +
      '>You</option>' +
      companions
        .map(
          (c) =>
            '<option value="' +
            c.id +
            '"' +
            (acting === c.id ? ' selected' : '') +
            '>' +
            esc(c.name) +
            '</option>',
        )
        .join('');
    return (
      '<section class="card hub-card companions-card" id="companions-card"><h2>Who is travelling</h2>' +
      '<p class="muted">Add the people on this trip by name so their votes count on the choices in the plan and costs can be split in Money.</p>' +
      '<p class="muted companions-card__privacy">These are names only, kept on this device. Nobody is invited, looked up or searchable, and nothing is sent. When accounts arrive, joining will be by a private link you send, never by searching for people.</p>' +
      (rows ? '<ul class="plain companions-list">' + rows + '</ul>' : '<p class="muted companions-card__empty">No companions yet.</p>') +
      '<p class="companions-card__acting"><label class="vote-as">Voting and splitting as <select id="vote-as" autocomplete="off">' +
      options +
      '</select></label></p>' +
      '<p class="companion-add"><input id="companion-name" placeholder="Companion name" autocomplete="off" /> ' +
      '<button class="btn-primary" data-action="companion-add" data-trip="' +
      trip.id +
      '">Add companion</button>' +
      ((navigator as unknown as { contacts?: { select?: unknown } }).contacts?.select
        ? ' <button type="button" class="btn-secondary" data-action="companion-pick" data-trip="' + trip.id + '">Pick from contacts</button>'
        : '') +
      '</p></section>'
    );
  }

  // The emergency contacts card on the Exports view, directly above
  // the "Share with a trusted contact" card it feeds: this is where
  // the traveler sets the contacts up before sharing. Contacts are
  // kept on this device only and appear in the trusted contact
  // edition, the configurable share when its Emergency contacts
  // section is on, and the print backup: nowhere else.
  private emergencyContactsCard(trip: Trip, contacts: EmergencyContact[]): string {
    const editing = this.editingEmergencyContactId;
    const rows = contacts
      .map((c) => {
        if (editing === c.id) {
          return (
            '<li class="emergency-contact-row emergency-contact-row--editing">' +
            '<span class="emergency-contact-form">' +
            '<label>Name <input id="ec-edit-name" autocomplete="off" value="' + esc(c.name) + '" /></label> ' +
            '<label>Relationship <input id="ec-edit-relationship" autocomplete="off" value="' + esc(c.relationship) + '" /></label> ' +
            '<label>Phone <input id="ec-edit-phone" autocomplete="off" inputmode="tel" value="' + esc(c.phone) + '" /></label> ' +
            '<label>Email <input id="ec-edit-email" type="email" autocomplete="off" value="' + esc(c.email ?? '') + '" /></label> ' +
            '<button class="btn-primary" data-action="emergency-contact-save" data-contact="' + c.id + '">Save</button> ' +
            '<button class="btn-tertiary" data-action="emergency-contact-cancel">Cancel</button>' +
            '</span></li>'
          );
        }
        return (
          '<li class="emergency-contact-row"><span class="emergency-contact-row__line">' +
          esc(formatEmergencyContacts([c])[0]) +
          '</span> <span class="emergency-contact-row__actions">' +
          '<button class="btn-tertiary" data-action="emergency-contact-edit" data-contact="' + c.id + '">Edit</button> ' +
          '<button class="btn-tertiary emergency-contact-row__remove" data-action="emergency-contact-remove" data-contact="' + c.id + '">Remove</button>' +
          '</span></li>'
        );
      })
      .join('');
    return (
      '<section class="card export-card export-card--contacts"><div class="export-card__head"><h2>Emergency contacts</h2>' +
      '<p class="export-card__audience">The people your trusted contact should reach if something goes wrong. They appear in the trusted contact edition below and in your print backup, nowhere else, and they stay on this device only.</p></div>' +
      (rows
        ? '<ul class="plain emergency-contacts-list">' + rows + '</ul>'
        : '<p class="muted emergency-contacts-card__empty">No emergency contacts yet. Add the people someone should call if something goes wrong on this trip.</p>') +
      '<p class="emergency-contact-form emergency-contact-add">' +
      '<label>Name <input id="ec-add-name" placeholder="Full name" autocomplete="off" /></label> ' +
      '<label>Relationship <input id="ec-add-relationship" placeholder="Sister, friend…" autocomplete="off" /></label> ' +
      '<label>Phone <input id="ec-add-phone" placeholder="+1 520 555 0142" autocomplete="off" inputmode="tel" /></label> ' +
      '<label>Email <input id="ec-add-email" type="email" autocomplete="off" placeholder="Optional" /></label> ' +
      '<button class="btn-primary" data-action="emergency-contact-add" data-trip="' +
      trip.id +
      '">Add contact</button></p></section>'
    );
  }

  // The daypart prompt on a bench pick's Plan card (panel decision,
  // Nov 29, 2026). One tap sets a loose Morning, Afternoon, or
  // Evening; the pick keeps no clock time and the journey seats it
  // in that part of its day. "Not sure yet" is the explicit skip: it
  // collapses the prompt to a quiet "Add a time of day" for the
  // session, and the pick stays Anytime, fully visible. A set
  // daypart can be changed by tapping another, or cleared back to
  // Anytime. The day is never silent: the card sits in its day's
  // dated section, and the prompt names that date.
  private daypartControl(item: Item, day: Day): string {
    const current = item.daypart ?? null;
    if (current === null && this.daypartSkipped.has(item.id)) {
      return (
        '<div class="daypart"><button data-action="daypart-ask" data-item="' +
        item.id +
        '">Add a time of day</button></div>'
      );
    }
    const buttons = DAYPARTS.map(
      (d) =>
        '<button data-action="daypart-set" data-item="' +
        item.id +
        '" data-daypart="' +
        d +
        '"' +
        (current === d ? ' class="chosen"' : '') +
        '>' +
        DAYPART_LABEL[d] +
        '</button>',
    ).join(' ');
    return (
      '<div class="daypart">' +
      this.choiceRowHtml(
        'Time of day',
        current ? DAYPART_LABEL[current] : 'Anytime',
        '<span class="muted">Time of day on ' + dateLabel(day.date) + ': </span>' + buttons +
          (current === null
            ? ' <button data-action="daypart-skip" data-item="' + item.id + '">Not sure yet</button>'
            : ' <button data-action="daypart-clear" data-item="' + item.id + '">No set time</button>'),
      ) +
      '</div>'
    );
  }

  // The Simple view form of a day on the Itinerary view: the day's
  // heading over a host the plain day list mounts into (see the
  // mounts in renderTrip), keeping the day anchor the search and
  // scroll paths use.
  private simpleDaySection(day: Day): string {
    return (
      '<section class="card day day--simple" id="day-' +
      day.id +
      '"><h2>' +
      dateLabel(day.date) +
      (day.title ? ' · ' + esc(day.title) : '') +
      '</h2><div id="simple-day-' +
      day.id +
      '"></div></section>'
    );
  }

  private async dayCard(
    trip: Trip,
    day: Day,
    stayPresence: StayPresence[] = [],
    cityPin: CityNotePin | null = null,
    stayOuts: { item: Item; propertyName: string }[] = [],
  ): Promise<string> {
    let items = await this.repo.listItems(day.id);
    let branches = await this.repo.listBranches(day.id);
    const dueToday = checksDueOn(day, await this.repo.listChecks(trip.id));
    // The day's weather pivot (core/pivot.ts): evaluate the fork
    // against the forecasts fetched so far, and apply a settled
    // resolution through the ordinary branch machinery before the
    // day renders, so the card and the day under it show the settled
    // plan, never a half applied one. An unsettled forecast defers
    // or expires inside the evaluation; nothing here decides on a
    // low confidence forecast.
    const pivotBranch0 = dayPivotBranch(branches, items);
    let pivotView: PivotCardView | null = null;
    if (pivotBranch0) {
      const sides0 = pivotSides(pivotBranch0, items)!;
      let pState = derivePivotState(
        pivotBranch0,
        sides0,
        this.pivotStates.get(pivotBranch0.id) ?? null,
      );
      let snapshots = this.pivotSnapshots.get(pivotBranch0.id) ?? [];
      let latestFetch: 'ok' | 'failed' | 'none' = 'none';
      if (pivotBranch0.selectedOptionId === null && pState.phase !== 'expired') {
        const place = cityForDay(day, items)?.city ?? null;
        if (place) {
          const snap = await this.forecast.hourlyPrecipFor(place, day.date);
          if (snap) {
            latestFetch = 'ok';
            if (!snapshots.some((x) => x.fetchedAtISO === snap.fetchedAtISO)) {
              snapshots = [...snapshots, snap].slice(-6);
              this.pivotSnapshots.set(pivotBranch0.id, snapshots);
            }
          } else if (!isKeepItSimpleEnabled()) {
            latestFetch = 'failed';
          }
        }
      }
      // fix/zone-frame-action-clocks: compute nowDate and nowMin in
      // the day's place zone, keeping the device frame only as the
      // no-zone fallback. This matches renderToday's own policy.
      const cardInstant = new Date();
      const cardDayZone = dayZoneFor(day, items, trip.destinations);
      const cardPlaceLocal = cardDayZone ? utcToLocalInZone(cardDayZone, cardInstant) : null;
      const nowDate = cardPlaceLocal ? cardPlaceLocal.dateIso : todayIso();
      const nowMin = cardPlaceLocal ? cardPlaceLocal.minutes : nowMinutes();
      const evaluation = evaluatePivot({
        day,
        branch: pivotBranch0,
        items,
        sides: sides0,
        state: pState,
        snapshots,
        latestFetch,
        nowDateISO: nowDate,
        nowMin,
        nowISO: new Date().toISOString(),
      });
      pState = evaluation.state;
      if (evaluation.decision.kind === 'resolve') {
        const events = await this.repo.listEvents(trip.id);
        const resolution = await applyPivotResolution(this.repo, {
          branch: pivotBranch0,
          optionId: evaluation.decision.optionId,
          items,
          events,
        });
        pState = resolvePivotNow(
          pState,
          evaluation.decision.optionId,
          'forecast',
          new Date().toISOString(),
          daysBetween(day.date, nowDate) * 1440 + nowMin,
        );
        this.branchResolutionUndo.set(
          trip.id + '|' + day.id + '|' + pivotBranch0.id,
          resolution.undo,
        );
        this.pivotFlagged.set(
          pivotBranch0.id,
          resolution.flaggedBookings.map((f) => f.title),
        );
        items = await this.repo.listItems(day.id);
        branches = await this.repo.listBranches(day.id);
      } else if (evaluation.decision.kind === 'expire') {
        pState = expirePivot(pState);
      }
      // This render presents the card: stamp the first sight of a
      // resolution so the undo window runs from the traveler's
      // first chance to act, not from the resolution moment.
      pState = markPivotResolutionSeen(
        pState,
        daysBetween(day.date, nowDate) * 1440 + nowMin,
      );
      this.pivotStates.set(pivotBranch0.id, pState);
      const freshBranch = branches.find((b) => b.id === pivotBranch0.id) ?? pivotBranch0;
      const freshSides = pivotSides(freshBranch, items) ?? sides0;
      const gate = pivotUndoGate({
        state: pState,
        day,
        branch: freshBranch,
        items,
        sides: freshSides,
        nowDateISO: nowDate,
        nowMin,
      });
      const assessment = evaluation.assessment;
      const conditionsChanged =
        pState.phase === 'resolved' &&
        assessment.settled &&
        ((assessment.recommendation === 'wet' &&
          pState.resolvedOptionId === freshSides.dryOptionId) ||
          (assessment.recommendation === 'dry' &&
            pState.resolvedOptionId === freshSides.wetOptionId));
      pivotView = {
        branch: freshBranch,
        sides: freshSides,
        state: pState,
        summaries: pivotOptionSummaries(freshBranch, items),
        assessment,
        window: pivotWindow(freshBranch, items, freshSides),
        warning: pivotWeatherWarning(pState),
        undoAvailable:
          gate.available &&
          this.branchResolutionUndo.has(trip.id + '|' + day.id + '|' + pivotBranch0.id),
        undoReason: gate.available ? null : gate.reason,
        flaggedTitles: this.pivotFlagged.get(pivotBranch0.id) ?? [],
        conditionsChanged,
        notice: this.pivotNotices.get(pivotBranch0.id) ?? null,
      };
    }
    const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(items, selections);
    const hiddenCount = items.length - visible.length;
    const times = dayTimesLabel(visible);
    const warning = overloadWarning(visible);
    // Unified undo (core/undo.ts): when no session undo record is
    // held for this day, the persistent history may still hold one
    // (recorded before a reload). Its button rides the same
    // data-action as the session one; the handler rehydrates the
    // stored ReflowUndo from the entry's payload.
    const sessionUndoHere =
      this.disruptionUndo !== null &&
      this.disruptionUndo.tripId === trip.id &&
      this.disruptionUndo.dayId === day.id;
    // One stack, one offer: the day's button undoes the NEWEST
    // applicable entry for the day, whichever kind it is. A reflow
    // entry rides the disruption-undo action as before; a hand edit
    // entry ('edit' kind) rides the unified-undo action. Taking only
    // the newest reflow entry would let an older reflow undo jump
    // over a newer hand edit sitting on top of it.
    // fix/session-undo-recency: always consult the persistent history,
    // even when a session record stands for the day. When its entry id
    // differs from the session record's historyId, the persistent entry
    // is newer (a hand edit recorded after the session apply), so the
    // persistent entry is offered instead.
    const persistentApplicable =
      await this.repo.undoHistory().latestApplicable(trip.id, day.id);
    const sessionHistoryId =
      sessionUndoHere && this.disruptionUndo ? this.disruptionUndo.historyId : undefined;
    const persistentSupersedes =
      sessionUndoHere &&
      persistentApplicable !== null &&
      persistentApplicable.entry.id !== sessionHistoryId;
    const effectivePersistentApplicable =
      persistentSupersedes || !sessionUndoHere ? persistentApplicable : null;
    const persistent =
      effectivePersistentApplicable && effectivePersistentApplicable.undo
        ? { entry: effectivePersistentApplicable.entry, undo: effectivePersistentApplicable.undo }
        : null;
    const persistentUndoEntry = persistent?.entry ?? null;
    const persistentUndoAvailable = persistent !== null;
    const persistentEdit =
      effectivePersistentApplicable && effectivePersistentApplicable.edit
        ? { entry: effectivePersistentApplicable.entry, edit: effectivePersistentApplicable.edit }
        : null;
    // When the persistent entry supersedes the session record, the
    // session undo button is suppressed in favour of the persistent one.
    const showSessionUndo = sessionUndoHere && !persistentSupersedes;
    // Group trip votes on this day's branch options, read for the
    // tally and the group pick tag on each option card. Votes are
    // cast in the swap deck; the Plan card itself is a choice, not a
    // ballot (iteration 4: the Up and Down controls came out of the
    // fork cards, the card is the control).
    const votes = await this.repo.listVotes(trip.id);

    const branchHtml = branches
      .map((b) => {
        // The day's weather pivot renders as the pivot card; its
        // state was evaluated above, before the day was composed.
        if (pivotView && b.id === pivotView.branch.id) return pivotCardHtml(pivotView);
        const subjectIds = b.options.map((o) => branchOptionSubjectId(b.id, o.id));
        const tallies = talliesFor(votes, subjectIds);
        const winner = suggestWinner(votes, subjectIds);
        const options = b.options
          .map((o) => {
            const subjectId = branchOptionSubjectId(b.id, o.id);
            const tally = tallies.get(subjectId);
            const tallyText =
              tally && tally.up + tally.down > 0
                ? ' <span class="muted">' + tally.up + ' up · ' + tally.down + ' down</span>'
                : '';
            const pickTag =
              winner === subjectId ? ' <span class="tag">Group pick</span>' : '';
            const foot =
              tallyText !== '' || pickTag !== ''
                ? '<span class="branch__option-foot">' + tallyText + pickTag + '</span>'
                : '';
            return (
              '<div class="branch__option' +
              (b.selectedOptionId === o.id ? ' chosen' : '') +
              '"><button class="branch__option-select" data-action="branch-select" data-branch="' +
              b.id +
              '" data-option="' +
              o.id +
              '" aria-pressed="' +
              (b.selectedOptionId === o.id ? 'true' : 'false') +
              '"><span class="branch__option-radio" aria-hidden="true"></span>' +
              esc(o.label) +
              '</button>' +
              foot +
              '</div>'
            );
          })
          .join('');
        const undo =
          b.origin === 'picks'
            ? '<br/><button class="btn-secondary" data-action="fork-undo" data-branch="' +
              b.id +
              '">Undo: back to ordinary ideas</button>'
            : '';
        const plainCard =
          '<div class="branch"><span class="muted">' +
          s.branchLabel +
          ': ' +
          esc(b.label) +
          '</span><div class="branch__options">' +
          options +
          '</div>' +
          undo +
          '</div>';
        // A weather fork that is not the day's one pivot stays a
        // plain choice, and the card says why (one pivot per day).
        return isPivotBranch(b, items)
          ? plainCard +
              '<p class="muted pivot-card__second-note">' +
              SECOND_PIVOT_NOTE +
              '</p>'
          : plainCard;
      })
      .join('');

    const timed = authoredDayOrder(visible.filter((i) => i.kind !== 'bench' && i.status !== 'dropped'));

    // Defect 30: build the standby map ONCE in dayCard scope.
    // standbysByTarget: target item id → bench ideas standing by for it on this card.
    const standbysByTarget = new Map<string, Item[]>();
    {
      const itemsById = new Map<string, Item>();
      for (const it of this.planAllItems) itemsById.set(it.id, it);
      const visibleIds = new Set(visible.map((v) => v.id));
      for (const b of this.planAllItems) {
        if (b.kind !== 'bench' || b.status !== 'planned') continue;
        for (const tid of (b.substituteForIds ?? [])) {
          const t = itemsById.get(tid);
          if (!t || t.dayId !== day.id || !visibleIds.has(t.id)) continue;
          const list = standbysByTarget.get(t.id);
          if (list) list.push(b);
          else standbysByTarget.set(t.id, [b]);
        }
      }
      for (const list of standbysByTarget.values()) {
        list.sort((a, b) => a.sortOrder - b.sortOrder);
      }
    }

    // Defect 30: a bench item that chips on this card or chips on
    // another day's card is excluded from the bench section.
    const chippedOnThisCard = new Set<string>();
    for (const list of standbysByTarget.values()) {
      for (const b of list) chippedOnThisCard.add(b.id);
    }
    const bench = visible.filter((i) => {
      if (i.kind !== 'bench') return false;
      // (a) chips on this card
      if (chippedOnThisCard.has(i.id)) return false;
      // (b) chips on another day's card (live target on a different day)
      if ((i.substituteForIds ?? []).length > 0) {
        const itemsById = new Map<string, Item>();
        for (const it of this.planAllItems) itemsById.set(it.id, it);
        const anyLiveOnOtherDay = (i.substituteForIds ?? []).some((tid) => {
          const t = itemsById.get(tid);
          return t !== undefined && t.dayId !== day.id;
        });
        if (anyLiveOnOtherDay) return false;
      }
      return true;
    });

    const rowFor = (item: Item): string => {
      const branchTag =
        item.branchId && item.branchOptionId
          ? ' <span class="tag">' +
            esc(
              branches
                .find((b) => b.id === item.branchId)
                ?.options.find((o) => o.id === item.branchOptionId)?.label ?? '',
            ) +
            '</span>'
          : '';
      let detail = '';
      if (item.kind === 'booking' && item.booking) {
        const bk = item.booking;
        if (bk.subtype === 'flight') {
          // Titles commonly lead with the flight number already
          // ("ZZ214 London Heathrow to Lisbon"); repeating it as the
          // detail's first token reads as a stutter. When the title
          // starts with the number, the detail starts at the route.
          const flightNumber = (bk.flightNumber ?? '').trim();
          const titleLeadsWithNumber =
            flightNumber !== '' &&
            item.title.trim().toLowerCase().startsWith(flightNumber.toLowerCase());
          detail =
            '<div class="muted">' +
            (titleLeadsWithNumber || flightNumber === ''
              ? ''
              : esc(flightNumber) + ' · ') +
            esc(bk.fromCode ?? '') +
            ' to ' +
            esc(bk.toCode ?? '') +
            (bk.departureUtc
            ? ' · departs ' +
            esc(flightTimeLabel(bk.departureUtc, bk.fromCode, bk.fromCity))
            : '') +
            '</div>' +
            (() => {
            const carbonResult = flightCarbon(item);
            const carbonLine = carbonResult
            ? '<div class="muted flight-carbon">About ' + esc(String(carbonResult.estimateKg)) + ' kg CO2e (' + esc(String(carbonResult.distanceKm)) + ' km)</div>'
            : '';
            const compResult = compensationForItem(item);
            const compLine = compResult
            ? '<div class="muted flight-compensation">' + esc(compResult.description) + (compResult.airlineLink ? ' <a href="' + esc(compResult.airlineLink) + '" target="_blank" rel="noopener">Airline website</a>' : '') + '</div>'
            : '';
            return carbonLine + compLine;
            })();
            // --- MOUNT: window seat on Today for an in-progress flight ---
            if (bk.fromCode && bk.toCode && bk.departureUtc && bk.arrivalUtc && new Date(bk.departureUtc).getTime() <= Date.now() && new Date(bk.arrivalUtc).getTime() > Date.now()) {
              const wsHost = document.createElement('div');
              wsHost.className = 'window-seat-host';
              // The mount is appended after the detail renders; the caller inserts it.
              const wsHandle = mountWindowSeat(wsHost, { fromCode: bk.fromCode, toCode: bk.toCode, departureUtc: bk.departureUtc, arrivalUtc: bk.arrivalUtc });
              this.mounts.push(wsHandle);
              detail += wsHost.outerHTML;
            }
        } else {
          detail =
            '<div class="muted">' +
            esc(bk.provider) +
            (bk.checkInDate ? ' · ' + dateLabel(bk.checkInDate) + ' to ' + dateLabel(bk.checkOutDate ?? bk.checkInDate) : '') +
            (bk.roomType ? ' · ' + esc(bk.roomType) : '') +
            '</div>';
        }
      }
      const benchMeta =
        item.kind === 'bench'
          ? '<div class="muted">' +
            // A bench idea is a reserve idea, not a scheduled stop:
            // the card says so on its face.
            '<span class="bench-not-scheduled">Not scheduled yet.</span> ' +
            (item.daypart ? DAYPART_LABEL[item.daypart] + '. ' : '') +
            (item.durationMin !== null ? 'about ' + durationWords(item.durationMin) + '. ' : '') +
            esc(item.conditions?.note ?? '') +
            '</div>'
          : '';
      // The daypart prompt rides a planned pick's own card while it
      // is a loose pick; a pick on a branch is an alternative now,
      // and its card says so through the branch tag instead.
      const daypartHtml =
        item.kind === 'bench' && item.status === 'planned' && item.branchId === null
          ? this.daypartControl(item, day)
          : '';
      const promoteForm =
        this.promoteItemId === item.id
          ? '<span class="promote"><input type="time" id="promote-time" autocomplete="off" /> <button class="btn-primary" data-action="promote-confirm" data-item="' +
            item.id +
            '">Set</button></span>'
          : '';
      // A bench (reserve) item is not scheduled, so its primary
      // action is placement (Promote to anchor, the app's placement
      // verb) and Done is not offered at all: there is nothing
      // scheduled to mark done. Scheduled items keep Done as the
      // primary action. Everything else a row offers (Move to
      // Ideas, Remove from itinerary) is a secondary action and
      // lives behind the row's one overflow control (iteration 9,
      // set J judging: the inline pills competed with the
      // itinerary), the same More pattern the expansion card uses.
      // The overflow is closed by default; an armed Drop holds it
      // open, so the Confirm removal button it armed is always the
      // button on screen. Remove keeps its two step arm and
      // confirm, and a booking's overflow carries the never
      // cancels note with it, as its expansion card does.
      const dropConsequence =
        this.dropArmId === item.id
          ? consequenceOf({ type: 'drop', itemId: item.id }, this.planAllItems.filter((i) => i.dayId === item.dayId), { pacing: currentPacing() })
          : '';
      const dropButton =
        this.dropArmId === item.id
          ? (dropConsequence ? '<span class="plan-row__consequence muted" role="status">' + esc(dropConsequence) + '</span>' : '') + '<button class="btn-drop btn-drop--armed" data-action="item-drop-confirm" data-item="' +
            item.id +
            '">' +
            s.dropConfirm +
            '</button>'
          : '<button class="btn-drop" data-action="item-drop" data-item="' +
            item.id +
            '">' +
            s.drop +
            '</button>';
      // The itinerary is for reading and planning; finishing things is a Today
      // act, so no Done button lives here. Everything a stop can do is in
      // its opened body, in plain view: no overflow menu to hunt through.
      const actions =
        item.status === 'planned'
          ? '<span class="actions plan-row__actions">' +
            (item.kind === 'bench'
              ? (() => {
                  const swapTarget = this.substituteOpenId === item.id && this.substituteTargetId
                    ? (this.planAllItems.find((t) => t.id === this.substituteTargetId) ?? null)
                    : null;
                  const swapHtml = swapTarget && (item.substituteForIds ?? []).length > 0 && (item.substituteForIds ?? [])[0] === swapTarget.id
                    ? (this.swapArmId === item.id
                        ? '<span class="plan-row__consequence muted" role="status">This replaces ' + esc(swapTarget.title) + ' and moves it to backup plans</span>' +
                          '<button class="btn-primary" data-action="swap-in-confirm" data-item="' + item.id + '" data-target="' + swapTarget.id + '">Confirm swap</button>'
                        : '<button class="btn-primary" data-action="swap-in" data-item="' + item.id + '" data-target="' + swapTarget.id + '">Swap in</button>')
                    : '';
                  return swapHtml +
                    '<button class="bench-place" data-action="item-promote" data-item="' +
                    item.id +
                    '">' +
                    s.promote +
                    '</button>';
                })()
              : '') +
            '<button type="button" class="btn-secondary plan-row__edit" data-action="item-edit" data-item="' + item.id + '" aria-label="Edit ' + esc(item.title) + '">' + icon('pencil') + ' Edit</button>' +
            '<button type="button" class="btn-secondary plan-row__marks" data-action="item-marks" data-item="' + item.id + '" aria-label="Mark up ' + esc(item.title) + '">Mark up</button>' +
            this.howItCountsHtml(item, day.date) +
            (canDemote(item)
              ? '<button class="btn-secondary" data-action="item-demote" data-item="' + item.id + '">' + s.demote + '</button>'
              : '') +
            (item.forCheckId ? '<span class="muted plan-row__forcheck">Time for a to-do on your checklist</span>' : '') +
            (itemCanBecomeCheck(item)
              ? '<button class="btn-secondary" data-action="item-to-check" data-item="' + item.id + '">Move to checklist</button>'
              : '') +
            dropButton +
            (item.kind === 'booking' ? '<span class="plan-row__remove-note">' + s.removeBookingNote + '</span>' : '') +
            promoteForm +
            '</span>'
          : '';
      // While the day's pivot is unresolved, timed stops at or
      // after the fork may shift with its resolution: they wear the
      // may shift marker (a dotted left border) until it settles.
      const mayShift =
        pivotView !== null &&
        pivotView.window !== null &&
        (pivotView.state.phase === 'front' ||
          pivotView.state.phase === 'alternate' ||
          pivotView.state.phase === 'expired') &&
        item.branchId !== pivotView.branch.id &&
        item.startMin !== null &&
        item.startMin >= pivotView.window.startMin;
      const tileSet = infoTiles(item, {
        directionsUrl: (q: string) => this.locate.directionsUrl(q),
        inWallet: this.walletItemIds.has(item.id),
      });
      const previewCandidate = noteBullets(tileSet.rest)[0] ?? '';
      const preview = /https?:\/\//.test(previewCandidate) ? '' : (previewCandidate || whereLine(item.notes) || '');
      const blockPx = blockHeightPx(item);
      const isOpen = this.planOpen.has(item.id) || this.dropArmId === item.id || this.promoteItemId === item.id;
      return (
        '<li data-cat="' + categoryOf(item) + '" class="plan-row plan-row--' +
        item.kind +
        (mayShift ? ' plan-row--may-shift' : '') +
        (item.status === 'done' ? ' done' : item.status === 'dropped' ? ' dropped' : '') +
        '" id="item-' +
        item.id +
        '">' +
        (item.kind !== 'booking' && item.startMin !== null && item.status === 'planned'
          ? '<button type="button" class="plan-row__grip" tabindex="-1" aria-hidden="true" title="Drag to change the time. Keyboard and touch: use Edit on the stop."></button>'
          : '') +
        '<details class="plan-row__details" data-item="' +
        item.id +
        '"' +
        (isOpen ? ' open' : '') +
        '><summary class="plan-row__summary" style="--block-min:' +
        blockPx +
        'px"><span class="plan-row__head"><span class="time">' +
        timeRange(item) +
        '</span> <span class="title"><span class="sr-only">' + esc(CATEGORY_LABEL[categoryOf(item)]) + ': </span>' +
        esc(item.title) +
        '</span>' +
        branchTag +
        (item.kind !== 'bench' ? ' ' + fixedBadgeHtml({ inSummary: true }) : ' <span class="idea-badge">Idea</span>') +
        (item.status === 'done' ? ' <span class="plan-row__done">Done</span>' : '') +
        '</span>' +
        (preview ? '<span class="plan-row__preview muted">' + esc(preview) + '</span>' : '') +
        '<span class="plan-row__chev" aria-hidden="true"></span></summary><div class="plan-row__body">' +
        '<div class="stop-social" data-item="' + item.id + '"></div>' +
        detail +
        benchMeta +
        daypartHtml +
        tilesHtml(tileSet.tiles) +
        notesHtml(tileSet.rest) +
        actions +
        '</div></details>' +
        (() => {
          const standbys = standbysByTarget.get(item.id) ?? [];
          return standbys.map((standby) =>
            '<button type="button" class="substitute-chip" data-action="substitute-open" data-item="' + standby.id + '" data-target="' + item.id + '">⤶ ' + esc(standby.title) + '</button>'
          ).join('');
        })() +
        '</li>'
      );
    };

    // Defect 30: when a substitute chip is open on Plan, render the
    // idea's own row (via rowFor) directly after its target's row.
    const openedStandbyHtml = (targetItem: Item): string => {
      if (!this.substituteOpenId || !this.substituteTargetId) return '';
      if (this.substituteTargetId !== targetItem.id) return '';
      const standbys = standbysByTarget.get(targetItem.id) ?? [];
      const idea = standbys.find((b) => b.id === this.substituteOpenId);
      if (!idea) return '';
      return rowFor(idea);
    };

    // The cut order section: shows the ranked drop priority only when
    // real signal exists (the traveler ranked, the AI graded, or the
    // AI's suggest ranks discriminate). On no signal the section is
    // absent entirely; on signal it rests collapsed as a closed
    // disclosure so it does not dominate the day card.
    const cutEntries = hasCutOrderSignal(day, visible) ? cutOrderEntries(day, visible) : [];
    const allExplicit = (day.cutOrder && day.cutOrder.length > 0) &&
      cutEntries.every((e) => e.explicit);
    const cutHtml =
      cutEntries.length === 0
        ? ''
        : '<details class="cut-order-disclosure">' +
          '<summary><h3>Skip first if late</h3></summary>' +
          '<p class="muted">If this day runs late, these go first, in this order.</p>' +
          '<ol class="cut-order">' +
          cutEntries
            .map(
              (e, idx) =>
                '<li data-trip="' +
                trip.id +
                '" data-day="' +
                day.id +
                '" data-item="' +
                e.itemId +
                '"><span class="cut-order__handle" aria-hidden="true">\u283F</span><span class="cut-order__title">' +
                esc(e.title) +
                '</span>' +
                (allExplicit || e.explicit ? '' : ' <span class="muted">(in the order added)</span>') +
                ' <span class="actions">' +
                (idx > 0
                  ? '<button class="btn-secondary" data-action="cut-up" data-trip="' +
                    trip.id +
                    '" data-day="' +
                    day.id +
                    '" data-item="' +
                    e.itemId +
                    '">Earlier</button> '
                  : '') +
                (idx < cutEntries.length - 1
                  ? '<button class="btn-secondary" data-action="cut-down" data-trip="' +
                    trip.id +
                    '" data-day="' +
                    day.id +
                    '" data-item="' +
                    e.itemId +
                    '">Later</button>'
                  : '') +
                '</span></li>',
            )
            .join('') +
          '</ol></details>';

    // The fork offer: two or more of the day's loose picks sharing a
    // daypart can become alternatives, on the traveler's word only.
    // The offer names the picks it would group, so nothing is grouped
    // sight unseen.
    const forkOfferHtml = forkOfferGroups(items)
      .map(
        (g) =>
          '<div class="fork-offer"><p>Make these alternatives? You will pick one on the day.</p>' +
          '<p class="muted">' +
          DAYPART_LABEL[g.daypart] +
          ': ' +
          g.picks.map((p) => esc(p.title)).join(' · ') +
          '</p>' +
          '<p><button class="btn-secondary" data-action="fork-make" data-day="' +
          day.id +
          '" data-daypart="' +
          g.daypart +
          '">Make them alternatives</button></p></div>',
      )
      .join('');

    const anchorForm =
      this.anchorFormDay === day.id
        ? '<span class="anchor-form"><input type="time" id="anchor-start" autocomplete="off" /> <input type="time" id="anchor-end" autocomplete="off" /> <button class="btn-primary" data-action="add-anchor" data-day="' +
          day.id +
          '">Add</button></span>'
        : '';
    const addItemOpen = this.addItemOpenDay === day.id;

    // The day's place accent, the same hash the journey hero uses, so
    // a place wears the same colors in Plan and in Today.
    const dayPlace = cityForDay(day, items);
    // A photograph leads the day when one of its places has an openly
    // licensed photo; the credit and licence travel with it, as the
    // licence requires. Days with no such photo look as they did.
    // The Plan day card hero was removed (Package 3 compliance pass,
    // D10: "No hero box" applies to every card template). The day's
    // photos are credited in the journey view's disclosure.
    return (
      '<section class="card day day--accent-' +
      heroAccentIndex(dayPlace?.city ?? null) +
      (isDayCollapsed(day.id) ? ' day--collapsed' : '') +
      '" id="day-' +
      day.id +
      '">' +
      '<h2 class="title-edit"><span class="title-edit__text">' +
      dateLabel(day.date) +
      (day.title ? ' · ' + esc(day.title) : '') +
      '</span><button type="button" class="pencil-btn" data-action="edit-title" data-kind="day" data-day="' +
      esc(day.id) +
      '" data-trip="' +
      esc(trip.id) +
      '" aria-label="Rename this day">' +
      icon('pencil', { size: 16 }) +
      '</button> ' +
      (items.filter((i: Item) => i.status === 'planned').length > 0
        ? '<button class="btn-secondary btn-compact plan-best-order-btn" data-action="plan-best-order" data-day="' +
          esc(day.id) +
          '" data-trip="' +
          esc(trip.id) +
          '">Best order</button> '
        : '') +
      dayCollapseButtonHtml(day.id) +
      (this.pushShare
        ? ' <button class="btn-secondary btn-compact" data-action="day-share" data-trip="' +
          trip.id +
          '" data-day="' +
          day.id +
          '">Share this day</button>'
        : '') +
      ' <span id="forecast-' +
      day.id +
      '"></span> <span class="holiday-line" id="holiday-' +
      day.id +
      '"></span></h2><div id="holiday-flags-' +
      day.id +
      '"></div>' +
      geographyFindings(items)
        .map((f) => '<p class="day-warn" role="note">' + esc(f.text) + '</p>')
        .join('') +
      '<div id="transit-' +
      day.id +
      '"></div>' +
      '<p class="day-times">' +
      times +
      '.' +
      '</p>' +
      // Day snapshot sharing (push and share build): one sanitized
      // day behind a revocable foundation link. The snapshot carries
      // no booking references, costs, or private items (core
      // /day-snapshot.ts runs the editions' own sanitizer and safety
      // scan), and the link expires in seven days.
      (this.pushShare && this.dayShareLinks.get(day.id)
        ? '<p class="day-share"><span class="muted day-share__path">' +
          esc(this.dayShareLinks.get(day.id)!.path) +
          '</span> <button class="btn-danger" data-action="day-share-revoke" data-day="' +
          day.id +
          '">Revoke</button></p>'
        : '') +
      // Staying at lines: stays that checked in on an earlier day and
      // still cover this one, named in one slim line each. The full
      // booking card stays on the check in day; nothing is duplicated.
      stayPresence
        .filter((p) => !p.isCheckInDay)
        .map(
          (p) =>
            '<p class="staying-at stay-band"><span class="stay-band__label">' +
            esc(stayNightLabel(p)) +
            '</span><span class="stay-band__name">' +
            esc(stayingAtLine(p)) +
            '</span></p>',
        )
        .join('') +
      stayOuts
        .map(
          (o) =>
            '<p class="staying-at stay-band stay-band--out"><span class="stay-band__label">Check out today</span><span class="stay-band__name">' +
            esc(o.propertyName) +
            '</span></p>',
        )
        .join('') +
      (dueToday.length
        ? '<div class="day-due"><p class="day-due__label">' +
          esc(dueTodayLabel(dueToday)) +
          '</p><ul class="day-due__list">' +
          dueToday
            .map(
              (d) =>
                '<li>' +
                esc(d.check.title) +
                (d.timeMin !== null ? ' <span class="day-due__time">by ' + esc(minutesToLabel(d.timeMin)) + '</span>' : '') +
                '</li>',
            )
            .join('') +
          '</ul></div>'
        : '') +
      (warning ? '<p class="warn">' + esc(warning) + '</p>' : '') +
      (cityPin ? cityNotePinHtml(cityPin, trip.id) : '') +
      // The same exact disruption undo Today offers, on the Plan card
      // for the day it was applied to: one shared record, one shared
      // undo path (undoDisruptionPlan), never a second implementation.
      // With no session record, a persistent unified history entry
      // for the day offers the same button, backed by its stored
      // record (see the persistentUndoEntry read above).
      // fix/session-undo-recency: showSessionUndo replaces the old
      // sessionUndoHere here, so a newer persistent entry wins.
      (showSessionUndo || persistentUndoAvailable
        ? '<p><button class="btn-secondary" data-action="disruption-undo" data-day="' +
          day.id +
          '">' +
          (showSessionUndo || persistentUndoEntry?.kind === 'disruption'
            ? 'Undo the disruption change'
            : 'Undo the last change') +
          '</button></p>'
        : persistentEdit
          ? '<p><button class="btn-secondary" data-action="unified-undo" data-day="' +
            day.id +
            '">' +
            'Undo: ' +
            esc(persistentEdit.entry.label) +
            '</button></p>'
          : '') +
      // The undo skip notice for this day, when the last undo from
      // this card left edited items as they are (see undoSkipNotice).
      (this.undoSkipNotice &&
      this.undoSkipNotice.tripId === trip.id &&
      this.undoSkipNotice.dayId === day.id
        ? voiceNoteHtml('pivot', '<p>' + esc(this.undoSkipNotice.line) + '</p>', 'undo-skip-notice')
        : '') +
      branchHtml +
      (hiddenCount > 0
        ? '<p class="muted">' + hiddenCount + ' ' + s.otherBranchCount + '.</p>'
        : '') +
      '<h3>' +
      s.anchors +
      '</h3><ul class="plain">' +
      (() => {
        const gaps = gapsBetween(timed);
        const ideas = ideasForDay(this.planAllItems, day.id, day.date);
        const used = new Set<string>();
        let prevTimedItem: typeof timed[0] | null = null;
        return timed
          .map((it) => {
            const g = gaps.get(it.id);
            let cue = g ? cueForGap(g, ideas.filter((d) => !used.has(d.item.id))) : null;
            if (cue) used.add(cue.item.id);
            const dist = g ? walkingLabel(prevTimedItem?.coords ?? null, it.coords ?? null) : null;
            const html = (g ? gapHtml(g, cue, day.id, dist) : '') + rowFor(it) + openedStandbyHtml(it);
            prevTimedItem = it;
            return html;
          })
          .join('');
      })() +
      '</ul>' +
      (benchFolded(this.planDays.length)
        ? '<details class="day-bench" data-day="' + day.id + '"' + (this.benchOpen.has(day.id) ? ' open' : '') + '><summary><h3>' + s.bench + (bench.length ? ' <span class="day-bench__count">' + bench.length + '</span>' : '') + '</h3></summary><ul class="plain">' +
          bench.map((it) => rowFor(it) + openedStandbyHtml(it)).join('') +
          '</ul></details>'
        : '<h3>' + s.bench + '</h3><ul class="plain">' +
          bench.map((it) => rowFor(it) + openedStandbyHtml(it)).join('') +
          '</ul>') +
      forkOfferHtml +
      cutHtml +
      '<div class="add-item">' +
      (addItemOpen
        ? '<input id="add-title-' +
          day.id +
          '" placeholder="' +
          s.addItemTitle +
          '" autocomplete="off" value="' +
          esc(this.addTitleDrafts.get(day.id) ?? '') +
          '" /> ' +
          '<button class="btn-secondary" data-action="anchor-it" data-day="' +
          day.id +
          '">' +
          s.anchorIt +
          '</button> ' +
          '<button class="btn-secondary" data-action="bench-it" data-day="' +
          day.id +
          '">' +
          s.benchIt +
          '</button> ' +
          anchorForm
        : '<button class="btn-secondary add-item__open" data-action="add-item-open" data-day="' +
          day.id +
          '">+ Add</button>') +
      '</div></section>'
    );
  }

  // Runs the readiness generator against the stored checks and persists
  // the outcome: creates are saved, retires are removed. Idempotent, and
  // the generator never resurrects a done check. Returns the trip's
  // checks as they stand afterwards.
  private async ensureReadiness(trip: Trip, days: Day[], items: Item[]): Promise<Check[]> {
    const existing = await this.repo.listChecks(trip.id);

    // Entry-form readiness (existing behaviour, untouched)
    const plan = generateReadiness(trip, days, items, existing, ENTRY_RULES, todayIso());
    for (const check of plan.create) await this.repo.saveCheck(check);
    const retired = new Set(plan.retire.map((c) => c.id));
    for (const id of retired) await this.repo.removeCheck(id);

    // Family readiness (Package 5): all five families generate for
    // everyone. These are local features that cost nothing to run, so
    // the repo's monetization design ("only the surface with a real
    // per-use cost" is gated) leaves them ungated.
    const afterEntry =
      plan.create.length === 0 && retired.size === 0
        ? existing
        : [...existing.filter((c) => !retired.has(c.id)), ...plan.create];

    const familyPlan = generateFamilyReadiness(
      trip,
      days,
      items,
      afterEntry,
      ALL_FAMILIES,
      todayIso(),
    );
    for (const check of familyPlan.create) await this.repo.saveCheck(check);
    const familyRetired = new Set(familyPlan.retire.map((c) => c.id));
    for (const id of familyRetired) await this.repo.removeCheck(id);

    const afterFamily =
      familyPlan.create.length === 0 && familyRetired.size === 0
        ? afterEntry
        : [...afterEntry.filter((c) => !familyRetired.has(c.id)), ...familyPlan.create];

    // Flight check-in reminders (F1 item 36): the same create, keep,
    // retire reconciler contract as the two generators above.
    const flightPlan = generateFlightCheckins(trip, items, afterFamily, todayIso());
    for (const check of flightPlan.create) await this.repo.saveCheck(check);
    const flightRetired = new Set(flightPlan.retire.map((c) => c.id));
    for (const id of flightRetired) await this.repo.removeCheck(id);

    if (flightPlan.create.length === 0 && flightRetired.size === 0) return afterFamily;
    return [...afterFamily.filter((c) => !flightRetired.has(c.id)), ...flightPlan.create];
  }

  // The pinned country review card above the first day in a new country
  // on the Plan view. Tapping it opens that country's own content in
  // Essentials: the route names the country, and the shell scrolls
  // its block (safety section, or entry card where the country has
  // no safety section) into view instead of leaving the traveler at
  // the top of the whole page.
  private countryPin(trip: Trip, event: EntryEvent, ready: number, total: number): string {
    return (
      '<a class="card country-card" href="#/trip/' +
      trip.id +
      '/essentials/' +
      encodeURIComponent(event.country) +
      '"><strong>Review ' +
      esc(event.country) +
      ' info</strong>' +
      (total > 0
        ? ' <span class="muted">' + ready + ' of ' + total + ' ready</span>'
        : '') +
      '</a>'
    );
  }

  // ---------- Readiness family drill-down (Package 5) ----------

  private async renderReadinessFamily(tripId: string, family: ReadinessFamily): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const checks = await this.repo.listChecks(tripId);
    const familyChecks = checksForFamily(checks, tripId, family);
    const label = FAMILY_LABELS[family] ?? family;

    const done = familyChecks.filter((c) => c.done === true);
    const open = familyChecks.filter((c) => c.done !== true);

    const renderRow = (c: Check): string => {
      const isDone = c.done === true;
      return (
        '<li class="today-checks__item checks-row' +
        (isDone ? ' checks-row--done done' : '') +
        '">' +
        '<span class="today-checks__title checks-row__title">' + esc(c.title) + '</span>' +
        (c.notes ? '<span class="today-checks__meta checks-row__meta">' + esc(c.notes) + '</span>' : '') +
        '<button class="today-checks__complete checks-row__toggle' +
        (isDone ? ' btn-secondary' : '') +
        '" data-action="readiness-family-toggle" data-check-id="' + esc(c.id) + '" data-done="' +
        (isDone ? '0' : '1') +
        '">' +
        (isDone ? 'Reopen' : 'Done') +
        '</button></li>'
      );
    };

    const pct = familyChecks.length
      ? Math.round((done.length / familyChecks.length) * 100)
      : 100;

    this.root.innerHTML =
      '<section class="page readiness-family-page">' +
      '<p><a href="#/trip/' + esc(tripId) + '">&larr; Back to trip</a></p>' +
      '<h1>' + esc(label) + '</h1>' +
      '<p class="muted">' + done.length + ' of ' + familyChecks.length + ' ready</p>' +
      '<span class="readiness-meter" role="progressbar" aria-label="' + esc(label) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '">' +
      '<span class="readiness-meter__fill" style="width:' + pct + '%"></span></span>' +
      (open.length
        ? '<ul class="today-checks__list plain">' + open.map(renderRow).join('') + '</ul>'
        : '') +
      (done.length
        ? '<details class="readiness-done"><summary>Completed (' + done.length + ')</summary>' +
          '<ul class="today-checks__list plain">' + done.map(renderRow).join('') + '</ul></details>'
        : '') +
      (familyChecks.length === 0
        ? '<p class="muted">No items for this family on this trip.</p>'
        : '') +
      '</section>';
  }

  // ---------- Today view ----------

  /** Collaboration on the day view (parity build step 1): presence,
   *  the day's comment thread, and the trip activity feed, mounted
   *  into the #today-collab slot. Only a trip member with a live
   *  collaboration session gets the section at all; a local only or
   *  signed out traveler sees the day exactly as before.
   *  Context gate: the section renders only when the trip has at
   *  least one other member. A solo trip (one member: the owner)
   *  sees no presence line, no comments section, and no activity
   *  feed, because those surfaces serve shared trips only. */
  private async mountCollabDay(trip: Trip, day: Day, seq: number): Promise<void> {
    const collab = this.collab;
    if (!collab) return;
    const el = this.root.querySelector('#today-collab');
    if (!el) return;
    const role: TripRole | null = await collab.myRole(trip.id);
    if (seq !== this.renderSeq || !el.isConnected) return;
    if (role === null) return;
    // Context gate: collaboration surfaces serve shared trips only.
    // A solo trip (one member, the owner themselves) has nobody to
    // collaborate with, so presence, comments, and activity are
    // suppressed. This is the same pattern group votes uses
    // (companions.length > 0).
    const members = await collab.listMembers(trip.id);
    if (seq !== this.renderSeq || !el.isConnected) return;
    if (members.length <= 1) return;
    const user = this.account?.currentUser() ?? null;
    let lastComments: TripComment[] = [];
    let lastPresence: Parameters<typeof presenceHtml>[0] = [];
    const renderSection = async (): Promise<void> => {
      const comments = (await collab.listComments(trip.id)).map((c) => ({
        ...c,
        authorLabel: user && c.authorId === user.id ? 'You' : c.authorLabel,
      }));
      if (seq !== this.renderSeq || !el.isConnected) return;
      lastComments = comments;
      const [events, undoEntries, tripItems] = await Promise.all([
        this.repo.listEvents(trip.id),
        this.repo.undoHistory().list(trip.id),
        this.repo.listTripItems(trip.id),
      ]);
      if (seq !== this.renderSeq || !el.isConnected) return;
      const feed = collab.activityForTrip(
        { events, undoEntries, items: tripItems },
        trip.id,
        comments,
        30,
      );
      el.innerHTML =
        '<div class="collab-presence-slot">' +
        presenceHtml(lastPresence) +
        '</div>' +
        commentsHtml({
          target: 'day',
          comments: commentsForDay(comments, day.id),
          myUserId: user?.id ?? null,
          myRole: role,
        }) +
        activityHtml(feed);
      const form = el.querySelector('[data-collab-form="day"]');
      form?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const body =
          (el.querySelector('[data-collab-body]') as HTMLTextAreaElement | null)
            ?.value ?? '';
        void (async () => {
          try {
            await collab.addComment({
              tripId: trip.id,
              dayId: day.id,
              itemId: null,
              body,
            });
            await renderSection();
          } catch {
            // A refused post leaves the thread exactly as it was.
          }
        })();
      });
      el.querySelectorAll('[data-collab-delete]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = (btn as HTMLElement).dataset.collabDelete;
          const target = lastComments.find((c) => c.id === id);
          if (!target) return;
          void (async () => {
            try {
              await collab.deleteComment(target);
              await renderSection();
            } catch {
              // A refused delete likewise changes nothing.
            }
          })();
        });
      });
    };
    await renderSection();
    if (user) {
      const handle = collab.joinPresence(
        trip.id,
        { userId: user.id, label: user.displayName ?? 'You' },
        (members) => {
          lastPresence = members;
          const slot = el.querySelector('.collab-presence-slot');
          if (slot) slot.innerHTML = presenceHtml(members);
        },
      );
      this.mounts.push({ destroy: () => handle.close() });
    }
  }

  /** Collaboration on the trip hub (parity build step 1): the
   *  members list with roles, and the owner's invite link tools,
   *  mounted into the #hub-collab slot. Members only, as above. */
  /** The route's stamps for a trip, or none when the route is not known yet. */
  private async stampsForTrip(trip: Trip): Promise<Stamp[]> {
    const days = await this.repo.listDays(trip.id);
    const items = await this.allTripItems(trip.id);
    const trail = buildGhostTrail(trip, days, items, { includePrivate: true });
    const dates = days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)).map((d) => d.date).sort();
    if (trail.stops.length === 0 || dates.length === 0) return [];
    return stampsFor(trail, dates[0], todayIso());
  }

  /** What this device can report for the trip-proof drill. Anything it cannot read stays unknown. */
  private async gatherTripProof(trip: Trip): Promise<ProofInput> {
    const days = await this.repo.listDays(trip.id);
    const items = await this.allTripItems(trip.id);
    const pack = await this.repo.offlinePacks().openPack(trip.id);
    const cities = cityReadiness(days, items, pack ? pack.places.map((p) => p.city) : null);
    const live = items.filter((i) => i.kind === 'booking' && i.status === 'planned');
    let forecast: number | null = null;
    try {
      const all = JSON.parse(localStorage.getItem(LAST_GOOD_KEY) ?? '{}') as Record<string, { fetchedAtMs?: number }>;
      const times = Object.values(all).map((v) => v.fetchedAtMs ?? 0).filter((n) => n > 0);
      forecast = times.length ? Math.max(...times) : null;
    } catch {
      forecast = null;
    }
    let copy: string | null | undefined = undefined;
    try {
      const fs = await nativeSafetyFs();
      if (fs) copy = (await findSafetyCopy(fs))?.createdISO ?? null;
    } catch {
      copy = undefined;
    }
    const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? !!navigator.serviceWorker.controller : null;
    return {
      offlineShell: Capacitor.isNativePlatform() ? true : sw,
      cities,
      bookingsWithoutReference: live.filter((i) => !(i.booking?.reference ?? '').trim()).map((i) => i.title),
      bookingsTotal: live.length,
      safetyCopyISO: copy,
      forecastFetchedAtMs: forecast,
      nowMs: Date.now(),
    };
  }

  /** Offline readiness city by city, shown only when the trip moves between places. */
  private async mountCityReadiness(trip: Trip): Promise<void> {
    const el = this.root.querySelector('#hub-cities') as HTMLElement | null;
    if (!el) return;
    try {
      const days = await this.repo.listDays(trip.id);
      const items = await this.allTripItems(trip.id);
      const pack = await this.repo.offlinePacks().openPack(trip.id);
      const rows = cityReadiness(days, items, pack ? pack.places.map((p) => p.city) : null);
      if (rows.length < 2) return;
      const next = nextCityToPrepare(rows, todayIso());
      const mark = (ok: boolean | null, label: string): string =>
        '<span class="city-ready__chip' + (ok ? ' city-ready__chip--on' : '') + '">' +
        (ok ? '✓ ' : ok === null ? '– ' : '· ') + esc(label) + '</span>';
      el.innerHTML =
        '<section class="card hub-card city-ready"><h2>Ready for each city</h2>' +
        '<p class="muted">What works with no signal in every place you stay. Download maps from Wallet before you move on.</p>' +
        (next ? '<p class="city-ready__next">Next to prepare: <strong>' + esc(next.city) + '</strong></p>' : '') +
        '<ul class="plain city-ready__list">' +
        rows
          .map(
            (r) =>
              '<li class="city-ready__row"><span class="city-ready__city">' + esc(r.city) +
              '<span class="muted"> ' + esc(r.firstDate.slice(5)) + (r.lastDate !== r.firstDate ? ' to ' + esc(r.lastDate.slice(5)) : '') + '</span></span>' +
              mark(r.essentials, 'Safety guide') + (r.phrasesNeeded ? mark(r.phrases, 'Phrases') : '') + mark(r.map, r.map ? 'Map saved' : 'Map not saved') + '</li>',
          )
          .join('') +
        '</ul></section>';
      // Data pack readiness chips (slice 1)
      if (dataPacksEnabled()) {
        try {
          const dpStorage = dataPackStorageFromStore(this.repo.rawStore());
          const dpService = new DataPackService({ storage: dpStorage });
          const dpIndex = await dpService.getIndex();
          const tripCountries = countriesForTrip(trip.destinations).map((c) => c.country);
          if (tripCountries.length > 0) {
            const chips = dataPackReadinessChips(dpIndex, null, tripCountries);
            if (chips) {
              const chipEl = document.createElement('div');
              chipEl.className = 'city-ready__dp-row';
              chipEl.innerHTML = chips;
              const section = el.querySelector('.city-ready');
              if (section) section.appendChild(chipEl);
            }
          }
        } catch {
          // Data pack readiness is optional; absent rather than wrong.
        }
      }
    } catch {
      // Absent rather than wrong.
    }
  }

  /** Data packs (slice 1): the download offer, the per country
   *  readiness lines, and the facts surface, mounted on the trip's
   *  own hub screen. Every trip setup path lands on this screen: an
   *  accepted import, a hand created trip, and the screens where a
   *  leg in a new country is added all end here, so the offer is
   *  resolved here from the trip's destinations and stay cities.
   *  Countries are resolved through the gazetteer; a country already
   *  installed, or declined on this trip, is not offered again.
   *  Dormant unless VITE_DATA_PACK_BASE_URL is set, and a pack file
   *  is only ever fetched after a tap on this surface. */
  private async mountDataPackOffer(trip: Trip): Promise<void> {
    if (!dataPacksEnabled()) return;
    const citiesEl = this.root.querySelector('#hub-cities') as HTMLElement | null;
    if (!citiesEl) return;
    try {
      const service = new DataPackService({ storage: dataPackStorageFromStore(this.repo.rawStore()) });
      const days = await this.repo.listDays(trip.id);
      const items = await this.allTripItems(trip.id);
      const places = [...trip.destinations, ...cityStays(days, items).map((s) => s.city)];
      const resolved = countriesForTrip(places);
      if (resolved.length === 0) return;
      const host = document.createElement('div');
      host.id = 'hub-data-packs';
      citiesEl.insertAdjacentElement('afterend', host);
      let noticeHtml = '';
      let confirming: string | null = null;

      const download = async (country: string): Promise<void> => {
        const manifest = await service.fetchManifest();
        const entry = manifest?.packs.find((pk) => pk.name === country) ?? null;
        if (!entry) {
          noticeHtml = '<p class="dp-notice">The pack list could not be loaded. Check your connection and try again.</p>';
          return;
        }
        const before = (await service.getIndex()).installedPacks.find((pk) => pk.country === country)?.version ?? null;
        const result = await service.downloadAndInstall(country, entry, trip.id);
        if (result.success) {
          noticeHtml = before && before !== entry.version ? renderUpdatedLine(country, entry.version) : '';
        } else {
          noticeHtml = '<p class="dp-notice">' + esc(result.reason ?? 'The pack could not be verified and was not installed.') + '</p>';
        }
      };

      const renderSurface = async (): Promise<void> => {
        const index: InstalledPackRecord = await service.getIndex();
        const manifest = await service.fetchManifest();
        const parts: string[] = [];
        if (noticeHtml) parts.push(noticeHtml);
        const offerCountries = resolved.filter((c) => {
          const entry = manifest?.packs.find((pk) => pk.name === c.country);
          return !!entry && !installedPackForCountry(index, c.country) && !(index.declines[trip.id] ?? []).includes(c.country);
        });
        if (manifest && offerCountries.length > 0) {
          parts.push(
            renderOfferSheet({
              trip,
              countries: offerCountries,
              manifest,
              index,
              onDownload: download,
              onDownloadAll: async () => {
                for (const c of offerCountries) await download(c.country);
              },
              onDecline: (country) => {
                void service.declineCountry(trip.id, country);
              },
              onLater: () => undefined,
            }),
          );
        }
        for (const c of resolved) {
          const state = packStateForCountry(index, manifest, c.country);
          const installed = installedPackForCountry(index, c.country);
          const pack = installed && state.kind !== 'withdrawn' ? await service.getPackContent(c.country) : null;
          const bundled = moneyCustomsFor(c.country)?.customs ?? null;
          parts.push('<section class="card dp-country"><h2>' + esc(c.country) + ' facts</h2>');
          parts.push(renderReadinessSurface(c.country, state));
          parts.push(renderFactsSurface(c.country, pack, state, bundled));
          if (state.kind === 'update-available') {
            parts.push(
              '<p><button type="button" class="dp-update-btn" data-country="' + esc(c.country) + '">Update to version ' + esc(state.newVersion) + '</button></p>',
            );
          }
          if (installed) {
            if (confirming === c.country) {
              parts.push(renderRemovalConfirm(c.country, installed.size));
              parts.push(
                '<p><button type="button" class="dp-remove-confirm" data-country="' + esc(c.country) + '">Remove the pack</button> ' +
                  '<button type="button" class="dp-remove-cancel">Keep it</button></p>',
              );
            } else {
              parts.push(
                '<p><button type="button" class="dp-remove-btn" data-country="' + esc(c.country) + '">Remove the ' + esc(c.country) + ' pack</button></p>',
              );
            }
          }
          parts.push('</section>');
        }
        host.innerHTML = parts.join('');
        host.querySelectorAll<HTMLButtonElement>('.dp-download-btn').forEach((b) =>
          b.addEventListener('click', () => {
            void download(b.dataset.country ?? '').then(renderSurface);
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-download-all-btn').forEach((b) =>
          b.addEventListener('click', () => {
            void (async () => {
              for (const c of offerCountries) await download(c.country);
              await renderSurface();
            })();
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-later-btn').forEach((b) =>
          b.addEventListener('click', () => {
            void (async () => {
              for (const c of offerCountries) await service.declineCountry(trip.id, c.country);
              noticeHtml = '';
              await renderSurface();
            })();
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-update-btn').forEach((b) =>
          b.addEventListener('click', () => {
            void download(b.dataset.country ?? '').then(renderSurface);
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-remove-btn').forEach((b) =>
          b.addEventListener('click', () => {
            confirming = b.dataset.country ?? null;
            void renderSurface();
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-remove-confirm').forEach((b) =>
          b.addEventListener('click', () => {
            void (async () => {
              const country = b.dataset.country ?? '';
              const res = await service.removePackFromTrip(country, trip.id);
              confirming = null;
              noticeHtml =
                '<p class="dp-notice">' +
                esc(
                  res.bytesFreed > 0
                    ? 'Removed the ' + country + ' pack. This freed ' + res.bytesFreed + ' bytes. The bundled information shows instead.'
                    : 'Removed the ' + country + ' pack from this trip. It stays on the phone because another trip uses it.',
                ) +
                '</p>';
              await renderSurface();
            })();
          }),
        );
        host.querySelectorAll<HTMLButtonElement>('.dp-remove-cancel').forEach((b) =>
          b.addEventListener('click', () => {
            confirming = null;
            void renderSurface();
          }),
        );
      };
      await renderSurface();
    } catch {
      // Absent rather than wrong.
    }
  }

  /** An installed pack's money topic wins over the bundled money
   *  customs text where that text is shown today, on the Money view
   *  (ruling 2(d)). A withdrawn pack leaves the bundled text in
   *  place, and so does any failure here. */
  private async applyPackMoneyPrecedence(trip: Trip): Promise<void> {
    if (!dataPacksEnabled()) return;
    const card = this.root.querySelector('.money-customs');
    if (!card) return;
    try {
      const service = new DataPackService({ storage: dataPackStorageFromStore(this.repo.rawStore()) });
      const index = await service.getIndex();
      if (index.installedPacks.length === 0) return;
      const manifest = await service.fetchManifest();
      for (const block of Array.from(card.querySelectorAll<HTMLElement>('.money-customs__country'))) {
        const name = block.querySelector('h3')?.textContent?.trim() ?? '';
        if (!installedPackForCountry(index, name)) continue;
        const state = packStateForCountry(index, manifest, name);
        if (state.kind === 'withdrawn') continue;
        const pack = await service.getPackContent(name);
        const topic = pack ? topicFromPack(pack, 'money') : null;
        if (!pack || !topic) continue;
        block.querySelectorAll('p').forEach((el) => el.remove());
        for (const line of topicBodyText(topic).split('\n')) {
          if (!line.trim()) continue;
          const el = document.createElement('p');
          el.textContent = line;
          block.appendChild(el);
        }
        const src = document.createElement('p');
        src.className = 'muted';
        src.textContent = 'Source: ' + topic.source + ', checked ' + topic.checkedAt;
        block.appendChild(src);
      }
    } catch {
      // The bundled text stays; absent rather than wrong.
    }
  }

  private async mountStampPage(trip: Trip): Promise<void> {
    const el = this.root.querySelector('#hub-stamps') as HTMLElement | null;
    if (!el) return;
    try {
      mountStamps(el, await this.stampsForTrip(trip));
    } catch {
      // A stamp page that cannot be built is simply absent; nothing depends on it.
    }
  }

  /** A celebration card at the top of a page's main area, when the setting allows it. */
  private prependMoment(o: Parameters<typeof momentCard>[0]): void {
    if (!celebrationsOn()) return;
    const main = this.root.querySelector('main');
    if (!main) return;
    const card = momentCard(o);
    const strip = main.querySelector('.strip, .tab-strip');
    if (strip && strip.nextSibling) main.insertBefore(card, strip.nextSibling);
    else main.prepend(card);
  }

  /** Save today's walking legs on the device while there is a connection, so the step by step guide still works offline. */
  private async prefetchDayLegs(day: Day, items: Item[]): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const dayItems = items.filter((i) => i.dayId === day.id);
      const city = cityForDay(day, dayItems)?.city ?? null;
      const stops = buildDayStops(dayItems, (it) => catalogCoordsForItem(it, city));
      for (let i = 1; i < stops.length; i++) await this.walkRoute.routeForStops([stops[i - 1], stops[i]]);
    } catch (err) {
      // Warming a cache is never worth an error; the reason is kept in
      // the on device error log instead of being swallowed.
      getErrorLog().record('error', err, 'prefetchDayLegs');
    }
  }

  /** The plan linter's findings for today, as one quiet card. Decoration: never blocks the day. */
  private async mountHeadsUp(trip: Trip, day: Day, items: Item[], nowMin: number): Promise<void> {
    try {
      const host = this.root.querySelector('#today-heads-up') as HTMLElement | null;
      if (!host) return;
      const days = await this.repo.listDays(trip.id);
      const prevDay = days.filter((d) => d.date < day.date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      const previousDayItems = prevDay ? items.filter((i) => i.dayId === prevDay.id) : [];
      const dayItems = items.filter((i) => i.dayId === day.id);
      // Date guard findings belong to the day a flight is on; the rest of the trip's flights stay quiet here.
      const dayIds = new Set(dayItems.map((i) => i.id));
      const guard = dateGuard(items).filter((f) => f.itemIds.some((id) => dayIds.has(id)));
      const jet = jetLagFor(items, day.date);
      const jetPlan = jetLagPlanFor(items, day.date);
      const jetPlanFindings = jetPlan ? jetPlan.entries.map((e) => ({ kind: 'jet-lag-plan' as const, severity: 'note' as const, itemIds: [] as string[], text: e.suggestion })) : [];
      const card = headsUpCard([...lintDay(day, dayItems, { todayISO: todayIso(), previousDayItems }), ...guard, ...(jet ? [jet] : []), ...jetPlanFindings, ...mealFindings(dayItems, day.date === todayIso() ? nowMin : undefined)].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'warn' ? -1 : 1)));
      const ask = whatIfCard(dayItems);
      const seat = day.date === todayIso() ? windowSeatFor(dayItems, nowMin) : null;
      const kids = [seat ? windowSeatCard(seat) : null, card, ask].filter((x): x is HTMLElement => x !== null);
      if (kids.length) host.replaceChildren(...kids);
    } catch {
      // Decoration only.
    }
  }

  /** One in-page card for the state of Today: the day's wrap, a new stamp, or day one. Never a pop-up. */
  private async mountTodayMoment(trip: Trip, day: Day, items: Item[], nowMin: number): Promise<void> {
    try {
      const host = this.root.querySelector('#today-moment') as HTMLElement | null;
      if (!host || !celebrationsOn() || this.todayPreviewTripId === trip.id || day.date !== todayIso()) return;
      const dayItems = items.filter((i) => i.dayId === day.id);
      let card: HTMLElement | null = null;
      let puff = '';
      if (isDayFinished(dayItems, nowMin)) {
        const events = await this.repo.listEvents(trip.id);
        const mood = dayMood(dayItems, events, day.date, dayLoad(dayItems.filter((i) => i.status !== 'dropped'), { pacing: currentPacing() }).ratio);
        if (mood) {
          card = momentCard({ pose: mood.pose, title: mood.title, detail: mood.detail, tone: mood.pose === 'tired' || mood.pose === 'pivot' ? 'soft' : 'bright' });
          if (mood.kind === 'great') puff = 'day-done:' + day.id;
        }
      }
      if (!card) {
        const stamp = (await this.stampsForTrip(trip)).find((x) => x.current && x.status === 'earned' && x.startISO === day.date);
        if (stamp) {
          card = momentCard({ pose: 'cheer', title: 'New stamp: ' + stamp.city, detail: 'Added to your passport on the More tab.', stamp, href: '#/trip/' + trip.id + '/trip', hrefLabel: 'See your stamps' });
          puff = 'stamp:' + trip.id + ':' + stamp.city;
        }
      }
      if (!card && day.date === trip.startDate) {
        card = momentCard({ pose: 'ready', title: 'Day one. Let the trip begin.' });
        puff = 'day-one:' + trip.id;
      }
      if (!card) return;
      host.replaceChildren(card);
      if (puff) puffOnce(puff, card);
    } catch {
      // Decoration only.
    }
  }

  /** Collaboration on the trip hub (parity build step 1): the
   *  members list with roles, and the owner's invite link tools,
   *  mounted into the #hub-collab slot. Members only, as above.
   *  Context gate: the section renders only when the trip has at
   *  least one other member. A solo trip owner sees no members
   *  section, because the members and invite surfaces serve shared
   *  trips only. The invite link tools remain accessible through
   *  the section once a second member joins. */
  private async mountCollabMembers(trip: Trip): Promise<void> {
    const collab = this.collab;
    if (!collab) return;
    const el = this.root.querySelector('#hub-collab');
    if (!el) return;
    if (collab.pausedBySyncToggle) {
      el.innerHTML =
        '<p class="hint">Sharing with companions needs sync. Turn sync on in Settings to see members, invites and comments.</p>';
      return;
    }
    const role = await collab.myRole(trip.id);
    if (!el.isConnected) return;
    if (role === null) return;
    // Context gate: collaboration members section serves shared
    // trips only. A solo trip (one member) has nobody to list.
    const initialMembers = await collab.listMembers(trip.id);
    if (!el.isConnected) return;
    if (initialMembers.length <= 1) return;
    const user = this.account?.currentUser() ?? null;
    const renderSection = async (): Promise<void> => {
      const [members, inviteLinks] = await Promise.all([
        collab.listMembers(trip.id),
        role === 'owner' ? collab.listInviteLinks(trip.id) : Promise.resolve([]),
      ]);
      if (!el.isConnected) return;
      const faces = await profileService().faces(toRemoteId(trip.id));
      const labels = new Map<string, string>(
        members.map((m) => [m.userId, memberLabel(faces.get(m.userId), m.userId, user?.id ?? null)]),
      );
      el.innerHTML =
        '<section class="card collab-card">' +
        membersHtml({ members, memberLabels: labels, memberLooks: new Map([...faces].map(([k, f]) => [k, { avatar: f.avatar, skin: f.skin }])), myRole: role, inviteLinks }) +
        '</section>';
      el.querySelectorAll<HTMLElement>('.collab-members__face').forEach((f) => {
        f.replaceChildren(mascotGlyph('ready', { avatar: f.dataset.avatarArt as never, skin: f.dataset.skin ?? 'warm' }));
      });
      const form = el.querySelector('[data-collab-invite-form]');
      wireSegmentedGroups(el);
      form?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const select = el.querySelector(
          '[data-collab-invite-role]',
        ) as HTMLSelectElement | null;
        const inviteRole = select?.value === 'editor' ? 'editor' : 'viewer';
        void (async () => {
          try {
            await collab.createInviteLink(trip.id, inviteRole);
            await renderSection();
          } catch {
            // A refused mint leaves the section as it was.
          }
        })();
      });
      wireInviteCodes(el, /^https?:$/.test(location.protocol) ? location.origin + location.pathname : String((import.meta as { env?: Record<string, string> }).env?.VITE_PUBLIC_APP_URL ?? location.origin + location.pathname));
      el.querySelectorAll('[data-collab-invite-revoke]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = (btn as HTMLElement).dataset.collabInviteRevoke;
          if (!id) return;
          void (async () => {
            try {
              await collab.revokeInviteLink(id);
              await renderSection();
            } catch {
              // Same: nothing changes on a refusal.
            }
          })();
        });
      });
    };
    await renderSection();
  }

  private async renderToday(tripId: string): Promise<void> {
    // FIX: capture the render generation at the top of renderToday,
    // before any await, so an overlapping render that increments
    // renderSeq is detected before this invocation writes to the DOM.
    const seq = this.renderSeq;

    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      if (seq !== this.renderSeq) return;
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    if (seq !== this.renderSeq) return;
    await this.refreshItemPhotos(tripId);
    // The trip's downloaded map tiles, if any, serve the day map offline.
    try {
      setOfflineTilesFromPack(await this.repo.offlinePacks().openPack(tripId));
    } catch {
      setOfflineTilesFromPack(null);
    }
    if (seq !== this.renderSeq) return;
    // Outside the trip Today leads with the stage, not a day: a countdown
    // and what to do before it starts, a summary after it ends. The day
    // view stays one tap away (Preview day one, Look back).
    const stageKey = todayIso();
    const stage = days.length > 0 ? tripStage(trip, stageKey) : 'during';
    if (stage !== 'during' && this.todayPreviewTripId !== tripId) {
      const stageItems = await this.repo.listTripItems(tripId);
      if (seq !== this.renderSeq) return;
      if (stage === 'before') {
        const stageChecks = await this.repo.listChecks(tripId);
        const stagePacking = await this.repo.listPackingItems(tripId);
        if (seq !== this.renderSeq) return;
        const prep = buildPrep({ trip, days, items: stageItems, checks: stageChecks, packing: stagePacking, todayKey: stageKey });
        this.root.innerHTML = prepHtml(trip, prep) + this.tabBar(tripId, 'today');
      } else {
        const bookings = stageItems.filter((i) => i.kind === 'booking' && i.status !== 'dropped').length;
        this.root.innerHTML = afterHtml(trip, { tripDays: days.length, bookings }) + this.tabBar(tripId, 'today');
      }
      this.bindCommon();
      return;
    }
    if (this.todayPreviewTripId !== null && this.todayPreviewTripId !== tripId) this.todayPreviewTripId = null;
    // Before the trip, the first day; during it, today's day; after it
    // ends, the last day, so Today opens on the traveler's most recent
    // day rather than rewinding to day one.
    const previewDate = this.dayPreview && this.dayPreview.tripId === tripId ? this.dayPreview.date : null;
    const pickDay = (today: string) =>
      days.find((d) => d.date === (previewDate ?? today)) ??
      (days.length > 0 && today > days[days.length - 1].date
        ? days[days.length - 1]
        : days[0]);
    // "Now" runs in the day's place zone, not the device zone: a
    // device that has not switched zones (manual zone, auto set off,
    // the app opened mid flight) would otherwise open the wrong day
    // and read every progress and leave by figure hours off. The
    // place zone is known only once a day is picked, so the pick runs
    // twice: a provisional day in the device frame names the zone,
    // then the day, the date, and the minute are all re read in that
    // zone. When no zone resolves, the device frame stands.
    const instant = new Date();
    let day = pickDay(todayIso());
    if (!day) {
      if (seq !== this.renderSeq) return;
      this.root.innerHTML = noDaysHtml(tripId);
      return;
    }
    let items = await this.repo.listItems(day.id);
    if (seq !== this.renderSeq) return;
    const provisionalZone = dayZoneFor(day, items, trip.destinations);
    const provisionalLocal = provisionalZone
      ? utcToLocalInZone(provisionalZone, instant)
      : null;
    let today = provisionalLocal ? provisionalLocal.dateIso : todayIso();
    const repicked = pickDay(today);
    if (repicked && repicked.id !== day.id) {
      day = repicked;
      items = await this.repo.listItems(day.id);
      if (seq !== this.renderSeq) return;
    }
    // FIX (fix/today-repick-zone-date): after the repick, recompute
    // the date in the FINAL day's zone before deriving minutes. The
    // provisional zone belonged to the provisional day; the final day
    // may sit in a different zone (a zone boundary near midnight). The
    // date and the minutes must both come from the same zone frame so
    // that day.date === today, which gates the behind card, the alert
    // dispatch, and the header state, compares dates from the same
    // frame the minutes were read in.
    const dayZone = dayZoneFor(day, items, trip.destinations);
    const placeLocal = dayZone ? utcToLocalInZone(dayZone, instant) : null;
    today = placeLocal ? placeLocal.dateIso : todayIso();
    const now = placeLocal ? placeLocal.minutes : nowMinutes();
    const branches = await this.repo.listBranches(day.id);
    if (seq !== this.renderSeq) return;
    const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
    const visible = visibleUnderBranch(items, selections);
    // Unified undo (core/undo.ts, services/undo-history.ts): the
    // persistent history for this trip. Applies below record into it
    // beside the session records; when neither session record covers
    // this day, the newest stored entry for the day is offered in
    // the detail view, rehydrated from its payload.
    const undoHistory = this.repo.undoHistory();
    const sessionUndoHere =
      (this.stayUndo !== null &&
        this.stayUndo.tripId === tripId &&
        this.stayUndo.dayId === day.id) ||
      (this.disruptionUndo !== null &&
        this.disruptionUndo.tripId === tripId &&
        this.disruptionUndo.dayId === day.id);
    // The newest applicable entry for the day, whichever kind: a
    // reflow entry is offered through undoPersistent below, a hand
    // edit entry through undoPersistentEdit. One stack, one offer.
    let persistentUndo: { entry: UnifiedUndoEntry; undo: ReflowUndo } | null = null;
    let persistentEdit: { entry: UnifiedUndoEntry; edit: EditUndoPayload } | null = null;
    // fix/session-undo-recency: always consult the persistent history.
    // When its newest applicable entry is a DIFFERENT entry from the
    // session record's own historyId, the persistent entry is newer
    // (a hand edit recorded after the stay or disruption apply) and
    // supersedes the session record, which would otherwise restore
    // its before snapshot over the newer edit.
    const sessionHistoryId: string | undefined =
      this.stayUndo !== null && this.stayUndo.tripId === tripId && this.stayUndo.dayId === day.id
        ? this.stayUndo.historyId
        : this.disruptionUndo !== null &&
            this.disruptionUndo.tripId === tripId &&
            this.disruptionUndo.dayId === day.id
          ? this.disruptionUndo.historyId
          : undefined;
    const applicable = await undoHistory.latestApplicable(tripId, day.id);
    if (seq !== this.renderSeq) return;
    const persistentSupersedes =
      sessionUndoHere && applicable !== null && applicable.entry.id !== sessionHistoryId;
    if (!sessionUndoHere || persistentSupersedes) {
      if (applicable && applicable.undo) {
        persistentUndo = { entry: applicable.entry, undo: applicable.undo };
      } else if (applicable && applicable.edit) {
        persistentEdit = { entry: applicable.entry, edit: applicable.edit };
      }
    }
    const undoPersistent = async (): Promise<void> => {
      const pending = persistentUndo;
      if (!pending) return;
      const outcome = await undoDisruptionPlan(this.repo, pending.entry.dayId, pending.undo);
      await undoHistory.removeEntry(pending.entry.id);
      persistentUndo = null;
      this.setUndoSkipNotice(
        tripId,
        pending.entry.dayId,
        'The change',
        outcome,
        await this.titlesByIdForDay(pending.entry.dayId),
      );
      await this.render();
    };
    const undoPersistentEdit = async (): Promise<void> => {
      const pending = persistentEdit;
      if (!pending) return;
      await undoHistory.applyEntry(pending.entry, this.repo);
      await undoHistory.removeEntry(pending.entry.id);
      persistentEdit = null;
      await this.render();
    };
    const next = nextAnchor(visible, now);
    // Traveler pacing (device local setting, ui/pacing-settings.ts):
    // scales the buffer component of every leave by derived below.
    const pacing = currentPacing();
    // Keep it simple (device local setting, ui/now-screen.ts; the
    // grown form of the round 1 low power toggle, round 2 item 6):
    // while it is on, Today renders the Now screen plus the plain
    // day list as the primary day block, instead of the full Today
    // stack and its journey view. The critical path stays whole:
    // Now, Show to driver, and This went wrong on the Now screen;
    // phrase show on Essentials and the ticket route are untouched
    // by the mode. This went wrong (and picking a stop in the list)
    // leaves the mode and re renders: the full Today's detail view
    // opens on that item's expansion (its id is carried in
    // wentWrongItemId), whose Plan B block is the booking's Plan B.
    // Turning the mode off brings the journey view back with the
    // full stack. Manual toggle only: capabilities.ts exposes no
    // battery state, so there is no automatic battery trigger.
    if (isLowPowerEnabled()) {
      const tripItems = await this.repo.listTripItems(tripId);
      if (seq !== this.renderSeq) return;
      const nowChecks = await this.repo.listChecks(tripId);
      if (seq !== this.renderSeq) return;
      // Vault metadata for Now's Show this document: the core helper
      // resolves the active booking's document from these records.
      // A vault read failure simply leaves Now documentless.
      const nowDocuments = await this.vault.list({ tripId }).catch(() => []);
      if (seq !== this.renderSeq) return;
      this.root.innerHTML =
        '<main><div id="today-now"></div><div id="today-simple-list"></div></main>' +
        this.tabBar(trip.id, 'today');
      this.bindCommon();
      const nowEl = this.root.querySelector('#today-now');
      if (nowEl) {
        this.mounts.push(
          mountNowScreen(nowEl as HTMLElement, {
            input: {
              trip,
              days,
              items: tripItems,
              // The day's branches, so the Now derivation applies
              // the same branch visibility Today applies above.
              branches,
              checks: nowChecks,
              // The Now gate seam, wired to the shared needs check
              // derivation (core/needs-check.ts): the same certain
              // versus guessed assessment the paste review and the
              // item expansion render, rebuilt from the stored
              // booking at view time. Every field it flags is high
              // consequence by that module's construction (only the
              // high consequence fields are assessed at all).
              needsCheck: (item: Item) => {
                const needs = needsCheckForItem(item, {
                  dayDate: days.find((d) => d.id === item.dayId)?.date ?? null,
                });
                return needs.fields.map((f) => ({
                  kind: f.field,
                  field: f.label,
                  detail: f.message,
                  highConsequence: true,
                }));
              },
              documents: nowDocuments,
              now: new Date(),
              zone: dayZone,
              // The Prepare card's leave by minute comes from the
              // one Today header builder (ui/today-header.ts), the
              // same builder the Today header on the full view
              // renders, so the card and the header agree by
              // construction: the builder's plan leave by is the
              // all in lead derivation for the same next anchor
              // picked above. No travel time is resolved on this
              // path (as before), so the builder is given unknown.
              leaveByMin: buildTodayHeader({
                day,
                items,
                visibleItems: visible,
                branches,
                nowMin: now,
                isToday: day.date === today,
                travelMin: null,
                defaultBufferMin: DEFAULT_LEAVE_BUFFER,
                pacing,
              }).leaveByPlan?.leaveByMin ?? null,
            },
            lowPowerEnabled: true,
            onToggleLowPower: (enabled: boolean) => {
              if (!enabled) void this.render();
            },
            onWentWrong: (item: Item) => {
              this.wentWrongItemId = item.id;
              setLowPowerEnabled(false);
              void this.render();
            },
            onShowDocument: (item: Item, document) => {
              // Two taps from Now: this tap, then the document on
              // the ticket pass (a linked document renders there
              // through the vault) or in the vault list (a trip
              // level passport, visa, or insurance document).
              location.hash = document.linked
                ? '#/trip/' + trip.id + '/ticket/' + item.id
                : '#/trip/' + trip.id + '/vault';
            },
          }),
        );
      }
      // The plain list is the day's primary block in this mode: the
      // day list itself, not the List / Journey toggle, so there is
      // no journey rendering to fall back on while the mode is on.
      // Picking a stop opens its detail (and its Plan B) through the
      // same carried id the Now screen's This went wrong uses.
      const simpleListEl = this.root.querySelector('#today-simple-list');
      if (simpleListEl) {
        this.mounts.push(
          mountDayList(simpleListEl as HTMLElement, {
            day,
            items: visible,
            branches,
            destinations: trip.destinations,
            nowMin: now,
            onSelect: (item: Item) => {
              this.wentWrongItemId = item.id;
              setLowPowerEnabled(false);
              void this.render();
            },
          }),
        );
      }
      return;
    }
    // Display span of the day as drawn: every timed stop counts,
    // including a placed bench stop (deriveDaySpan; see journey hero).
    const times = deriveDaySpan(visible);

    // FIX: check the generation before the first full-path DOM write.
    if (seq !== this.renderSeq) return;

    // Fog of war: this trip's track recording opt in, read before
    // the quickbar renders so its toggle states the current choice;
    // the recording start and stop below use the same read.
    const trackOptInRecord = await this.repo.rawStore().get<{ id: string; enabled?: boolean }>(
      'settings',
      'track-recording:' + trip.id,
    );
    const trackEnabled = trackOptInRecord?.enabled === true;

    // Fog upgrade: this trip's background recording state record,
    // present only if the traveler turned background recording on
    // as its own act. Its presence changes the explanation copy
    // below; it never starts anything by itself, and the landed
    // foreground opt in above stays the only record that starts
    // the foreground recording on this render.
    const backgroundRecord = await this.repo.rawStore().get<BackgroundStateRecord>(
      'settings',
      backgroundStateRecordId(trip.id),
    );

    // The actual recording state at the moment this render builds
    // the quickbar, read from the track recording module. The
    // quickbar button and the explanation paragraph must state only
    // what is true right now: "Recording walk" only while a
    // recording for this trip and day is actually running.
    const { isRecording: isTrackRecording, recordingTarget: trackTarget } =
      await import('../services/track-recording');
    const trackActuallyRecording =
      isTrackRecording() &&
      trackTarget()?.tripId === trip.id &&
      trackTarget()?.dayId === day.id;
    if (seq !== this.renderSeq) return;

    // Adjust my day: the hero button, or the open panel (choose, review,
    // or the applied confirmation with its undo).
    let adjustSection = '';
    if (previewDate === null) {
      const mine = (st: { tripId: string; dayId: string } | null): boolean =>
        st !== null && st.tripId === trip.id && st.dayId === day.id;
      if (this.aiReplan.state && this.aiReplan.state.dayId === day.id) {
        adjustSection = aiReplanHtml(this.aiReplan.state, items);
      } else if (mine(this.adjustApplied)) {
        adjustSection = adjustAppliedHtml(this.adjustApplied as AdjustApplied);
      } else if (mine(this.adjust) && this.adjust) {
        let behindMin = 0;
        try {
          behindMin = assessBehindSchedule({ day, items, branches, now: instant, nowMin: now, zone: dayZone }).behindMin;
        } catch {
          behindMin = 0;
        }
        // A live feed that states a long transit delay counts as running behind.
        behindMin = Math.max(behindMin, this.liveDelayByDay.get(day.id) ?? 0);
        if (this.adjust.step === 'choose') {
          // The button lives inside the Adjust card, beside Ask my AI, not under it.
          const chooseHtml = adjustChooseHtml(day, visible, now, behindMin);
          const aiRow = '<p class="adjust-ai">' + aiReplanButtonHtml(day.id) + '</p>';
          adjustSection = chooseHtml.endsWith('</section>') ? chooseHtml.slice(0, -'</section>'.length) + aiRow + '</section>' : chooseHtml + aiRow;
        } else {
          const sit = this.adjustSituation(this.adjust);
          const legMinutes = sit ? await this.routedLegs(day, items, trip) : undefined;
          adjustSection = sit
            ? adjustReviewHtml(proposeAdjustment({ day, items, nowMin: now, situation: sit, branchSelections: selections, pacing: currentPacing(), habits: readHabits(), legMinutes }))
            : adjustChooseHtml(day, visible, now, behindMin);
        }
      } else {
        adjustSection = adjustHeroHtml(trip.id, day.id);
      }
      // B2: an open Adjust panel (choose, review, or the applied
      // confirmation) renders in the bottom sheet, not inline in the
      // page flow. The hero offer and the AI replan panel keep their
      // inline homes.
      if (mine(this.adjustApplied) || mine(this.adjust)) {
        adjustSection = adjustSheetHtml(adjustSection);
      }
    }
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      trip.id +
      '">Back to ' +
      esc(tripShortName(trip)) +
      '</a><h1>' +
      s.today +
      ': ' +
      dateLabel(day.date) +
      ' <span id="today-forecast"></span></h1>' +
      (getPrefs().showGreeting ? '<p class="today-greeting">' + esc(greetingFor(now, cityForDay(day, items)?.city ?? null)) + '</p>' + ((): string => { const n = seasonNote(cityForDay(day, items)?.city ?? null, day.date); return n ? '<p class="today-season">' + esc(n) + '</p>' : ''; })() + ((): string => { const ph = phraseOfDay(cityForDay(day, items)?.city ?? null, day.date); return ph ? '<p class="today-season today-phrase">' + esc(phraseLine(ph)) + '</p>' : ''; })() : '') +
      '</header>' +
      // The Today quickbar: a compact segmented control at caption
      // scale with icons (iteration 4, item 8). It carries Simple
      // view (the Keep it simple toggle for this page), the peek
      // button (tomorrow or next day), and the live sharing status
      // when active. Documents and Essentials live on the Kit tab
      // only: one home per feature, no second entry point here.
      '<nav class="today-quickbar" aria-label="Today options"><button class="today-quickbar__btn" data-action="track-recording" data-trip="' + esc(trip.id) + '">' +
    icon('plan') +
    (trackActuallyRecording ? 'Recording walk' : trackEnabled ? 'Walk recording on' : 'Record walk') +
    '</button>' +
    // Background recording controls (fog fork build): only when the
    // production bridge reports available on this device. With the
    // foreground opt in on and no background record, one enable
    // button; with a record, its state word, the mode choice, pause
    // or resume, and the off button. When the bridge is unavailable
    // nothing here renders and the quickbar is exactly the landed one.
    ((): string => {
      const prodBridges = createProductionBridges();
      if (!prodBridges.bridge.isAvailable()) return '';
      if (!trackEnabled) return '';
      if (!backgroundRecord) {
        return '<button class="today-quickbar__btn" data-action="track-background-enable" data-trip="' + esc(trip.id) + '">Record in background</button>';
      }
      const st = backgroundRecord.state;
      let html = '<span class="today-quickbar__state">' + esc(stateLabel(st)) + '</span>';
      const modes: RecordingMode[] = ['light', 'balanced', 'detailed'];
      html += '<span class="today-quickbar__modes">';
      for (const m of modes) {
        const current = m === backgroundRecord.mode;
        html += '<button class="today-quickbar__btn' + (current ? ' today-quickbar__btn--current' : '') + '" data-action="track-background-mode" data-trip="' + esc(trip.id) + '" data-mode="' + m + '"' + (current ? ' aria-current="true"' : '') + '>' + (m.charAt(0).toUpperCase() + m.slice(1)) + '</button>';
      }
      html += '</span>';
      if (st === 'Recording' || st === 'Stationary') {
        html += '<button class="today-quickbar__btn" data-action="track-background-pause" data-trip="' + esc(trip.id) + '">Pause</button>';
      } else if (st === 'Paused') {
        html += '<button class="today-quickbar__btn" data-action="track-background-resume" data-trip="' + esc(trip.id) + '">Resume</button>';
      }
      html += '<button class="today-quickbar__btn" data-action="track-background-off" data-trip="' + esc(trip.id) + '">Turn off background</button>';
      return html;
    })() +
    '<button class="today-quickbar__btn" data-action="low-power">' +
      icon('eye') +
      // The button is labeled by what it does (iteration 9,
      // leg D): one tap switches Today to the simple view (the
      // Now screen plus the plain day list, ui/now-screen.ts).
      // The mode keeps its name, Keep it simple, on its own
      // screen, where its toggle and its paused list explain it;
      // this entry point now says the action plainly instead of
      // naming a mode a first time user has never met.
      'Simple view' +
      '</button>' +
      this.peekButton(days, day.date, previewDate !== null) +
      // Live sharing in progress stays at the top, where it can be stopped. The one off "tell
      // someone" messages are rarely used, so they live in a quiet link at the foot of Today.
      (this.locationShare().current()
        ? '<button class="today-quickbar__btn today-quickbar__btn--live" data-action="share-status" data-trip="' +
          esc(trip.id) + '" data-day="' + esc(day.id) + '">Sharing location</button>'
        : '') +
      '</nav>' +
      // Fog of war: the opt in explanation, shown while this trip's
      // track recording is on. Every sentence is true of the landed
      // behavior: foreground only recording on Today, the track in
      // the device local settings collection, excluded from exports
      // and backups, clearable per day from the map, and removed
      // with the trip when the trip is deleted. A trip with
      // background recording on gets its own paragraph, stating
      // what background recording does instead.
      (trackEnabled
        ? '<p class="today-track-explain muted">' +
          (backgroundRecord && backgroundRecord.state !== 'Finished'
            ? esc(backgroundExplanationCopy(backgroundRecord.mode))
            : trackActuallyRecording
              ? 'Your location is recorded every few seconds while Today is open and drawn on the day\u2019s map. Recording stops when you leave Today or close the app. Your track stays on this phone only and is never included in any export or backup. You can clear a day\u2019s track from the map, or delete all tracks by deleting the trip.'
              : 'Walk recording is on. Recording starts when location is on and Today is showing the day you are on. Your track stays on this phone only and is never included in any export or backup. You can clear a day\u2019s track from the map, or delete all tracks by deleting the trip.') +
          '</p>' +
          // The fog battery check mounts here, under the explanation:
          // it belongs to this recording surface and nowhere else.
          '<div id="today-battery-report"></div>'
        : '') +
      // Fog fork: the low battery offer's mount point. The Today
      // wiring below fills it when a background record is recording
      // and the battery check offers; otherwise it stays empty.
      (backgroundRecord &&
      (backgroundRecord.state === 'Recording' || backgroundRecord.state === 'Stationary')
        ? '<div id="today-low-battery-offer" data-trip="' + esc(trip.id) + '"></div>'
        : '') +
      '<main>' +
      this.previewBanner(trip.id, day, previewDate !== null) +
      (stage !== 'during' && this.todayPreviewTripId === tripId
        ? voiceNoteHtml(
            'waiting',
            '<p><b>You are previewing a day.</b> Today normally shows ' +
              (stage === 'before' ? 'your countdown and what to do before the trip' : 'your trip summary') +
              '.</p><p><button type="button" class="btn-primary" data-action="today-preview-end">Back to the overview</button></p>',
            'peek-banner',
          )
        : '') +
      // The Today header (iteration 11, leg B): one compact block
      // at the very top of the day view stating Now, Leave by, and
      // Next (ui/today-header.ts), shared by the Journey and List
      // forms below it. Mounted below, after the next stop and its
      // travel time are known.
      (previewDate === null && this.arrivals().active(trip.id) ? (this.arrivalBuzz(trip.id), '') + arrivalBannerHtml(this.arrivals().active(trip.id) as Arrival) : '') +
      // The moment card (a new stamp, the day's wrap, day one) lives in the page body, not the
      // header: with the map sheet on, the header is hidden, and a celebration nobody can see is
      // not a celebration.
      (getPrefs().showGreeting ? citySkylineHtml(cityForDay(day, items)?.city ?? null, { sky: previewDate === null ? this.skyOver(day, items, cityForDay(day, items)?.city ?? null) : null, rise: this.skylineRises(trip.id, cityForDay(day, items)?.city ?? null, previewDate === null && !!this.arrivals().active(trip.id)) }) : '') +
      '<div id="today-moment"></div>' +
      '<div id="today-header"></div>' +
      // The answer comes first; the offer to adjust and the Energy meter sit right under it.
      adjustSection +
      (previewDate === null && !this.adjust && getPrefs().showEnergy ? energyMeterHtml(dayLoad(visible, { pacing }), trip.id, day.id) : '') +
      // daySkin variant area: 'darkTeal' is the settled default and
      // wears the today-shell skin; another skin registers its own id
      // and takes over here without touching the section's contents.
      '<section class="card' +
      (resolveVariant('daySkin') === 'darkTeal' ? ' today-shell' : '') +
      '"><h2>' +
      s.nowAndNext +
      '</h2>' +
      '<div id="today-flight"></div>' +
      '<div id="today-behind"></div>' +
      '<div id="today-jit"></div>' +
      '<div id="today-weather-swap"></div>' +
      // The undo skip notice for this day, when the last undo here
      // left edited items as they are (see undoSkipNotice).
      (this.undoSkipNotice &&
      this.undoSkipNotice.tripId === trip.id &&
      this.undoSkipNotice.dayId === day.id
        ? voiceNoteHtml('pivot', '<p>' + esc(this.undoSkipNotice.line) + '</p>', 'undo-skip-notice')
        : '') +
      (next ? '<h3>' + ((next.startMin ?? 1440) <= now ? 'About this stop' : s.nextDetail) + '</h3>' : '') +
      // The detail host itself is unconditional: a detail can be
      // selected with no next anchor at all (the went wrong landing
      // on an untimed carried item is exactly that case), and
      // showDetail has nowhere to render without the host.
      '<div id="today-next-detail"></div>' +
      (this.todayModeFor(previewDate === null, now, next, visible), this.todayModeChipHtml()) +
      this.wholeDayToggleHtml(previewDate === null, !!next, visible.length) +
      '<div class="today-whole-day"' + this.wholeDayAttrs(previewDate === null, !!next) + '>' +
      '<h3>' +
      s.journeyTitle +
      '</h3><div id="today-scrub"></div><div id="today-journey"></div></div>' +
      '<h3>' +
      s.decksTitle +
      '</h3><div id="today-decks"></div>' +
      (times.startMin !== null
        ? '<p class="muted">' + s.dayTimes + ': ' + minutesToLabel(times.startMin ?? 0) + ' to ' + minutesToLabel(times.endMin ?? 0) + '</p>'
        : '') +
      (this.lateMessage && this.lateMessageTripId === trip.id && this.lateMessageDayId === day.id
        ? voiceNoteHtml('waiting', '<p>' + esc(this.lateMessage) + '</p>', 'late-message')
        : '') +
      '<div id="today-collab"></div>' +
      '<div id="today-heads-up"></div>' +
      '<div id="today-checks"></div>' +
      // Recap, tomorrow's pack and tonight sit behind one fold: they
      // matter later in the day, and open by default only from the
      // evening on. The lifeline stays outside it, always in view.
      '<details class="today-more"' +
      (now >= 18 * 60 ? ' open' : '') +
      '><summary>' +
      s.tonightAndTomorrow +
      '</summary>' +
      '<div id="today-film"></div>' +
      '<div id="today-recap"></div>' +
      '<div id="today-pack"></div>' +
      '<div id="today-tonight"></div>' +
      '</details>' +
      '<div id="today-lifeline"></div><div id="today-compass"></div>' +
      '</section>' +
      (!this.locationShare().current()
        ? '<p class="today-quiet"><button type="button" class="today-quiet__link" data-action="share-status" data-trip="' +
          esc(trip.id) + '" data-day="' + esc(day.id) + '">' +
          esc(momentFor(visible, now, readShareRecipient())?.label ?? 'Let someone know where I am') +
          '</button></p>'
        : '') +
      '</main>' +
      this.tabBar(trip.id, 'today');
    applyHiddenCards(this.root);
    // B2: the Adjust sheet takes the sheet overlay contract (focus
    // moves in, Escape and drag down dismiss, the scrim closes).
    // Closing it is the adjust-close outcome: the panel state clears
    // and Today re-renders without the sheet.
    const adjustSheetEl = this.root.querySelector('#adjust-sheet') as HTMLElement | null;
    if (adjustSheetEl) {
      const adjustPanel = adjustSheetEl.querySelector('.sheet__panel') as HTMLElement | null;
      if (adjustPanel) {
        this.adjustOverlay?.close();
        const closeAdjustSheet = (): void => {
          this.adjust = null;
          this.adjustApplied = null;
          this.adjustOverlay = null;
          void this.render();
        };
        this.adjustOverlay = attachOverlayBehavior(adjustPanel, { onClose: closeAdjustSheet });
        adjustSheetEl.querySelector('.sheet__scrim')?.addEventListener('click', closeAdjustSheet);
      }
    } else if (this.adjustOverlay) {
      this.adjustOverlay.close();
      this.adjustOverlay = null;
    }
    void this.mountTodayMoment(trip, day, items, now);
    void this.mountHeadsUp(trip, day, items, now);
    {
      const scrubHost = this.root.querySelector('#today-scrub') as HTMLElement | null;
      if (scrubHost) {
        mountScrubber(scrubHost, items.filter((i) => i.dayId === day.id), now);
        if (scrubHost.firstChild) showHintOnce(scrubHost, 'scrub');
      }
    }
    {
      // Fog battery check (ui/battery-report.ts): the on device report
      // for background recording, mounted under the track explanation.
      // It reads the trip's background recording state record (already
      // read above for the explanation copy) and the current battery
      // level through the capability seam; where the platform exposes
      // no level, the report offers its typed level fields instead.
      // Recorded hours are the record's own recording minutes stated as
      // hours; nothing is estimated. Typed levels are held in memory
      // for the session only (see batteryTypedLevels): the state
      // record's shape is settled and gains no fields from this surface.
      const batteryEl = this.root.querySelector('#today-battery-report') as HTMLElement | null;
      if (batteryEl) {
        const currentLevel = await new WebBatteryService().levelPoints();
        if (seq !== this.renderSeq) return;
        const typed = this.batteryTypedLevels.get(trip.id) ?? { start: null, end: null };
        const batteryRecord = backgroundRecord
          ? {
              tripId: backgroundRecord.tripId,
              counters: {
                fixesTaken: backgroundRecord.fixesTaken,
                fixesDropped: backgroundRecord.fixesDropped,
                sleepWakeTransitions: backgroundRecord.sleepWakeTransitions,
                recordingMinutesByMode: { ...backgroundRecord.recordingMinutesByMode },
              },
              batteryAtStart: typed.start,
              batteryAtEnd: currentLevel ?? typed.end,
              recordedHours:
                Math.round(
                  (Object.values(backgroundRecord.recordingMinutesByMode).reduce((sum, m) => sum + m, 0) / 60) * 10,
                ) / 10,
            }
          : null;
        renderBatteryReport(
          batteryEl,
          batteryRecord,
          days.length,
          (text) => {
            void shareText({ title: 'Battery check for background recording', text }).catch(() => undefined);
          },
          (field, value) => {
            const entry = this.batteryTypedLevels.get(trip.id) ?? { start: null as number | null, end: null as number | null };
            entry[field] = value;
            this.batteryTypedLevels.set(trip.id, entry);
            void this.render();
          },
        );
      }
    }
    void this.prefetchDayLegs(day, items);
    // Time of day tint (UI phase 3, pass 2): the shell wears the
    // band for the traveler's current hour, and the stylesheet lays
    // its atmospheric wash over the shell.
    this.root.querySelector('[data-action="today-mode-change"]')?.addEventListener('click', () => {
      this.todayModeOverride = nextMode(this.todayModeChoice.mode);
      this.wholeDayOpen = null;
      void this.render();
    });
    const wholeToggle = this.root.querySelector<HTMLButtonElement>('.today-whole-toggle');
    const wholeBody = this.root.querySelector<HTMLElement>('#today-whole-day');
    wholeToggle?.addEventListener('click', () => {
      const open = wholeToggle.getAttribute('aria-expanded') !== 'true';
      this.wholeDayOpen = open;
      wholeToggle.setAttribute('aria-expanded', String(open));
      if (wholeBody) wholeBody.hidden = !open;
    });
    const shellEl = this.root.querySelector('.today-shell');
    if (shellEl) {
      // A non finite clock reading yields no band: the shell then
      // carries no data-tod attribute and no wash, rather than a
      // night wash an unknown time never earned.
      const band = timeOfDayBand(now);
      if (band !== null) (shellEl as HTMLElement).dataset.tod = band;
    }
    this.bindCommon();
    void this.mountCollabDay(trip, day, seq);
    const forecastEl = this.root.querySelector('#today-forecast');
    if (forecastEl) {
      this.mounts.push(
        mountForecastChip(forecastEl as HTMLElement, {
          provider: this.forecast,
          place: cityForDay(day, items)?.city ?? null,
          dateISO: day.date,
          // The day's weather as a quiet backdrop and on the traveler.
          onForecast: (f) => {
            if (seq === this.renderSeq) setWeather(weatherMood(f));
          },
        }),
      );
    }
    const allChecks = dedupeChecks(await this.repo.listChecks(tripId));
    // D2: the tab bar badge figures, from the same derivations the
    // checks view and the wallet use. The tab bar re-renders with the
    // page, so the badges ride the next render after this mount.
    this.tabBarOverdueCount = overdue(allChecks, new Date().toISOString()).length;
    const tripItems = await this.repo.listTripItems(tripId);
    const walletDocs = await this.vault.list({ tripId }).catch(() => []);
    if (seq !== this.renderSeq) return;
    this.tabBarHasNextPass = walletEntries(walletDocs, tripItems, days).length > 0;
    // Defect 13: a placeholder trip (auto-created by the startup
    // flow, no user content) must not render live trip copy in the
    // evening section: no recap, no tomorrow pack, no tonight card,
    // and the checks mount is suppressed because there are no checks
    // to show. The placeholder detection is strict: it fires only
    // when the title, single-day span, and zero items all hold, so a
    // trip the traveler started filling is never suppressed.
    const isTripPlaceholder = isPlaceholderTrip(trip, tripItems);
    // All branches across every day on this trip, so the multi day
    // disruption preview can pass each following day's own recorded
    // selections into the reflow instead of only the target day's.
    const allTripBranches = (await Promise.all(days.map((d) => this.repo.listBranches(d.id)))).flat();
    if (seq !== this.renderSeq) return;
    const checksEl = this.root.querySelector('#today-checks');
    if (checksEl && !isTripPlaceholder) {
      // Checks on Today: a compact summary line showing the count of
      // open checks and the nearest deadline, tapping through to the
      // full checks view. When nothing is due, no line renders.
      const checksNowIso = new Date().toISOString();
      const openChecks = allChecks.filter((c) => checkIsOpen(c));
      if (openChecks.length > 0) {
        const nearest = openChecks
          .filter((c) => c.deadline)
          .sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
        const line = document.createElement('a');
        line.className = 'today-checks-summary';
        line.href = '#/trip/' + trip.id + '/checks';
        const count = openChecks.length;
        let label = count === 1 ? '1 to do' : count + ' to do';
        if (nearest) {
          const nd = new Date(nearest.deadline + 'T00:00:00Z');
          const deadlineLabel = Number.isNaN(nd.getTime())
            ? nearest.deadline
            : nd.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
          label += ', nearest due ' + deadlineLabel;
        }
        line.textContent = label;
        (checksEl as HTMLElement).appendChild(line);
      }
    }
    // Behind schedule honesty: one mount, gated to the actual
    // today. renderToday falls back to the first day before the
    // trip and the last day after it, and wall clock minutes on
    // those days say nothing about being behind on them, so the
    // card mounts only when the day shown IS today. The now
    // instant is passed alongside nowMin so the core's own date
    // check (core/behind-schedule.ts) also stands guard. The card
    // renders only when the traveler is behind; its one tap enters
    // the existing running late reflow flow for the rest of the
    // day by clicking that flow's own button, already bound above.
    // Assessment only: the card itself saves nothing.
    // Live flight status, only where a provider is configured: a flight
    // that is delayed or cancelled gets one plain line and a way to its ticket.
    const flightEl = this.root.querySelector<HTMLElement>('#today-flight');
    const flightProvider = configuredFlightStatusProvider();
    if (flightEl && flightProvider) {
      void (async () => {
        const notices = await checkFlights(await this.allTripItems(trip.id), flightProvider, new Date());
        if (!flightEl.isConnected) return;
        for (const n of notices) {
          const row = document.createElement('p');
          row.className = 'flight-notice' + (n.status.state === 'on-time' ? '' : ' flight-notice--alert');
          row.append(n.line + ' ');
          const a = document.createElement('a');
          a.href = '#/trip/' + trip.id + '/ticket/' + n.item.id;
          a.textContent = 'Open ticket';
          row.appendChild(a);
          flightEl.appendChild(row);
        }
      })();
    }
    const behindEl = this.root.querySelector('#today-behind');
    if (behindEl && day.date === today) {
      this.mounts.push(
        mountBehindSchedule(behindEl as HTMLElement, {
          day,
          items: visible,
          branches,
          now: new Date(),
          nowMin: now,
          zone: dayZone,
          onReflow: () => {
            // The behind card now opens Adjust my day, with how far
            // behind you are offered first, instead of applying blind.
            this.adjust = { tripId: trip.id, dayId: day.id, step: 'choose' };
            this.adjustApplied = null;
            void this.render();
          },
        }),
      );
    }
    // Alerts (core/alerts.ts, services/alert-dispatch.ts): the same
    // behind, leave by, and cutoff risks this view computes are also
    // planned as notifications, so they reach the traveler without
    // Today being open. Gated to the actual today for the same reason
    // as the behind card above: wall clock minutes on a fallback day
    // say nothing about that day. Fire and forget: dispatch records
    // each sent dedupeKey in the repo, so a re render never resends.
    if (day.date === today) {
      const alertCandidates = planAlerts({
        day,
        items: visible,
        branches,
        nowMin: now,
        pacing,
        zone: dayZone,
      });
      void this.checkArrival(trip.id);
      this.startArrivalWatch(trip.id);
      void dispatchAlerts(this.notifyService, this.repo, trip.id, alertCandidates).catch(
        () => undefined,
      );
    }
    // Location, when the locate service can measure it (the Capacitor
    // service can; the plain maps link service cannot, and a locate
    // shaped like {} in tests simply has no such method). A measured
    // position drives two honest things below: the Today header's
    // travel time, and location aware ranking of Today's
    // bench suggestions. No position means both are exactly as
    // before: the header's travel time is unknown, and bench order
    // is untouched. Travel minutes
    // come only from the travel time seam, keyed by the position's
    // coordinates as the from query; the seam returning unknown stays
    // unknown (the header states it, and
    // ranking treats the candidate's travel as unknown).
    interface MeasuredPosition {
      lat: number;
      lng: number;
    }
    let todayPosition: (MeasuredPosition & { accuracyM?: number }) | null = null;
    todayPosition = await this.measuredPosition(true);
    if (seq !== this.renderSeq) return;
    const positionQuery = todayPosition
      ? todayPosition.lat + ',' + todayPosition.lng
      : null;
    // Fog of war: foreground track recording while Today is open.
    // Starts only when this trip's opt in is on and location is on;
    // any other state stops a recording left running.
    // A previewed day (not the real today) never records, and a
    // recording left on another day is re-targeted or stopped.
    if (trackEnabled && locationEnabled() && previewDate === null) {
      const { startRecording, recordingTarget } = await import('../services/track-recording');
      const target = recordingTarget();
      if (!target || target.tripId !== trip.id || target.dayId !== day.id) {
        startRecording(this.repo.rawStore(), trip.id, day.id);
      }
    } else {
      const { stopRecording, isRecording } = await import('../services/track-recording');
      if (isRecording()) stopRecording();
    }
    // Fog fork: background recording on this render. When this trip
    // has a background record in Recording or Stationary, re arm the
    // watcher if this process has none, drain the native queue into
    // the day tracks through the landed drain, move the record's
    // counters from what the drain reports, and run the stall check.
    // A record whose window has ended is finished here, and a
    // Scheduled record whose window has begun starts here. None of
    // this runs, and no bridge call is made, for a trip with no
    // background record or with a record in Finished, and a failure
    // in it never breaks the render.
    if (backgroundRecord && previewDate === null) {
      if (
        backgroundRecord.state === 'Scheduled' &&
        isInsideWindow(backgroundRecord.windowStart, backgroundRecord.windowEnd, backgroundRecord.timeZone) === 'inside'
      ) {
        backgroundRecord.state = 'Recording';
        backgroundRecord.lastTransitionAt = new Date().toISOString();
        await this.repo.rawStore().put('settings', { ...backgroundRecord });
      }
      const bgState = backgroundRecord.state;
      if (bgState === 'Recording' || bgState === 'Stationary') {
        try {
          const prodBridges = createProductionBridges();
          if (!prodBridges.hasWatcher()) {
            const notif = serviceNotificationCopy(trip.title);
            await prodBridges.bridge.start({
              mode: backgroundRecord.mode,
              tripName: trip.title,
              notificationTitle: notif.title,
              notificationText: notif.text,
            });
          }
          let latestFixT = 0;
          const countingQueue = {
            drain: async () => {
              const fixes = await prodBridges.queue.drain();
              for (const f of fixes) if (f.t > latestFixT) latestFixT = f.t;
              return fixes;
            },
          };
          const drained = await drainNativeQueue(
            countingQueue,
            this.repo.rawStore(),
            trip.id,
            (t: number, tz: string) => currentDayId(tz, new Date(t)),
            backgroundRecord.timeZone,
          );
          if (drained > 0) {
            backgroundRecord.fixesTaken += drained;
            if (latestFixT > 0) {
              backgroundRecord.lastFixAt = new Date(latestFixT).toISOString();
            }
          }
          if (checkForStall(backgroundRecord)) {
            backgroundRecord.state = 'Interrupted';
          }
          if (isInsideWindow(backgroundRecord.windowStart, backgroundRecord.windowEnd, backgroundRecord.timeZone) === 'after') {
            await prodBridges.bridge.stop();
            backgroundRecord.state = 'Finished';
          }
          await this.repo.rawStore().put('settings', { ...backgroundRecord });
        } catch {
          // Best effort: a failure here never breaks the Today render.
        }
      }
      // Low battery offer: fills the placeholder the quickbar block
      // rendered, when the battery API exists and the level is low.
      // The mode never changes without a tap on the offer itself.
      if (backgroundRecord.state === 'Recording' || backgroundRecord.state === 'Stationary') {
        void (async () => {
          try {
            const prodBridges = createProductionBridges();
            const offer = await checkLowBattery(prodBridges.battery);
            const el = document.getElementById('today-low-battery-offer');
            if (el && offer.offered) {
              el.innerHTML =
                '<p class="muted">Your battery is low. ' +
                '<button class="today-quickbar__btn" data-action="track-background-mode" data-trip="' + esc(trip.id) + '" data-mode="light">Use Light mode</button> ' +
                '<button class="today-quickbar__btn" data-action="track-background-pause" data-trip="' + esc(trip.id) + '">Pause</button>' +
                '</p>';
            }
          } catch {
            // Battery API absent: nothing renders, nothing throws.
          }
        })();
      }
    }
    // Load the day's track for rendering on the map and the recap.
    const dayTrackRecord = await this.repo.rawStore().get<{
      id: string; points: { lat: number; lng: number; t: number }[];
    }>('settings', trackRecordId(day.id));
    const trackPoints: { lat: number; lng: number }[] =
      dayTrackRecord?.points?.map((p) => ({ lat: p.lat, lng: p.lng })) ?? [];
    // Fog upgrade: the day's explored cells, rebuilt from the track
    // whenever the stored record is absent or stale, and read here
    // for the day map's fog layer. The record lives beside the
    // track in the device local settings collection and travels
    // the same ways the track does: never (no sync, no backup, no
    // export, no share).
    let fogCellsEncoded: string | undefined;
    if (dayTrackRecord && dayTrackRecord.points.length > 0) {
      const builtFog = buildFogCellsRecord(day.id, dayTrackRecord.points);
      const storedFog = await this.repo.rawStore().get<FogCellsRecord>(
        'settings',
        fogCellsRecordId(day.id),
      );
      if (!storedFog || storedFog.cells !== builtFog.cells) {
        await this.repo.rawStore().put('settings', builtFog);
        fogCellsEncoded = builtFog.cells;
      } else {
        fogCellsEncoded = storedFog.cells;
      }
    }
    if (seq !== this.renderSeq) return;
    const travelFromHere = async (item: Item): Promise<number | null> => {
      if (!positionQuery) return null;
      const routed = await resolveTravelMin(this.travelTime, positionQuery, placeQueryFor(item));
      if (routed !== null) return routed;
      // Offline fallback: Haversine walking estimate from device
      // position to stored coords when the travel time seam has no
      // network. The bench ranking then has a distance signal in
      // airplane mode.
      if (todayPosition && item.coords) {
        return walkingEstimate(todayPosition, item.coords).walkingMin;
      }
      return null;
    };

    // Routed only: the travel time seam alone, with no walking
    // fallback. Used for the Today header, where a walking figure
    // must never stand behind a leave by minute.
    const routedTravelFromHere = async (item: Item): Promise<number | null> => {
      if (!positionQuery) return null;
      return resolveTravelMin(this.travelTime, positionQuery, placeQueryFor(item));
    };

    // Direction D components: the next stop's expansion, the
    // journey day view, and one swap deck per branch on this day.
    // The large Next card that used to head this section is gone
    // (iteration 6, leg A): the departure horizon above was the
    // single surface for the departure state, and the next stop's
    // own expansion card below carries the stop itself. The card
    // repeated the horizon's unknown state as a full width alert
    // and duplicated its own start wording ("Starts in 70 min ·
    // Starts 10:30 AM", set G frame 17).
    // The Today header (iteration 11, leg B), mounted with the
    // day's facts from the one builder (ui/today-header.ts): Now,
    // Leave by, and Next in one compact block, the horizon warning
    // folded into its Next and Leave by lines. Travel minutes come
    // only from the travel time seam, from a measured position:
    // with no measured position, or a seam that returns unknown,
    // the travel time is unknown and the header states it in the
    // horizon's settled words rather than inventing a leave by
    // time. The builder's cushion is the shared breakdown figure
    // (the one all in lead derivation), so the header and the leg
    // card's leave by breakdown can never disagree about it. A
    // first builder pass with unknown travel names the header's
    // next item, so the seam is asked about that item exactly.
    const headerEl = this.root.querySelector('#today-header');
    if (headerEl) {
      const headerInput = {
        day,
        items,
        visibleItems: visible,
        branches,
        nowMin: now,
        isToday: day.date === today,
        defaultBufferMin: DEFAULT_LEAVE_BUFFER,
        pacing,
      };
      const headerTarget = buildTodayHeader({ ...headerInput, travelMin: null }).next
        ?.item;
      let headerTravelMin: number | null = null;
      if (todayPosition && headerTarget) {
        headerTravelMin = await routedTravelFromHere(headerTarget);
        if (seq !== this.renderSeq) return;
      }
      this.mountPresence(todayPosition, visible, previewDate === null, headerTarget ?? null, now);
      const headerFacts: TodayHeaderFacts = buildTodayHeader({
        ...headerInput,
        travelMin: headerTravelMin,
      });
      // D1: the leave by moment. The Today header's leave by is a
      // minute, not a status; when now reaches it for the header's
      // next stop, the leaveNow haptic fires (once per stop per
      // session, through leaveNowBuzz).
      if (
        headerFacts.next?.item &&
        headerFacts.leaveBy?.kind === 'known' &&
        now >= headerFacts.leaveBy.leaveByMin
      ) {
        this.leaveNowBuzz(headerFacts.next.item.id);
      }
      const headerNext = headerFacts.next?.item ?? null;
      this.mounts.push(
        mountTodayHeader(headerEl as HTMLElement, {
          facts: headerFacts,
          onAction: (action) => {
            if (action === 'check-travel-time' && headerNext) {
              // Open the stop's own detail, where its leave by
              // breakdown and travel time live: the explicit action
              // the unknown state offers.
              this.wentWrongItemId = headerNext.id;
              void this.render();
            } else if (action === 'skip' && headerNext) {
              const target = headerNext;
              void (async () => {
                await this.repo.saveItem({ ...target, status: 'dropped' });
                // Replan engine: propose a replacement from the bench.
                const replanGap = gapForDropped(target);
                if (replanGap && detailEl) {
                  const replanBench = visible.filter(
                    (i: Item) => i.kind === 'bench' && i.startMin === null && i.status === 'planned',
                  );
                  const replanPlace = cityForDay(day, items)?.city ?? null;
                  const replanForecastRaw = replanPlace
                    ? await this.forecast.forecastFor(replanPlace, day.date).catch(() => null)
                    : null;
                  const replanForecast = replanForecastRaw
                    ? { rain: forecastContextWeather(replanForecastRaw) === 'rain' }
                    : null;
                  const replanProposal = proposeReplacement({
                    dropped: target,
                    day,
                    dayItems: visible,
                    benchIdeas: replanBench,
                    gap: replanGap,
                    dayDate: day.date,
                    now,
                    forecast: replanForecast,
                    pacing,
                  });
                  if (replanProposal) {
                    this.replanProposal = { tripId: trip.id, dayId: day.id, proposal: replanProposal };
                  }
                }
                await this.render();
              })();
            } else if (action === 'recalculate') {
              void this.render();
            }
          },
        }),
      );
    }
    const detailEl = this.root.querySelector('#today-next-detail') as HTMLElement | null;
    // Bookings with a ticket in the wallet get an Open in wallet action
    // in their expansion; a vault that cannot list simply offers none.
    const inWalletIds = await walletItemIdsFor(this.vault, tripId, items, days);
    if (seq !== this.renderSeq) return;

    // Stay longer: the consequence preview for one extension, computed
    // with reflowDay and held until the traveler applies or cancels.
    interface StayPreview {
      itemId: string;
      ext: number;
      result: ReflowResult;
      applied: Item[];
      undo: ReflowUndo;
      review: ChangeReview;
    }
    let stayPreview: StayPreview | null = null;
    const buildStayPreview = (item: Item, ext: number): StayPreview => {
      // The preview clock is the real clock of the view, not the
      // stayed item's start: anchors between the two are shifted
      // honestly, and the reflow's started item guard reads the
      // traveler's actual now. The day's branch selections ride
      // along so the engine protects the fork's alternatives itself,
      // not only through the view's filtering. The delay begins at
      // the stayed item (shiftFromMin): extending one stop's end can
      // only move what comes after it, so anchors earlier in the day
      // hold their times instead of inheriting a shift nothing caused.
      const result = reflowDay(day, visible, ext, now, {
        branchSelections: selections,
        shiftFromMin: item.startMin ?? undefined,
      });
      const newEnd =
        item.endMin !== null ? item.endMin + ext : (item.startMin ?? 0) + ext;
      // The reflow shifts the item itself later; staying longer instead
      // keeps its start and extends its end. Later items keep the
      // reflowed positions, squeezes included.
      const applied = result.items.map((ri) =>
        ri.id === item.id ? { ...ri, startMin: item.startMin, endMin: newEnd } : ri,
      );
      const entries: ReflowUndo['entries'] = stayLongerUndoEntries(visible, applied);
      const review = buildStayChangeReview({
        item,
        extMin: ext,
        newEndMin: newEnd,
        result,
        items: visible,
      });
      return {
        itemId: item.id,
        ext,
        result,
        applied,
        undo: { dayId: day.id, delayMinutes: ext, entries },
        review,
      };
    };
    const applyStayPreview = async (preview: StayPreview): Promise<void> => {
      // fix/apply-actions-double-submit: claim synchronously so a
      // double tap on the Apply button cannot apply twice.
      if (this.stayApplyInFlight) return;
      this.stayApplyInFlight = true;
      try {
        // --- fix/stay-apply-revision-check ---
        // Re-read the affected items from the repo and verify each still
        // matches the render snapshot the preview was built from. An item
        // changed after the render (by another flow, a sync landing, or
        // the traveler on another surface) must not be silently
        // overwritten by the older snapshot. On mismatch, abandon the
        // apply and re-render so the traveler reviews a fresh preview.
        const freshItems = await this.repo.listItems(day.id);
        const freshById = new Map(freshItems.map((i) => [i.id, i] as const));
        const origById = new Map(visible.map((i) => [i.id, i] as const));
        for (const a of preview.applied) {
          const orig = origById.get(a.id);
          if (
            orig &&
            (orig.startMin !== a.startMin || orig.endMin !== a.endMin || orig.status !== a.status)
          ) {
            // This item would be written. Verify the repo copy still
            // matches the snapshot the preview was built from; a repo
            // copy deleted since the render is a mismatch too.
            const current = freshById.get(a.id);
            if (
              !current ||
              orig.startMin !== current.startMin ||
              orig.endMin !== current.endMin ||
              orig.status !== current.status
            ) {
              // Stale: abandon and re-render.
              stayPreview = null;
              await this.render();
              return;
            }
          }
        }
        // Snapshot is still current; proceed with the write.
        for (const a of preview.applied) {
          const o = origById.get(a.id);
          if (o && (o.startMin !== a.startMin || o.endMin !== a.endMin || o.status !== a.status)) {
            await this.repo.saveItem(a);
          }
        }
        for (const ev of preview.result.events) {
          if (ev.itemId === preview.itemId) continue; // the item stayed, it did not move
          await this.repo.logEvent(trip.id, ev.itemId, ev.type, ev.detail);
        }
        await this.repo.logEvent(
          trip.id,
          preview.itemId,
          'moved',
          'Stayed longer by ' + durationWords(preview.ext),
        );
        // Record into the persistent unified history too, so the undo
        // survives a reload; the session record keeps its history id
        // so undoing removes exactly this entry.
        const recorded = await undoHistory.record(
          unifiedEntryForReflowUndo(trip.id, 'reflow', 'Stay longer', preview.undo),
        );
        this.stayUndo = { tripId: trip.id, dayId: day.id, undo: preview.undo, historyId: recorded.id };
        this.stayAppliedReview = preview.review;
        stayPreview = null;
        await this.render();
      } finally {
        this.stayApplyInFlight = false;
      }
    };
    const undoStay = async (): Promise<void> => {
      const pending = this.stayUndo;
      if (!pending) return;
      const current = await this.repo.listItems(pending.dayId);
      const { items: restored, events } = undoReflow(current, pending.undo);
      const curById = new Map(current.map((i) => [i.id, i] as const));
      for (const r of restored) {
        const c = curById.get(r.id);
        if (c && (c.startMin !== r.startMin || c.endMin !== r.endMin || c.status !== r.status)) {
          await this.repo.saveItem(r);
        }
      }
      for (const ev of events) {
        await this.repo.logEvent(trip.id, ev.itemId, ev.type, ev.detail);
      }
      if (pending.historyId) await undoHistory.removeEntry(pending.historyId);
      this.stayUndo = null;
      this.stayAppliedReview = null;
      await this.render();
    };
    const renderStay = (host: HTMLElement, item: Item): void => {
      host.replaceChildren();
      const wrap = document.createElement('div');
      wrap.className = 'stay-longer';
      const label = document.createElement('h4');
      label.textContent = 'Stay longer';
      wrap.appendChild(label);
      // An applied stay stands on this day, if one does. While it
      // stands, the extension chooser retires (iteration 10,
      // leg A): the set K frames showed the chips still sitting
      // above the applied review, so the confirmation shared its
      // card with the still open chooser. Now the applied state
      // stands alone in its card until the traveler undoes it or
      // the day moves on. Before any apply, and again after an
      // undo, the chips and the preview work exactly as they did.
      const stayAppliedHere = Boolean(
        this.stayUndo && this.stayUndo.tripId === trip.id && this.stayUndo.dayId === day.id,
      );
      if (!stayAppliedHere) {
        const chips = document.createElement('p');
        chips.className = 'stay-longer__chips';
        for (const ext of [30, 60, 120]) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'stay-longer__chip';
          chip.textContent = ext === 30 ? '+30 minutes' : ext === 60 ? '+1 hour' : '+2 hours';
          chip.addEventListener('click', () => {
            stayPreview = buildStayPreview(item, ext);
            renderStay(host, item);
          });
          chips.appendChild(chip);
        }
        wrap.appendChild(chips);
      }
      if (stayPreview && stayPreview.itemId === item.id) {
        const preview = stayPreview;
        const box = document.createElement('div');
        box.className = 'stay-longer__preview';
        box.appendChild(
          renderChangeReview(preview.review, {
            onApply: () => void applyStayPreview(preview),
            onCancel: () => {
              stayPreview = null;
              renderStay(host, item);
            },
          }),
        );
        wrap.appendChild(box);
      }
      if (stayAppliedHere) {
        // The applied state, in the same summary language the
        // proposal used, with the exact undo it has always offered.
        // The undo renders inside the review, in its sticky action
        // row, so it stays reachable however tall the review is.
        if (this.stayAppliedReview) {
          const appliedBox = document.createElement('div');
          appliedBox.className = 'stay-longer__applied';
          appliedBox.appendChild(
            renderChangeReview(this.stayAppliedReview, {
              applied: true,
              onUndo: () => void undoStay(),
              undoLabel: 'Undo stay longer',
              onSeeOnDay: (itemId) => {
                markChangedItem(this.root, itemId);
              },
            }),
          );
          wrap.appendChild(appliedBox);
        }
      }
      host.appendChild(wrap);
    };

    // Disruption reflow: a booking goes wrong (delayed, cancelled,
    // missed) and the day rebuilds around it. The plan is computed
    // with planDisruption and shown in the core's own plain words
    // before anything is applied; applying writes through the repo,
    // and the exact undo stays offered on this day's detail view.
    let disruptionPreview: {
      itemId: string;
      plan: DisruptionPlan;
      review: ChangeReview;
      multi?: MultiDayDisruptionPlan;
    } | null = null;
    const applyDisruption = async (preview: {
      itemId: string;
      plan: DisruptionPlan;
      review: ChangeReview;
      multi?: MultiDayDisruptionPlan;
    }): Promise<void> => {
      // fix/apply-actions-double-submit: claim synchronously so a
      // double tap on the Apply button cannot apply twice.
      if (this.disruptionApplyInFlight) return;
      this.disruptionApplyInFlight = true;
      try {
        const captureRefill = (): void => {
          if (preview.plan.refillOffers && preview.plan.refillOffers.length > 0) {
            this.disruptionRefill = {
              tripId: trip.id,
              dayId: day.id,
              offers: preview.plan.refillOffers,
            };
          } else {
            this.disruptionRefill = null;
          }
          this.disruptionRefillPlaced = null;
        };
        if (preview.multi && preview.multi.dayPlans.length > 1) {
          // Pass 3 slice 21: the multi day apply now revision checks
          // each day. Every day stale means nothing was written:
          // abandon and re-render for a fresh preview, exactly like
          // the single day stale path below.
          const { undos, staleDays } = await applyMultiDayDisruptionPlan(
            this.repo,
            tripItems,
            preview.multi,
          );
          if (undos.length === 0) {
            disruptionPreview = null;
            await this.render();
            return;
          }
          let targetRecorded: { id: string } | null = null;
          for (const entry of undos) {
            const recorded = await undoHistory.record(
              unifiedEntryForReflowUndo(trip.id, 'disruption', 'Disruption change', entry.undo),
            );
            if (entry.dayId === day.id) targetRecorded = recorded;
          }
          // The session undo belongs to the day on screen, and only
          // when that day actually applied: a stale today keeps no
          // undo here (its change never landed), where the old code
          // borrowed the first applied day's undo for it.
          const targetUndo = undos.find((u) => u.dayId === day.id)?.undo;
          this.disruptionUndo = targetUndo
            ? {
                tripId: trip.id,
                dayId: day.id,
                undo: targetUndo,
                historyId: targetRecorded?.id,
              }
            : null;
          for (const dayPlan of preview.multi.dayPlans.slice(1)) {
            if (!undos.some((u) => u.dayId === dayPlan.day.id)) continue;
            preview.review.notes.push(
              'This change also touched ' +
                dateLabel(dayPlan.day.date) +
                ', which has its own undo on that day.',
            );
          }
          for (const stale of staleDays) {
            const stalePlan = preview.multi.dayPlans.find((p) => p.day.id === stale.dayId);
            if (!stalePlan) continue;
            preview.review.notes.push(
              'The change for ' +
                dateLabel(stalePlan.day.date) +
                ' was not applied: that day changed while you were reviewing, so it was left exactly as it stands.',
            );
          }
          this.disruptionAppliedReview = preview.review;
          captureRefill();
          disruptionPreview = null;
          this.notifyReflowApplied(trip, 'disruption-' + new Date().toISOString());
          await this.render();
          return;
        }
        // --- fix/stay-apply-revision-check ---
        // Single-day disruption apply with revision check: the service
        // re-reads the affected items and verifies they still match the
        // render snapshot before writing. On mismatch, abandon the
        // apply and re-render so the traveler reviews a fresh preview.
        const result = await applyDisruptionPlan(this.repo, visible, preview.plan, {
          revisionCheck: true,
        });
        if (!result.applied) {
          disruptionPreview = null;
          await this.render();
          return;
        }
        const undo = result.undo;
        // Record into the persistent unified history too (see the stay
        // longer apply above).
        const recorded = await undoHistory.record(
          unifiedEntryForReflowUndo(trip.id, 'disruption', 'Disruption change', undo),
        );
        this.disruptionUndo = { tripId: trip.id, dayId: day.id, undo, historyId: recorded.id };
        this.disruptionAppliedReview = preview.review;
        captureRefill();
        disruptionPreview = null;
        this.notifyReflowApplied(trip, 'disruption-' + new Date().toISOString());
        await this.render();
      } finally {
        this.disruptionApplyInFlight = false;
      }
    };
    const undoDisruption = async (): Promise<void> => {
      const pending = this.disruptionUndo;
      if (!pending) return;
      const outcome = await undoDisruptionPlan(this.repo, pending.dayId, pending.undo);
      if (pending.historyId) await undoHistory.removeEntry(pending.historyId);
      this.disruptionUndo = null;
      this.disruptionAppliedReview = null;
      this.disruptionRefill = null;
      this.disruptionRefillPlaced = null;
      this.setUndoSkipNotice(
        pending.tripId,
        pending.dayId,
        'The disruption change',
        outcome,
        await this.titlesByIdForDay(pending.dayId),
      );
      await this.render();
    };
    const renderDisruption = (host: HTMLElement, item: Item): void => {
      host.replaceChildren();
      const wrap = document.createElement('div');
      wrap.className = 'disruption';
      const label = document.createElement('h4');
      label.textContent = 'Something wrong with this booking?';
      wrap.appendChild(label);
      const row = document.createElement('p');
      row.className = 'disruption__actions';
      const delayMin = document.createElement('input');
      delayMin.type = 'number';
      delayMin.min = '0';
      delayMin.step = '5';
      delayMin.value = '30';
      delayMin.className = 'disruption__delay-min';
      delayMin.setAttribute('aria-label', 'Delay in minutes');
      delayMin.setAttribute('autocomplete', 'off');
      const previewWith = (disruption: Disruption): void => {
        // The target day is planned from its branch visible items,
        // exactly as the single day planDisruption call did before:
        // branch hidden items must not shift, drop, block, or count
        // toward the spill. Following days now load each day's own
        // recorded branch selections through the branches array
        // passed to planMultiDayDisruption, so a following day's
        // resolved branch is planned with its selection, not as
        // unresolved.
        const multi = planMultiDayDisruption({
          days,
          items: [...tripItems.filter((i) => i.dayId !== day.id), ...visible],
          disruption,
          options: { atISO: new Date().toISOString(), pacing, branchSelections: selections },
          branches: allTripBranches,
        });
        const plan = multi.dayPlans[0].plan;
        const review = buildDisruptionChangeReview({ plan, target: item, items: visible });
        if (multi.dayPlans.length > 1) {
          review.notes.push(...multi.plainEnglish.slice(plan.plainEnglish.length));
        }
        disruptionPreview = {
          itemId: item.id,
          plan,
          review,
          multi,
        };
        renderDisruption(host, item);
      };
      const delayBtn = document.createElement('button');
      delayBtn.type = 'button';
      delayBtn.className = 'btn-secondary';
      delayBtn.textContent = 'Report delay';
      delayBtn.addEventListener('click', () => {
        const minutes = Number(delayMin.value);
        previewWith({
          kind: 'delay',
          itemId: item.id,
          delayMin: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0,
        });
      });
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn-secondary';
      cancelBtn.textContent =
        item.booking?.subtype === 'flight' ? 'Flight cancelled' : 'Cancelled';
      cancelBtn.addEventListener('click', () => {
        previewWith({ kind: 'cancel', itemId: item.id });
      });
      const missedBtn = document.createElement('button');
      missedBtn.type = 'button';
      missedBtn.className = 'btn-secondary';
      missedBtn.textContent = 'Missed it';
      missedBtn.addEventListener('click', () => {
        previewWith({ kind: 'missed', itemId: item.id });
      });
      row.append(
        delayBtn,
        document.createTextNode(' '),
        delayMin,
        document.createTextNode(' minutes '),
        cancelBtn,
        document.createTextNode(' '),
        missedBtn,
      );
      wrap.appendChild(row);
      if (disruptionPreview && disruptionPreview.itemId === item.id) {
        const preview = disruptionPreview;
        const box = document.createElement('div');
        box.className = 'disruption__preview';
        box.appendChild(
          renderChangeReview(preview.review, {
            onApply: () => void applyDisruption(preview),
            onCancel: () => {
              disruptionPreview = null;
              renderDisruption(host, item);
            },
          }),
        );
        wrap.appendChild(box);
      }
      host.appendChild(wrap);
    };

    // Mounts owned by the currently open detail (the expansion, its
    // photo object URLs, its leg card). Opening another stop destroys
    // the previous stop's mounts at once instead of letting them pile
    // up in this.mounts until the next full render.
    let detailMounts: Array<{ destroy(): void }> = [];
    const trackDetailMount = (h: { destroy(): void }): void => {
      detailMounts.push(h);
      this.mounts.push(h);
    };
    const clearDetailMounts = (): void => {
      if (detailMounts.length === 0) return;
      const dead = new Set<{ destroy(): void }>(detailMounts);
      for (const h of detailMounts) h.destroy();
      this.mounts = this.mounts.filter((m) => !dead.has(m));
      detailMounts = [];
    };

    const showDetail = (
      item: Item,
      opts?: { recoveryFirst?: boolean; upNext?: boolean; swapTarget?: Item },
    ): void => {
      if (!detailEl) return;
      clearDetailMounts();
      detailEl.replaceChildren();
      stayPreview = null;
      disruptionPreview = null;
      const seqNow = this.renderSeq;
      // The detail card's place photo, shared with the place view:
      // the stop's own ledger photo, else the day city's.
      const detailPhotoUrl =
        placePhotoFor(item)?.imageRef ??
        heroPhotoFor(cityForDay(day, items)?.city ?? null)?.imageRef ??
        null;
      // The traveler's first own photo for this item, once loaded:
      // the place view prefers it over the ledger photo.
      let ownPhotoUrl: string | null = null;
      // fix/detail-photo-reload-urls: the destroy handle for the
      // previous loadOwnPhotos call's blob URLs, so a reload
      // (attach or remove) revokes the replaced set instead of
      // accumulating live blob URLs until the detail closes.
      let ownPhotosRevokeMount: { destroy(): void } | null = null;
      // The item's own photos, loaded from the vault after the mount
      // and pushed into the expansion when they arrive: the traveler's
      // shots show first, ahead of the place photo. Object URLs are
      // revoked when the view is destroyed.
      // A booking's Plan B and its assembled recovery view, both
      // built from the trip's own data; the recovery assembly reads
      // the branch visible day, the same items the disruption flow
      // previews over.
      const detailPlanB =
        item.kind === 'booking'
          ? buildPlanB({ booking: item, days, items: tripItems, checks: allChecks })
          : null;
      const detailRecovery = detailPlanB
        ? assembleRecovery({
            booking: item,
            day,
            dayItems: visible,
            checks: allChecks,
            planB: detailPlanB,
          })
        : null;
      // Per field confirmations for this item, loaded after the
      // mount (like its own photos) and pushed into the expansion:
      // confirming a field persists a record through the repo, then
      // the refreshed list re renders the needs check block without
      // that field. The holder lets the options object, built before
      // the handle exists, reach the confirm action defined below.
      const confirmHolder: {
        confirm?: (it: Item, field: Parameters<NonNullable<ExpansionOptions['onConfirmField']>>[1]) => void;
      } = {};
      // The item's place hours line, where its title matches a
      // catalog place carrying OpenStreetMap hours and this day is
      // today; null in every other case, and the expansion then
      // renders exactly as it did before hours existed.
      const detailCandidate = candidateForTitle(
        item.title,
        cityForDay(day, items)?.city ?? null,
      );
      const detailPlaceHours = detailCandidate
        ? placeHoursLabel(detailCandidate, day.date, new Date())
        : null;
      const expansionOptions: ExpansionOptions = {
        item,
        nextAction: true,
        directionsUrl: placeQueryFor(item)
          ? this.locate.directionsUrl(placeQueryFor(item) as string)
          : null,
        navigateHref: '#/trip/' + item.tripId + '/go/' + item.id,
        placeHours: detailPlaceHours,
        onConfirmField: (it, field) => {
          confirmHolder.confirm?.(it, field);
        },
        // The device's own zone (the runtime's Intl zone; the app
        // has no home zone setting), so a flight's expansion can
        // state its instants in the device zone beside the local
        // airport zone (round 2 item 10b).
        deviceZone: deviceZone(),
        // The item's own gloss field, ahead of the notes fallback.
        gloss: item.gloss ?? null,
        // The checks linked to this item: an appointment's expansion
        // draws its setup state from them.
        checks: allChecks.filter((c) => c.itemId === item.id),
        onJoin: (_it: Item, url: string) => {
          window.open(url, '_blank');
        },
        dayDate: day.date,
        // The stop's own place photo from the per place ledger
        // first (Jerónimos shows Jerónimos), then the day city's
        // photo from the license ledger, ahead of the fallback art:
        // a real photo carries the detail card, and the expansion's
        // duotone motif (buildArt in ui/expansion.ts: one motif per
        // title category, two kind tones only) appears only where
        // no ledger photo exists (or the photo fails to load, which
        // the expansion already handles). The flat cartoon scene
        // strip was retired Nov 28, 2026, and the duotone rebuild
        // retired its clip art style everywhere fallback art
        // appears, this detail card included.
        photoUrl: detailPhotoUrl,
        // Tapping the address opens the in app place view: the
        // place photo (the traveler's own shot first, else the
        // ledger photo), the catalog gloss and popularity where the
        // place matches the catalog, the address, and Directions
        // (the maps link as the action, not the primary path).
        onOpenPlace: (it: Item) => {
          const placeHost = document.createElement('div');
          detailEl.appendChild(placeHost);
          const address = it.booking?.address || '';
          // The catalog match is scoped to the day's city, so a
          // title can never resolve to another city's place. Only
          // the traveler's own photo or this place's own ledger
          // photo: never the day city's hero photo, which is a
          // photo of the city, not of this place.
          const candidate = candidateForTitle(it.title, cityForDay(day, items)?.city ?? null);
          const buildData = (enrichment: Parameters<typeof buildPlaceViewData>[0]['enrichment']) =>
            buildPlaceViewData({
              name: it.title,
              address,
              gloss: it.gloss ?? null,
              dateIso: day.date,
              city: cityForDay(day, items)?.city ?? null,
              photoUrl: ownPhotoUrl ?? placePhotoFor(it)?.imageRef ?? null,
              directionsUrl: this.locate.directionsUrl(address || it.title),
              enrichment,
              similar: candidate ? similarPlaces(candidate) : null,
            });
          const placeHandle = mountPlaceView(placeHost, { data: buildData(null) });
          trackDetailMount(placeHandle);
          // Lazy enrichment: opening a catalog place fetches what
          // OpenStreetMap and Wikidata offer for it, once, and the
          // view updates in place when the record lands. A failure
          // or an empty record leaves the view exactly as opened:
          // absence is invisible, never a defect.
          if (candidate) {
            void this.placeEnrichment()
              .enrich(candidate)
              .then((record) => {
                if (hasEnrichmentContent(record)) {
                  placeHandle.update({ data: buildData(record) });
                }
              })
              .catch(() => {
                // The unenriched view stands; nothing to surface.
              });
          }
        },
        // The card's closing Done and Drop pair runs through the
        // same status path as the Plan rows (setItemStatus writes
        // the item and logs the event), then the day re renders.
        onDone: (it: Item) => {
          void (async () => {
            await this.setItemStatus(it.id, 'done');
            await this.render();
          })();
        },
        onDrop: (it: Item) => {
          void (async () => {
            await this.setItemStatus(it.id, 'dropped');
            // Replan engine: propose a replacement from the bench.
            const replanGap = gapForDropped(it);
            if (replanGap && detailEl) {
              const replanBench = visible.filter(
                (i: Item) => i.kind === 'bench' && i.startMin === null && i.status === 'planned',
              );
              const replanPlace = cityForDay(day, items)?.city ?? null;
              const replanForecastRaw = replanPlace
                ? await this.forecast.forecastFor(replanPlace, day.date).catch(() => null)
                : null;
              const replanForecast = replanForecastRaw
                ? { rain: forecastContextWeather(replanForecastRaw) === 'rain' }
                : null;
              const replanProposal = proposeReplacement({
                dropped: it,
                day,
                dayItems: visible,
                benchIdeas: replanBench,
                gap: replanGap,
                dayDate: day.date,
                now,
                forecast: replanForecast,
                pacing,
              });
              if (replanProposal) {
                this.replanProposal = { tripId: trip.id, dayId: day.id, proposal: replanProposal };
              }
            }
            await this.render();
          })();
        },
        ...(item.kind === 'bench' && opts?.swapTarget && (item.substituteForIds ?? []).length > 0 && (item.substituteForIds ?? [])[0] === opts.swapTarget.id
          ? {
              onSwapIn: (_it: Item, _targetId: string) => { void this.performSubstituteSwap(item, opts!.swapTarget as Item); },
              swapTargetTitle: opts!.swapTarget!.title,
            }
          : {}),
        // A booking's expansion carries its Plan B: the fallback built
        // from the trip's own bench, checks, and cutoffs, with the
        // assembled recovery view ahead of its text.
        planB: detailPlanB,
        recovery: detailRecovery,
        // The trip's items, so the recovery sequence inside the
        // expansion reads its alternatives off their own records.
        items: tripItems,
        recoveryFirst: opts?.recoveryFirst === true,
        mapsUrl: (it: Item) => this.locate.directionsUrl(it.booking?.address || it.title),
        onShowTicket: (it: Item) => {
          location.hash = '#/trip/' + trip.id + '/ticket/' + it.id;
        },
        onOpenWallet: inWalletIds.has(item.id)
          ? (it: Item) => {
              location.hash = '#/trip/' + trip.id + '/wallet/' + it.id;
            }
          : undefined,
        onAttachPhoto: (it: Item, file: File) => {
          void (async () => {
            const meta = {
              name: file.name ? file.name : undefined,
              takenAtISO:
                file.lastModified > 0 ? formatLocalWallClockISO(file.lastModified) : undefined,
            };
            // Time and location matching pre selects the likely item
            // for this photo (a plain File carries no coordinates
            // here, so in this flow the signal is the capture time).
            // The attach already happens on the item whose expansion
            // the traveler opened, which is their chosen item, so a
            // different best suggestion is never applied silently:
            // it is offered as a confirm or move choice, and Cancel
            // keeps the photo on the chosen item.
            let target = it;
            const best = rankPhotoMatchSuggestions(meta, [day], items)[0] ?? null;
            if (
              best !== null &&
              best.item.id !== it.id
            ) {
              // B4: in-app two-step confirm instead of the browser dialog.
              // The consequence renders inline on the detail element and
              // the flow awaits the traveler's choice.
              const moveConfirmed = await new Promise<boolean>((resolve) => {
                const host = document.createElement('div');
                host.className = 'photo-move-confirm';
                detailEl.appendChild(host);
                renderInlineConfirm(host, {
                  consequence: 'This photo looks like it was taken during ' +
                    best.item.title +
                    ' (' +
                    timeRange(best.item) +
                    '). Move it there? Cancel keeps it on ' +
                    it.title +
                    '.',
                  confirmLabel: 'Move photo',
                  cancelLabel: 'Keep here',
                  onConfirm: () => { host.remove(); resolve(true); },
                  onCancel: () => { host.remove(); resolve(false); },
                });
              });
              if (moveConfirmed) target = best.item;
            }
            await this.repo.attachPhoto(this.vault, target.id, file, meta);
            if (seqNow === this.renderSeq && detailEl.isConnected) {
              await loadOwnPhotos();
            }
          })();
        },
        onFindPhoto: (it: Item) => {
          detailEl.parentElement?.querySelector('.photo-finder')?.remove();
          const city = cityForDay(day, items)?.city.trim() ?? '';
          mountPhotoFinder(detailEl, {
            query: (it.title + ' ' + city).trim(),
            search: (q) => this.repo.findOpenPhotos(q, (u) => fetch(u)),
            pick: (c) => this.repo.addOpenPhoto(it, c, (u) => fetch(u)),
            onDone: () => {
              void (async () => {
                await this.refreshItemPhotos(trip.id);
                if (seqNow === this.renderSeq) await this.render();
              })();
            },
          });
        },
        onRemovePhoto: (_it: Item, photoId: string) => {
          void (async () => {
            await this.repo.removePhoto(this.vault, photoId);
            if (seqNow === this.renderSeq && detailEl.isConnected) {
              await loadOwnPhotos();
            }
          })();
        },
      };
      // fix/detail-expansion-update-merge (GPT 9): one mutable options
      // object that each async load merges its field into before
      // updating the expansion, so no async result can erase another.
      let currentOptions: ExpansionOptions = { ...expansionOptions };
      // The Up Next mount of a transfer wears the movement form,
      // not the destination expansion (iteration 10, leg B): the
      // classification is the Journey's own, and the form states
      // the leg's mode, name, time, badge, and state. Every other
      // mount, including the traveler's own tap on the same item
      // in a day view, keeps the full expansion entire.
      const expansionHandle =
        opts?.upNext === true && journeyTreatmentFor(item) === 'transfer'
          ? mountTransferDetail(detailEl, {
              item,
              mode: transferModeFor(item) ?? JOURNEY_STRINGS.modeFallback,
              nowMin: now,
            })
          : mountExpansion(detailEl, expansionOptions);
      trackDetailMount(expansionHandle);
      confirmHolder.confirm = (it, field) => {
        void (async () => {
          await this.repo.recordFieldConfirmation({
            tripId: trip.id,
            itemId: it.id,
            field,
            confirmedBy: AUTHOR,
          });
          const confs = await this.repo.listFieldConfirmations(trip.id, it.id);
          if (seqNow !== this.renderSeq || !detailEl.isConnected) return;
          currentOptions = { ...currentOptions, fieldConfirmations: confs };
          expansionHandle.update(currentOptions);
        })();
      };
      void (async () => {
        const confs = await this.repo.listFieldConfirmations(trip.id, item.id);
        if (seqNow !== this.renderSeq || !detailEl.isConnected) return;
        if (confs.length > 0) {
          currentOptions = { ...currentOptions, fieldConfirmations: confs };
          expansionHandle.update(currentOptions);
        }
      })();
      const loadOwnPhotos = async (): Promise<void> => {
        const records = await this.repo.listPhotosForItem(item.id);
        if (seqNow !== this.renderSeq || !detailEl.isConnected) return;
        const ownPhotos: OwnPhoto[] = [];
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          for (const record of records) {
            try {
              const blob = await openPhoto(this.vault, record);
              ownPhotos.push({
                id: record.id,
                url: URL.createObjectURL(blob),
                name: record.name,
                ...(record.sourceUrl ? { credit: record.credit, license: record.license, sourceUrl: record.sourceUrl } : {}),
              });
            } catch {
              // A photo that cannot be read is skipped, never fatal.
            }
          }
        }
        if (seqNow !== this.renderSeq || !detailEl.isConnected) {
          for (const photo of ownPhotos) URL.revokeObjectURL(photo.url);
          return;
        }
        // fix/detail-photo-reload-urls: revoke the previous call's
        // blob URLs before registering the new set, so attach and
        // remove cycles do not accumulate live blob URLs.
        if (ownPhotosRevokeMount) {
          ownPhotosRevokeMount.destroy();
          // Remove from the tracked mounts so the destroyed handle
          // is not destroyed a second time on detail close.
          const dead = ownPhotosRevokeMount;
          this.mounts = this.mounts.filter((m) => m !== dead);
          detailMounts = detailMounts.filter((m) => m !== dead);
          ownPhotosRevokeMount = null;
        }
        // fix/detail-photo-reload-urls: always assign ownPhotoUrl,
        // including null when the list is empty (the last photo was
        // removed), so the place view never shows a stale revoked URL.
        ownPhotoUrl = ownPhotos.length > 0 ? ownPhotos[0].url : null;
        if (ownPhotos.length > 0) {
          const revokeMount = {
            destroy: () => {
              for (const photo of ownPhotos) URL.revokeObjectURL(photo.url);
            },
          };
          ownPhotosRevokeMount = revokeMount;
          trackDetailMount(revokeMount);
        }
        currentOptions = { ...currentOptions, ownPhotos };
        expansionHandle.update(currentOptions);
      };
      void loadOwnPhotos();
      // Collaboration (parity build step 1): this block's comment
      // thread, loaded like the photos and confirmations above and
      // merged into the same options object, so an async arrival
      // never erases another field. No collaboration session
      // (signed out, local only, or not a member) and no solo trip
      // (one member, the owner themselves) leaves the options
      // untouched and the expansion renders no comments block.
      const collabSvc = this.collab;
      if (collabSvc) {
        const loadCollabComments = async (): Promise<void> => {
          const role = await collabSvc.myRole(trip.id);
          if (role === null) return;
          // Context gate: collaboration surfaces serve shared trips only.
          // A solo trip (one member, the owner themselves) has nobody to
          // collaborate with, so item comments are suppressed, matching
          // mountCollabDay and mountCollabMembers.
          const members = await collabSvc.listMembers(trip.id);
          if (seqNow !== this.renderSeq || !detailEl.isConnected) return;
          if (members.length <= 1) return;
          const user = this.account?.currentUser() ?? null;
          let thread = commentsForItem(
            await collabSvc.listComments(trip.id),
            item.id,
          );
          if (seqNow !== this.renderSeq || !detailEl.isConnected) return;
          const applyThread = (): void => {
            currentOptions = {
              ...currentOptions,
              comments: thread.map((c) => ({
                id: c.id,
                authorLabel:
                  user && c.authorId === user.id ? 'You' : c.authorLabel,
                body: c.body,
                createdAtISO: c.createdAtISO,
                canDelete: canDeleteComment(c, user?.id ?? null, role),
              })),
              onAddComment: (it, body) => {
                void (async () => {
                  try {
                    await collabSvc.addComment({
                      tripId: trip.id,
                      dayId: day.id,
                      itemId: it.id,
                      body,
                    });
                    thread = commentsForItem(
                      await collabSvc.listComments(trip.id),
                      item.id,
                    );
                    if (seqNow === this.renderSeq && detailEl.isConnected) {
                      applyThread();
                    }
                  } catch {
                    // A refused post leaves the thread as it was.
                  }
                })();
              },
              onDeleteComment: (_it, commentId) => {
                const target = thread.find((c) => c.id === commentId);
                if (!target) return;
                void (async () => {
                  try {
                    await collabSvc.deleteComment(target);
                    thread = thread.filter((c) => c.id !== commentId);
                    if (seqNow === this.renderSeq && detailEl.isConnected) {
                      applyThread();
                    }
                  } catch {
                    // A refused delete likewise changes nothing.
                  }
                })();
              },
            };
            expansionHandle.update(currentOptions);
          };
          applyThread();
        };
        void loadCollabComments();
      }
      // A flight's expansion carries its leg card: the airport, the
      // leave by line through the travel time seam, and the neighbours.
      if (item.kind === 'booking' && item.booking?.subtype === 'flight') {
        const legHost = document.createElement('div');
        detailEl.appendChild(legHost);
        void (async () => {
          const timed = timedItems(visible);
          const idx = timed.findIndex((i) => i.id === item.id);
          const prev = idx > 0 ? timed[idx - 1] : null;
          const travel = await resolveTravelTime(
            this.travelTime,
            prev ? placeQueryFor(prev) : null,
            placeQueryFor(item),
          );
          const travelMin = travel.minutes;
          if (seqNow !== this.renderSeq || !legHost.isConnected) return;
          trackDetailMount(
            mountLegCard(legHost, {
              flightItem: item,
              allItems: visible,
              options: {
                travelMin,
                // The seam records no fetch time, so none is passed:
                // the why line labels the provider and states the
                // fetch time is not recorded, never that it is live.
                travelSource: { providerId: travel.providerId, fetchedAtMs: travel.fetchedAtMs },
                nowMin: now,
                nowUtcMs: Date.now(),
                days,
                pacing,
              },
            }),
          );
        })();
      }
      // Stay longer duration chips, offered only where staying
      // longer makes sense (canStayLonger: stays, visits, and
      // activities; never a transport leg or a flight).
      if (canStayLonger(item)) {
        const stayHost = document.createElement('div');
        detailEl.appendChild(stayHost);
        renderStay(stayHost, item);
      }
      // A planned booking's expansion offers the disruption actions:
      // report a delay, a cancellation, or a miss, preview the day in
      // plain words, then apply.
      if (item.kind === 'booking' && item.status === 'planned') {
        const disruptionHost = document.createElement('div');
        detailEl.appendChild(disruptionHost);
        renderDisruption(disruptionHost, item);
      }
      // The exact undo for a disruption applied on this day stays
      // offered in the detail view, whichever item is open.
      // fix/session-undo-recency: when the persistent entry supersedes
      // the session record, the persistent entry is offered instead
      // (through persistentUndo above), not this session undo.
      if (
        this.disruptionUndo &&
        this.disruptionUndo.tripId === trip.id &&
        this.disruptionUndo.dayId === day.id &&
        !persistentSupersedes
      ) {
        const undoHost = document.createElement('div');
        // The applied state, in the same summary language the
        // proposal used.
        if (this.disruptionAppliedReview) {
          const appliedBox = document.createElement('div');
          appliedBox.className = 'disruption__applied';
          appliedBox.appendChild(
            renderChangeReview(this.disruptionAppliedReview, {
              applied: true,
              onUndo: () => void undoDisruption(),
              undoLabel: 'Undo the disruption change',
              onSeeOnDay: (itemId) => {
                markChangedItem(this.root, itemId);
              },
            }),
          );
          undoHost.appendChild(appliedBox);
        }
        // Freed time refill: the cancellation's bench offers render
        // under the applied review until one is placed; a placement
        // replaces them with its own line and undo. If the traveler
        // later undoes the cancellation itself, a placed refill stays
        // on the plan as a normal anchor (see core/disruption.ts).
        const refillHere =
          this.disruptionRefill &&
          this.disruptionRefill.tripId === trip.id &&
          this.disruptionRefill.dayId === day.id
            ? this.disruptionRefill
            : null;
        const refillPlacedHere =
          this.disruptionRefillPlaced &&
          this.disruptionRefillPlaced.tripId === trip.id &&
          this.disruptionRefillPlaced.dayId === day.id
            ? this.disruptionRefillPlaced
            : null;
        if (refillPlacedHere) {
          const placedBox = document.createElement('div');
          placedBox.className = 'disruption__refill-placed';
          const placedLine = document.createElement('p');
          placedLine.textContent =
            refillPlacedHere.title +
            ' is on the plan at ' +
            minutesToLabel(refillPlacedHere.startMin) +
            ' to ' +
            minutesToLabel(refillPlacedHere.endMin) +
            '.';
          placedBox.appendChild(placedLine);
          const undoPlacementBtn = document.createElement('button');
          undoPlacementBtn.type = 'button';
          undoPlacementBtn.className = 'btn-secondary';
          undoPlacementBtn.textContent = 'Undo placement';
          undoPlacementBtn.addEventListener('click', () => {
            void (async () => {
              await undoRefillPlacement(this.repo, refillPlacedHere.undo);
              this.disruptionRefillPlaced = null;
              await this.render();
            })();
          });
          const bp = document.createElement('p');
          bp.appendChild(undoPlacementBtn);
          placedBox.appendChild(bp);
          undoHost.appendChild(placedBox);
        } else if (refillHere && refillHere.offers.length > 0) {
          const offersBox = document.createElement('div');
          offersBox.className = 'disruption__refill';
          for (const offer of refillHere.offers) {
            const line = document.createElement('p');
            line.textContent =
              offer.title +
              ' from the bench fits the open time, ' +
              minutesToLabel(offer.startMin) +
              ' to ' +
              minutesToLabel(offer.endMin) +
              '. ';
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'btn-secondary';
            addBtn.textContent = 'Add ' + offer.title + ' to the open time';
            addBtn.addEventListener('click', () => {
              // fix/apply-actions-double-submit: claim the offer's
              // item id synchronously so a double tap cannot place
              // the same refill twice. placeRefillOffer creates a
              // fresh item per call, so without this guard a double
              // tap double places.
              if (this.refillAddInFlight.has(offer.itemId)) return;
              this.refillAddInFlight.add(offer.itemId);
              void (async () => {
                try {
                  const placed = await placeRefillOffer(this.repo, trip.id, offer);
                  if (placed) {
                    this.disruptionRefillPlaced = {
                      tripId: trip.id,
                      dayId: day.id,
                      itemId: placed.item.id,
                      title: placed.item.title,
                      startMin: placed.item.startMin ?? offer.startMin,
                      endMin: placed.item.endMin ?? offer.endMin,
                      undo: placed.undo,
                    };
                  }
                  await this.render();
                } finally {
                  this.refillAddInFlight.delete(offer.itemId);
                }
              })();
            });
            line.appendChild(addBtn);
            offersBox.appendChild(line);
          }
          undoHost.appendChild(offersBox);
        }
        // The disruption undo itself renders inside the applied
        // review above, in its sticky action row.
        detailEl.appendChild(undoHost);
      } else if (persistentUndo && persistentUndo.entry.dayId === day.id) {
        // No session undo record (the app was reloaded since the
        // change), but the persistent unified history holds one for
        // this day: offer its undo, backed by the stored record.
        const undoHost = document.createElement('div');
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'btn-secondary';
        undoBtn.textContent =
          persistentUndo.entry.kind === 'disruption'
            ? 'Undo the disruption change'
            : 'Undo: ' + persistentUndo.entry.label;
        undoBtn.addEventListener('click', () => void undoPersistent());
        const p = document.createElement('p');
        p.appendChild(undoBtn);
        undoHost.appendChild(p);
        detailEl.appendChild(undoHost);
      } else if (persistentEdit && persistentEdit.entry.dayId === day.id) {
        // The day's newest history entry is a hand edit: offer its
        // undo, backed by the stored record snapshots.
        const undoHost = document.createElement('div');
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'btn-secondary';
        undoBtn.textContent = 'Undo: ' + persistentEdit.entry.label;
        undoBtn.addEventListener('click', () => void undoPersistentEdit());
        const p = document.createElement('p');
        p.appendChild(undoBtn);
        undoHost.appendChild(p);
        detailEl.appendChild(undoHost);
      }
    };
    // The detail view opens on the ordinary next anchor, except
    // after This went wrong on the Now screen: then it opens on the
    // anchor that screen displayed, carried across the re render in
    // wentWrongItemId and consumed here (a stale id falls back to
    // the ordinary derivation inside detailItemForWentWrong).
    const wentWrongItemId = this.wentWrongItemId;
    this.wentWrongItemId = null;
    const detailItem = detailItemForWentWrong(wentWrongItemId, items, next);
    if (detailItem) {
      showDetail(detailItem, {
        recoveryFirst: wentWrongItemId !== null && wentWrongItemId === detailItem.id,
        // The ordinary next item's mount is the Up Next surface;
        // a went wrong landing keeps the full expansion, recovery
        // first, whatever the item is.
        upNext: wentWrongItemId === null,
      });
    }
    // Mount the replan engine proposal, if any.
    if (detailEl && this.replanProposal && this.replanProposal.tripId === trip.id && this.replanProposal.dayId === day.id) {
      const pending = this.replanProposal;
      const replanBox = document.createElement('div');
      replanBox.className = 'replan-proposal';
      detailEl.appendChild(replanBox);
      replanBox.appendChild(
        renderChangeReview(pending.proposal.review, {
          onApply: () => {
            void (async () => {
              // Write the placed replacement and any reflowed items.
              for (const it of pending.proposal.reflowResult.items) {
                const orig = visible.find((o: Item) => o.id === it.id);
                if (!orig || orig.startMin !== it.startMin || orig.endMin !== it.endMin || orig.status !== it.status || orig.kind !== it.kind) {
                  await this.repo.saveItem(it);
                }
              }
              await undoHistory.record(
                unifiedEntryForReflowUndo(trip.id, 'reflow', 'Bench replacement', pending.proposal.undo),
              );
              this.replanProposal = null;
              await this.render();
            })();
          },
          onCancel: () => {
            this.replanProposal = null;
            void this.render();
          },
        }),
      );
    }
    // The day's unplaced bench ideas, derived inside the journey
    // mount below and read again by the decks mount after it: the
    // bench ideas deck in #today-decks offers the same ideas the
    // journey's gap clouds advertise.
    let benchIdeas: Item[] = [];
    const journeyEl = this.root.querySelector('#today-journey');
    if (journeyEl) {
      const leaveByByItemId: Record<string, number> = {};
      for (const item of visible) {
        const lb = leaveByMin(item, DEFAULT_LEAVE_BUFFER, pacing);
        if (lb !== null) leaveByByItemId[item.id] = lb;
      }
      // Today's bench suggestions: the unplaced bench ideas below.
      // When a location is known, they are ranked through the existing
      // bench context (rankBench with a location travel seam and the
      // day's lodging as its home base candidate) against the day's
      // largest gap; the ranked order, home base included when it fits
      // the ranking, is the order the clouds are dealt in.
      // When location is unknown, or the day has no gap, the list
      // stays in plain bench order, exactly the pre location behavior.
      benchIdeas = items.filter(
        (i) =>
          i.kind === 'bench' &&
          i.startMin === null &&
          i.status === 'planned' &&
          !i.daypart,
      );
      if (todayPosition) {
        const travelById = new Map<string, number | null>();
        for (const idea of benchIdeas) {
          travelById.set(idea.id, await travelFromHere(idea));
        }
        if (seq !== this.renderSeq) return;
        // Rank against the day's largest gap. With no gap at all,
        // skip location ranking and the home base candidate entirely:
        // ranking against a zero gap would mark every idea as not
        // fitting a gap that does not exist, and the plain bench
        // order stands instead.
        const currentGap = benchRankingGap(gapsForDay(day, visible, now));
        if (currentGap) {
          const stay = stayForDay(day, tripItems);
          const homeTravel = stay ? await travelFromHere(stay) : null;
          if (seq !== this.renderSeq) return;
          const benchPlace = cityForDay(day, items)?.city ?? null;
          const benchForecast =
            benchPlace && day.date >= todayIso()
              ? await this.forecast.forecastFor(benchPlace, day.date).catch(() => null)
              : null;
          if (seq !== this.renderSeq) return;
          const benchCtx: BenchContext = benchContextForDay({
            forecast: benchForecast,
            load: dayLoad(visible, { pacing }),
            dateISO: day.date,
          });
          const ranked = rankBench(benchIdeas, currentGap.minutes, benchCtx, {
            gapStartMin: currentGap.startMin,
            protectedSpans: day.protectedGaps ?? [],
            location: {
              travelToMin: (item: Item) => travelById.get(item.id) ?? null,
            },
            ...(stay
              ? { homeBase: { stay, travelMin: homeTravel } }
              : {}),
          });
          benchIdeas = ranked.map((m) => m.item);
        }
      }
      this.mounts.push(
        mountDayView(journeyEl as HTMLElement, {
          day,
          // All of the day's items, not the branch filtered list: the
          // journey draws each branch as one grouped choice, so it
          // needs the options the filter would have hidden.
          items,
          branches,
          destinations: trip.destinations,
          nowMin: now,
          // Live state only on the real today: on a fallback day
          // (before the trip, after it) the journey draws no past
          // stops and no walker position, the same gating the behind
          // card and alerts above apply (time math audit finding 6).
          isToday: day.date === today,
          // Stays covering today from an earlier check in day: the
          // journey names the property in a slim line (core/stay-days
          // over the trip's items, not just today's).
          stayPresence: stayPresenceForDay(day, days, tripItems),
          leaveByByItemId,
          // The day's unplaced bench ideas ride the open gaps as
          // thought clouds; the gap's Ideas button scrolls to the
          // decks below, where an idea can actually be placed. A
          // cloud speaks its place's catalog short name when one
          // exists (round 3 item 5); the item's full title is
          // unchanged everywhere else.
          gapIdeas: benchIdeas
            .map((i) => {
              const cloudTitle = shortNameForTitle(
                i.title,
                cityForDay(day, items)?.city ?? null,
              );
              return {
                title: i.title,
                durationMin: i.durationMin,
                ...(cloudTitle ? { cloudTitle } : {}),
              };
            }),
          onIdeas: () => {
            this.root.querySelector('#today-decks')?.scrollIntoView({ behavior: preferredScrollBehavior() });
          },
          onSelect: (item: Item) => showDetail(item),
          onSelectStandby: (idea: Item, target: Item) => showDetail(idea, { swapTarget: target } as { recoveryFirst?: boolean; upNext?: boolean; swapTarget?: Item }),
          standbysByTargetId: (() => {
            const map = new Map<string, Item[]>();
            const allById = new Map<string, Item>();
            for (const it of tripItems) allById.set(it.id, it);
            const visIds = new Set(visible.map((v) => v.id));
            for (const b of tripItems) {
              if (b.kind !== 'bench' || b.status !== 'planned') continue;
              for (const tid of (b.substituteForIds ?? [])) {
                const t = allById.get(tid);
                if (!t || t.dayId !== day.id || !visIds.has(t.id)) continue;
                const list = map.get(t.id);
                if (list) list.push(b);
                else map.set(t.id, [b]);
              }
            }
            for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
            return map as ReadonlyMap<string, Item[]>;
          })(),
          // The day map supply (parity build step 2): catalog
          // coordinates through the same resolver the travel time
          // provider uses, the day city's catalog for corridor
          // discovery, the device cached OSRM route line, and the
          // route optimization proposal. The proposal applies
          // through one edit undo entry carrying every moved item,
          // so the unified undo takes the whole reorder back in
          // one step, exactly like a hand edit.
          map: {
            // The map is always the top of Today when the day has places;
            // the sheet's drag is how a traveler gives it more or less room.
            initialMapOn: true,
            // Fog of war: the day's walked track as a polyline layer.
            trackPoints: trackPoints.length > 0 ? trackPoints : undefined,
            // Fog upgrade: the day's explored cells for the fog layer.
            fogCellsEncoded,
            // Fog of war: clearing the day's track from the map.
            // Present only when the day has a track; removes the
            // record and re-renders, so the polyline and the
            // button both go.
            ...(trackPoints.length > 0
              ? {
                  onClearTrack: () => {
                    void (async () => {
                      // Fog upgrade: clearing a day that is still
                      // recording asks first, and the choice offered
                      // first is clear and pause, so the cleared day
                      // does not refill at once. Clearing also
                      // removes the day's fog cells with its track.
                      const { recordingTarget, stopRecording } = await import('../services/track-recording');
                      const target = recordingTarget();
                      if (target && target.dayId === day.id) {
                        const copy = clearWhileRecordingCopy();
                        const choice = await this.askChoiceBar({
                          message: copy.message,
                          choices: [{ key: 'clear', label: copy.clearAndPauseLabel }],
                        });
                        if (choice !== 'clear') return;
                        stopRecording();
                      }
                      await this.repo.rawStore().remove('settings', 'day-track:' + day.id);
                      await this.repo.rawStore().remove('settings', fogCellsRecordId(day.id));
                      await this.render();
                    })();
                  },
                }
              : {}),
            live: {
              relation: day.date < todayIso() ? 'past' : day.date > todayIso() ? 'future' : 'today',
              nowMin: new Date().getHours() * 60 + new Date().getMinutes(),
              ...(todayPosition
                ? { you: { lat: todayPosition.lat, lng: todayPosition.lng, accuracyM: todayPosition.accuracyM ?? 100 } }
                : {}),
            },
            ...(locationEnabled()
              ? {}
              : {
                  onLocate: () => {
                    void this.measuredPosition(false).then((fix) => {
                      if (!fix) return;
                      setLocationEnabled(true);
                      void this.render();
                    });
                  },
                }),
            resolveCoords: (item: Item) =>
              catalogCoordsForItem(item, cityForDay(day, items)?.city ?? null),
            corridorPlaces: candidatesForCity(cityForDay(day, items)?.city ?? ''),
            loadRoute: (stops) => this.dayRoute.routeForStops(stops),
            buildOptimizeProposal: async () => {
              registerTodayProposal(day.id, {});
              const city = cityForDay(day, items)?.city ?? null;
              const stops = buildDayStops(
                items.filter((i) => i.dayId === day.id),
                (item) => catalogCoordsForItem(item, city),
              );
              if (stops.filter((s) => !s.fixed).length < 2) return null;
              const table = await this.dayRoute.tableForStops(stops);
              const optimization = optimizeDayOrder(
                stops,
                table ? (a, b) => table[a][b] : haversineCostMatrix(stops),
                table !== null,
              );
              if (!optimization) return null;
              const review = buildRouteOptimizationChangeReview({
                dayLabel: dateLabel(day.date),
                stops,
                optimization,
              });
              return {
                review,
                apply: async () => {
                  consumeProposal(day.id);
                  const changes = [];
                  for (const change of optimization.changes) {
                    const after: Item = {
                      ...change.item,
                      startMin: change.toStartMin,
                      endMin: change.toEndMin,
                    };
                    await this.repo.saveItem(after);
                    changes.push(
                      editChange(
                        'items',
                        change.item as unknown as Record<string, unknown> & { id: string },
                        after as unknown as Record<string, unknown> & { id: string },
                      ),
                    );
                    await this.repo.logEvent(
                      trip.id,
                      change.item.id,
                      'moved',
                      'Route order',
                    );
                  }
                  await recordEditUndo(this.repo.undoHistory(), {
                    tripId: trip.id,
                    dayId: day.id,
                    label: 'Route order',
                    changes,
                  });
                  await this.render();
                },
              };
            },
          },
        }),
      );
    }
    // Fog slice 2: the GPX import control for the displayed day,
    // on the Today surface under the day view, beside the day map
    // and its Clear track action. Shown whether or not the day
    // already has a track: importing into an empty day is the
    // main use.
    if (journeyEl) {
      const gpxImportLabel = document.createElement('label');
      gpxImportLabel.className = 'day-map__gpx-import';
      gpxImportLabel.textContent = 'Import a GPX track for this day';
      const gpxImportInput = document.createElement('input');
      gpxImportInput.type = 'file';
      gpxImportInput.accept = '.gpx,application/gpx+xml';
      gpxImportInput.setAttribute('data-action', 'fog-gpx-import');
      gpxImportInput.setAttribute('data-day', day.id);
      gpxImportInput.setAttribute('data-trip', trip.id);
      gpxImportLabel.appendChild(gpxImportInput);
      journeyEl.appendChild(gpxImportLabel);
      gpxImportInput.addEventListener('change', () => {
        const file = gpxImportInput.files?.[0];
        gpxImportInput.value = '';
        if (!file) return;
        void (async () => {
          const parsed = parseGpxTrack(await file.text());
          if (!parsed) {
            flashNotice('That file could not be read as a GPX track.');
            return;
          }
          const existingTrack = await this.repo
            .rawStore()
            .get<DayTrackRecord>('settings', trackRecordId(day.id));
          const beforeCount = existingTrack?.points.length ?? 0;
          const merged = mergeImportedTrack(existingTrack, day.id, trip.id, parsed.segments.flat());
          await this.repo.rawStore().put('settings', merged);
          await this.repo.rawStore().put('settings', buildFogCellsRecord(day.id, merged.points));
          const addedCount = merged.points.length - beforeCount;
          let msg = addedCount + (addedCount === 1 ? ' point' : ' points') + ' added.';
          if (parsed.skipped > 0) {
            msg += ' ' + parsed.skipped + ' skipped.';
          }
          flashNotice(msg);
          await this.render();
        })();
      });
    }
    const decksEl = this.root.querySelector('#today-decks');
    if (decksEl) {
      // Group trip votes on the branch options, recorded as the acting
      // companion. Solo trips simply have no votes and no tallies.
      const votes = await this.repo.listVotes(tripId);
      if (seq !== this.renderSeq) return;
      const companions = await this.repo.listCompanions(tripId);
      if (seq !== this.renderSeq) return;
      const acting = this.actingCompanionId(companions);
      for (const branch of branches) {
        // A branch slot's deck is the branch itself: its candidates are
        // the branch's own options, never the day's unplaced bench
        // Ideas, and placing one selects that option.
        const deck = branchDeckInput(items, branch);
        const slot = document.createElement('div');
        slot.className = 'decks__branch';
        decksEl.appendChild(slot);
        this.mounts.push(
          mountBranchFork(slot, {
            label: branch.label,
            options: deck.candidates,
            chosenId: deck.placed?.id ?? null,
            tallies: branchDeckTallies(votes, branch, deck.candidates),
            onVote: (candidateId: string, choice: VoteChoice) => {
              void (async () => {
                const candidate = deck.candidates.find((i) => i.id === candidateId);
                if (!candidate) return;
                const subjectId = branchVoteSubjectId(branch, candidate);
                if (!subjectId) return;
                await this.repo.castVote({
                  id: newId('vote'),
                  tripId,
                  subjectKind: 'branchOption',
                  subjectId,
                  companionId: acting,
                  choice,
                  atISO: new Date().toISOString(),
                });
                await this.render();
              })();
            },
            onChoose: (candidateId: string) => {
              void (async () => {
                const candidate = deck.candidates.find((i) => i.id === candidateId);
                if (!candidate) return;
                const next = branchAfterPlacement(branch, candidate);
                if (!next) return;
                await this.repo.saveBranch(next);
                await this.repo.logEvent(trip.id, candidate.id, 'promoted', 'Placed from the swap deck');
                await this.render();
              })();
            },
          }),
        );
      }

      // Ideas deck (fix/bench-ideas-deck-placement): the gap
      // clouds advertise the day's unplaced bench ideas and their
      // Ideas action scrolls here. The branch decks above cannot
      // place those ideas (their candidates are the branch's own
      // options). This deck surfaces the same benchIdeas the journey
      // passed as gapIdeas, so the traveler can place one into the
      // day's largest open gap from the same surface the action
      // points at. With no unplaced bench ideas the deck is not
      // mounted at all.
      //
      // The ranked benchIdeas can also carry the synthetic home
      // base candidate (its id ends '#home-base', see core/bench):
      // a cloud suggestion derived from the day's lodging, never a
      // bench item record. It is filtered out here so it can never
      // be saved as a placed anchor.
      const deckBenchIdeas = benchIdeas.filter((i) => !i.id.endsWith('#home-base'));
      if (deckBenchIdeas.length > 0) {
        const gaps = gapsForDay(day, visible, now);
        const bestGap = benchRankingGap(gaps);
        const benchGapMinutes = bestGap ? bestGap.minutes : 60;
        const benchSlot = document.createElement('div');
        decksEl.appendChild(benchSlot);
        const ideaDayLabel = day.date === todayIso() ? 'today' : dateLabel(day.date);
        const freeSlot = document.createElement('div');
        benchSlot.before(freeSlot);
        const addIdea = (candidateId: string): void => {
              void (async () => {
                const candidate = deckBenchIdeas.find((i) => i.id === candidateId);
                if (!candidate) return;
                // Place the bench idea into the day's largest gap as
                // an anchor: its start is the gap's start, its end
                // derived from its duration (or the bench default).
                const gap = bestGap ?? { startMin: now, endMin: now + benchGapMinutes, minutes: benchGapMinutes };
                const duration = candidate.durationMin ?? DEFAULT_BENCH_DURATION_MIN;
                const placed: Item = {
                  ...candidate,
                  kind: 'anchor',
                  startMin: gap.startMin,
                  endMin: gap.startMin + duration,
                };
                await this.repo.saveItem(placed);
                await this.repo.logEvent(trip.id, candidate.id, 'promoted', 'Placed from the bench ideas deck');
                await this.render();
              })();
        };
        this.mounts.push(
          mountFreeTime(freeSlot, { dayLabel: ideaDayLabel, candidates: deckBenchIdeas, onAdd: addIdea }),
        );
        this.mounts.push(
          mountIdeaList(benchSlot, {
            dayLabel: ideaDayLabel,
            candidates: deckBenchIdeas,
            gapMinutes: benchGapMinutes,
            onAdd: addIdea,
          }),
        );
      }
    }
    // Tomorrow's pack and verified bundle, assembled once: the pack
    // card shows the manifest, and the evening recap's Ready for
    // tomorrow section reads the same bundle's counts, so the two
    // cards can never disagree about what is saved for offline.
    const dayIndex = days.findIndex((d) => d.id === day.id);
    const nextDay = dayIndex >= 0 ? days[dayIndex + 1] : undefined;
    // Overnight prep: from the evening on, warm tomorrow's walking legs so the step guide works offline.
    if (nextDay && now >= 19 * 60 && day.date === todayIso()) void this.prefetchDayLegs(nextDay, await this.repo.listTripItems(tripId));
    let nextPack: ReturnType<typeof buildTomorrowPack> | null = null;
    let nextBundle: Awaited<ReturnType<typeof prepareTomorrowBundle>> | null = null;
    // Tomorrow's items and branches, kept beside the pack: the evening
    // recap's money reconciliation and first decision prompt read the
    // same records, so the recap and the pack can never disagree.
    let nextItems: Item[] = [];
    let nextBranches: Branch[] = [];
    if (nextDay) {
      nextItems = await this.repo.listItems(nextDay.id);
      if (seq !== this.renderSeq) return;
      nextBranches = await this.repo.listBranches(nextDay.id);
      if (seq !== this.renderSeq) return;
      nextPack = buildTomorrowPack({
        day: nextDay,
        items: nextItems,
        checks: allChecks,
        documentIds: [],
        branches: nextBranches,
        // Datetime check deadlines are read on the traveler's own
        // calendar, not UTC's.
        timeZone: deviceZone() ?? undefined,
      });
      // Assemble and verify tomorrow's offline bundle: the pack's
      // ticket documents and the day's item photos, all already in the
      // local vault, checked blob by blob so the manifest is true.
      const nextPhotos = (await this.repo.listPhotosForTrip(tripId)).filter(
        (p) => p.dayId === nextDay.id,
      );
      if (seq !== this.renderSeq) return;
      nextBundle = await prepareTomorrowBundle({
        pack: nextPack,
        tripId,
        vault: this.vault,
        photos: nextPhotos,
      });
      if (seq !== this.renderSeq) return;
    }
    // Evening before resolution and its swap, shared by the pack card
    // and the evening recap's tomorrow decision prompt: both surfaces
    // settle a branch through the same core path, so they can never
    // apply different semantics to the same tap.
    const branchUndoKey = (dayId: string, branchId: string): string =>
      tripId + '|' + dayId + '|' + branchId;
    const resolveTomorrowBranch = (branchId: string, optionId: string): void => {
      if (!nextDay) return;
      const targetDay = nextDay;
      // A double click on a stale card must not double log: claim the
      // branch synchronously, then re read it fresh from the repo at
      // click time (the captured branch object is never mutated by a
      // resolve, so guarding on it alone lets the second click through).
      if (this.packResolveInFlight.has(branchId)) return;
      this.packResolveInFlight.add(branchId);
      void (async () => {
        try {
          const freshBranches = await this.repo.listBranches(targetDay.id);
          const branch = freshUnresolvedBranch(freshBranches, branchId);
          if (!branch) {
            await this.render();
            return;
          }
          const freshItems = await this.repo.listItems(targetDay.id);
          const events = await this.repo.listEvents(tripId);
          const resolution = resolveBranch(branch, optionId, freshItems, events);
          await this.repo.saveBranch({
            ...branch,
            ...resolution.branchPatch.changes,
          });
          for (const patch of resolution.itemPatches) {
            const target = freshItems.find((i) => i.id === patch.itemId);
            if (target) await this.repo.saveItem({ ...target, ...patch.changes });
          }
          for (const event of resolution.events) {
            await this.repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
          }
          // The resolution's exact undo record, kept for a later swap.
          this.branchResolutionUndo.set(
            branchUndoKey(targetDay.id, branchId),
            resolution.undo,
          );
          const notice = flaggedBookingsNotice(resolution.flaggedBookings);
          this.packFlaggedNotice = notice
            ? { tripId, dayId: targetDay.id, line: notice }
            : null;
          await this.render();
        } finally {
          this.packResolveInFlight.delete(branchId);
        }
      })();
    };
    const swapTomorrowBranch = (branchId: string, optionId: string): void => {
      if (!nextDay) return;
      const targetDay = nextDay;
      if (this.packResolveInFlight.has(branchId)) return;
      this.packResolveInFlight.add(branchId);
      void (async () => {
        try {
          const freshBranches = await this.repo.listBranches(targetDay.id);
          const branch = freshBranches.find((b) => b.id === branchId) ?? null;
          if (!branch || branch.selectedOptionId === null) {
            await this.render();
            return;
          }
          const freshItems = await this.repo.listItems(targetDay.id);
          const events = await this.repo.listEvents(tripId);
          // fix/zone-frame-action-clocks: compute the date and minute
          // in the target day's zone, not the device frame, so the
          // swap's start gate reads against the day's own times.
          const swapInstant = new Date();
          const swapDayZone = dayZoneFor(targetDay, freshItems, trip.destinations);
          const swapPlaceLocal = swapDayZone ? utcToLocalInZone(swapDayZone, swapInstant) : null;
          const swapNowDateISO = swapPlaceLocal ? swapPlaceLocal.dateIso : todayIso();
          const swapNowMin = swapPlaceLocal ? swapPlaceLocal.minutes : nowMinutes();
          const result = swapBranchResolution(
            targetDay,
            branch,
            optionId,
            freshItems,
            events,
            this.branchResolutionUndo.get(branchUndoKey(targetDay.id, branchId)) ?? null,
            {
              nowDateISO: swapNowDateISO,
              nowMin: swapNowMin,
              atISO: new Date().toISOString(),
            },
          );
          if (!result.ok) {
            // Surface the refusal reason: it is kept for the re
            // rendered recap prompt and the pack notice, so the tap
            // visibly explains itself instead of silently re rendering.
            this.branchSwapNotice = { tripId, dayId: targetDay.id, branchId, line: result.reason };
            this.packFlaggedNotice = { tripId, dayId: targetDay.id, line: result.reason };
            await this.render();
            return;
          }
          if (
            this.branchSwapNotice &&
            this.branchSwapNotice.tripId === tripId &&
            this.branchSwapNotice.dayId === targetDay.id &&
            this.branchSwapNotice.branchId === branchId
          ) {
            this.branchSwapNotice = null;
          }
          const resolution = result.resolution;
          await this.repo.saveBranch({
            ...branch,
            ...resolution.branchPatch.changes,
          });
          for (const patch of resolution.itemPatches) {
            const target = freshItems.find((i) => i.id === patch.itemId);
            if (target) await this.repo.saveItem({ ...target, ...patch.changes });
          }
          for (const event of resolution.events) {
            await this.repo.logEvent(event.tripId, event.itemId, event.type, event.detail);
          }
          // The swap's own undo record replaces the resolution's, so
          // the swap can itself be swapped back exactly.
          this.branchResolutionUndo.set(
            branchUndoKey(targetDay.id, branchId),
            resolution.undo,
          );
          const notice = flaggedBookingsNotice(resolution.flaggedBookings);
          if (notice) {
            this.packFlaggedNotice = { tripId, dayId: targetDay.id, line: notice };
          } else if (resolution.skipped.length > 0) {
            this.packFlaggedNotice = {
              tripId,
              dayId: targetDay.id,
              line: 'Some items changed since the resolution and were left as they are.',
            };
          } else {
            this.packFlaggedNotice = null;
          }
          await this.render();
        } finally {
          this.packResolveInFlight.delete(branchId);
        }
      })();
    };
    const filmHost = this.root.querySelector('#today-film');
    if (filmHost && !isTripPlaceholder && now >= 12 * 60) {
      const film = filmRollCard(filmRollFor(items.filter((i) => i.dayId === day.id)), { dateLabel: dateLabel(day.date), city: cityForDay(day, items)?.city ?? null });
      if (film) filmHost.replaceChildren(film);
    }
    const recapEl = this.root.querySelector('#today-recap');
    if (recapEl && !isTripPlaceholder) {
      const tripItems = await this.repo.listTripItems(tripId);
      const recapRecord = await this.repo.getRecap(tripId, day.id);
      const dayPhotos = await this.repo.listPhotosForDay(day.id);
      if (seq !== this.renderSeq) return;
      const recap = buildDayRecap({
        day,
        items: tripItems,
        events: [],
        checks: allChecks,
        record: recapRecord,
        photos: dayPhotos,
      });
      // Photo bytes live in the vault; resolve an object URL per photo
      // for the card, revoked when the view is destroyed. A photo that
      // cannot be read is offered by name, never as a broken image.
      const recapPhotoUrls: string[] = [];
      const recapPhotos: { id: string; name: string; url: string | null }[] = [];
      for (const photo of dayPhotos) {
        let url: string | null = null;
        if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          try {
            const blob = await openPhoto(this.vault, photo);
            url = URL.createObjectURL(blob);
            recapPhotoUrls.push(url);
          } catch {
            url = null;
          }
        }
        recapPhotos.push({ id: photo.id, name: photo.name, url });
      }
      if (seq !== this.renderSeq) {
        for (const url of recapPhotoUrls) URL.revokeObjectURL(url);
        return;
      }
      if (recapPhotoUrls.length > 0) {
        const urls = [...recapPhotoUrls];
        this.mounts.push({
          destroy: () => {
            for (const url of urls) URL.revokeObjectURL(url);
          },
        });
      }
      // Ready for tomorrow, folded into the recap: the same verified
      // bundle the pack card shows, tomorrow's due checks, and
      // tomorrow's first commitment, derived in core/readiness-next.
      const readiness = await buildReadinessNextForTomorrow(
        this.repo,
        {
          trip,
          days,
          items: tripItems,
          checks: allChecks,
          bundle: nextBundle,
          now: new Date().toISOString(),
          currentDayId: day.id,
          timeZone: deviceZone() ?? undefined,
        },
        // Tomorrow's day, not today: the readiness branches are
        // loaded for this day inside the assembly, while the
        // branches loaded above stay today's, for the Now mount.
        nextDay,
      );
      if (seq !== this.renderSeq) return;
      // Offline contract for tomorrow, folded into the same recap
      // mount: tonight's stay and tomorrow's first booking from the
      // trip state, the same verified bundle, and the bundled phrase
      // pack and emergency numbers for tomorrow's country.
      const tomorrowCity = nextDay ? (cityForDay(nextDay, tripItems)?.city ?? null) : null;
      const tomorrowContent = tomorrowCity ? contentForPlace(tomorrowCity) : null;
      const offlineContract = buildOfflineContract({
        trip,
        days,
        items: tripItems,
        checks: allChecks,
        bundle: nextBundle,
        phrasePack: tomorrowCity ? phrasesForPlace(tomorrowCity) : null,
        phrasePackNeeded: tomorrowCity ? !isHomePlace(tomorrowCity) : true,
        emergency: tomorrowContent
          ? { country: tomorrowContent.country, numbers: tomorrowContent.emergency }
          : null,
        now: new Date().toISOString(),
        currentDayId: day.id,
      });
      // Recap money reconciliation: spent today from the rollup, and
      // the balances still due on tomorrow's bookings. No day plan
      // figure exists, so no over or under is shown.
      // fix/zone-frame-action-clocks: use the zone-correct `now`
      // already derived by renderToday, not the device-frame
      // nowMinutes(). The `now` variable above was computed in the
      // day's place zone, matching renderToday's own policy.
      const recapMoney = buildRecapMoney({
        day,
        items: tripItems,
        // Spent so far, not the whole day's prices: a future item's
        // price is not spent until its time comes or it is done.
        nowMin: now,
        tomorrowDay: nextDay ?? null,
        // The due side pool is the trip's items, not tomorrow's day
        // items: a stay recorded on an earlier day whose check in is
        // tomorrow counts (core dedupes by id, so nothing counts
        // twice), and a day filtered list would never see it.
        tomorrowItems: tripItems,
      });
      // Tomorrow's first decision, resolved or not. The prompt reads
      // its start gate over the restored member set rebuilt from the
      // undo records on hand, the same gate the swap enforces. A
      // resolved branch with no exact undo record on hand for its
      // current selection is not offered as reversible: the swap
      // could not restore exactly what the resolution changed. The
      // stored record counts only while its chosenOptionId still
      // matches the branch's current selection.
      //
      // fix/zone-frame-action-clocks: compute the date and minute in
      // the target day's (tomorrow's) zone for the prompt's start
      // gate, not the device frame. When no zone resolves, the device
      // frame stands.
      const promptInstant = new Date();
      const promptDayZone = nextDay
        ? dayZoneFor(nextDay, nextItems, trip.destinations)
        : null;
      const promptPlaceLocal = promptDayZone
        ? utcToLocalInZone(promptDayZone, promptInstant)
        : null;
      const promptDateISO = promptPlaceLocal ? promptPlaceLocal.dateIso : todayIso();
      const promptMin = promptPlaceLocal ? promptPlaceLocal.minutes : nowMinutes();
      const rawPrompt = nextDay
        ? firstBranchPrompt(nextDay, nextBranches, nextItems, {
            dateISO: promptDateISO,
            min: promptMin,
          }, [...this.branchResolutionUndo.values()])
        : null;
      const storedUndo =
        rawPrompt && nextDay
          ? this.branchResolutionUndo.get(branchUndoKey(nextDay.id, rawPrompt.branchId))
          : undefined;
      const hasMatchingUndo =
        storedUndo !== undefined && storedUndo.chosenOptionId === rawPrompt?.selectedOptionId;
      const noRecordDecision =
        rawPrompt && rawPrompt.resolved && rawPrompt.reversible && !hasMatchingUndo
          ? {
              ...rawPrompt,
              reversible: false,
              refusalReason:
                'No exact undo record for this resolution is available, so what it changed is not on hand to restore exactly.',
            }
          : rawPrompt;
      // A refused swap's reason, when it names this branch, replaces
      // the prompt's own state on this render: it is the freshest
      // word on why this branch cannot be swapped.
      const tomorrowDecision =
        noRecordDecision &&
        this.branchSwapNotice &&
        this.branchSwapNotice.tripId === tripId &&
        nextDay &&
        this.branchSwapNotice.dayId === nextDay.id &&
        this.branchSwapNotice.branchId === noRecordDecision.branchId
          ? {
              ...noRecordDecision,
              reversible: false,
              refusalReason: this.branchSwapNotice.line,
            }
          : noRecordDecision;
      this.mounts.push(
        mountEveningRecap(recapEl as HTMLElement, {
          recap,
          line: recapLine(recap, { inProgress: recapInProgress(recap) }),
          doneTitles: authoredDayOrder(
            tripItems.filter((i) => i.dayId === day.id && i.status === 'done'),
          ).map((i) => i.title),
          onShare: (text) => {
            void (async () => {
              const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
              try {
                if (typeof nav.share === 'function') await nav.share({ text });
                else await navigator.clipboard.writeText(text);
              } catch {
                // The share sheet was closed: nothing to do.
              }
            })();
          },
          photos: recapPhotos,
          readiness,
          offlineContract,
          onDownloadTonight: () => {
            void (async () => {
              // Download tonight: run the existing bundle
              // preparation for tomorrow again, then re render so
              // the contract is rebuilt from the fresh manifest and
              // shows "Tomorrow is ready offline" or names the
              // misses, exactly as the manifest does.
              if (nextDay && nextPack) {
                const freshPhotos = (await this.repo.listPhotosForTrip(tripId)).filter(
                  (p) => p.dayId === nextDay.id,
                );
                await prepareTomorrowBundle({
                  pack: nextPack,
                  tripId,
                  vault: this.vault,
                  photos: freshPhotos,
                });
              }
              await this.render();
            })();
          },
          money: recapMoney,
          // Fog of war: the day's walked distance from its track.
          walkedKm:
            dayTrackRecord && dayTrackRecord.points.length > 1
              ? trackDistanceKm(dayTrackRecord.points)
              : undefined,
          // Fog upgrade: background capture includes transit and
          // driving, so a day whose movement was not walking reads
          // as a recorded route here, never as a walk.
          walkedLabel:
            dayTrackRecord && dayTrackRecord.points.length > 1 && !isDayWalking(dayTrackRecord.points)
              ? 'Recorded route'
              : undefined,
          tomorrowDecision,
          onSwapTomorrowDecision: swapTomorrowBranch,
          onResolveTomorrowDecision: resolveTomorrowBranch,
          onSaveJournal: (line: string) => {
            void (async () => {
              await this.repo.setRecapJournalLine(
                tripId,
                day.id,
                line,
                AUTHOR,
                new Date().toISOString(),
              );
              await this.render();
            })();
          },
          onPickPhoto: (photoId: string) => {
            void (async () => {
              await this.repo.setRecapPhoto(
                tripId,
                day.id,
                photoId,
                AUTHOR,
                new Date().toISOString(),
              );
              await this.render();
            })();
          },
        }),
      );
    }
    const packEl = this.root.querySelector('#today-pack');
    if (packEl && nextDay && nextPack && nextBundle && !isTripPlaceholder) {
      this.mounts.push(
        mountTomorrowPack(packEl as HTMLElement, {
          pack: nextPack,
          summary: packSummary(nextPack),
          bundle: nextBundle,
          flaggedNotice:
            this.packFlaggedNotice &&
            this.packFlaggedNotice.tripId === tripId &&
            this.packFlaggedNotice.dayId === nextDay.id
              ? this.packFlaggedNotice.line
              : null,
          // Evening before resolution: the pack's Resolve is a commit,
          // distinct from Plan's branch-select, which is a reversible
          // selection that writes selectedOptionId only. This applies
          // core resolveBranch through the repo: the pack settles the
          // choice, the losing option's anchors are demoted to the
          // bench (Ideas) with duration preserved and logged, and a
          // booking on the losing side stays and is flagged, never
          // demoted or deleted; flagged bookings surface in the pack
          // area through packFlaggedNotice.
          onResolveBranch: resolveTomorrowBranch,
        }),
      );
    }
    // Tonight near you: one mount. The card itself decides whether it
    // exists: with the shipped empty provider registry it renders
    // nothing, and it renders only candidates that survive the filter.
    const tonightEl = this.root.querySelector('#today-tonight');
    if (tonightEl && !isTripPlaceholder) {
      this.mounts.push(
        mountTonightCard(tonightEl as HTMLElement, {
          place: cityForDay(day, items)?.city ?? day.title,
          dateISO: day.date,
          days,
          items,
          bench: items.filter((i) => i.kind === 'bench'),
        }),
      );
    }
    // Lock screen lifeline: one mount. The night before is when a
    // traveler sets tomorrow's wallpaper, so the lifeline offered
    // here is tomorrow's day when the trip has one, and the day on
    // show otherwise (the last day has no tomorrow to prepare for).
    const lifelineEl = this.root.querySelector('#today-lifeline');
    if (lifelineEl) {
      const lifelineDay = nextDay ?? day;
      const lifelineData = buildLifeline({ trip, day: lifelineDay, days, items: tripItems });
      this.mounts.push(
        mountLifeline(lifelineEl as HTMLElement, {
          lifeline: lifelineData,
          day: lifelineDay,
        }),
      );
      // Wallpaper controls beside the Lifeline card, Android only.
      // On non-Android platforms neither the button nor the toggle
      // renders: the button would be a silent no-op, and the toggle
      // would enqueue work that never runs. Capacitor.getPlatform()
      // is already imported in app.ts.
      if (Capacitor.getPlatform() === 'android') {
        const wallpaperControls = document.createElement('div');
        wallpaperControls.className = 'lifeline-wallpaper';
        wallpaperControls.innerHTML =
          '<button type="button" class="btn-secondary" data-action="set-wallpaper">Set as wallpaper</button>' +
          '<label class="lifeline-wallpaper__daily"><input type="checkbox" data-action="wallpaper-daily"> Update my lock screen daily</label>';
        const setBtn = wallpaperControls.querySelector('[data-action="set-wallpaper"]') as HTMLButtonElement;
        setBtn.addEventListener('click', () => {
          void (async () => {
            setBtn.disabled = true;
            setBtn.textContent = 'Setting wallpaper\u2026';
            const { setWallpaper } = await import('../services/wallpaper');
            const result = await setWallpaper(lifelineData);
            setBtn.disabled = false;
            setBtn.textContent = 'Set as wallpaper';
            const outcome = document.createElement('p');
            outcome.className = 'lifeline-wallpaper__outcome muted';
            outcome.textContent = result.message;
            // Replace any previous outcome line.
            const prev = wallpaperControls.querySelector('.lifeline-wallpaper__outcome');
            if (prev) prev.remove();
            wallpaperControls.appendChild(outcome);
          })();
        });
        // Daily auto-update toggle.
        const dailyCheck = wallpaperControls.querySelector('[data-action="wallpaper-daily"]') as HTMLInputElement;
        void (async () => {
          const record = await this.repo.rawStore().get<{ id: string; enabled?: boolean }>('settings', 'lifeline-wallpaper');
          dailyCheck.checked = record?.enabled === true;
        })();
        dailyCheck.addEventListener('change', () => {
          void (async () => {
            const enabled = dailyCheck.checked;
            await this.repo.rawStore().put('settings', { id: 'lifeline-wallpaper', enabled });
            if (enabled) {
              const { enableAutoWallpaper } = await import('../services/wallpaper');
              await enableAutoWallpaper();
            } else {
              const { disableAutoWallpaper } = await import('../services/wallpaper');
              await disableAutoWallpaper();
            }
          })();
        });
        (lifelineEl as HTMLElement).appendChild(wallpaperControls);
      }
    }
    const compassEl = this.root.querySelector('#today-compass') as HTMLElement | null;
    if (compassEl) {
      const stayNow = stayPresenceForDay(day, days, tripItems)[0];
      mountPointHome(compassEl, tripPhase(trip, new Date().toISOString()) !== 'after' && stayNow?.item.coords ? { name: stayNow.propertyName, coords: stayNow.item.coords } : null);
    }
    // Just in time cards, under the Next card: at most two, each naming
    // why it appeared, each dismissible for good.
    const jitEl = this.root.querySelector('#today-jit');
    if (jitEl) {
      const tripItems = await this.repo.listTripItems(tripId);
      const dismissed = await this.repo.listJitDismissed(tripId);
      if (seq !== this.renderSeq) return;
      const entryWindowDays: Record<string, number> = {};
      for (const c of allChecks) {
        if (c.generated && c.sourceRef) {
          const rule = ENTRY_RULES.find((r) => r.id === c.sourceRef);
          if (rule) entryWindowDays[c.id] = rule.windowDays;
        }
      }
      const cards = evaluateJit({
        trip,
        days,
        items: tripItems,
        checks: allChecks,
        branches,
        currentDayId: day.id,
        nowMin: now,
        todayDate: today,
        cityNotes: this.cityNotes(days, tripItems),
        dismissed,
        entryWindowDays,
      });
      jitEl.innerHTML = cards
        .map(
          (card) =>
            '<article class="jit-card jit-card--' +
            card.kind +
            '"><h3>' +
            esc(card.title) +
            '</h3><p>' +
            esc(card.body) +
            '</p><p class="muted">' +
            esc(card.why) +
            '</p><p><button type="button" data-jit-dismiss="' +
            esc(card.dedupeKey) +
            '">Dismiss</button></p></article>',
        )
        .join('');
      jitEl.querySelectorAll('[data-jit-dismiss]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = (btn as HTMLElement).dataset.jitDismiss;
          if (!key) return;
          void (async () => {
            await this.repo.dismissJitCard(tripId, key);
            await this.render();
          })();
        });
      });
    }
    // Weather swap proposals: an adverse forecast for this day
    // proposes swapping an outdoor anchor for an indoor bench idea
    // that fits the same slot, through the change review. Never
    // proposed for a past day. Applying and undoing go through
    // services/apply-weather-swap.ts; the applied state renders
    // here with its undo, like the disruption applied state.
    const weatherSwapEl = this.root.querySelector('#today-weather-swap');
    if (weatherSwapEl) {
      const host = weatherSwapEl as HTMLElement;
      const appliedHere =
        this.weatherSwapUndo !== null &&
        this.weatherSwapUndo.tripId === trip.id &&
        this.weatherSwapUndo.dayId === day.id;
      if (appliedHere && this.weatherSwapAppliedReview) {
        const appliedBox = document.createElement('div');
        appliedBox.className = 'weather-swap__applied';
        appliedBox.appendChild(
          renderChangeReview(this.weatherSwapAppliedReview, {
            applied: true,
            onUndo: () => {
              void (async () => {
                const pending = this.weatherSwapUndo;
                if (!pending) return;
                const outcome = await undoWeatherSwap(this.repo, pending.undo);
                // A swap the undo skipped (an item edited since)
                // is named in the day's notice, never presented as
                // a clean undo that did nothing.
                this.setUndoSkipNotice(
                  pending.tripId,
                  pending.dayId,
                  'The weather swap',
                  outcome,
                  new Map([
                    [pending.undo.outdoorBefore.id, pending.undo.outdoorBefore.title],
                    [
                      pending.undo.alternativeBefore.id,
                      pending.undo.alternativeBefore.title,
                    ],
                  ]),
                );
                this.weatherSwapUndo = null;
                this.weatherSwapAppliedReview = null;
                await this.render();
              })();
            },
            undoLabel: 'Undo weather swap',
            onSeeOnDay: (itemId) => {
              markChangedItem(this.root, itemId);
            },
          }),
        );
        host.appendChild(appliedBox);
      } else if (day.date >= today) {
        const place = cityForDay(day, items)?.city ?? null;
        if (place) {
          const forecast = await this.forecast.forecastFor(place, day.date);
          if (seq !== this.renderSeq) return;
          if (forecast) {
            // The branch visible day only, like the behind schedule
            // mount above: an item on an unchosen branch option is
            // not part of the plan the traveler is living, so it is
            // never proposed for a swap.
            const proposals = planWeatherSwaps({ day, items: visible, forecast });
            if (proposals.length > 0) {
              const renderProposals = (): void => {
                host.replaceChildren();
                for (const proposal of proposals) {
                  const card = document.createElement('article');
                  card.className = 'weather-swap-card';
                  const line = document.createElement('p');
                  line.textContent = proposal.line;
                  card.appendChild(line);
                  const reviewBtn = document.createElement('button');
                  reviewBtn.type = 'button';
                  reviewBtn.className = 'btn-secondary';
                  reviewBtn.textContent = 'Review swap';
                  reviewBtn.addEventListener('click', () => {
                    const review = buildWeatherSwapReview({ proposal });
                    host.replaceChildren();
                    host.appendChild(
                      renderChangeReview(review, {
                        onApply: () => {
                          // fix/apply-actions-double-submit: claim
                          // synchronously so a double tap cannot apply
                          // the same weather swap twice.
                          if (this.weatherSwapApplyInFlight) return;
                          this.weatherSwapApplyInFlight = true;
                          void (async () => {
                            try {
                              const undo = await applyWeatherSwap(this.repo, proposal);
                              this.weatherSwapUndo = { tripId: trip.id, dayId: day.id, undo };
                              this.weatherSwapAppliedReview = review;
                              await this.render();
                            } finally {
                              this.weatherSwapApplyInFlight = false;
                            }
                          })();
                        },
                        onCancel: () => renderProposals(),
                      }),
                    );
                  });
                  const actions = document.createElement('p');
                  actions.appendChild(reviewBtn);
                  card.appendChild(actions);
                  host.appendChild(card);
                }
              };
              renderProposals();
            }
          }
        }
      }
    }
  }

  // City notes for the just in time place trigger, built from the phrase
  // packs already in the app: a city with no pack gets no note, so no
  // card fires for it.
  private cityNotes(days: Day[], items: Item[]): Record<string, JitCityNote> {
    const notes: Record<string, JitCityNote> = {};
    for (const day of days) {
      const found = cityForDay(day, items);
      if (!found || notes[found.city]) continue;
      const pack = phrasesForPlace(found.city);
      if (!pack) continue;
      const firstWords = [pack.categories.greetings?.[0], pack.categories.thanks?.[0]]
        .filter((p) => p !== undefined)
        .map((p) => p.en + ': ' + p.local)
        .join(' · ');
      notes[found.city] = {
        title: 'First day in ' + found.city,
        body:
          'A few first words in ' +
          pack.language +
          (firstWords ? ': ' + firstWords : '') +
          '. The full phrase pack is in Essentials.',
      };
    }
    return notes;
  }

  // ---------- Wrapped view ----------

  private async renderPassportBook(): Promise<void> {
    const trips = await this.repo.listTrips();
    const inputs = await Promise.all(
      trips.map(async (t) => ({ days: await this.repo.listDays(t.id), items: await this.repo.listTripItems(t.id) })),
    );
    const collection = collectPassport(inputs, todayIso());
    this.root.innerHTML =
      '<header><a href="#/">Back to trips</a><h1>Your passport</h1></header><main><div id="passport-mount"></div></main>';
    this.root.querySelector('#passport-mount')?.appendChild(passportCollectionView(collection));
  }

  private async renderWrapped(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const events = await this.repo.listEvents(tripId);
    const checks = await this.repo.listChecks(tripId);
    const photos = await this.repo.listPhotosForTrip(tripId);
    const stats = buildWrapped({ trip, days, items, events, checks, photos, nowISO: todayIso() });
    const wrappedCarbon = tripCarbonTotal(items, tripId);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.wrapped +
      '</h1></header><main><div id="wrapped-mount"></div></main>' +
      this.tabBar(trip.id, 'trip');
    const el = this.root.querySelector('#wrapped-mount');
    if (el) {
      this.mounts.push(
        mountWrapped(el as HTMLElement, {
          stats,
          lines: [...wrappedLines(stats), ...(wrappedCarbon.totalKg > 0 ? ['Flights on this trip produced about ' + String(wrappedCarbon.totalKg) + ' kg of CO2e.'] : [])],
          tripTitle: trip.title,
          // The poster is a keepsake: its date span carries the year.
          dateSpan:
            dateLabelWithYear(trip.startDate) + ' to ' + dateLabelWithYear(trip.endDate),
        }),
      );
    }
  }

  // ---------- Album view ----------

  // The end of trip book: the traveler's photos in front, openly
  // licensed place photography as backgrounds where their shots are
  // thin, captions from the itinerary itself. Backgrounds come only
  // from the shipped license ledger (src/data/license-ledger.ts), one
  // verified Wikimedia Commons entry per catalog city: a place with
  // no ledger entry gets no background and the album says why, rather
  // than borrowing an image it has no license for.
  private async renderAlbum(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const branchLists = await Promise.all(days.map((d) => this.repo.listBranches(d.id)));
    const photos = await this.repo.listPhotosForTrip(tripId);
    const recapRecords = await this.repo.listRecaps(tripId);
    const events = await this.repo.listEvents(tripId);
    const checks = await this.repo.listChecks(tripId);
    const photosByDay = new Map<string, typeof photos>();
    for (const photo of photos) {
      const list = photosByDay.get(photo.dayId) ?? [];
      list.push(photo);
      photosByDay.set(photo.dayId, list);
    }
    const album = buildAlbum(trip, days, items, photos, LICENSE_LEDGER, {
      includePrivate: this.albumIncludePrivate,
      branches: branchLists.flat(),
      // Each day's evening recap contributes its journal line and its
      // picked photo to the day's page, through the same validated
      // recap output the Today card renders.
      recaps: days.map((d) => {
        const recap = buildDayRecap({
          day: d,
          items,
          events,
          checks,
          record: recapRecords.find((r) => r.dayId === d.id) ?? null,
          photos: photosByDay.get(d.id) ?? [],
        });
        return {
          dayId: d.id,
          journalLine: recap.journalLine,
          recapPhotoId: recap.recapPhotoId,
        };
      }),
    });
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.album +
      '</h1></header><main>' +
      '<p class="album-toggle"><label class="settings-toggle"><input type="checkbox" class="switch" id="album-private"' +
      (this.albumIncludePrivate ? ' checked' : '') +
      ' /> Include private items and their photos</label></p>' +
      '<div id="album-mount"></div></main>' +
      this.tabBar(trip.id, 'trip');
    const toggle = this.root.querySelector('#album-private') as HTMLInputElement | null;
    toggle?.addEventListener('change', () => {
      this.albumIncludePrivate = toggle.checked;
      void this.render();
    });
    const el = this.root.querySelector('#album-mount');
    if (!el) return;
    // Photo bytes live in the vault; resolve an object URL per photo
    // for the book, revoked when the view is destroyed. A photo that
    // cannot be read renders as its name, never a broken book.
    const seq = this.renderSeq;
    const photoUrls: Record<string, string> = {};
    const photoNames: Record<string, string> = {};
    const photoCredits: Record<string, string> = {};
    for (const photo of photos) {
      photoNames[photo.id] = photo.name;
      if (photo.credit) photoCredits[photo.id] = photo.credit + (photo.license ? ' \u00B7 ' + photo.license : '');
    }
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      for (const photo of photos) {
        try {
          const blob = await openPhoto(this.vault, photo);
          photoUrls[photo.id] = URL.createObjectURL(blob);
        } catch {
          // The name only rendering in the view covers this photo.
        }
      }
    }
    if (seq !== this.renderSeq) {
      for (const url of Object.values(photoUrls)) URL.revokeObjectURL(url);
      return;
    }
    this.mounts.push(mountAlbum(el as HTMLElement, { album, photoUrls, photoNames, photoCredits }));
    const urls = Object.values(photoUrls);
    if (urls.length > 0) {
      this.mounts.push({
        destroy: () => {
          for (const url of urls) URL.revokeObjectURL(url);
        },
      });
    }
  }

  // ---------- Trip book ----------

  private bookPrivateNotes = false;
  private bookPaper: 'letter' | 'a4' = (typeof navigator !== 'undefined' && /^en-US/i.test(navigator.language)) ? 'letter' : 'a4';

  // A keepsake built from the plan: cover, a page per day, postcards, awards. Printable (or
  // saved as a PDF from the print dialog). Private notes stay out unless the traveler asks.
  private async renderTripBook(tripId: string): Promise<void> {
    cleanupBookPageUrls();
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const nowDate = new Date();
    const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    const nowMs = nowDate.getTime();
    // Keepsake inputs per day, all read from what is already on the device: the day's photo
    // records, the last good forecast for the day's city, and the traveler's one line from
    // the day's recap record. Nothing is fetched for a past day.
    const ctxPerDay = new Map<string, PageForDayCtx>();
    const photosByDay = new Map<string, PhotoRecord[]>();
    for (const d of days) {
      const dayPhotos = await this.repo.listPhotosForDay(d.id);
      photosByDay.set(d.id, dayPhotos);
      const city = cityForDay(d, items.filter((i) => i.dayId === d.id))?.city ?? null;
      const recap = await this.repo.getRecap(tripId, d.id);
      const line = recap ? recap.journalLine.trim() : '';
      ctxPerDay.set(d.id, {
        dayPhotos,
        storedForecast: city ? this.forecast.lastGoodFor(city, d.date) : null,
        oneLine: line === '' ? null : line,
        nowMin,
        includePrivateNotes: this.bookPrivateNotes,
        nowMs,
        formatTemp,
      });
    }
    const book = buildTripBook(trip, days, items, { includePrivateNotes: this.bookPrivateNotes, ctxPerDay });
    // A day that is not finished keeps this plan rendering, exactly as before.
    const pageHtml = (pg: BookPage): string =>
      '<section class="trip-book__page"><h3>' + esc(dateLabel(pg.date)) + (pg.title ? ' · ' + esc(pg.title) : '') + '</h3>' +
      (pg.stops.length
        ? '<ul class="plain trip-book__stops">' + pg.stops.map((st) =>
            '<li class="trip-book__stop trip-book__stop--' + st.fate + '"><span class="trip-book__time">' + esc(st.time) + '</span><span><b>' + esc(st.title) + '</b>' +
            (st.fate === 'skipped' ? ' <span class="muted">(skipped)</span>' : '') +
            (st.note ? '<br /><span class="muted">' + esc(st.note) + '</span>' : '') + '</span></li>').join('') + '</ul>'
        : '<p class="muted">A day left open.</p>') + '</section>';
    const range = book.startDate === book.endDate ? dateLabel(book.startDate) : dateLabel(book.startDate) + ' to ' + dateLabel(book.endDate);
    this.root.innerHTML =
      '<header class="trip-book__head"><a href="#/trip/' + esc(trip.id) + '">Back to ' + esc(trip.title) + '</a><h1>Trip book</h1></header>' +
      '<main class="trip-book">' +
      '<div class="trip-book__tools"><p class="muted">Built from your plan. Print it, or choose Save as PDF in the print window.</p>' +
      '<label class="trip-book__check"><input type="checkbox" id="book-private"' + (this.bookPrivateNotes ? ' checked' : '') + ' /> Include my private notes</label>' +
      '<div class="trip-book__paper-switch">' +
      '<label><input type="radio" name="book-paper" value="letter"' + (this.bookPaper === 'letter' ? ' checked' : '') + ' /> Letter</label>' +
      '<label><input type="radio" name="book-paper" value="a4"' + (this.bookPaper === 'a4' ? ' checked' : '') + ' /> A4</label>' +
      '</div>' +
      '<button type="button" class="btn-primary" id="book-print">Print the book</button>' +
      '</div>' +
      '<section class="trip-book__cover"><h2 class="trip-book__title">' + esc(book.title) + '</h2><p>' + esc(range) + '</p>' +
      (book.cities.length ? '<p class="trip-book__cities">' + book.cities.map(esc).join(' · ') + '</p>' : '') +
      '<p class="muted">' + book.dayCount + (book.dayCount === 1 ? ' day' : ' days') + ', ' + book.stopCount + (book.stopCount === 1 ? ' plan' : ' plans') + '</p></section>' +
      '<div id="book-pages"></div>' +
      (book.postcards.length
        ? '<section class="trip-book__page"><h3>Postcards</h3><ul class="plain">' + book.postcards.map((c) => '<li><b>' + esc(c.city) + '</b> <span class="muted">' + esc(c.line) + '</span></li>').join('') + '</ul></section>'
        : '') +
      (book.awards.length
        ? '<section class="trip-book__page"><h3>Awards</h3><ul class="plain">' + book.awards.map((a) => '<li><b>' + esc(a.title) + '</b> <span class="muted">' + esc(a.detail) + '</span></li>').join('') + '</ul></section>'
        : '') +
      '<section class="trip-book__zine"><h2>Or print it as a zine</h2>' +
      '<div class="trip-book__zine-tools"><p class="muted trip-book__zine-help">One sheet, both sides. In the print window choose landscape, double-sided, flip on the short edge. Cut across the middle, fold each half at the tick marks, and nest them.</p>' +
      '<button type="button" class="btn-secondary" id="zine-print">Print as a zine</button></div>' +
      '<div id="zine-mount"></div></section>' +
      '</main>' +
      this.tabBar(trip.id, 'trip');

    // Mount the pages in day order: a finished day becomes a keepsake page; any other day
    // keeps the plan rendering.
    const container = this.root.querySelector('#book-pages');
    if (container) {
      const dayByDate = new Map(days.map((d) => [d.date, d] as const));
      for (const pg of book.pages) {
        if (pg.finished) {
          const day = dayByDate.get(pg.date);
          const records = day ? photosByDay.get(day.id) ?? [] : [];
          const photoBlobs = new Map<string, Blob>();
          for (const photo of pg.photos) {
            const rec = records.find((r) => r.id === photo.id);
            if (!rec) continue;
            try {
              photoBlobs.set(photo.id, await openPhoto(this.vault, rec));
            } catch {
              // The photo bytes are not available; the page renders without that photo.
            }
          }
          container.appendChild(renderBookPage(pg, photoBlobs));
        } else {
          const holder = document.createElement('div');
          holder.innerHTML = pageHtml(pg);
          while (holder.firstChild) container.appendChild(holder.firstChild);
        }
      }
    }

    // Mount the zine
    const zineMount = this.root.querySelector('#zine-mount');
    if (zineMount) {
      const zineEl = renderZine(book, { paper: this.bookPaper });
      zineMount.appendChild(zineEl);
    }

    this.root.querySelector('#book-print')?.addEventListener('click', () => window.print());
    this.root.querySelector('#zine-print')?.addEventListener('click', () => {
      const bookEl = this.root.querySelector<HTMLElement>('.trip-book');
      if (!bookEl) return;
      bookEl.dataset.print = 'zine';
      this.root.dataset.print = 'zine';
      window.addEventListener('afterprint', () => { delete bookEl.dataset.print; delete this.root.dataset.print; }, { once: true });
      window.print();
    });
    this.root.querySelector('#book-private')?.addEventListener('change', (ev) => {
      this.bookPrivateNotes = (ev.target as HTMLInputElement).checked;
      void this.renderTripBook(tripId);
    });
    for (const radio of this.root.querySelectorAll('input[name="book-paper"]')) {
      radio.addEventListener('change', (ev) => {
        this.bookPaper = (ev.target as HTMLInputElement).value as 'letter' | 'a4';
        void this.renderTripBook(tripId);
      });
    }
  }

  // ---------- Trails view ----------

  // Ghost trail and the Line You Walked poster for this trip, built
  // from the itinerary itself: city level stops with relative day
  // numbers, no live location, nothing the share sanitizer would strip.
  private async renderPostcards(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const cards = postcardsFor(days, items);
    const awards = awardsFor(days, items);
    const range = (c: { firstDate: string; lastDate: string }): string =>
      c.firstDate === c.lastDate ? dateLabel(c.firstDate) : dateLabel(c.firstDate) + ' to ' + dateLabel(c.lastDate);
    this.root.innerHTML =
      '<header><a href="#/trip/' + esc(trip.id) + '">Back to ' + esc(trip.title) + '</a><h1>Postcards and awards</h1></header><main class="postcards-page">' +
      (cards.length === 0
        ? '<p class="muted">Postcards appear once your days have places. Add a flight, a stay or a day title and they will be waiting here.</p>'
        : '<ul class="plain postcards">' +
          cards
            .map(
              (c, i) =>
                '<li class="postcard" style="--hue:' + c.hue + ';--tilt:' + (i % 2 === 0 ? -1.2 : 1) + 'deg">' +
                '<div class="postcard__front"><p class="postcard__greet">Greetings from</p><h2 class="postcard__city">' + esc(c.city) + '</h2>' +
                '<p class="postcard__where">' + (c.country ? esc(c.country) + ' · ' : '') + esc(range(c)) + '</p></div>' +
                '<div class="postcard__stamp" aria-hidden="true">' + esc(String(c.nights)) + '<small>' + (c.nights === 1 ? 'night' : 'nights') + '</small></div>' +
                '<p class="postcard__line">' + esc(c.line) + '</p>' +
                '<button type="button" class="btn-secondary postcard__copy" data-action="postcard-copy" data-text="' + esc('Greetings from ' + c.city + '! ' + c.line) + '">Copy caption</button></li>',
            )
            .join('') +
          '</ul>') +
      (awards.length
        ? '<section class="awards"><h2>Trip awards</h2><ul class="plain awards__list">' +
          awards.map((a) => '<li class="award"><b class="award__title">' + esc(a.title) + '</b><span class="award__detail">' + esc(a.detail) + '</span></li>').join('') +
          '</ul></section>'
        : '') +
      '</main>' +
      this.tabBar(trip.id, 'trip');
  }

  private async renderTrails(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    // The traveler's own screen, built on this device from the cities their
    // bookings name: private items count here (nothing is shared by this view).
    const trail = buildGhostTrail(trip, days, items, { includePrivate: true });
    const poster = buildLinePoster(trip, days, items, { includePrivate: true });
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.trails +
      '</h1></header><main><div id="trails-mount"></div><div id="trail-exchange-mount"></div></main>' +
      this.tabBar(trip.id, 'trip');
    const el = this.root.querySelector('#trails-mount');
    if (el) {
      this.mounts.push(mountTrails(el as HTMLElement, { trail, poster }));
    }
    const exEl = this.root.querySelector('#trail-exchange-mount');
    if (exEl) {
      let notes = await this.repo.getTrailNotes(tripId);
      let received = await this.repo.listReceivedTrails();
      const view = mountTrailExchange(exEl as HTMLElement, {
        trail,
        notes,
        received,
        onSaveNote: (city, text) => {
          void (async () => {
            const next = { ...notes };
            const key = trailCityKey(city);
            if (text.trim() === '') delete next[key];
            else next[key] = text.trim();
            notes = next;
            await this.repo.saveTrailNotes(tripId, next);
          })();
        },
        onLoad: (loaded) => {
          void (async () => {
            await this.repo.saveReceivedTrail(newId('trail'), loaded);
            received = await this.repo.listReceivedTrails();
            view.update({ ...optionsOf(), received });
          })();
        },
        onRemove: (id) => {
          void (async () => {
            await this.repo.removeReceivedTrail(id);
            received = await this.repo.listReceivedTrails();
            view.update({ ...optionsOf(), received });
          })();
        },
      });
      const optionsOf = () => ({ trail, notes, received, onSaveNote: () => {}, onLoad: () => {}, onRemove: () => {} });
      this.mounts.push(view);
    }
  }

  // ---------- Footprint view (fog slice 2) ----------

  private async renderFootprint(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const footprintDays: { date: string; track: DayTrackRecord | null; cellsEncoded: string }[] = [];
    for (const day of days) {
      const track = await this.repo.rawStore().get<DayTrackRecord>('settings', trackRecordId(day.id));
      const fogRecord = await this.repo.rawStore().get<FogCellsRecord>('settings', fogCellsRecordId(day.id));
      footprintDays.push({ date: day.date, track, cellsEncoded: fogRecord?.cells ?? '' });
    }
    const kept = await this.repo.rawStore().get<KeptCoverageRecord>('settings', 'fog-kept');
    const footprint = buildFootprint({ days: footprintDays, kept });
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a></header><main><div id="footprint-mount"></div></main>' +
      this.tabBar(trip.id, 'trip');
    this.bindCommon();
    const mountPoint = this.root.querySelector('#footprint-mount');
    if (mountPoint) {
      this.mounts.push(mountFootprint(mountPoint as HTMLElement, { footprint, tripId: trip.id }));
    }
  }

  // ---------- Learn view ----------

  // Learn the trip: the micro lessons the itinerary itself generates
  // (core/learn.ts, via ui/learn.ts): the greetings for the first day
  // in each country, how to order the dishes actually placed, the one
  // phrase that matters at each booking. The view builds the plan from
  // the trip, its days, and its items; phrase and dish data stay inside
  // the core builder.
  private async renderLearn(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.learn +
      '</h1></header><main>' +
      this.planStrip(trip.id, 'learn') +
      '<div id="learn-mount"></div></main>' +
      this.tabBar(trip.id, 'explore');
    const el = this.root.querySelector('#learn-mount');
    if (el) {
      this.mounts.push(mountLearn(el as HTMLElement, { trip, days, items }));
    }
  }

  // ---------- Highlights view ----------

  // Trip level Highlights: the Ideas list scoped by place, built from
  // the trip's own bench and dropped items (core/highlights.ts).
  // Promotion saves the core promotion's patched bench item through
  // the repo and logs the same 'promoted' event the swap deck logs,
  // so the target day's swap decks draw it as a candidate unchanged.
  private async renderHighlights(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const today = todayIso();
    const currentDay = days.find((d) => d.date === today) ?? null;
    const fix = await this.measuredPosition(true);
    const nowD = new Date();
    const coordsOf = (it: Item) => itemCoords(it) ?? catalogCoordsForItem(it, null);
    const origin =
      (fix ? { lat: fix.lat, lng: fix.lng } : null) ??
      planPosition(days, items, today, nowD.getHours() * 60 + nowD.getMinutes(), coordsOf);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.benchAndHighlights +
      '</h1></header><main>' +
      this.planStrip(trip.id, 'bench') +
      '<div id="highlights-mount"></div></main>' +
      this.tabBar(trip.id, 'explore');
    const el = this.root.querySelector('#highlights-mount');
    if (el) {
      this.mounts.push(
        mountHighlights(el as HTMLElement, {
          trip,
          days,
          items,
          currentDayId: currentDay?.id ?? null,
          ...(origin ? { distanceM: (it: Item) => distanceFrom(origin, it, coordsOf) } : {}),
          onAskLocation: () => {
            void this.measuredPosition(false).then((got) => {
              if (!got) return;
              setLocationEnabled(true);
              void this.render();
            });
          },
          onSchedule: (itemId: string, dayId: string, startMin: number | null) => {
            void (async () => {
              const freshDays = await this.repo.listDays(tripId);
              const day = freshDays.find((d) => d.id === dayId);
              const idea = (await this.repo.listTripItems(tripId)).find((i) => i.id === itemId);
              if (!day || !idea) return;
              await this.repo.saveItem(scheduleIdea(idea, day, startMin));
              await this.repo.logEvent(tripId, itemId, 'promoted', 'Added to the plan from Ideas');
              await this.render();
            })();
          },
          onPromote: (itemId: string, targetDayId: string) => {
            void (async () => {
              const freshDays = await this.repo.listDays(tripId);
              const freshItems = await this.repo.listTripItems(tripId);
              const targetDay = freshDays.find((d) => d.id === targetDayId);
              if (!targetDay) return;
              const promotion = promoteHighlight(freshItems, itemId, targetDay);
              if (!promotion) return;
              await this.repo.saveItem(promotion.item);
              await this.repo.logEvent(tripId, itemId, 'promoted', 'Promoted from Highlights');
              await this.render();
            })();
          },
        }),
      );
    }
  }

  // ---------- Duplicate trip ----------

    private showDuplicateForm(sourceTripId: string, sourceTitle: string): void {
      const overlay = document.createElement('div');
      overlay.className = 'sheet';
      overlay.innerHTML =
        '<div class="sheet__scrim"></div>' +
        '<div class="sheet__panel" role="dialog" aria-modal="true" aria-label="Duplicate trip">' +
        '<div class="sheet__handle" aria-hidden="true"></div>' +
        '<h2>Duplicate trip</h2>' +
        '<form id="duplicate-form">' +
        '<p class="muted">Creates a copy with new dates. Photos, expenses and recaps are not copied.</p>' +
        '<label>Title <input name="title" value="' + sourceTitle + ' again" autocomplete="off" /></label>' +
        '<label>New start date <input name="start" type="date" required autocomplete="off" /></label>' +
        '<button type="submit" class="btn-primary">Duplicate</button>' +
        '<button type="button" class="btn-secondary" data-dup-close>Cancel</button>' +
        '</form></div>';
      this.root.appendChild(overlay);
      const startInput = overlay.querySelector('input[name="start"]') as HTMLInputElement;
      startInput.valueAsDate = new Date();
      overlay.querySelector('[data-dup-close]')?.addEventListener('click', () => overlay.remove());
      overlay.querySelector('.sheet__scrim')?.addEventListener('click', () => overlay.remove());
      const form = overlay.querySelector('#duplicate-form') as HTMLFormElement;
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const title = (fd.get('title') as string)?.trim() || (sourceTitle + ' again');
        const start = fd.get('start') as string;
        if (!start) return;
        const { duplicateTrip } = await import('../core/trip-duplicate');
        const result = await duplicateTrip(this.repo, sourceTripId, start, {
          title,
          createdBy: 'local',
          nowISO: new Date().toISOString(),
        });
        await this.repo.saveTrip(result.trip);
        for (const d of result.days) await this.repo.saveDay(d);
        for (const i of result.items) await this.repo.saveItem(i);
        for (const b of result.branches) await this.repo.saveBranch(b);
        for (const c of result.checks) await this.repo.saveCheck(c);
        for (const p of result.packing) await this.repo.savePackingItem(p);
        for (const g of result.guide) await this.repo.saveGuideNote(g);
        for (const ct of result.contacts) await this.repo.saveEmergencyContact(ct);
        overlay.remove();
        await this.render();
      });
    }

    // ---------- Discover view ----------

  // The catalog for the trip's destinations, grouped by kind, with
  // on device recommendations for a chosen day (ui/discover.ts over
  // core/discover.ts). Adds land through the same item factories the
  // builder uses, so a Discover pick is an ordinary item from the
  // moment it is saved.
  private async renderDiscover(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.discover +
      '</h1></header><main>' +
      this.planStrip(trip.id, 'discover') +
      '<div id="discover-mount"></div></main>' +
      this.tabBar(trip.id, 'explore');
    const el = this.root.querySelector('#discover-mount');
    if (el) {
      const addPick = async (
        candidate: (typeof PLACE_CANDIDATES)[number],
        dayId: string,
        target: 'day' | 'bench',
      ): Promise<void> => {
        const dayItems = await this.repo.listItems(dayId);
        const sortOrder =
          dayItems.reduce((max, i) => Math.max(max, i.sortOrder), 0) + 1;
        const ctx = {
          tripId,
          dayId,
          createdBy: AUTHOR,
          sortOrder,
        };
        const item =
          target === 'day'
            ? dayItemForCandidate(candidate, ctx)
            : benchItemForCandidate(candidate, ctx);
        await this.repo.saveItem(item);
        await this.repo.logEvent(
          tripId,
          item.id,
          'created',
          target === 'day' ? 'Added from Discover' : 'Saved from Discover',
        );
        await this.render();
      };
      this.mounts.push(
        mountDiscover(el as HTMLElement, {
          trip,
          days,
          items,
          onAddToDay: (candidate, dayId) => {
            void addPick(candidate, dayId, 'day');
          },
          onAddToBench: (candidate, dayId) => {
            void addPick(candidate, dayId, 'bench');
          },
        }),
      );
    }
  }

  // ---------- Guide view ----------

  // The trip's practical notes (core/guide.ts): money, SIM and data,
  // health and insurance, getting around, stay life, arrival, people.
  // Local only, like packing.
  // Add to an existing trip: the same import hub, merged into this trip.
  // Plans already on the trip are kept; the import only adds. This is how
  // the rest of a long trip arrives when an AI had to answer in two parts,
  // and how a traveler brings in a second source later.
  private async renderAddImport(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const allItems = await this.repo.listTripItems(tripId);
    // Review flags: what the parser is unsure of, listed under each
    // booking before the traveler confirms. Information only; the
    // confirm flow is unchanged.
    const reviewFlags = reviewFlagsFor(
      [...this.parsed, ...this.parsedExtras],
      this.parsedSourceText,
      {
        existingItems: allItems,
        dateByDayId: new Map(days.map((d) => [d.id, d.date])),
      },
    );
    const flagsHtml = (b: ParsedTier1Booking): string => {
      const own = reviewFlags.filter((f) => f.booking === b);
      // Parsed versus confirmed (core/needs-check.ts, the shared
      // derivation the item expansion and the Now gate also use):
      // one summary line naming the high consequence fields that
      // still need a check for this booking, labels only.
      const needs = needsCheckForParsedBooking(b, this.parsedSourceText);
      const needsHtml = needs.hasNeedsCheck
        ? '<p class="muted needs-check">Needs a check: ' +
          esc(needs.fields.map((f) => f.label).join(', ')) +
          '.</p>'
        : '';
      const flagsList = own.length
        ? '<ul class="plain">' +
          own
            .map(
              (f) =>
                '<li class="muted">' +
                esc(f.message) +
                // The reimport difference lines on a changed
                // reimport flag (parse/reimport-diff.ts): the
                // material differences, stored value to new value,
                // plus the retention line.
                (f.details?.length
                  ? '<ul class="plain">' +
                    f.details.map((line) => '<li>' + esc(line) + '</li>').join('') +
                    '</ul>'
                  : '') +
                // The source excerpt, openable from the disputed
                // field's flag: the booking's own lines of the
                // paste, so the reading can be checked against the
                // words it was read from.
                (f.sourceExcerpt
                  ? '<details class="flag-source"><summary>See the source</summary><pre>' +
                    esc(f.sourceExcerpt) +
                    '</pre></details>'
                  : '') +
                '</li>',
            )
            .join('') +
          '</ul>'
        : '';
      return needsHtml + flagsList;
    };
    const parsedDateByDayId = new Map(days.map((d) => [d.id, d.date]));
    const parsedList = this.parsed
      .map((b, idx) => {
        // A changed reimport (flagged already-on-trip-changed, its
        // difference lines rendered by flagsHtml above the button)
        // offers the explicit apply: the traveler confirms the new
        // details into the stored booking, in place, instead of the
        // default keep back. The flag also fires for an identity
        // matching retime (same date, route, and flight number, new
        // times), which the duplicate first gate in apply keeps back
        // as a duplicate and applyChangedConfirmation cannot target:
        // the button is offered only when a changed target actually
        // exists, so it never renders as a dead button.
        const changedApplyBtn =
          reviewFlags.some(
            (f) => f.booking === b && f.kind === 'already-on-trip-changed',
          ) &&
          findChangedReimportItem(b, allItems, parsedDateByDayId) !== null
            ? '<p><button class="btn-primary" data-action="parse-apply-changed" data-trip="' +
              trip.id +
              '" data-index="' +
              idx +
              '">Apply the new times</button></p>'
            : '';
        if (b.kind === 'flight') {
          return (
            '<li>' +
            esc(b.flightNumber) +
            ' ' +
            esc(b.fromCity) +
            ' to ' +
            esc(b.toCity) +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.departMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        if (b.kind === 'train' || b.kind === 'transport') {
          const serviceNumber = b.kind === 'train' ? b.trainNumber : b.serviceNumber;
          const fromName = b.kind === 'train' ? b.fromStation : b.fromName;
          const toName = b.kind === 'train' ? b.toStation : b.toName;
          return (
            '<li>' +
            (serviceNumber ? esc(serviceNumber) + ' ' : '') +
            esc(fromName) +
            ' to ' +
            esc(toName) +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.departMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        if (b.kind === 'event') {
          return (
            '<li>' +
            esc(b.title) +
            (b.venue ? ', ' + esc(b.venue) : '') +
            ', ' +
            dateLabel(b.dateIso) +
            ', ' +
            minutesToLabel(b.startMin) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            changedApplyBtn +
            '</li>'
          );
        }
        return (
          '<li>' +
          esc(b.propertyName) +
          ', ' +
          dateLabel(b.checkInDate) +
          ' to ' +
          dateLabel(b.checkOutDate) +
          ', ' +
          b.nights +
          ' nights' +
          (b.reference ? ', ref ' + esc(b.reference) : '') +
          flagsHtml(b) +
          changedApplyBtn +
          '</li>'
        );
      })
      .join('');
    // Extras render in the same review list with their flags.
    // Tier 1 readings are all applicable bookings since the
    // simulated traveler fixes (Nov 30, 2026), so this list is
    // empty in practice; it stays as the rendering seam for any
    // future shape apply cannot store yet.
    const extrasList = this.parsedExtras
      .map((b) => {
        if (b.kind === 'train') {
          return (
            '<li>' +
            esc(b.operator) +
            (b.trainNumber ? ' ' + esc(b.trainNumber) : '') +
            ' ' +
            esc(b.fromStation) +
            ' to ' +
            esc(b.toStation) +
            ', ' +
            dateLabel(b.dateIso) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            '</li>'
          );
        }
        if (b.kind === 'event') {
          return (
            '<li>' +
            esc(b.title) +
            (b.venue ? ', ' + esc(b.venue) : '') +
            ', ' +
            dateLabel(b.dateIso) +
            (b.reference ? ', ref ' + esc(b.reference) : '') +
            flagsHtml(b) +
            '</li>'
          );
        }
        return '';
      })
      .join('');

    this.root.innerHTML =
      '<header><a href="#/trip/' + esc(trip.id) + '/trip">Back to Trip</a><h1>Add to this trip</h1></header>' +
      '<main>' +
      // --- The chooser: one entry per route, nothing else stacked ---
      '<div class="add-import-chooser" data-add-route="chooser">' +
      '<div class="add-import-chooser__list">' +
      '<button type="button" class="plan-tools__entry" data-add-route-go="ai">Use my own AI</button>' +
      '<button type="button" class="plan-tools__entry" data-add-route-go="paste">Paste a booking confirmation</button>' +
      '<button type="button" class="plan-tools__entry" data-add-route-go="calendar">Import a calendar file</button>' +
      '<button type="button" class="plan-tools__entry" data-add-route-go="wallet">Add a wallet pass</button>' +
      '</div>' +
      '<p class="muted add-import-chooser__connect">' + esc(s.connectTitle) + ': ' + esc(s.connectNote) + '</p>' +
      '<p class="add-import-chooser__check"><button type="button" class="btn-secondary" data-action="trip-check-ai" data-trip="' + esc(trip.id) + '">Copy: check my plan</button></p>' +
      '</div>' +
      // --- Route: Use my own AI ---
      '<section class="card add-import-step" data-add-route="ai" hidden>' +
      '<p class="add-import-step__back"><button type="button" class="btn-tertiary" data-add-route-go="chooser">Back to choices</button></p>' +
      importHubHtml({ addToTrip: true }) +
      '</section>' +
      // --- Route: Paste a booking confirmation ---
      '<section class="card parse-review add-import-step" data-add-route="paste" hidden><h2>' +
      s.pastePrompt +
      '</h2>' +
      '<p class="add-import-step__back"><button type="button" class="btn-tertiary" data-add-route-go="chooser">Back</button></p>' +
      '<textarea id="paste-box" rows="7" autocomplete="off" placeholder="' +
      s.pastePlaceholder +
      '"></textarea>' +
      '<p><button class="btn-secondary" data-action="parse" data-trip="' +
      trip.id +
      '">' +
      s.parseButton +
      '</button></p>' +
      '<div id="parse-out">' +
      (this.parseOutcome && (this.parseTripId === null || this.parseTripId === trip.id)
        ? this.parsed.length || this.parsedExtras.length
          ? '<ul class="plain parse-review__list">' + parsedList + extrasList + '</ul>' +
            (this.parsed.length
              ? '<p><button class="btn-primary" data-action="parse-add" data-trip="' + trip.id + '">' + s.addParsedButton + '</button></p>'
              : '') +
            '<p class="muted">' + s.cloudParseNote + '</p>'
          : '<p class="muted">' + s.noBookingsFound + '</p><p class="muted">' + s.cloudParseNote + '</p>'
        : '<p class="muted">' + s.nothingParsed + '</p>') +
      '</div>' +
      '</section>' +
      // --- Route: Import a calendar file ---
      '<section class="card add-import-step" data-add-route="calendar" hidden>' +
      '<p class="add-import-step__back"><button type="button" class="btn-tertiary" data-add-route-go="chooser">Back</button></p>' +
      this.icsOffersHtml(trip) +
      '</section>' +
      // --- Route: Add a wallet pass ---
      '<section class="card add-import-step" data-add-route="wallet" hidden>' +
      '<p class="add-import-step__back"><button type="button" class="btn-tertiary" data-add-route-go="chooser">Back</button></p>' +
      '<h2>Add a wallet pass</h2>' +
      '<p class="muted">Open a .pkpass file from your airline or booking app. The app reads the flight or event from the pass and adds it to this trip.</p>' +
      '<p><label class="btn-secondary import-hub__file-label">Choose a wallet pass<input type="file" id="pkpass-input" accept=".pkpass,application/vnd.apple.pkpass" class="sr-only" data-trip="' + trip.id + '" /></label></p>' +
      '<div id="pkpass-out"></div>' +
      '</section>' +
      '</main>';
    // Chooser routing: show one route at a time.
    const addRoutes = this.root.querySelectorAll<HTMLElement>('[data-add-route]');
    this.root.querySelectorAll<HTMLElement>('[data-add-route-go]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.addRouteGo!;
        addRoutes.forEach((el) => {
          el.hidden = el.dataset.addRoute !== target;
        });
      });
    });
    const icsInput = this.root.querySelector('#ics-file') as HTMLInputElement | null;
    icsInput?.addEventListener('change', () => {
      const file = icsInput.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        const result = parseIcs(text);
        this.icsEvents = distinctUids(result.events);
        this.icsNotes = result.notes;
        this.icsHandled = new Set();
        void this.render();
      });
    });
    this.bindCommon();
    wireImportHub(this.root, {
      repo: this.repo,
      author: AUTHOR,
      existing: trip,
      currentTripJson: async () => JSON.stringify(await exportTrip(this.repo, trip.id)),
      onUndoable: (tripId, undo) => {
        this.importUndo = { tripId, undo };
      },
      onDeduped: (tripId, removed) => {
        this.dedupeNotice = {
          tripId,
          line: 'Removed ' + removed + ' duplicate ' + (removed === 1 ? 'copy' : 'copies') + ' left over from importing the same itinerary more than once.',
        };
      },
      onImported: (id) => {
        void playHaptic('done');
        this.dedupedTripIds.add(id);
        location.hash = '#/trip/' + id;
      },
      onOtherText: (text) => {
        const e = this.root.querySelector('#doc-import-error') as HTMLElement | null;
        if (e) {
          if (looksLikeTruncatedJson(text)) {
            showCutOffNote(this.root, this.root.querySelector('#doc-import-text') as HTMLTextAreaElement | null);
          } else {
            e.textContent = 'That is not in the format this app reads. Copy the prompt above into your AI, then paste its reply here.';
          }
        }
      },
    });
  }

  private async renderGuide(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const notes = await this.repo.listGuideNotes(tripId);
    this.root.innerHTML =
      '<header><h1>Guide</h1></header>' +
      '<main>' + this.planStrip(trip.id, 'guide') + '<p class="muted">Local know-how for this trip. Stays on this device.</p>' +
      '<div id="guide-mount"></div></main>' +
      this.tabBar(trip.id, 'explore');
    const el = this.root.querySelector('#guide-mount');
    if (!el) return;
    this.mounts.push(
      mountGuide(el as HTMLElement, {
        notes,
        onSave: (d) => {
          void (async () => {
            const current = await this.repo.listGuideNotes(tripId);
            const existing = d.id ? current.find((n) => n.id === d.id) : undefined;
            const note: GuideNote = existing
              ? (({ source: _reviewed, ...rest }) => ({ ...rest, section: d.section, title: d.title, body: d.body, place: d.place }))(existing)
              : {
                  id: newId('guide'),
                  tripId,
                  section: d.section,
                  title: d.title,
                  body: d.body,
                  place: d.place,
                  sortOrder: (current.filter((n) => n.section === d.section).length + 1) * 10,
                  createdBy: AUTHOR,
                  createdAtISO: new Date().toISOString(),
                };
            await this.repo.saveGuideNote(note);
            await this.render();
          })();
        },
        onRemove: (id) => {
          void (async () => {
            await this.repo.removeGuideNote(id);
            await this.render();
          })();
        },
      }),
    );
  }

  // ---------- Packing view ----------

  // The trip level packing checklist. Opening it seeds the standard
  // light list the first time only (Repo.ensurePackingList); every
  // write goes to the packing collection, never to checks.
  private async renderPacking(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const items = await this.repo.ensurePackingList(tripId, AUTHOR);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.packing +
      '</h1></header><main>' +
      this.tripStrip(trip.id, 'packing') +
      '<div id="packing-advice"></div><div id="packing-mount"></div></main>' +
      this.tabBar(trip.id, 'trip');
    if (items.length >= 3 && items.every((i) => i.done)) this.prependMoment({ pose: 'cheer', title: 'All packed.', detail: items.length + ' things, every one checked off. You are ready to roll.' });
    {
      const lats = trip.destinations.map((d) => candidatesForCity(d.split(',')[0].trim()).find((c) => typeof c.lat === 'number')?.lat).filter((n): n is number => typeof n === 'number');
      const lat = lats.length ? lats.reduce((a, b) => a + b, 0) / lats.length : null;
      const nights = Math.max(1, Math.round((Date.parse(trip.endDate) - Date.parse(trip.startDate)) / 86400000));
      const month = Number(trip.startDate.slice(5, 7)) - 1;
      const advice = packingAdviceCard(packingAdvice({ nights, lat, month: Number.isFinite(month) ? month : 0 }), items.map((i) => i.label), (label) => {
        void (async () => {
          const current = await this.repo.listPackingItems(tripId);
          await this.repo.savePackingItem(buildPackingItem(tripId, label, AUTHOR, current));
          await this.render();
        })();
      });
      if (advice) this.root.querySelector('#packing-advice')?.appendChild(advice);
    }
    const el = this.root.querySelector('#packing-mount');
    if (el) {
      this.mounts.push(
        mountPacking(el as HTMLElement, {
          items,
          onAdd: (label: string) => {
            void (async () => {
              const current = await this.repo.listPackingItems(tripId);
              await this.repo.savePackingItem(
                buildPackingItem(tripId, label, AUTHOR, current),
              );
              await this.render();
            })();
          },
          onToggle: (itemId: string) => {
            void (async () => {
              const current = await this.repo.listPackingItems(tripId);
              const item = current.find((i) => i.id === itemId);
              if (!item) return;
              await this.repo.savePackingItem({ ...item, done: !item.done });
              await this.render();

            })();
          },
          onRemove: (itemId: string) => {
            void (async () => {
              const removed = (await this.repo.listPackingItems(tripId)).find((i) => i.id === itemId);
              await this.repo.removePackingItem(itemId);
              await this.render();
              if (removed) {
                showUndoBar({
                  message: 'Removed ' + removed.label,
                  onUndo: async () => {
                    await this.repo.savePackingItem(removed);
                    await this.render();
                  },
                });
              }
            })();
          },
        }),
      );
    }
  }

  // ---------- Essentials view ----------

  private async renderEssentials(tripId: string, focusCountrySegment?: string | null): Promise<void> {
    // The country pin's deep link names its country as the route's
    // last segment: remember it for the end of render, which scrolls
    // that country's block into view once the page stands. A plain
    // Essentials visit names nothing and opens at the top as before.
    if (focusCountrySegment) {
      let focus = focusCountrySegment;
      try {
        focus = decodeURIComponent(focusCountrySegment);
      } catch {
        // An unencoded name stands as it arrived.
      }
      this.scrollToCountry = focus;
    }
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const matched = trip.destinations
      .map((d) => phrasesForPlace(d))
      .find((p) => p !== null);
    const tripCountry = matched ? matched.country : (trip.destinations[0] ?? '');
    const tripSections = essentialsForTrip(trip);
    const pick = this.essentialsPick;
    const pickedContent = pick ? essentialsForCountry(pick) : null;
    const picked = pickedContent !== null;
    const country = picked ? pickedContent.country : tripCountry;
    const onTrip = new Set(tripSections.map((x) => x.content.country));
    const others = Array.from(
      new Set([
        ...Object.values(ESSENTIALS_CONTENT).map((c) => c.country),
        ...COUNTRY_PHRASES.map((c) => c.country),
      ]),
    )
      .filter((c) => !onTrip.has(c))
      .sort((a, b) => a.localeCompare(b));
    const opt = (c: string): string =>
      '<option value="' + esc(c) + '"' + (picked && c === country ? ' selected' : '') + '>' + esc(c) + '</option>';
    const pickerHtml =
      '<p class="essentials-picker"><label class="essentials-picker__label" for="essentials-country">Country</label>' +
      '<select id="essentials-country" class="essentials-picker__select" autocomplete="off">' +
      '<option value=""' + (picked ? '' : ' selected') + '>This trip' +
      (tripSections.length ? ' (' + tripSections.map((x) => esc(x.content.country)).join(', ') + ')' : '') +
      '</option>' +
      (tripSections.length > 1
        ? '<optgroup label="On this trip">' + tripSections.map((x) => opt(x.content.country)).join('') + '</optgroup>'
        : '') +
      '<optgroup label="Other countries">' + others.map(opt).join('') + '</optgroup>' +
      '</select></p>';
    const pickedRules = picked ? ENTRY_RULES.filter((r) => countryKey(r.country) === countryKey(country)) : [];
    const beforeGoHtml = picked
      ? '<section class="essentials-before"><h2>Before you go: ' + esc(country) + '</h2>' +
        (pickedRules.length
          ? '<ul class="essentials-before__list">' +
            pickedRules
              .map(
                (r) =>
                  '<li><strong>' + esc(r.formName) + '</strong> ' + esc(r.notes) +
                  ' <a href="' + esc(r.sourceUrl) + '" rel="noopener noreferrer" target="_blank">Official source</a>' +
                  ' <span class="muted">Checked ' + esc(r.verifiedAt) + '. Confirm before you travel.</span></li>',
              )
              .join('') +
            '</ul>'
          : '<p class="muted">No entry form is on file for ' + esc(country) +
            '. Check the official government page for visa and entry rules before you book.</p>') +
        '</section>'
      : '';
    // A trip that stays at home needs no phrases, entry forms or passport help.
    const atHome = !picked && isDomesticTrip(trip);
    // Airport cards for the flights on this trip, arrivals first, each airport once.
    const flightItems = (await this.repo.listTripItems(trip.id)).filter((i) => i.kind === 'booking' && i.booking?.subtype === 'flight' && i.status !== 'dropped');
    const airportList: AirportCard[] = [];
    for (const f of flightItems) for (const a of [...airportsFor(f.booking?.toCity), ...airportsFor(f.booking?.fromCity)]) if (!airportList.includes(a)) airportList.push(a);
    const airportHtml = airportList.length && !picked
      ? '<section class="essentials-airports"><h2>Your airports</h2>' +
        airportList.map((a) => '<article class="airport-card"><h3>' + esc(a.name) + ' <span class="muted">' + esc(a.iata) + '</span></h3><ul>' + a.into.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul><p class="muted">' + esc(a.tip) + '</p></article>').join('') +
        '<p class="muted">Written from general knowledge, with times that are only about right. Check the operator before you rely on a service. Written ' + esc(airportList[0].writtenAt) + '.</p></section>'
      : '';
    const uncovered = uncoveredForTrip(trip);
    const noGuideHtml = uncovered.length
      ? '<section class="essentials-noguide"><h2>No offline guide yet</h2>' +
        '<p>' +
        uncovered.map((u) => esc(u.country ?? u.destination)).join(', ') +
        (uncovered.length === 1 ? ' has' : ' have') +
        ' no built in safety guide, so nothing here has been checked for ' +
        (uncovered.length === 1 ? 'it' : 'them') +
        '. Before you go:</p><ul>' +
        '<li>Read your government\'s current travel advice for the country.</li>' +
        '<li>Save the address and phone number of your embassy or consulate in Wallet.</li>' +
        '<li>112 reaches emergency services from most mobile phones in many countries, but not all. Look up the local number.</li>' +
        '<li>Check that your insurance covers the country and the activities you plan.</li></ul></section>'
      : '';
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.essentials +
      '</h1></header><main>' +
      this.kitStrip(trip.id, 'essentials') +
      pickerHtml +
      '<p class="essentials-pack"><a class="essentials-pack__link" href="#/trip/' +
      esc(trip.id) +
      '/packing">' +
      s.packing +
      '<span class="essentials-pack__arrow" aria-hidden="true">›</span></a></p><div id="essentials-safety-mount"></div><div id="care-finder-mount"></div><div id="where-am-i-mount"></div>' +
      airportHtml +
      (atHome ? '' : beforeGoHtml) +
      (picked || atHome ? '' : noGuideHtml) +
      (atHome ? '' : '<div id="entry-cards-mount"></div><details class="essentials-fold"><summary>Survival phrases</summary><div id="survival-mount"></div></details>') + '</main>' +
      this.tabBar(trip.id, 'wallet');
    this.root.querySelector('#essentials-country')?.addEventListener('change', (ev) => {
      this.essentialsPick = (ev.target as HTMLSelectElement).value;
      void this.renderEssentials(tripId);
    });
    // Emergency and safety sections for every country this trip
    // visits, in first visit order, from the bundled content: fully
    // offline, numbers are tap to call links.
    const safetyEl = this.root.querySelector('#essentials-safety-mount');
    if (safetyEl) {
      this.mounts.push(
        mountEssentialsSafety(safetyEl as HTMLElement, {
          sections: picked ? [{ content: pickedContent, cities: [] }] : tripSections,
        }),
      );
    }
    // Find medical care near you: a live OpenStreetMap (Overpass)
    // lookup around the traveler's measured position. With no
    // position or no connection it falls back to the Essentials
    // emergency content already on this page.
    const careEl = this.root.querySelector('#care-finder-mount');
    if (careEl) {
      const section = document.createElement('section');
      section.className = 'card care-finder';
      const heading = document.createElement('h2');
      heading.textContent = 'Find medical care near you';
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent =
        'Hospitals, clinics, pharmacies and doctors near where you are now, from OpenStreetMap. Needs a connection; in an emergency use the numbers above.';
      const careBtn = document.createElement('button');
      careBtn.type = 'button';
      careBtn.className = 'btn-secondary';
      careBtn.textContent = 'Find medical care near you';
      const careOut = document.createElement('div');
      section.append(heading, note, careBtn, careOut);
      careEl.appendChild(section);
      careBtn.addEventListener('click', () => {
        void (async () => {
          careBtn.disabled = true;
          careOut.textContent = 'Finding care near you\u2026';
          try {
            const fix = await this.measuredPosition(false);
            if (!fix) {
              careOut.textContent = careFallbackResult(
                'No position yet. Turn on location, or use the emergency numbers above.',
              ).reason;
              return;
            }
            const query = buildCareQuery({ lat: fix.lat, lng: fix.lng });
            if (!query) {
              careOut.textContent = careFallbackResult(
                'No position yet. Turn on location, or use the emergency numbers above.',
              ).reason;
              return;
            }
            const resp = await fetch('https://overpass-api.de/api/interpreter', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: 'data=' + encodeURIComponent(query.overpassQuery),
            });
            if (!resp.ok) throw new Error('overpass ' + resp.status);
            const places = parseCareResponse(await resp.json(), query.centre);
            careOut.textContent = '';
            if (places.length === 0) {
              careOut.textContent = careFallbackResult(
                'No care found nearby in OpenStreetMap. Use the emergency numbers above.',
              ).reason;
              return;
            }
            const list = document.createElement('ul');
            list.className = 'plain';
            for (const place of places.slice(0, 10)) {
              const li = document.createElement('li');
              const link = document.createElement('a');
              link.href =
                'https://www.google.com/maps/search/?api=1&query=' + place.lat + ',' + place.lng;
              link.target = '_blank';
              link.rel = 'noopener';
              link.textContent =
                place.name +
                ' (' +
                place.amenity +
                ', ' +
                (place.distanceM < 1000
                  ? Math.round(place.distanceM) + ' m'
                  : (place.distanceM / 1000).toFixed(1) + ' km') +
                ')';
              li.appendChild(link);
              list.appendChild(li);
            }
            careOut.appendChild(list);
          } catch {
            careOut.textContent = careFallbackResult(
              'Could not look for care. You may be offline; use the emergency numbers above.',
            ).reason;
          } finally {
            careBtn.disabled = false;
          }
        })();
      });
    }
    // Text my coordinates: the composed message names the trip's
    // current or next anchor (the Now derivation's next anchor,
    // running ones included) and the position the locate interface
    // measures, following the Today location line's seam pattern:
    // a locate service with no currentPosition, or one that reports
    // none, leaves the action in its honest no fix state.
    const whereEl = this.root.querySelector('#where-am-i-mount');
    if (whereEl) {
      const seq = this.renderSeq;
      const days = await this.repo.listDays(tripId);
      const items = await this.repo.listTripItems(tripId);
      const branchLists = await Promise.all(days.map((d) => this.repo.listBranches(d.id)));
      if (seq !== this.renderSeq) return;
      const nowView = buildNowView({
        trip,
        days,
        items,
        branches: branchLists.flat(),
        now: new Date(),
      });
      this.mounts.push(
        mountWhereAmI(whereEl as HTMLElement, {
          anchor: whereAmIAnchorForItem(nowView.nextAnchor?.item ?? null),
          getFix: (): Promise<GeoPoint | null> =>
            this.positionInContext(async (): Promise<GeoPoint | null> => {
              const positionFn = (
                this.locate as { currentPosition?: unknown }
              ).currentPosition;
              if (typeof positionFn !== 'function') return null;
              try {
                return await (
                  positionFn as () => Promise<GeoPoint | null>
                ).call(this.locate);
              } catch {
                return null;
              }
            }),
        }),
      );
    }
    const el = this.root.querySelector('#survival-mount');
    if (el) {
      this.mounts.push(mountSurvival(el as HTMLElement, { country }));
    }
    // Entry cards: one per entry rule for each country this trip enters,
    // with the window state for the actual arrival date and the state of
    // the check the readiness generator spawned for it.
    const entryEl = this.root.querySelector('#entry-cards-mount');
    if (entryEl && !picked) {
      const seq = this.renderSeq;
      const days = await this.repo.listDays(tripId);
      const items = await this.repo.listTripItems(tripId);
      const checks = await this.ensureReadiness(trip, days, items);
      if (seq !== this.renderSeq) return;
      const entries: EntryCardInput[] = [];
      for (const event of entryEvents(days, items)) {
        for (const rule of ENTRY_RULES) {
          if (rule.country !== event.country) continue;
          if (rule.appliesWhen !== 'any' && rule.appliesWhen !== event.kind) continue;
          entries.push({
            rule,
            arrivalDate: event.entryDate,
            today: todayIso(),
            triggerItem: event.entryItem,
            check: linkedCheckFor(rule, checks, event.entryDate),
          });
        }
      }
      this.mounts.push(mountEntryCards(entryEl as HTMLElement, { entries }));
    }
  }

  // ---------- Exports view ----------

  private async renderExports(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const checks = await this.repo.listChecks(tripId);
    const branchLists = await Promise.all(days.map((d) => this.repo.listBranches(d.id)));
    const input = { trip, days, items, checks, branches: branchLists.flat() };
    // The trip's emergency contacts, as the edition lines the builders
    // take. Only the editions whose builders accept contacts by design
    // receive them: the safety buddy edition, print essentials, and
    // the configurable share (whose own Emergency contacts toggle
    // still decides). The family edition and the calendar file take
    // no contacts at all.
    const contactRecords = await this.repo.listEmergencyContacts(tripId);
    const contactLines = formatEmergencyContacts(contactRecords);
    // Each edition builds independently: a safety refusal in one must not
    // block the others, least of all the print backup.
    let family: ReturnType<typeof buildFamilyEdition> | null = null;
    let familyError = '';
    try {
      family = buildFamilyEdition(input);
    } catch (e) {
      familyError = e instanceof Error ? e.message : 'unavailable';
    }
    let buddy: ReturnType<typeof buildSafetyBuddyEdition> | null = null;
    let buddyError = '';
    const buddyStrip = this.buddyStripSelections.get(tripId) ?? false;
    try {
      buddy = buildSafetyBuddyEdition({
        ...input,
        emergencyContacts: contactLines,
        stripBookingReferences: buddyStrip,
      });
    } catch (e) {
      buddyError = e instanceof Error ? e.message : 'unavailable';
    }
    let print: ReturnType<typeof buildPrintEssentials> | null = null;
    let printError = '';
    try {
      print = buildPrintEssentials({ ...input, emergencyContacts: contactLines });
    } catch (e) {
      printError = e instanceof Error ? e.message : 'unavailable';
    }
    // The infographic edition: the whole trip on one page. Its builder
    // takes the trip, days, and items positionally plus an optional
    // branches parameter; it runs the same fail closed checks, so it is
    // built independently here too.
    let infographicSvg: string | null = null;
    let infographicError = '';
    try {
      infographicSvg = renderInfographicSvg(buildInfographicEdition(trip, days, items, input.branches));
    } catch (e) {
      infographicError = e instanceof Error ? e.message : 'unavailable';
    }
    const infographicHtml =
      infographicSvg === null
        ? '<p class="muted export-error" role="alert">Withheld for safety: ' + esc(infographicError) + '</p>'
        : '<div class="infographic-panel"><div class="infographic-preview">' +
          infographicSvg +
          '</div></div><p><button type="button" class="button infographic-download" data-action="download-infographic">Download the infographic (SVG)</button></p>';

    // Share my itinerary: the configurable share. The traveler picks a
    // preset or toggles the sections; the preview is the exact text the
    // download and copy actions hand over. Built independently like the
    // editions, so a safety refusal withholds this share only.
    const shareSel = this.shareSelections.get(tripId) ?? sharePresetSelection('family');
    const sharePreset = matchingSharePreset(shareSel);
    let shareText: string | null = null;
    let shareError = '';
    try {
      shareText = renderShareItineraryText(
        buildShareItinerary({ ...input, emergencyContacts: contactLines }, shareSel),
      );
    } catch (e) {
      shareError = e instanceof Error ? e.message : 'unavailable';
    }
    const sharePresetOptions: { id: SharePresetId; label: string }[] = [
      { id: 'family', label: 'Share with family (simple)' },
      { id: 'buddy', label: 'Share with a trusted contact' },
      { id: 'everything', label: 'Everything' },
      { id: 'custom', label: 'Custom' },
    ];
    const shareHtml =
      '<div class="share-controls"><label class="share-preset">Who is this for? ' +
      '<select id="share-preset" autocomplete="off">' +
      sharePresetOptions
        .map(
          (p) =>
            '<option value="' +
            p.id +
            '"' +
            (sharePreset === p.id ? ' selected' : '') +
            '>' +
            p.label +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      '<fieldset class="share-sections"><legend>What to include</legend>' +
      SHARE_SECTIONS.map(
        (sec) =>
          '<label class="share-section"><input type="checkbox" data-share-section="' +
          sec.id +
          '"' +
          (shareSel[sec.id] ? ' checked' : '') +
          '> <span class="share-section__label">' +
          esc(sec.label) +
          '</span> <span class="share-section__hint">' +
          esc(sec.hint) +
          '</span></label>',
      ).join('') +
      '</fieldset></div>' +
      (shareText === null
        ? '<p class="muted export-error" role="alert">Withheld for safety: ' + esc(shareError) + '</p>'
        : '<p class="share-preview__label">What the recipient sees</p><pre class="share-preview" tabindex="0" aria-label="What the recipient sees">' +
          esc(shareText) +
          '</pre>' +
          '<p><button type="button" class="button share-download" data-action="download-share-text">Download the text</button> ' + '<button type="button" class="button share-share" data-action="share-share-text">Share</button></p>');

    const snapshotHtml = (
      label: { readonly lines: readonly string[] } | null | undefined,
    ): string =>
      label
        ? '<div class="export-snapshot">' +
          label.lines
            .map((l) => '<p class="export-snapshot__line">' + esc(l) + '</p>')
            .join('') +
          '</div>'
        : '';
    const familyHtml = !family
      ? '<p class="muted export-error" role="alert">Withheld for safety: ' + esc(familyError) + '</p>'
      : family.days
      .filter((d) => d.items.length > 0)
      .map(
        (d) =>
          '<div class="export-day"><h3 class="export-day__head"><span class="export-day__date">' +
          dateLabel(d.date) +
          '</span>' +
          (d.title ? '<span class="export-day__title">' + esc(d.title) + '</span>' : '') +
          '</h3><ul class="export-items">' +
          d.items
            .map(
              (i) =>
                '<li class="export-item">' +
                (i.startLabel
                  ? '<span class="export-item__time">' + i.startLabel + '</span>'
                  : '') +
                '<span class="export-item__title">' +
                esc(i.title) +
                '</span>' +
                (i.fromCity && i.toCity
                  ? '<span class="export-item__route">' +
                    esc(i.fromCity) +
                    ' to ' +
                    esc(i.toCity) +
                    '</span>'
                  : '') +
                '</li>',
            )
            .join('') +
          '</ul></div>',
      )
      .join('');
    const buddyContactsHtml =
      buddy && buddy.emergencyContacts.length > 0
        ? '<p>Emergency contacts: ' +
          buddy.emergencyContacts.map((c) => esc(c)).join(' · ') +
          '</p>'
        : '';
    // The buddy card lists bookings only, but the edition itself also
    // carries the itinerary stops. A trip with stops and no bookings
    // must not read as an empty edition (leg D merge flag, Nov 30).
    const buddyHasStops = buddy
      ? buddy.days.some((d) => d.items.length > 0)
      : false;
    const buddyHtml = !buddy
      ? '<p class="muted export-error" role="alert">Withheld for safety: ' + esc(buddyError) + '</p>'
      : buddy.days
          .flatMap((d) => d.bookings)
      .map(
        (b) =>
          '<li class="export-booking"><span class="export-booking__title">' +
          esc(b.title) +
          '</span>' +
          (b.provider || b.address
            ? '<span class="export-booking__meta">' +
              esc([b.provider, b.address].filter((p) => p).join(' · ')) +
              '</span>'
            : '') +
          (b.reference ? '<span class="export-ref">' + esc(b.reference) + '</span>' : '') +
          '</li>',
      )
      .join('');
    const printContactsHtml =
      print && print.header.emergencyContacts.length > 0
        ? '<p>Emergency contacts: ' +
          print.header.emergencyContacts.map((c) => esc(c)).join(' · ') +
          '</p>'
        : '';
    const printHtml = !print
      ? '<p class="muted export-error" role="alert">Unavailable: ' + esc(printError) + '</p>'
      : print.sections
          .map(
        (sec) =>
          '<div class="export-day"><h3 class="export-day__head"><span class="export-day__date">' +
          dateLabel(sec.date) +
          '</span>' +
          (sec.title ? '<span class="export-day__title">' + esc(sec.title) + '</span>' : '') +
          '</h3><ul class="export-items">' +
          sec.lines
            .map((line) =>
              line.type === 'booking'
                ? '<li class="export-booking"><span class="export-booking__title">' +
                  esc(line.title) +
                  '</span>' +
                  (line.provider || line.address || line.startLabel
                    ? '<span class="export-booking__meta">' +
                      esc(
                        [line.provider, line.address, line.startLabel]
                          .filter((p) => p)
                          .join(' · '),
                      ) +
                      '</span>'
                    : '') +
                  (line.reference
                    ? '<span class="export-ref">' + esc(line.reference) + '</span>'
                    : '') +
                  (line.cost
                    ? '<span class="export-booking__cost">' + esc(line.cost) + '</span>'
                    : '') +
                  (line.planB.length > 0
                    ? '<ul class="export-booking__plan-b">' +
                      line.planB
                        .map(
                          (planBLine) =>
                            '<li class="export-booking__plan-b-line">' + esc(planBLine) + '</li>',
                        )
                        .join('') +
                      '</ul>'
                    : '') +
                  '</li>'
                : '<li class="export-item export-item--check"><span class="export-item__title">Task: ' +
                  esc(line.title) +
                  '</span><span class="export-item__route">due ' +
                  dateLabel(line.deadline) +
                  '</span></li>',
            )
            .join('') +
          '</ul></div>',
      )
      .join('');

    // Per edition live links: each edition has its own share link
    // record, created through the same server command path as the full
    // share link and carrying that edition's payload. Each is listed
    // here with its own revoke action (the shared share-revoke action
    // revokes exactly that one record), so revoking the family link
    // leaves the buddy link and the full share link untouched.
    const activeLinks = (await this.repo.listShareLinks(tripId)).filter((l) => !l.revoked);
    const editionLinkHtml = (kind: EditionKind, label: string): string => {
      const link = activeLinks.find((l) => isEditionLink(l, kind));
      const noticeHtml =
        this.editionShareNotice && this.editionShareNotice.tripId === trip.id
          ? voiceNoteHtml('ready', '<p>' + esc(this.editionShareNotice.line) + '</p>', 'edition-share-notice')
          : '';
      if (link) {
        return (
          '<p class="edition-link">Live link: <a href="#/share/' +
          esc(link.token) +
          '">#/share/' +
          esc(link.token) +
          '</a> <button class="btn-danger share-revoke" data-action="share-revoke" data-trip="' +
          trip.id +
          '" data-link="' +
          link.id +
          '">' +
          s.revokeShareLink +
          '</button></p>' +
          (this.account ? '' : '<p class="muted share-honesty">' + SHARE_LOCAL_ONLY_LINE + '</p>') +
          noticeHtml
        );
      }
      return (
        '<p><button class="btn-secondary" data-action="edition-share-create" data-trip="' +
        trip.id +
        '" data-edition="' +
        kind +
        '">Create the ' +
        label +
        ' live link</button></p>' +
        noticeHtml
      );
    };
    const vaultNames = (await Promise.resolve().then(() => this.vault.list({ tripId: trip.id })).catch(() => [])).map((d) => d.name);
    const printCountries = essentialsForTrip(trip).map((x) => ({
      country: x.content.country,
      emergency: x.content.emergency,
      safetyNotes: x.content.safetyNotes,
      healthNotes: x.content.healthNotes,
      embassies: embassiesForCountry(x.content.country),
    }));
    const printBookings = items
      .filter((it) => it.booking)
      .map((it) => ({
        title: it.title,
        when: days.find((d) => d.id === it.dayId)?.date ?? '',
        provider: it.booking?.provider ?? '',
        reference: it.booking?.reference ?? '',
        ticketNumber: it.booking?.ticketNumber ?? '',
      }));
    const printSheet = printSheetHtml({
      tripTitle: trip.title,
      dates: trip.startDate + ' to ' + trip.endDate,
      dayCount: days.length,
      sections: sectionsForEdition(this.printEdition, this.printCustom),
      documents: vaultNames,
      contacts: contactLines,
      countries: printCountries,
      bookings: printBookings,
      itineraryHtml: printHtml,
    });
    // Google Docs files: no Google account is connected, so the offer
    // is a file to open in Docs, never a Drive save. Built from the
    // already built editions above, so their exclusions carry over.
    const familyDocFile = family ? familyEditionGoogleDoc(family) : null;
    const buddyDocFile = buddy ? safetyBuddyEditionGoogleDoc(buddy) : null;
    const docButtonHtml = (label: string, actionName: string): string =>
      '<p><button type="button" class="button google-doc-download" data-action="' + actionName + '">Download for Google Docs</button> <span class="muted">A file to open in Google Docs: download it, then open it in Docs. The app does not save it to Drive.</span></p>';
    const familyDocHtml = familyDocFile ? docButtonHtml('Download for Google Docs', 'download-family-doc') : '';
    const buddyDocHtml = buddyDocFile ? docButtonHtml('Download for Google Docs', 'download-buddy-doc') : '';

    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.exports +
      '</h1></header><main>' +
      '<details class="card exports-summary"><summary><h2>At a glance</h2><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><ul class="plain">' +
      exportsSummaryLines({
        family,
        buddy,
        print,
        infographicReady: infographicSvg !== null,
      })
        .map((line) => '<li class="exports-summary__line">' + esc(line) + '</li>')
        .join('') +
      '</ul></details>' +
      '<details class="card export-card export-card--share"><summary class="export-card__head"><h2>Share my itinerary</h2><span class="export-card__audience">Pick exactly what this share carries: for family, friends, a safety buddy, or yourself on another platform.</span><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div class="export-card__body">' +
      shareHtml +
      '<p class="muted share-honesty">A copy you download or send cannot be revoked. Only the link can.</p>' +
      '</div></details>' +
      '<details class="card export-card export-card--family"><summary class="export-card__head"><h2>Share with family</h2><span class="export-card__audience">Where you are and when. No money, no references, no addresses beyond the city.</span><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div class="export-card__body">' +
      snapshotHtml(family?.snapshot) +
      (familyHtml || '<p class="muted">Nothing to show yet.</p>') +
      editionLinkHtml('family', 'family') +
      familyDocHtml +
      '</div></details>' +
      this.emergencyContactsCard(trip, contactRecords) +
      '<details class="card export-card export-card--buddy"><summary class="export-card__head"><h2>Share with a trusted contact</h2><span class="export-card__audience">For the one person who may need to find you: bookings, references and addresses. Still no money.</span><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div class="export-card__body">' +
      '<label class="share-section buddy-strip"><input type="checkbox" id="buddy-strip-references"' +
      (buddyStrip ? ' checked' : '') +
      '> <span class="share-section__label">Hide booking references</span> ' +
      '<span class="share-section__hint">Leave every booking reference out of this edition, including the preview, the Google Docs file, and a live link created while this is on.</span></label>' +
      snapshotHtml(buddy?.snapshot) +
      buddyContactsHtml +
      (buddy && buddyHtml
        ? '<ul class="export-bookings">' + buddyHtml + '</ul>'
        : buddy
          ? buddyHasStops
            ? '<p class="muted">No bookings yet. The stops on the itinerary are still part of this edition.</p>'
            : '<p class="muted">No bookings yet.</p>'
          : buddyHtml) +
      '<p class="muted share-honesty">Sharing your itinerary does not mean anyone is watching it or will respond in an emergency.</p>' +
      editionLinkHtml('buddy', 'trusted contact') +
      buddyDocHtml +
      '</div></details>' +
      '<details class="card export-card export-card--infographic"><summary class="export-card__head"><h2>Infographic edition</h2><span class="export-card__audience">The whole trip on one page, for the family chat or the fridge.</span><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div class="export-card__body">' +
      infographicHtml +
      '</div></details>' +
      '<details class="card export-card export-card--print"><summary class="export-card__head"><h2>Print or save as PDF</h2><span class="export-card__audience">A paper backup with the app\u2019s name on it. Made on demand on this device, never shared by link.</span><span class="settings-link__arrow" aria-hidden="true">\u203A</span></summary><div class="export-card__body">' +
      printPickerHtml(this.printEdition, this.printCustom) +
      '<p><button id="print-essentials" class="export-print-button btn-primary" type="button">Print or save as PDF</button></p>' +
      printSheet +
      '</div></details></main>' +
      this.tabBar(trip.id, 'trip');
    this.bindCommon();
    this.root.querySelectorAll<HTMLDetailsElement>('details.export-card').forEach((d) => {
      const key = d.className.replace(/.*export-card--(\w+).*/, '$1');
      if (this.exportsOpen.has(key)) d.open = true;
      d.addEventListener('toggle', () => {
        if (d.open) this.exportsOpen.add(key);
        else this.exportsOpen.delete(key);
      });
    });
    const printButton = this.root.querySelector('#print-essentials');
    printButton?.addEventListener('click', () => window.print());
    this.root.querySelectorAll('input[name="print-edition"]').forEach((r) => {
      r.addEventListener('change', () => {
        this.printEdition = (r as HTMLInputElement).value as PrintEditionId;
        void this.render();
      });
    });
    this.root.querySelectorAll('[data-print-section]').forEach((box) => {
      box.addEventListener('change', () => {
        const el = box as HTMLInputElement;
        this.printCustom = { ...this.printCustom, [el.getAttribute('data-print-section') as PrintSectionId]: el.checked };
        void this.render();
      });
    });
    const presetEl = this.root.querySelector('#share-preset') as HTMLSelectElement | null;
    presetEl?.addEventListener('change', () => {
      const value = presetEl.value as SharePresetId;
      if (value !== 'custom') {
        this.shareSelections.set(tripId, sharePresetSelection(value));
      }
      void this.render();
    });
    // Wire the Exports view download buttons (Defect 12 remainder).
    const exportsStatus = this.root.querySelector('.exports-summary');
    const exportsSay = (msg: string): void => {
      if (!exportsStatus) return;
      let line = exportsStatus.querySelector('.exports-status-line') as HTMLElement | null;
      if (!line) {
        line = document.createElement('p');
        line.className = 'exports-status-line';
        line.setAttribute('role', 'status');
        exportsStatus.appendChild(line);
      }
      line.textContent = msg;
    };
    this.root.querySelector('[data-action="download-infographic"]')?.addEventListener('click', () => {
      if (infographicSvg) {
        const ok = downloadFile('trip-infographic.svg', infographicSvg, 'image/svg+xml');
        if (!ok) exportsSay('The download could not start. Try taking a screenshot instead.');
      }
    });
    this.root.querySelector('[data-action="download-share-text"]')?.addEventListener('click', () => {
      if (shareText) {
        const ok = downloadFile('share-itinerary.txt', shareText, 'text/plain');
        if (!ok) exportsSay('The download could not start. Try copying the text instead.');
      }
    });
    this.root.querySelector('[data-action="download-family-doc"]')?.addEventListener('click', () => {
      if (familyDocFile) {
        const ok = downloadFile(familyDocFile.filename, familyDocFile.content, familyDocFile.contentType);
        if (!ok) exportsSay('The download could not start. Try the live link instead.');
      }
    });
    this.root.querySelector('[data-action="download-buddy-doc"]')?.addEventListener('click', () => {
      if (buddyDocFile) {
        const ok = downloadFile(buddyDocFile.filename, buddyDocFile.content, buddyDocFile.contentType);
        if (!ok) exportsSay('The download could not start. Try the live link instead.');
      }
    });
    this.root.querySelectorAll('[data-share-section]').forEach((box) => {
      box.addEventListener('change', () => {
        const el = box as HTMLInputElement;
        const id = el.getAttribute('data-share-section') as ShareSectionId | null;
        if (!id) return;
        const current = this.shareSelections.get(tripId) ?? sharePresetSelection('family');
        this.shareSelections.set(tripId, { ...current, [id]: el.checked });
        void this.render();
      });
    });
    const buddyStripEl = this.root.querySelector(
      '#buddy-strip-references',
    ) as HTMLInputElement | null;
    buddyStripEl?.addEventListener('change', () => {
      this.buddyStripSelections.set(tripId, buddyStripEl.checked);
      void this.render();
    });
  }

  // ---------- Money view ----------

  private async renderMoney(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const items = await this.repo.listTripItems(tripId);
    const view = buildMoneyView({ trip, days, items });
    const carbonTotal = tripCarbonTotal(items, tripId);
    const fx = await this.repo.getFxSettings();
    const splitHtml = await this.moneySplitSection(trip, items);
    // Money completion: the shared expense ledger, ECB conversion,
    // and the budget view. The ECB table comes from the feed seam
    // (cached on device; a failed fetch falls back to the cache and
    // the sections say so). The home currency is the traveler's fx
    // home: the same home every other conversion in this view uses.
    const expenses = await this.repo.listExpenses(tripId);
    const companions = await this.repo.listCompanions(tripId);
    const ecb = await ensureEcbRates(this.repo, this.ecbFetcher, todayIso());
    const budget = buildBudgetView({
      trip,
      days,
      items,
      expenses,
      homeCurrency: fx.homeCurrency,
      table: ecb.table,
    });
    const expensesHtml = this.moneyExpensesSection(trip, expenses, companions, fx.homeCurrency, ecb);
    const budgetHtml = this.moneyBudgetSection(budget, ecb);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.money +
      '</h1></header><main>' +
      this.kitStrip(trip.id, 'money') +
      (carbonTotal.totalKg > 0 ? '<p class="muted money-carbon">Flights on this trip: about ' + String(carbonTotal.totalKg) + ' kg CO2e total</p>' : '') +
      this.moneyOverviewHtml(view, fx, trip.id) +
      this.moneyFxSectionHtml(view, fx) +
      moneyChartHtml(view.spendItemsByCurrency, items) +
      splitHtml +
      expensesHtml +
      budgetHtml +
      '<div id="money-forecast"></div><div id="money-customs"></div>' +
      this.statementImportHtml(trip, items) +
      '</main>' +
      this.tabBar(trip.id, 'wallet');
    this.bindCommon();
    const forecastHost = this.root.querySelector('#money-forecast');
    const forecastCard = budgetForecastCard(trip.id, budget, todayIso(), () => void this.render());
    if (forecastHost && forecastCard) forecastHost.appendChild(forecastCard);
    const customsCard = moneyCustomsCard(trip.destinations);
    if (customsCard) this.root.querySelector('#money-customs')?.appendChild(customsCard);
    void this.applyPackMoneyPrecedence(trip);
    // The split section's Add companions link lands on the Trip tab;
    // flag the scroll so the companions card is what the traveler
    // arrives at, not the top of a long page.
    this.root.querySelector('[data-action="goto-companions"]')?.addEventListener('click', () => {
      this.scrollToCompanions = true;
    });
    const statementInput = this.root.querySelector('#statement-file') as HTMLInputElement | null;
    statementInput?.addEventListener('change', () => {
      const file = statementInput.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        this.statementText = text;
        this.statementFileName = file.name;
        this.statementTripId = trip.id;
        this.refreshStatementPlan(trip, items);
        void this.render();
      });
    });
    const currencySelect = this.root.querySelector(
      '#statement-currency',
    ) as HTMLSelectElement | null;
    currencySelect?.addEventListener('change', () => {
      this.statementCurrencyChoice = currencySelect.value;
      if (this.statementText) this.refreshStatementPlan(trip, items);
      void this.render();
    });
  }

  // Rebuild the statement review from the picked file's text. A file
  // that cannot be read as a statement at all leaves an error line
  // instead of a plan; per row problems live inside the plan.
  private refreshStatementPlan(trip: Trip, items: Item[]): void {
    const currency = this.statementCurrencyChoice ?? defaultStatementCurrency(items);
    const parsed = parseStatementCsv(this.statementText, currency);
    this.statementError = parsed.error;
    this.statementPlan =
      parsed.error === null
        ? planStatementImport(parsed, { startDate: trip.startDate, endDate: trip.endDate }, items)
        : null;
  }

  // The statement import section of the Money view: a file picker and
  // a currency choice, then, once a file is picked, the review the
  // traveler confirms before anything is saved: rows found, rows in
  // the trip dates, duplicates, the exact total, and every skipped row
  // listed with its reason. This is the free path from UI-SPEC.md: no
  // bank connection is offered or needed.
  private statementImportHtml(trip: Trip, items: Item[]): string {
    const chosen = this.statementCurrencyChoice ?? defaultStatementCurrency(items);
    const options = Array.from(
      new Set([
        ...tripCurrencies(items),
        'USD', 'EUR', 'GBP', 'JPY', 'THB', 'VND', 'KHR', 'INR', 'AUD', 'CAD',
      ]),
    );
    let out =
      '<section class="card money__statement"><h2>Import a bank statement</h2>' +
      '<p class="muted">Export a CSV statement from your bank and pick it here. No bank connection is needed: the file is read on this device, spends inside the trip dates are offered below, and nothing is saved until you confirm. Amounts signed negative count as purchases; money in is reported, never imported as a spend.</p>' +
      '<p><label>Statement currency <select id="statement-currency" autocomplete="off">' +
      options
        .map(
          (code) =>
            '<option value="' + esc(code) + '"' + (code === chosen ? ' selected' : '') + '>' +
            esc(code) +
            '</option>',
        )
        .join('') +
      '</select></label></p>' +
      '<p><label class="btn-secondary import-hub__file-label">Choose a statement file<input type="file" id="statement-file" accept=".csv,text/csv" class="sr-only" /></label></p>';
    if (this.statementError && this.statementTripId === trip.id) {
      out += '<p class="money__statement-error">' + esc(this.statementError) + '</p>';
    }
    const plan = this.statementTripId === trip.id ? this.statementPlan : null;
    if (plan) {
      const fmtRow = (date: string | null, description: string, cents: number | null): string =>
        (date ? dateLabel(date) + ' · ' : '') +
        esc(description) +
        (cents !== null ? ' · ' + formatCents(cents) + ' ' + esc(plan.currency) : '');
      out +=
        '<h3>Review ' + esc(this.statementFileName || 'statement') + '</h3><ul class="plain money__statement-review">' +
        statementReviewLines(plan)
          .map((line) => '<li>' + esc(line) + '</li>')
          .join('') +
        '</ul>';
      if (plan.toImport.length > 0) {
        out +=
          '<ul class="plain money__statement-rows">' +
          plan.toImport
            .map((row) => '<li>' + fmtRow(row.date, row.description, row.amountCents) + '</li>')
            .join('') +
          '</ul>';
      }
      const skipped: string[] = [
        ...plan.outOfRange.map(
          (row) => fmtRow(row.date, row.description, row.amountCents) + ' (outside the trip dates)',
        ),
        ...plan.duplicates.map(
          (row) => fmtRow(row.date, row.description, row.amountCents) + ' (already imported)',
        ),
        ...plan.credits.map(
          (row) => fmtRow(row.date, row.description, row.amountCents) + ' (money in, not a spend)',
        ),
        ...plan.malformed.map(
          (row) => 'Line ' + row.line + ': ' + esc(row.reason),
        ),
      ];
      if (skipped.length > 0) {
        out +=
          '<h3>Skipped</h3><ul class="plain money__statement-skipped">' +
          skipped.map((line) => '<li>' + line + '</li>').join('') +
          '</ul>';
      }
      out +=
        '<p><button class="btn-primary" data-action="statement-confirm" data-trip="' +
        trip.id +
        '"' +
        (plan.toImport.length === 0 ? ' disabled' : '') +
        '>Import ' +
        plan.toImport.length +
        (plan.toImport.length === 1 ? ' spend' : ' spends') +
        '</button> <button class="btn-secondary" data-action="statement-cancel">Discard</button></p>';
    }
    return out + '</section>';
  }


  // The Split section of the Money view: pick who shares each costed
  // item, see what each person owes. People are the owner ("You") plus
  // the trip's companions; with no companions there is nobody to split
  // with yet, and the section says where to add them.
  // The shared expense ledger section lives in ui/money-view.ts; this
  // keeps the class surface the tests and callers already use.
  private moneyExpensesSection(
    trip: Trip,
    expenses: Expense[],
    companions: Companion[],
    homeCurrency: string | null,
    ecb: EcbRatesResult,
  ): string {
    return buildExpensesSectionHtml(trip, expenses, companions, homeCurrency, ecb, this.expenseError);
  }

  // The budget section lives in ui/money-view.ts.
  private moneyBudgetSection(budget: BudgetView, ecb: EcbRatesResult): string {
    return buildBudgetSectionHtml(budget, ecb);
  }

  // The split section lives in ui/money-view.ts; this loads its data.
  private async moneySplitSection(trip: Trip, items: Item[]): Promise<string> {
    const companions = await this.repo.listCompanions(trip.id);
    const splits = await this.repo.listCostSplits(trip.id);
    return buildSplitSectionHtml(trip, items, companions, splits);
  }

  // ---------- Ticket view ----------

  private async renderTicket(tripId: string, itemId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const items = await this.repo.listTripItems(tripId);
    const item = items.find((i) => i.id === itemId);
    if (!item) {
      this.root.innerHTML = notFoundHtml('ticket', tripId);
      return;
    }
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      esc(trip.id) +
      '/today">Back to today</a><h1>' +
      s.ticket +
      '</h1></header><main><div id="ticket-mount"></div></main>';
    const el = this.root.querySelector('#ticket-mount');
    if (el) {
      // The pass shows the booking's own document from the vault when
      // one is linked to it; the object URL is revoked when the view is
      // destroyed. Without a document the pass renders its details with
      // the no document placeholder.
      const seq = this.renderSeq;
      let documentUrl: string | undefined;
      let documentName: string | undefined;
      try {
        const doc = await this.vault.documentForItem(tripId, itemId);
        if (doc && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const blob = await this.vault.open(doc.id);
          documentUrl = URL.createObjectURL(blob);
          documentName = doc.name;
        }
      } catch {
        // A vault read failure leaves the pass documentless, never broken.
        documentUrl = undefined;
        documentName = undefined;
      }
      if (seq !== this.renderSeq) {
        if (documentUrl) URL.revokeObjectURL(documentUrl);
        return;
      }
      this.mounts.push(
        mountTicket(el as HTMLElement, { item, documentUrl, documentName }),
      );
      if (documentUrl) {
        const url = documentUrl;
        this.mounts.push({
          destroy: () => {
            URL.revokeObjectURL(url);
          },
        });
      }
    }
  }

  // ---------- Wallet view ----------

  private async renderWallet(tripId: string, openItemId: string | null): Promise<void> {
    const seq = this.renderSeq;
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      trip.id +
      '/vault">Back to Documents</a><h1>Ticket wallet</h1></header><main><div id="wallet-mount"></div></main>' +
      this.tabBar(trip.id, 'wallet');
    const el = this.root.querySelector('#wallet-mount');
    if (!el) return;
    const [items, days] = await Promise.all([
      this.repo.listTripItems(trip.id),
      this.repo.listDays(trip.id),
    ]);
    const handle = await mountWallet(el as HTMLElement, {
      tripId: trip.id,
      vault: this.vault,
      items,
      days,
      openItemId,
      onUnlocked: () => void this.render(),
    });
    if (seq !== this.renderSeq) {
      handle.destroy();
      return;
    }
    this.mounts.push(handle);
  }

  // ---------- Vault view ----------

  private async renderVault(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      trip.id +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.documents +
      '</h1></header><main>' +
      this.kitStrip(trip.id, 'documents') +
      '<div id="vault-mount"></div></main>' +
      this.tabBar(trip.id, 'wallet');
    const vaultEl = this.root.querySelector('#vault-mount');
    if (vaultEl) {
      // The wallet section groups the trip's ticket documents by
      // booking; it needs the trip's items and days to do the grouping.
      const [walletItems, walletDays] = await Promise.all([
        this.repo.listTripItems(trip.id),
        this.repo.listDays(trip.id),
      ]);
      this.mounts.push(
        mountVault(vaultEl as HTMLElement, this.vault, trip.id, {
          createdBy: AUTHOR,
          walletItems,
          walletDays,
        }),
      );
    }
  }

  // ---------- Checks view ----------

  private async renderChecks(tripId: string): Promise<void> {
    const trip = await this.repo.getTrip(tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const checks = dedupeChecks(await this.repo.listChecks(tripId));
    const days = await this.repo.listDays(tripId);
    const dayLabel = (id: string | null): string => {
      const d = days.find((x) => x.id === id);
      return d ? dateLabel(d.date) : 'Trip level';
    };
    const readiness = await this.readinessCard(trip, days, await this.allTripItems(tripId));
    const today = todayIso();
    const fmt = (key: string): string => dateLabel(key);
    // Names for the people a shared check is for or was finished by.
    const meId = this.account?.currentUser()?.id ?? null;
    const members = this.account && meId ? await this.account.listTripMembers(tripId).catch(() => []) : [];
    const whoFaces = meId && (members.length > 1 || checks.some((c) => c.assignee || c.completedBy)) ? await profileService().faces(toRemoteId(tripId)) : new Map();
    const whoLabel = (userId: string): string => memberLabel(whoFaces.get(userId), userId, meId);
    const liveItemIds = new Set((await this.allTripItems(tripId)).map((i) => i.id));
    const reservedLive = (c: Check): boolean => !!c.reservedItemId && liveItemIds.has(c.reservedItemId);
    const row = (c: Check): string =>
      '<li class="today-checks__item checks-row' +
      (!checkIsOpen(c) ? ' checks-row--done done' : '') +
      '"><span class="today-checks__title checks-row__title">' +
      esc(c.title) +
      '</span>' +
      (c.notes
        ? '<details class="checks-row__notes"><summary>Details</summary><p>' + linkifyHtml(c.notes) + '</p></details>'
        : '') +
      '<span class="today-checks__meta checks-row__meta">' +
      (c.done ? 'Done' : c.status === 'skipped' ? 'Skipped' : c.status === 'cancelled' ? 'Cancelled' : c.status === 'not-applicable' ? 'Does not apply' : s.checkDeadline + ' ' + fmt(c.deadline)) +
      (c.dayId ? ' · ' + dayLabel(c.dayId) : '') +
      (checkWhoLine(c, whoLabel, meId) ? ' · ' + esc(checkWhoLine(c, whoLabel, meId)) : '') +
      '</span><button class="today-checks__complete checks-row__toggle' +
      (!checkIsOpen(c) ? ' btn-secondary' : '') +
      '" data-action="check-toggle" data-check="' +
      c.id +
      '">' +
      (!checkIsOpen(c) ? 'Reopen' : 'Done') +
      '</button>' +
      (checkIsOpen(c) && c.dayId && !reservedLive(c) ? '<button class="btn-tertiary checks-row__reserve" data-action="check-reserve" data-check="' + c.id + '">Reserve time</button>' : '') +
      (reservedLive(c) ? '<span class="muted checks-row__reserved">Time reserved on the plan</span>' : '') +
      (checkIsOpen(c) && c.dayId ? '<button class="btn-tertiary checks-row__plan" data-action="check-to-plan" data-check="' + c.id + '">Put on the plan</button>' : '') +
      (checkIsOpen(c) ? '<button class="btn-tertiary checks-row__close" data-action="check-close" data-check="' + c.id + '">Does not apply</button>' : '') +
      (checkIsOpen(c) ? checkAssignHtml(c, members, (id) => memberLabel(whoFaces.get(id), id, meId)) : '') +
      '</li>';
    const byDeadline = (x: Check, y: Check): number => x.deadline.localeCompare(y.deadline);
    const open = checks.filter((c) => checkIsOpen(c)).sort(byDeadline);
    const overdue = open.filter((c) => c.deadline < today);
    const coming = open.filter((c) => c.deadline >= today);
    const finished = checks.filter((c) => !checkIsOpen(c)).sort(byDeadline);
    const group = (title: string, list: Check[], mod = ''): string =>
      list.length
        ? '<div class="today-checks__group' + (mod ? ' today-checks__group--' + mod : '') + '"><h3>' +
          title +
          ' · ' +
          list.length +
          '</h3><ul class="today-checks__list checks-list">' +
          list.map(row).join('') +
          '</ul></div>'
        : '';
    const rows =
      group('Overdue', overdue, 'overdue') + group('Coming up', coming) + group('Done', finished);
    this.root.innerHTML =
      '<header><a href="#/trip/' +
      trip.id +
      '">Back to ' +
      esc(trip.title) +
      '</a><h1>' +
      s.tasks +
      '</h1></header><main>' +
      this.tripStrip(trip.id, 'tasks') +
      (readiness ? readiness.html : '') +
      '<section class="card checks-card today-checks"><h2>' +
      'Checklist' +
      '</h2>' +
      (rows ||
        '<ul class="plain"><li class="checks-empty">' +
          emptyStateHtml('no-tasks', { href: '#/trip/' + trip.id + '/packing' }) +
          '</li></ul>') +
      '</section>' +
      '<section class="card checks-add"><h2>Add a to-do</h2>' +
      '<label>What needs doing<input id="check-new-title" type="text" autocomplete="off" placeholder="Book the airport transfer"></label>' +
      '<label>Due<input id="check-new-due" type="date" autocomplete="off" value="' + esc(trip.startDate) + '" min="' + esc(trip.startDate) + '" max="' + esc(trip.endDate) + '"></label>' +
      '<label class="checks-add__anchor"><input id="check-new-anchor" type="checkbox"> Keep the same distance from the trip start if the dates move</label>' +
      '<label>Repeat<select id="check-new-repeat" autocomplete="off"><option value="0">Does not repeat</option><option value="1">Every day</option><option value="2">Every 2 days</option><option value="7">Every week</option></select></label>' +
      '<p><button class="btn-primary" data-action="check-create" data-trip="' + trip.id + '">Add to-do</button></p></section>' +
      '<section class="card checks-packing-card"><h2>' +
      s.packing +
      '</h2><p class="muted">The packing list lives with the tasks: packed once, checked off here.</p>' +
      '<p><a class="button" href="#/trip/' +
      trip.id +
      '/packing">Open the packing list</a></p></section>' +
      '</main>' +
      this.tabBar(trip.id, 'trip');
    mountEmptyDemos(this.root);
    if (checks.length >= 2 && checks.every((c) => c.done)) this.prependMoment({ pose: 'cheer', title: 'Everything on the list is done.', detail: checks.length + ' to-dos, all checked off. Nothing left but the fun part.' });
    this.root.querySelectorAll<HTMLSelectElement>('select[data-check-assign]').forEach((sel) => {
      sel.addEventListener('change', () => {
        void (async () => {
          const check = (await this.repo.listChecks(tripId)).find((c) => c.id === sel.dataset.checkAssign);
          if (!check) return;
          const next = { ...check };
          if (sel.value) next.assignee = sel.value;
          else delete next.assignee;
          await this.repo.saveCheckUndoable(next, sel.value ? 'To-do assigned' : 'To-do unassigned');
          await this.render();
        })();
      });
    });
    this.bindCommon();
  }

  // ---------- Share view ----------

  // ---------- Share target ----------

  // The receive route for the Web Share Target registered in the
  // manifest. A share from mail or a browser lands here carrying title,
  // text, and url; the text runs through the same parser as a paste and
  // the bookings wait in the same review queue state (this.parsed) on
  // the trip the traveler picks. The share itself adds nothing to any
  // trip: the trip page shows the found bookings with the usual Add
  // button, and only that confirm writes anything.
  private async renderShareTarget(): Promise<void> {
    let content = parseShareTargetParams({
      search: location.search,
      hash: location.hash,
    });
    // Scrub the shared parameters from the address bar and history so
    // the shared confirmation text does not persist for the life of the
    // view (fix/share-target-url-scrub).
    if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
      history.replaceState(null, '', location.pathname + '#/share-target');
    }
    // The native share extension's arrivals: files and images the Web
    // Share Target cannot carry (services/share-inbox.ts). The drain
    // is one time, so a re render finds the inbox empty and the view
    // keeps what the arrival produced. Text and text bearing files (a
    // saved booking email, a calendar file) join the same parse as a
    // web share; other files are named in the view below.
    const nativeShares = await takeNativeShares();
    let nativeText = '';
    let nativeUrl = '';
    for (const share of nativeShares) {
      if (share.kind === 'url' && share.url) {
        if (!nativeUrl) nativeUrl = share.url;
      } else if (share.kind === 'text' && share.text) {
        nativeText = nativeText ? nativeText + '\n' + share.text : share.text;
      } else if (share.kind === 'file' && share.file) {
        if (isTextLikeShareFile(share.file)) {
          const fileText = await share.file.text().catch(() => '');
          if (fileText) nativeText = nativeText ? nativeText + '\n' + fileText : fileText;
        } else if (!this.shareNativeFiles.some((f) => f.name === share.file?.name && f.size === share.file?.size)) {
          this.shareNativeFiles = [...this.shareNativeFiles, share.file];
        }
      }
    }
    if (!content && (nativeText || nativeUrl)) {
      content = { title: '', text: nativeText, url: nativeUrl };
      nativeText = '';
    }
    if (content) {
      let text = sharedText(content);
      if (nativeText) text = text ? text + '\n' + nativeText : nativeText;
      if (text !== this.shareParsedKey) {
        this.shareParsedKey = text;
        this.parseOutcome = await this.parser.parse(text);
        this.parsed = this.parseOutcome.bookings;
        this.parsedExtras = this.parseOutcome.extras;
        this.parsedSourceText = text;
        // The share queue is unbound: the traveler picks the trip.
        this.parseTripId = null;
      }
    }
    const trips = await this.repo.listTrips();
    this.shareIdea = content ? placeIdeaFromShare(content) : null;
    // The share view shows the same review flags as the trip page
    // (without trip context, so no already on trip flags): a shared
    // train or event says here, not only later, that it cannot be
    // saved yet.
    const shareFlags = reviewFlagsFor(
      [...this.parsed, ...this.parsedExtras],
      this.parsedSourceText,
    );
    const shareFlagsHtml = (b: ParsedTier1Booking): string => {
      const own = shareFlags.filter((f) => f.booking === b);
      return own.length
        ? '<ul class="plain">' +
            own
              .map(
                (f) =>
                  '<li class="muted">' +
                  esc(f.message) +
                  (f.sourceExcerpt
                    ? '<details class="flag-source"><summary>See the source</summary><pre>' +
                      esc(f.sourceExcerpt) +
                      '</pre></details>'
                    : '') +
                  (f.details?.length
                    ? '<ul class="plain">' +
                      f.details.map((line) => '<li>' + esc(line) + '</li>').join('') +
                      '</ul>'
                    : '') +
                  '</li>',
              )
              .join('') +
            '</ul>'
        : '';
    };
    const found = [...this.parsed, ...this.parsedExtras]
      .map((b) => {
        if (b.kind === 'flight') {
          return (
            '<li>' +
            esc(b.flightNumber) +
            ' ' +
            esc(b.fromCity) +
            ' to ' +
            esc(b.toCity) +
            ', ' +
            dateLabel(b.dateIso) +
            shareFlagsHtml(b) +
            '</li>'
          );
        }
        if (b.kind === 'hotel') {
          return (
            '<li>' +
            esc(b.propertyName) +
            ', ' +
            dateLabel(b.checkInDate) +
            ' to ' +
            dateLabel(b.checkOutDate) +
            shareFlagsHtml(b) +
            '</li>'
          );
        }
        if (b.kind === 'train') {
          return (
            '<li>' +
            esc(b.operator) +
            (b.trainNumber ? ' ' + esc(b.trainNumber) : '') +
            ' ' +
            esc(b.fromStation) +
            ' to ' +
            esc(b.toStation) +
            ', ' +
            dateLabel(b.dateIso) +
            shareFlagsHtml(b) +
            '</li>'
          );
        }
        if (b.kind === 'transport') {
          return (
            '<li>' +
            (b.serviceNumber ? esc(b.serviceNumber) + ' ' : '') +
            esc(b.fromName) +
            ' to ' +
            esc(b.toName) +
            ', ' +
            dateLabel(b.dateIso) +
            shareFlagsHtml(b) +
            '</li>'
          );
        }
        return (
          '<li>' +
          esc(b.title) +
          (b.venue ? ', ' + esc(b.venue) : '') +
          ', ' +
          dateLabel(b.dateIso) +
          shareFlagsHtml(b) +
          '</li>'
        );
      })
      .join('');
    this.root.innerHTML =
      '<header><a href="#/">' +
      s.appName +
      '</a><h1>' +
      s.shareTargetTitle +
      '</h1></header><main>' +
      (content
        ? '<section class="card share-target__review"><p>' +
          s.shareTargetNote +
          '</p>' +
          (this.parsed.length || this.parsedExtras.length
            ? '<ul class="plain share-target__found">' + found + '</ul>'
            : '<p class="muted">' + s.noBookingsFound + '</p>') +
          '</section>'
        : '<section class="card share-target__review share-target__review--empty"><p class="muted">' +
          s.shareTargetEmpty +
          '</p></section>') +
      // A share that is a whole itinerary document, not a single
      // booking: offer the trip import beside the booking queue. The
      // document's own dates and days drive it, exactly as on Home.
      (content && looksLikeItineraryDocument(this.parsedSourceText)
        ? '<section class="card share-target__doc"><p>This looks like a whole itinerary document, not a single booking.</p>' +
          '<p><button class="btn-primary" data-action="share-doc-import">Import it as a new trip</button></p></section>'
        : '') +
      (content && trips.length && placeIdeaFromShare(content)
        ? '<section class="card share-target__idea"><p>This looks like a place. Save it as an idea and decide the day later.</p>' +
          '<p><select id="share-idea-trip" aria-label="Trip" autocomplete="off">' +
          trips.map((t) => '<option value="' + esc(t.id) + '">' + esc(t.title) + '</option>').join('') +
          '</select> <button class="btn-primary" data-action="share-idea">Save as an idea</button></p></section>'
        : '') +
      (this.shareNativeFiles.length
        ? '<section class="card share-target__files"><p>Files that arrived with the share and are not imported automatically:</p><ul class="plain">' +
          this.shareNativeFiles.map((f) => '<li>' + esc(f.name) + '</li>').join('') +
          '</ul></section>'
        : '') +
      (trips.length
        ? '<section class="card share-target__trips"><h2 class="share-target__trips-title">Pick a trip</h2><ul class="plain">' +
          trips
            .map(
              (t) =>
                '<li><a href="#/trip/' + t.id + '">' + esc(t.title) + '</a></li>',
            )
            .join('') +
          '</ul></section>'
        : '<p class="muted">' + s.shareTargetNoTrips + '</p>') +
      '</main>';
    this.bindCommon();
  }

  // The read only day snapshot view behind a /d/<token> link
  // (foundation share_links, kind 'day_snapshot'). The foundation
  // resolve is the authority: a revoked or expired token resolves to
  // nothing, and a payload that does not parse as a snapshot renders
  // the same inactive page, so this view can never show more than
  // the snapshot the traveler chose to share.
  private async renderDaySnapshot(token: string): Promise<void> {
    const snapshot = this.pushShare ? await this.pushShare.resolveDayShare(token) : null;
    if (!snapshot) {
      this.root.innerHTML =
        '<main><section class="card share-inactive"><h1 class="share-inactive__title">This share link is not active.</h1><p class="muted share-inactive__note">'+SHARE_INACTIVE_NOTE+'</p></section></main>';
      return;
    }
    const rows = daySnapshotLines(snapshot)
      .map((line) => '<li class="share-row">' + esc(line) + '</li>')
      .join('');
    this.root.innerHTML =
      '<header><h1 class="share-receive__title">' +
      (snapshot.singleBlock ? 'Shared from a trip' : 'A day from a trip') +
      '</h1></header><main class="share-receive"><section class="card share-day"><h2 class="share-day__head">' +
      dateLabel(snapshot.date) +
      '</h2><ul class="plain">' +
      rows +
      '</ul></section></main>';
  }

  // After a replan lands on this device: companions learn the plan
  // moved, and when the person applying it is not the trip owner,
  // the owner hears about it too. Fire and forget with honest
  // outcomes: a failure or an unsynced trip simply produces nothing,
  // and the dedupe keys make a repeat harmless.
  private notifyReflowApplied(trip: Trip, planId: string): void {
    if (!this.pushShare) return;
    const user = this.account?.currentUser() ?? null;
    const actorIsOwner = !user || trip.createdBy === user.id || trip.createdBy === AUTHOR;
    void this.pushShare
      .notifyReflowApplied({ tripId: trip.id, planId, actorIsOwner })
      .catch(() => undefined);
  }

  // The Money page builders live in ui/money-view.ts; these keep the
  // class surface the tests and callers already use.
  private moneyOverviewHtml(
    view: Parameters<typeof buildOverviewHtml>[0],
    fx?: Parameters<typeof buildOverviewHtml>[1],
    tripId?: string,
  ): string {
    return buildOverviewHtml(view, fx, tripId);
  }

  private moneyFxSectionHtml(
    view: Parameters<typeof buildFxSectionHtml>[0],
    fx: Parameters<typeof buildFxSectionHtml>[1],
  ): string {
    return buildFxSectionHtml(view, fx, this.fxRateNotice);
  }

  private async renderShare(token: string): Promise<void> {
    const link = await this.repo.findShareLink(token);
    if (!link) {
      // No local record: ask the server (the recipient's device, or sync off).
      const remote = await resolveServerShare(token);
      if (remote && remote.days.length > 0) {
        const sections = remote.days
          .slice()
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((day) => {
            const rows = remote.items
              .filter((i) => i.dayId === day.id)
              .map((i) => {
                const label =
                  i.booking?.fromCity && i.booking?.toCity
                    ? 'Flight ' + i.booking.fromCity + ' to ' + i.booking.toCity
                    : i.title;
                const when =
                  i.startMin !== null
                    ? minutesToLabel(i.startMin) +
                      (i.endMin !== null && i.endMin !== i.startMin ? ' to ' + minutesToLabel(i.endMin) : '')
                    : '';
                return (
                  '<li class="share-row"><span class="time">' + esc(when) + '</span> ' + esc(label) +
                  (i.kind === 'bench' ? ' <span class="tag">optional</span>' : '') + '</li>'
                );
              })
              .join('');
            return (
              '<section class="card share-day"><h2 class="share-day__head">' + dateLabel(day.date) +
              '</h2><ul class="plain">' + rows + '</ul></section>'
            );
          });
        this.root.innerHTML =
          '<header><h1 class="share-receive__title">Shared itinerary</h1></header><main class="share-receive">' + sections.join('') + '</main>';
        return;
      }
      this.root.innerHTML = '<main><section class="card share-inactive"><h1 class="share-inactive__title">This share link is not active.</h1><p class="muted share-inactive__note">'+SHARE_INACTIVE_NOTE+'</p></section></main>';
      return;
    }
    // Edition links render the payload they carry, and only that
    // payload: the family page shows the family field set, the buddy
    // page the buddy field set (contacts and booking detail included).
    // A link claiming an edition whose payload does not validate
    // fails closed, like every other share surface.
    const editionPayload = editionPayloadFromLink(link);
    if (editionPayload) {
      const view = editionShareView(editionPayload);
      const contactsHtml = view.emergencyContacts.length
        ? '<section class="card share-contacts"><h2>Emergency contacts</h2><p class="share-contacts__list">' +
          view.emergencyContacts.map((c) => esc(c)).join(' · ') +
          '</p></section>'
        : '';
      const sections = view.days
        .map((day) => {
          const rows = [...day.lines, ...day.bookingLines]
            .map((line) => '<li class="share-row">' + esc(line) + '</li>')
            .join('');
          return (
            '<section class="card share-day"><h2 class="share-day__head">' +
            dateLabel(day.date) +
            (day.title ? ' · ' + esc(day.title) : '') +
            '</h2><ul class="plain">' +
            rows +
            '</ul></section>'
          );
        })
        .join('');
      this.root.innerHTML =
        '<header><h1 class="share-receive__title">' + esc(view.heading) + '</h1></header><main class="share-receive">' + contactsHtml + sections + '</main>';
      return;
    }
    if ((link as { edition?: unknown }).edition !== undefined) {
      this.root.innerHTML = '<main><section class="card share-inactive"><h1 class="share-inactive__title">This share link is not active.</h1><p class="muted share-inactive__note">'+SHARE_INACTIVE_NOTE+'</p></section></main>';
      return;
    }
    const trip = await this.repo.getTrip(link.tripId);
    if (!trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(trip.id);
    const allItems = await this.repo.listTripItems(trip.id);
    // The public share page renders ONLY the sanitized model: the same
    // allowlist the export editions use. Private items, branch items,
    // references, addresses, costs, and the trip's own title and
    // destinations never reach this page. If the payload fails the
    // safety scan, the page fails closed, like the editions do.
    let share;
    try {
      share = sanitizeTripForShare(trip, days, allItems);
      assertShareSafe(share);
    } catch {
      this.root.innerHTML = '<main><section class="card share-inactive"><h1 class="share-inactive__title">This share link is not active.</h1><p class="muted share-inactive__note">'+SHARE_INACTIVE_NOTE+'</p></section></main>';
      return;
    }
    const sections = share.days.map((day) => {
      const rows = day.items
        .map((i) => {
          const label =
            i.kind === 'booking' && i.fromCity !== null && i.toCity !== null
              ? 'Flight ' + i.fromCity + ' to ' + i.toCity
              : i.title;
          const when =
            i.startMin !== null
              ? minutesToLabel(i.startMin) +
                (i.endMin !== null && i.endMin !== i.startMin
                  ? ' to ' + minutesToLabel(i.endMin)
                  : '')
              : '';
          return (
            '<li class="share-row"><span class="time">' +
            esc(when) +
            '</span> ' +
            esc(label) +
            (i.kind === 'bench' ? ' <span class="tag">optional</span>' : '') +
            '</li>'
          );
        })
        .join('');
      return (
        '<section class="card share-day"><h2 class="share-day__head">' +
        dateLabel(day.date) +
        '</h2><ul class="plain">' +
        rows +
        '</ul></section>'
      );
    });
    this.root.innerHTML =
      '<header><h1 class="share-receive__title">Shared itinerary</h1></header><main class="share-receive">' + sections.join('') + '</main>';
  }

  // ---------- Actions ----------

  /** Settings one tap away on every trip screen: a gear on the first header. */
  private addSettingsGear(): void {
    if (!this.root.querySelector('.tab-bar')) return;
    const head = this.root.querySelector('header');
    if (!head || head.querySelector('.icon-btn')) return;
    const a = document.createElement('a');
    a.className = 'icon-btn header-settings';
    a.href = '#/settings';
    a.setAttribute('aria-label', 'Settings');
    a.title = 'Settings';
    a.innerHTML = icon('settings');
    head.appendChild(a);
  }

  /** B7: the Today answer comes first; the whole day is one tap away while it is under way. */
  private wholeDayOpen: boolean | null = null;
  private todayModeOverride: TodayMode | null = null;
  private todayModeChoice: ModeChoice = { mode: 'planning', why: '' };
  private wholeDayFolded(isToday: boolean, hasNext: boolean): boolean {
    if (this.wholeDayOpen !== null) return !this.wholeDayOpen;
    void hasNext;
    return isToday && modeFoldsDay(this.todayModeChoice.mode);
  }
  /** D5: read the situation, honour the traveler's override, and say why. */
  private todayModeFor(isToday: boolean, nowMin: number, next: Item | null | undefined, under: readonly Item[]): TodayMode {
    const nextStart = next?.startMin ?? null;
    const choice = chooseMode({
      isToday,
      nowMin,
      nextInMin: nextStart !== null && nextStart > nowMin ? nextStart - nowMin : null,
      inStop: under.some((i) => i.status !== 'dropped' && i.startMin !== null && i.startMin <= nowMin && nowMin < (i.endMin ?? i.startMin + (i.durationMin ?? 0))),
    });
    this.todayModeChoice = this.todayModeOverride
      ? { mode: this.todayModeOverride, why: 'You chose this view.' }
      : choice;
    return this.todayModeChoice.mode;
  }
  private todayModeChipHtml(): string {
    const c = this.todayModeChoice;
    return (
      '<p class="today-mode" data-mode="' + c.mode + '"><span class="today-mode__label">' + esc(MODE_LABEL[c.mode]) +
      '</span> <span class="today-mode__why">' + esc(c.why) + '</span> ' +
      '<button type="button" class="today-mode__change" data-action="today-mode-change">Change</button></p>'
    );
  }
  private wholeDayToggleHtml(isToday: boolean, hasNext: boolean, count: number): string {
    const folded = this.wholeDayFolded(isToday, hasNext);
    return (
      '<button type="button" class="today-whole-toggle" aria-expanded="' + (folded ? 'false' : 'true') +
      '" aria-controls="today-whole-day">' + esc(wholeDayLabel(count)) + '</button>'
    );
  }
  private wholeDayAttrs(isToday: boolean, hasNext: boolean): string {
    return ' id="today-whole-day"' + (this.wholeDayFolded(isToday, hasNext) ? ' hidden' : '');
  }

  /** B3: the skyline rises once per arrival in a city; the seen list is device local. */
  private skylineRises(tripId: string, city: string | null, arrivalActive: boolean): boolean {
    if (!city) return false;
    const key = arrivalKey(tripId, city);
    let seen: string[] = [];
    try { seen = JSON.parse(localStorage.getItem('arrival-ceremony-seen') ?? '[]') as string[]; } catch { /* no storage */ }
    if (!shouldRise({ arrivalActive, key, seen })) return false;
    try { localStorage.setItem('arrival-ceremony-seen', JSON.stringify(markSeen(seen, key))); } catch { /* no storage */ }
    return true;
  }

  /** C3: the sky over the day's destination, lit by its own sun. Null without coordinates. */
  private skyOver(day: Day, items: readonly Item[], city: string | null): SkyLook | null {
    for (const it of items) {
      if (it.dayId !== day.id && it.dayId !== undefined && it.dayId !== null) continue;
      const c = itemCoords(it);
      if (c) return skyLook(sunPosition(c.lat, c.lng, Date.now()));
    }
    const mid = cityCenter(city);
    return mid ? skyLook(sunPosition(mid.lat, mid.lng, Date.now())) : null;
  }

  /** C6: recent fixes while the app is open, kept in memory only, never saved. */
  private recentFixes: Fix[] = [];
  private mountPresence(pos: { lat: number; lng: number } | null, items: readonly Item[], isToday: boolean, next: Item | null, nowMin: number): void {
    if (!isToday || !pos) return;
    const t = Date.now();
    this.recentFixes = [...this.recentFixes, { lat: pos.lat, lng: pos.lng, atMs: t }].filter((f) => t - f.atMs <= 40 * 60000).slice(-40);
    const stops: StopPoint[] = [];
    for (const it of items) {
      if (it.status === 'dropped' || it.status === 'done') continue;
      const c = itemCoords(it);
      if (c) stops.push({ id: it.id, title: it.title, coords: c, endMin: it.endMin });
    }
    const presence = presenceFor(this.recentFixes, stops);
    const line = presenceLine(presence, stops);
    const nextCoords = next ? itemCoords(next) : null;
    const lateLine = leaveNowLine(leaveNowFrom(pos, nextCoords, nowMin, next?.startMin ?? null));
    const host = this.root.querySelector('.today-mode');
    if (!host || (!line && !lateLine)) return;
    const el = document.createElement('p');
    el.className = 'today-presence';
    el.setAttribute('role', 'status');
    el.textContent = [line, lateLine].filter(Boolean).join(' ');
    if (presence.kind === 'dwelled') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'today-presence__done';
      b.dataset.action = 'item-done';
      b.dataset.item = presence.stopId;
      b.textContent = 'Mark done';
      b.addEventListener('click', () => void this.handleAction({ ...b.dataset } as DOMStringMap, b));
      el.append(' ', b);
    }
    host.after(el);
  }

  private bindCommon(): void {
    this.addSettingsGear();
    dryTheInk(this.root);
    if (typeof this.root.querySelectorAll === 'function') {
      wireSegmentedGroups(this.root);
      // The expense form shows only the share box its split needs.
      const modeGroup = this.root.querySelector<HTMLElement>('#exp-mode');
      const members = this.root.querySelector<HTMLElement>('.money__expense-members');
      if (modeGroup?.dataset && members?.dataset) {
        const sync = (): void => {
          members.dataset.mode = modeGroup.dataset.value || 'equal';
        };
        sync();
        modeGroup.addEventListener('change', sync);
      }
    }
    const pkInput = this.root.querySelector<HTMLInputElement>('#pkpass-input');
    pkInput?.addEventListener('change', () => {
      const file = pkInput.files?.[0];
      const tripId = pkInput.dataset.trip ?? null;
      pkInput.value = '';
      if (!file) return;
      void (async () => {
        const found = await readPkpass(new Uint8Array(await file.arrayBuffer()));
        // Wallet pass output lands on the step the traveler is standing on:
        // #pkpass-out when available (the wallet pass step), falling back to
        // #parse-out for any surface that still shares the old layout.
        const out = this.root.querySelector('#pkpass-out') ?? this.root.querySelector('#parse-out');
        if (found.length === 0) {
          if (out) out.textContent = 'That pass has no flight or event this app can read. You can paste its details instead.';
          return;
        }
        this.parseOutcome = { bookings: found, extras: [], tierUsed: 1, notes: [] };
        this.parsed = found;
        this.parsedExtras = [];
        this.parsedSourceText = '';
        this.parseTripId = tripId;
        await this.render();
      })();
    });

    this.root.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        const target = ev.currentTarget as HTMLElement;
        void this.handleAction(target.dataset, target);
      });
    });
  }

  private buzzedLeaveNow = new Set<string>();
  private leaveNowBuzz(itemId: string): void {
    if (this.buzzedLeaveNow.has(itemId)) return;
    this.buzzedLeaveNow.add(itemId);
    void playHaptic('leaveNow');
  }

  private buzzedArrivals = new Set<string>();
  private arrivalBuzz(tripId: string): void {
    if (this.buzzedArrivals.has(tripId)) return;
    this.buzzedArrivals.add(tripId);
    void playHaptic('arrival');
  }

  /**
   * Re-render with the screen sliding the way the move points (a later day
   * comes in from the right, coming back from the left). Falls back to a
   * plain render without the View Transitions API or under reduced motion.
   */
  private async renderSliding(dir: 'fwd' | 'back'): Promise<void> {
    const doc = (typeof document === 'undefined' ? null : document) as
      | (Document & {
          startViewTransition?: (cb: () => Promise<void>) => {
            ready?: Promise<unknown>;
            finished?: Promise<unknown>;
            updateCallbackDone?: Promise<unknown>;
          };
        })
      | null;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!doc || typeof doc.startViewTransition !== 'function' || reduced) {
      await this.render();
      return;
    }
    document.documentElement.dataset.navDir = dir;
    const transition = doc.startViewTransition(() => this.render());
    const quiet = (): void => undefined;
    transition.ready?.catch(quiet);
    transition.finished?.catch(quiet);
    await transition.updateCallbackDone?.catch(quiet);
    document.documentElement.dataset.navDir = 'none';
  }

  /** Fog upgrade: a small choice bar at the foot of the screen, in
   *  the undo bar's shape and classes: a plain message and one
   *  button per choice, plus Cancel. Resolves with the chosen key,
   *  or null on Cancel. Opening a new bar settles an open one as
   *  null, so a traveler who moves on is never left with a live
   *  promise behind them. Used by the two asks the upgrade adds:
   *  clear a day that is still recording, and keep or remove a
   *  deleted trip's coverage. */
  private fogChoiceSettle: (() => void) | null = null;

  private askChoiceBar(opts: {
    message: string;
    choices: { key: string; label: string }[];
  }): Promise<string | null> {
    this.fogChoiceSettle?.();
    return new Promise((resolve) => {
      const bar = document.createElement('div');
      bar.className = 'undo-bar fog-choice-bar';
      bar.setAttribute('role', 'alertdialog');
      const text = document.createElement('span');
      text.className = 'undo-bar__text';
      text.textContent = opts.message;
      bar.append(text);
      let done = false;
      const finish = (key: string | null): void => {
        if (done) return;
        done = true;
        if (this.fogChoiceSettle === settle) this.fogChoiceSettle = null;
        bar.remove();
        resolve(key);
      };
      const settle = (): void => finish(null);
      this.fogChoiceSettle = settle;
      for (const choice of opts.choices) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'undo-bar__btn';
        btn.textContent = choice.label;
        btn.addEventListener('click', () => finish(choice.key));
        bar.append(btn);
      }
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'undo-bar__btn';
      cancel.textContent = 'Cancel';
      cancel.addEventListener('click', () => finish(null));
      bar.append(cancel);
      document.body.append(bar);
    });
  }

  private async handleAction(data: DOMStringMap, el: HTMLElement): Promise<void> {
    const action = data.action;
    // An armed Drop belongs to its moment: any action other than the
    // drop pair itself disarms it, so a stale armed button can never
    // be sitting in a later render waiting for a stray tap.
    if (action !== 'item-drop' && action !== 'item-drop-confirm') {
      this.dropArmId = null;
    }
    // A row's open overflow belongs to its moment too: it survives
    // only the actions that live inside it (its own toggle, and the
    // drop pair, whose armed state holds the overflow open). Any
    // other action closes it.
    if (action !== 'item-drop' && action !== 'item-drop-confirm') {
      this.planOverflowId = null;
    }
    if (action === 'build-bench-dismiss') {
      this.buildBenchNotice = null;
      await this.render();
      return;
    }
    if (action === 'parse-changed-dismiss') {
      this.parseChangedNotice = null;
      await this.render();
      return;
    }
    if (action === 'import-undo-dismiss') {
      this.importUndo = null;
      await this.render();
      return;
    }
    if (action === 'import-undo') {
      const pending = this.importUndo;
      this.importUndo = null;
      if (pending) await pending.undo().catch(() => 0);
      await this.render();
      return;
    }
    if (action === 'dedupe-notice-dismiss') {
      this.dedupeNotice = null;
      await this.render();
      return;
    }
    if (action === 'recovery-dismiss') {
      // Session only: the home card clears, the Settings copy stays
      // (it reads the field, not this flag), and nothing is written.
      this.recoveryNoticeDismissed = true;
      await this.render();
      return;
    }
    if (action === 'show-upgrade') {
      this.showUpgradeOnSettings = true;
      if (!this.route().includes('settings')) location.hash = '#/settings';
      else await this.render();
      return;
    }
    if (action === 'pro-purchase' && data.product && this.proController) {
      const result = await this.proController.purchase(data.product);
      if (result.ok || (!result.ok && !result.cancelled)) await this.render();
      return;
    }
    if (action === 'pro-restore' && this.proController) {
      const result = await this.proController.restore();
      await this.render();
      return;
    }
    if (action === 'capture-open' && data.trip) {
      this.openCapture(data.trip, el);
      return;
    }
    if (action === 'share-status' && data.trip && data.day) {
      // Sync the profile so a name edited on another device is current.
      try { await profileService().sync(); } catch { /* offline is fine */ }
      const trip = await this.repo.getTrip(data.trip);
      const day = trip ? (await this.repo.listDays(trip.id)).find((d) => d.id === data.day) : undefined;
      if (!trip || !day) return;
      const dayItems = await this.repo.listItems(day.id);
      const branches = await this.repo.listBranches(day.id);
      const visible = visibleUnderBranch(dayItems, new Map(branches.map((b) => [b.id, b.selectedOptionId] as const)));
      const zone = dayZoneFor(day, dayItems, trip.destinations);
      const local = zone ? utcToLocalInZone(zone, new Date()) : null;
      const contacts = (await this.repo.listEmergencyContacts(trip.id)).map((c) => ({ name: c.name, phone: c.phone }));
      const service = this.locationShare();
      const context = (): ReturnType<typeof buildShareContext> =>
        buildShareContext({
          tripId: trip.id,
          items: visible,
          nowMin: local ? local.minutes : nowMinutes(),
          dayEndMs: null,
          tzOffsetMin: local ? local.offsetMin : null,
          from: shareFromName(),
          contacts,
          recipient: service.current()?.recipientName ?? readShareRecipient(),
        });
      openShareSheet({
        service,
        context,
        getFix: async () => {
          const p = await this.measuredPosition(false);
          return p ? { lat: p.lat, lng: p.lng, accuracyM: p.accuracyM, atISO: new Date().toISOString() } : null;
        },
        etaFrom: (fix) => {
          const c = context();
          return c.destination ? walkEtaMin(fix, c.destination) : null;
        },
        newId: () => newId('share'),
        onClose: () => void this.render(),
        deliver: async (text, phone) => {
          const { shareText: shareHelper } = await import('../services/push-share/share');
          const channel = await shareHelper({ text });
          if (channel === 'none' && phone) {
            location.href = smsUrl(phone, text);
          }
        },
      });
      this.startShareWatch();
      return;
    }
    if (action === 'share-share-text') {
      const shareTextEl = this.root.querySelector('.share-preview');
      const textToShare = shareTextEl?.textContent ?? '';
      if (textToShare) {
        const { shareText } = await import('../services/push-share/share');
        await shareText({ title: 'My itinerary', text: textToShare });
      }
      return;
    }
    if (action === 'plan-expand-all') {
      const rows = Array.from(this.root.querySelectorAll<HTMLDetailsElement>('.plan-row__details'));
      const openAll = rows.some((r) => !r.open);
      for (const r of rows) r.open = openAll;
      const btn = this.root.querySelector('[data-action="plan-expand-all"]');
      if (btn) btn.textContent = openAll ? 'Collapse all' : 'Expand all';
      return;
    }
    if (action === 'edit-title') {
      // The pencil: the title turns into a box in place. Enter or Save
      // keeps it, Escape or Cancel leaves it as it was.
      const host = el.closest('.title-edit') as HTMLElement | null;
      if (!host || host.querySelector('form')) return;
      const isDay = data.kind === 'day';
      const trip = data.trip ? await this.repo.getTrip(data.trip) : null;
      const days = isDay && data.trip ? await this.repo.listDays(data.trip) : [];
      const day = isDay ? days.find((d) => d.id === data.day) : undefined;
      const current = isDay ? (day?.title ?? '') : (trip?.title ?? '');
      if (isDay ? !day : !trip) return;
      host.innerHTML =
        '<form class="title-edit__form"><input class="title-edit__input" type="text" maxlength="120" autocomplete="off" aria-label="' +
        (isDay ? 'Day name' : 'Trip name') +
        '" value="' + esc(current) + '" /><button type="submit" class="btn-primary">Save</button><button type="button" class="btn-tertiary" data-title-cancel>Cancel</button></form>';
      const form = host.querySelector('form') as HTMLFormElement;
      const input = form.querySelector('input') as HTMLInputElement;
      input.focus();
      input.select();
      const cancel = (): void => void this.render();
      form.querySelector('[data-title-cancel]')?.addEventListener('click', cancel);
      input.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Escape') cancel();
      });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const next = input.value.trim();
        void (async () => {
          if (isDay && day) {
            if (next !== day.title) {
              await this.repo.saveDayUndoable({ ...day, title: next }, 'Day renamed');
              void playHaptic('done');
            }
          } else if (trip && next !== '' && next !== trip.title) {
            await this.repo.saveTripUndoable({ ...trip, title: next }, 'Trip renamed');
            void playHaptic('done');
          }
          await this.render();
        })();
      });
      return;
    }
    if (action === 'plan-search') {
      const box = this.root.querySelector<HTMLElement>('#trip-search');
      if (box) box.dataset.open = '1';
      const input = this.root.querySelector<HTMLInputElement>('.search__input');
      input?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'center' });
      input?.focus();
      return;
    }
    if (action === 'plan-jump' && data.day) {
      document.getElementById('day-' + data.day)?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' });
      return;
    }
    if (action === 'plan-hint-dismiss') {
      try { localStorage.setItem('improv-itinerary.plan-hint', 'seen'); } catch { /* shown again next time */ }
      this.root.querySelector('.plan-hint')?.remove();
      return;
    }
    if (action === 'gap-add' && data.item && data.day && data.trip) {
      const day = (await this.repo.listDays(data.trip ?? '')).find((d) => d.id === data.day);
      const idea = (await this.repo.listTripItems(data.trip ?? '')).find((i) => i.id === data.item);
      if (day && idea) {
        await this.repo.saveItem(scheduleIdea(idea, day, Number(data.start)));
        await this.repo.logEvent(idea.tripId, idea.id, 'promoted', 'Added to a free stretch of the day');
        await this.render();
      }
      return;
    }
    if (action === 'track-recording' && data.trip) {
      // Fog of war: flip this trip's track recording opt in. Turning
      // it off stops a running recording at once; turning it on takes
      // effect at the render below, which starts the recording when
      // Today is showing this trip.
      const tripId = data.trip;
      const current = await this.repo.rawStore().get<{ id: string; enabled?: boolean }>(
        'settings',
        'track-recording:' + tripId,
      );
      const enabled = !(current?.enabled === true);
      await this.repo.rawStore().put('settings', {
        id: 'track-recording:' + tripId,
        tripId,
        enabled,
      });
      if (!enabled) {
        const { stopRecording } = await import('../services/track-recording');
        stopRecording();
      }
      await this.render();
      return;
    }
    if (action === 'track-background-enable' && data.trip) {
      // Fog fork: turn background recording on for this trip. The
      // landed consent flow runs in its own order: the disclosure
      // sheet first, then fine location, then background location as
      // its own step. A grant writes the state record and starts the
      // watcher; a decline leaves the foreground opt in exactly as it
      // was and says so in one plain line; a dismissed sheet changes
      // nothing.
      const tripId = data.trip;
      const tripRecord = await this.repo.getTrip(tripId);
      if (!tripRecord) { await this.render(); return; }
      const prodBridges = createProductionBridges();
      const disclosureSheet = createDisclosureSheet();
      const mode: RecordingMode = 'balanced';
      const consent = await runConsentFlow(tripRecord.title, mode, disclosureSheet, prodBridges.bridge);
      if (consent.granted) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const windowPos = isInsideWindow(tripRecord.startDate, tripRecord.endDate, tz);
        const bgRecord: BackgroundStateRecord = {
          id: backgroundStateRecordId(tripId),
          tripId,
          mode,
          state: windowPos === 'inside' ? 'Recording' : 'Scheduled',
          windowStart: tripRecord.startDate,
          windowEnd: tripRecord.endDate,
          timeZone: tz,
          paused: false,
          pausedAt: null,
          fixesTaken: 0,
          fixesDropped: 0,
          sleepWakeTransitions: 0,
          recordingMinutesByMode: { light: 0, balanced: 0, detailed: 0 },
          lastFixAt: null,
          lastTransitionAt: null,
          enabledAt: new Date().toISOString(),
        };
        try {
          const notif = serviceNotificationCopy(tripRecord.title);
          await prodBridges.bridge.start({
            mode,
            tripName: tripRecord.title,
            notificationTitle: notif.title,
            notificationText: notif.text,
          });
        } catch {
          // The service was not ready: the record must not claim
          // Recording. It says Permission needed, and so does the
          // traveler facing line.
          bgRecord.state = 'Permission needed';
          await this.repo.rawStore().put('settings', bgRecord);
          flashNotice('Background recording could not start. Try again from the recording control.');
          await this.render();
          return;
        }
        await this.repo.rawStore().put('settings', bgRecord);
      } else if (consent.foregroundFallback) {
        // Declined: the foreground opt in is untouched, and the one
        // plain fallback line says what stays on.
        flashNotice('Background recording is off. Recording stays on while Today is open.');
      }
      await this.render();
      return;
    }
    if (action === 'track-background-mode' && data.trip && data.mode) {
      const tripId = data.trip;
      const newMode = data.mode as RecordingMode;
      const bgRecord = await this.repo.rawStore().get<BackgroundStateRecord>(
        'settings',
        backgroundStateRecordId(tripId),
      );
      if (!bgRecord) { await this.render(); return; }
      bgRecord.mode = newMode;
      await this.repo.rawStore().put('settings', { ...bgRecord });
      if (bgRecord.state === 'Recording' || bgRecord.state === 'Stationary') {
        try {
          const prodBridges = createProductionBridges();
          await prodBridges.bridge.stop();
          const tripRecord = await this.repo.getTrip(tripId);
          const notif = serviceNotificationCopy(tripRecord?.title ?? 'Trip');
          await prodBridges.bridge.start({
            mode: newMode,
            tripName: tripRecord?.title ?? 'Trip',
            notificationTitle: notif.title,
            notificationText: notif.text,
          });
        } catch {
          // Best effort: the record already carries the new mode.
        }
      }
      await this.render();
      return;
    }
    if (action === 'track-background-pause' && data.trip) {
      const tripId = data.trip;
      const bgRecord = await this.repo.rawStore().get<BackgroundStateRecord>(
        'settings',
        backgroundStateRecordId(tripId),
      );
      if (!bgRecord) { await this.render(); return; }
      bgRecord.paused = true;
      bgRecord.pausedAt = new Date().toISOString();
      bgRecord.state = 'Paused';
      await this.repo.rawStore().put('settings', { ...bgRecord });
      try {
        const prodBridges = createProductionBridges();
        await prodBridges.bridge.stop();
      } catch { /* best effort */ }
      await this.render();
      return;
    }
    if (action === 'track-background-resume' && data.trip) {
      const tripId = data.trip;
      const bgRecord = await this.repo.rawStore().get<BackgroundStateRecord>(
        'settings',
        backgroundStateRecordId(tripId),
      );
      if (!bgRecord) { await this.render(); return; }
      bgRecord.paused = false;
      bgRecord.pausedAt = null;
      bgRecord.state = isInsideWindow(bgRecord.windowStart, bgRecord.windowEnd, bgRecord.timeZone) === 'inside'
        ? 'Recording'
        : 'Scheduled';
      bgRecord.lastTransitionAt = new Date().toISOString();
      await this.repo.rawStore().put('settings', { ...bgRecord });
      if (bgRecord.state === 'Recording') {
        try {
          const prodBridges = createProductionBridges();
          const tripRecord = await this.repo.getTrip(tripId);
          const notif = serviceNotificationCopy(tripRecord?.title ?? 'Trip');
          await prodBridges.bridge.start({
            mode: bgRecord.mode,
            tripName: tripRecord?.title ?? 'Trip',
            notificationTitle: notif.title,
            notificationText: notif.text,
          });
        } catch { /* best effort */ }
      }
      await this.render();
      return;
    }
    if (action === 'track-background-off' && data.trip) {
      const tripId = data.trip;
      try {
        const prodBridges = createProductionBridges();
        await prodBridges.bridge.stop();
      } catch { /* best effort */ }
      // Remove the background record entirely; the foreground opt in
      // and the day tracks are left exactly as they were.
      await this.repo.rawStore().remove('settings', backgroundStateRecordId(tripId));
      await this.render();
      return;
    }
    if (action === 'clear-track' && data.day) {
      // Fog of war: remove the day's track record and re-render;
      // the map polyline goes because the track load reads null.
      // The fog upgrade removes the day's fog cells with it.
      void (async () => {
        const dayId = data.day as string;
        await this.repo.rawStore().remove('settings', 'day-track:' + dayId);
        await this.repo.rawStore().remove('settings', fogCellsRecordId(dayId));
        await this.render();
      })();
      return;
    }
    if (action === 'low-power') {
      // The Simple view toggle: the persisted device local flag
      // makes the Today route render the Now screen plus the plain
      // day list, and the Itinerary route render each day as that
      // same plain list. It toggles: on the Itinerary view the
      // button is the traveler's way back to the full view, and on
      // Today the button only shows while the mode is off (the Now
      // screen carries its own switch), so toggling here can only
      // turn Today on, exactly as before. (The action name predates
      // the mode's rename and is kept so existing markup keeps
      // working.)
      setLowPowerEnabled(!isLowPowerEnabled());
      await this.render();
      return;
    }
    if (action === 'load-fixture') {
      // The demo fixture loads on this tap only (performance
      // iteration 9, confirmed by bundle measurement): it and its
      // writer were statically imported, so their bytes rode the
      // startup entry for every traveler, though nothing but this
      // one template action ever calls them. The handler already
      // awaits, so the dynamic imports follow the exact lazy
      // pattern main.ts uses for the on device scoring harness,
      // and the fixture moves out of the entry chunk.
      const [{ buildDemoFixture }, { importFixture }] = await Promise.all([
        import('../data/fixture-demo'),
        import('../data/import-fixture'),
      ]);
      await importFixture(this.repo, buildDemoFixture());
      await this.render();
      return;
    }
    if (action === 'load-sample-from-settings') {
      await this.startSampleTour();
      return;
    }
    if (action === 'parse') {
      const box = this.root.querySelector('#paste-box') as HTMLTextAreaElement | null;
      // The paste sits on one trip's page: that trip's destinations
      // corroborate the parsed flight cities (a destination the place
      // catalog does not carry, Cusco for one, must not lose its
      // own flights' city names to the parser's validation).
      const boundTrip = data.trip ? await this.repo.getTrip(data.trip) : null;
      this.parseOutcome = await this.parser.parse(
        box?.value ?? '',
        boundTrip?.destinations ?? [],
      );
      this.parsed = this.parseOutcome.bookings;
      this.parsedExtras = this.parseOutcome.extras;
      this.parsedSourceText = box?.value ?? '';
      // The results belong to the trip whose page they were parsed on.
      this.parseTripId = data.trip ?? null;
      await this.render();
      return;
    }
    if (action === 'parse-add' && data.trip) {
      // Bound parse results (from a paste on one trip's page) are never
      // offered to another trip. Unbound results (the share target
      // queue) may be claimed by the trip the traveler picked.
      if (this.parseTripId !== null && this.parseTripId !== data.trip) return;
      const trip = await this.repo.getTrip(data.trip);
      // Claim first: the queue is emptied before the apply runs, so a
      // second click while it is in flight finds nothing to apply
      // instead of applying the same bookings twice.
      const bookings = this.parsed;
      this.parsed = [];
      this.parsedExtras = [];
      this.parsedSourceText = '';
      this.parseOutcome = null;
      this.parseTripId = null;
      if (bookings.length) {
        if (trip) {
          // The kept back notice below is resolved against the items
          // as they stand before this apply, the same pre existing
          // set apply itself judges changed reimports against: a
          // sibling applied from this same paste is in the post apply
          // set and diverges from a kept back segment's reading by
          // construction, so resolving against a post apply re read
          // can name the sibling instead of the copy the booking was
          // actually kept back against (code pass round 2 slice 3,
          // claim 8). The stored copies are untouched by the apply
          // either way, so the pre apply read shows them exactly as
          // apply left them.
          const itemsBefore = await this.repo.listTripItems(trip.id);
          const daysBefore = await this.repo.listDays(trip.id);
          const applied = await applyParsedBookings(this.repo, trip, bookings, AUTHOR);
          // A kept back changed reimport is never silent: the page
          // says the edited copies were kept and the new copies were
          // not added. When some bookings from the same paste did
          // apply, the line says that too, so a partly applied paste
          // (one segment of a pair, say) is visibly partial.
          if (applied.skippedChanged.length) {
            const kept = applied.skippedChanged.length;
            // The differences themselves, per kept back booking:
            // the material fields that differ between the stored
            // copy and the new reading, stored value to new value,
            // plus the line that the traveler's own edits and notes
            // are retained (parse/reimport-diff.ts).
            const diffs = keptBackDiffs(
              applied.skippedChanged,
              itemsBefore,
              new Map(daysBefore.map((d) => [d.id, d.date])),
            );
            this.parseChangedNotice = {
              tripId: trip.id,
              line:
                (applied.items.length
                  ? 'Some bookings from that paste were added. '
                  : 'Nothing new was added from that paste. ') +
                kept +
                (kept === 1 ? ' booking was' : ' bookings were') +
                ' not added: the copies already on this trip have your edits, so your edited versions were kept.',
              details: diffs.flatMap((diff) =>
                diff.lines.map((line) => reimportBookingLabel(diff.booking) + ': ' + line),
              ),
            };
          }
        }
        await this.render();
      }
      return;
    }
    if (action === 'parse-apply-changed' && data.trip && data.index !== undefined) {
      // The same trip binding rule as parse-add: a bound parse result
      // applies only to its own trip.
      if (this.parseTripId !== null && this.parseTripId !== data.trip) return;
      const idx = Number(data.index);
      const booking = Number.isInteger(idx) ? this.parsed[idx] : undefined;
      if (!booking) {
        await this.render();
        return;
      }
      // A second click while this booking's apply is in flight must
      // not apply it twice: both calls would find the pre change
      // stored copy and log the change twice. (A sequential second
      // apply is harmless on its own: the stored copy then matches
      // the reading, so the duplicate gate returns no target.) Claim
      // the booking synchronously, in the packResolveInFlight style;
      // removing it from the queue first, parse-add style, would
      // shift the indices the other bookings' buttons still carry.
      if (this.changedApplyInFlight.has(booking)) return;
      this.changedApplyInFlight.add(booking);
      try {
        const trip = await this.repo.getTrip(data.trip);
        if (!trip) {
          await this.render();
          return;
        }
        const result = await applyChangedConfirmation(this.repo, trip, booking, AUTHOR);
        if (!result) {
          await this.render();
          return;
        }
        // FIX (fix/changed-apply-queue-removal): remove the applied
        // booking by identity, not by the index captured before the
        // await. Two concurrent applies of different bookings
        // interleave: the first finishing would shift all later
        // indices, so the second finishing would remove the wrong
        // entry (or leave its own entry queued forever). Filtering
        // by object reference is safe because the parsed array holds
        // the same object instances the buttons' closures captured.
        this.parsed = this.parsed.filter((b) => b !== booking);
        if (this.parsed.length === 0 && this.parsedExtras.length === 0) {
          this.parseOutcome = null;
          this.parsedSourceText = '';
          this.parseTripId = null;
        }
        const days = await this.repo.listDays(trip.id);
        const newDay = days.find((d) => d.id === result.item.dayId);
        this.parseChangedNotice = {
          tripId: trip.id,
          line:
            'The new details from the changed confirmation were applied to ' +
            result.item.title +
            ', the booking already on this trip.' +
            (result.dayChanged && newDay ? ' It moved to ' + dateLabel(newDay.date) + '.' : ''),
          details: [],
        };
        const plan = await planReplanForChangedConfirmation(this.repo, trip, result);
        if (plan) {
          const dayItems = await this.repo.listItems(result.item.dayId);
          this.changedReplan = {
            tripId: trip.id,
            dayId: result.item.dayId,
            plan,
            review: buildDisruptionChangeReview({ plan, target: result.item, items: dayItems }),
            target: result.item,
            dayItems,
          };
        }
        await this.render();
      } finally {
        this.changedApplyInFlight.delete(booking);
      }
      return;
    }
    if (action === 'ics-add' && data.trip && data.uid) {
      // A second fire while this event's add is in flight must not
      // apply it twice: icsHandled is marked only after the apply
      // await, so two concurrent adds would both pass the handled
      // check below and both save (applyCalendarEvents snapshots
      // the trip's items once, so its own duplicate check cannot
      // see the other call's save). Claim the uid synchronously, in
      // the changedApplyInFlight style; the claim is released when
      // the add settles, and a failed add leaves the event unhandled
      // so it can be tried again.
      if (this.icsAddInFlight.has(data.uid)) return;
      this.icsAddInFlight.add(data.uid);
      try {
        const trip = await this.repo.getTrip(data.trip);
        const event = this.icsEvents.find((e) => e.uid === data.uid);
        if (trip && event && !this.icsHandled.has(event.uid)) {
          await applyCalendarEvents(this.repo, trip, [event], AUTHOR);
          this.icsHandled.add(event.uid);
          await this.render();
        }
      } finally {
        this.icsAddInFlight.delete(data.uid);
      }
      return;
    }
    if (action === 'ics-skip' && data.uid) {
      this.icsHandled.add(data.uid);
      await this.render();
      return;
    }
    if (action === 'export-calendar' && data.trip) {
      // Trip export: the calendar file for the trip's current plan.
      // UIDs are the items' own ids (services/calendar-export.ts), so
      // a calendar that imports the file twice updates in place.
      const trip = await this.repo.getTrip(data.trip);
      const ics = await exportTripCalendar(this.repo, data.trip, { viewerId: AUTHOR });
      if (trip && ics) {
        const ok = downloadCalendar(ics, trip.title);
        if (!ok) flashNotice('The calendar file could not be downloaded. Try again or export from a browser.');
      }
      return;
    }
    if (action === 'fog-gpx-export' && data.trip) {
      // Fog slice 2: the one deliberate way recorded tracks leave
      // the device, a GPX file the traveler asks for on the
      // footprint view. Reads only this trip's days' track
      // records, in date order.
      const exportDays = await this.repo.listDays(data.trip);
      const gpxDayEntries: { date: string; points: readonly TrackPoint[] }[] = [];
      for (const d of exportDays) {
        const tr = await this.repo.rawStore().get<DayTrackRecord>('settings', trackRecordId(d.id));
        if (tr && tr.points.length > 0) {
          gpxDayEntries.push({ date: d.date, points: tr.points });
        }
      }
      const gpx = buildGpx(gpxDayEntries);
      const ok = downloadFile('recorded-tracks.gpx', gpx, 'application/gpx+xml');
      if (!ok) flashNotice('The track file could not be downloaded. Try again or export from a browser.');
      return;
    }
    if (action === 'export-trip' && data.trip) {
      // Structured export: the whole trip as an import format JSON
      // file (core/trip-export.ts, the reverse of applyImportPlan),
      // the traveler's own backup and transfer copy.
      const trip = await this.repo.getTrip(data.trip);
      if (trip) {
        const exported = await exportTrip(this.repo, data.trip);
        const json = JSON.stringify(exported, null, 2);
        const ok = downloadFile((exported.trip.title || 'trip') + '.json', json, 'application/json');
        if (!ok) flashNotice('The trip file could not be downloaded. Try again or export from a browser.');
      }
      return;
    }
    if (action === 'expense-add' && data.trip) {
      // Shared expense add (money completion): read the form, build
      // the shares through core/expenses.ts (which refuses a split
      // that does not add up), and save only a resolving expense.
      // Every refusal lands in the section as one plain line.
      const trip = await this.repo.getTrip(data.trip);
      if (!trip) return;
      const read = (sel: string): string =>
        (this.root.querySelector(sel) as HTMLInputElement | null)?.value ?? '';
      const title = read('#exp-title').trim();
      const amountCents = parseAmountToCents(read('#exp-amount'));
      const currency = normalizeCurrencyCode(read('#exp-currency'));
      const date = read('#exp-date');
      const category = read('#exp-category') as ExpenseCategory;
      const paidById = read('#exp-paidby');
      const mode = read('#exp-mode') as ExpenseShareMode;
      const memberIds: string[] = [];
      const customAmounts: Record<string, number> = {};
      const percentBps: Record<string, number> = {};
      this.root.querySelectorAll('input[name="exp-member"]').forEach((el) => {
        const input = el as HTMLInputElement;
        if (!input.checked) return;
        memberIds.push(input.value);
        const custom = parseAmountToCents(
          read('input[name="exp-custom-' + input.value + '"]'),
        );
        if (custom !== null) customAmounts[input.value] = custom;
        const pctText = read('input[name="exp-percent-' + input.value + '"]').trim();
        if (pctText !== '') {
          const pct = Number(pctText);
          if (Number.isFinite(pct)) percentBps[input.value] = Math.round(pct * 100);
        }
      });
      const fail = async (message: string): Promise<void> => {
        this.expenseError = message;
        await this.render();
      };
      if (title === '') return fail('Give the expense a name.');
      if (amountCents === null || amountCents <= 0) {
        return fail('Enter the amount as a plain number, like 42.50.');
      }
      if (currency === null) return fail('Pick a currency for the expense.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Pick the date of the expense.');
      if (!EXPENSE_CATEGORIES.includes(category)) return fail('Pick a category.');
      if (mode !== 'equal' && mode !== 'custom' && mode !== 'percent') {
        return fail('Pick how the expense is split.');
      }
      const companions = await this.repo.listCompanions(trip.id);
      const people = [OWNER_COMPANION_ID, ...companions.map((c) => c.id)];
      if (!people.includes(paidById)) return fail('Pick who paid.');
      const built = buildExpenseShares({
        mode,
        totalCents: amountCents,
        memberIds: memberIds.filter((id) => people.includes(id)),
        customAmounts,
        percentBps,
      });
      if (built.error) return fail(built.error);
      const days = await this.repo.listDays(trip.id);
      const expense: Expense = {
        id: newId('exp'),
        tripId: trip.id,
        dayId: days.find((d) => d.date === date)?.id ?? null,
        date,
        title,
        category,
        amountCents,
        currency,
        paidById,
        shareMode: mode,
        shares: built.shares,
        createdBy: AUTHOR,
        createdAtISO: new Date().toISOString(),
      };
      this.expenseError = null;
      await this.repo.saveExpense(expense);
      await this.render();
      return;
    }
    if (action === 'chores-dismiss' && data.trip) {
      await this.repo.dismissChoresNotice(data.trip);
      await this.render();
      return;
    }
    if (action === 'chores-move' && data.trip) {
      const tripId = data.trip;
      const days = await this.repo.listDays(tripId);
      const moved = choresIn(await this.allTripItems(tripId));
      for (const item of moved) {
        const day = days.find((d) => d.id === item.dayId);
        if (!day) continue;
        await this.repo.saveCheck(checkFromChore(item, day, { id: newId('check'), createdBy: AUTHOR, atISO: new Date().toISOString() }));
        await this.repo.removeItem(item.id);
      }
      showUndoBar({
        message: moved.length + (moved.length === 1 ? ' to-do moved' : ' to-dos moved') + ' to your Checklist.',
        onUndo: async () => {
          for (const item of moved) {
            await this.repo.saveItem(item);
            const added = (await this.repo.listChecks(tripId)).find((c) => c.title === item.title && c.dayId === item.dayId);
            if (added) await this.repo.removeCheck(added.id);
          }
          await this.render();
        },
      });
      await this.render();
      return;
    }
    if (action === 'expense-remove' && data.expense) {
      const tripForUndo = this.route()[1];
      const gone = tripForUndo
        ? (await this.repo.listExpenses(tripForUndo)).find((x) => x.id === data.expense)
        : undefined;
      await this.repo.removeExpense(data.expense);
      if (gone) {
        showUndoBar({
          message: 'Expense removed.',
          onUndo: async () => {
            await this.repo.saveExpense(gone);
            await this.render();
          },
        });
      }
      await this.render();
      return;
    }
    if (action === 'export-expenses' && data.trip) {
      // Expense CSV export (money completion): one row per share,
      // home currency columns filled only where an ECB rate converts.
      const trip = await this.repo.getTrip(data.trip);
      if (!trip) return;
      const expenses = await this.repo.listExpenses(data.trip);
      const companions = await this.repo.listCompanions(data.trip);
      const fx = await this.repo.getFxSettings();
      const ecb = await ensureEcbRates(this.repo, this.ecbFetcher, todayIso());
      const csv = expensesToCsv(expenses, {
        memberName: (id) => this.companionName(companions, id),
        homeCurrency: fx.homeCurrency,
        table: ecb.table,
      });
      const csvOk = downloadExpensesCsv(csv, trip.title);
      if (!csvOk) flashNotice('The CSV file could not be downloaded. Try again or export from a browser.');
      return;
    }
    if (action === 'offline-pack-download' && data.trip) {
      // Build (or rebuild) the trip's offline pack: the snapshot,
      // its place details, the chosen vault documents, and the map
      // tiles for its area, stored on the device.
      const trip = await this.repo.getTrip(data.trip);
      if (trip) {
        const days = await this.repo.listDays(trip.id);
        const items = await this.repo.listTripItems(trip.id);
        const docs = await Promise.resolve()
          .then(() => this.vault.list({ tripId: trip.id }))
          .catch(() => []);
        const chosen = Array.from(
          this.root.querySelectorAll('.offline-doc-choice'),
        )
          .filter((el) => (el as HTMLInputElement).checked)
          .map((el) => (el as HTMLInputElement).value);
        // A rebuild keeps the documents the traveler chose last
        // time when the chooser is not on screen (the pack exists
        // state renders no checkboxes).
        const existing = await this.repo.offlinePacks().openPack(trip.id);
        const chosenIds =
          chosen.length > 0
            ? chosen
            : (existing?.documents ?? []).map((d) => d.id);
        await this.repo.offlinePacks().buildAndStore({
          trip,
          days,
          items,
          documents: docs,
          chosenDocumentIds: chosenIds,
          builtAtISO: new Date().toISOString(),
        });
      }
      await this.render();
      return;
    }
    if (action === 'offline-pack-remove' && data.trip) {
      await this.repo.offlinePacks().removePack(data.trip);
      await this.render();
      return;
    }
    if (action === 'restore-item' && data.trip && data.item) {
      const item = await this.repo.getItem(data.item);
      if (item && item.status === 'dropped') {
        await this.repo.saveItem({ ...item, status: 'planned' });
        await this.repo.logEvent(data.trip, item.id, 'restored', 'Put back from backup plans');
      }
      await this.render();
      return;
    }
    if (action === 'readiness-toggle' && data.trip && data.entry) {
      // A hand tick on a manual readiness entry. Data entries never
      // reach this action: their rows render no toggle.
      await this.repo.setReadinessManualDone(
        data.trip,
        data.entry,
        data.done === '1',
      );
      await this.render();
      return;
    }
    if (action === 'readiness-family-toggle' && data.checkId) {
      const tripId = this.route()[1] ?? '';
      const checks = await this.repo.listChecks(tripId);
      const check = checks.find((c) => c.id === data.checkId);
      if (check) {
        const wasOpen = checkIsOpen(check);
        check.done = wasOpen;
        delete check.status;
        if (wasOpen) {
          check.completedBy = this.account?.currentUser()?.id ?? AUTHOR;
          check.completedAtISO = new Date().toISOString();
        } else {
          delete check.completedBy;
          delete check.completedAtISO;
        }
        await this.repo.saveCheckUndoable(check, wasOpen ? 'To-do done' : 'To-do reopened');
        await this.render();
      }
      return;
    }
    if (action === 'statement-confirm' && data.trip) {
      // The plan is claimed before the apply runs, so a second click
      // while it is in flight finds nothing to import twice; the apply
      // rechecks dedupe against the stored items regardless.
      if (this.statementTripId !== null && this.statementTripId !== data.trip) return;
      const trip = await this.repo.getTrip(data.trip);
      const plan = this.statementPlan;
      this.statementPlan = null;
      this.statementText = '';
      this.statementError = null;
      this.statementTripId = null;
      if (trip && plan && plan.toImport.length > 0) {
        await applyStatementImport(this.repo, trip, plan, AUTHOR);
      }
      await this.render();
      return;
    }
    if (action === 'statement-cancel') {
      this.statementPlan = null;
      this.statementText = '';
      this.statementError = null;
      this.statementTripId = null;
      await this.render();
      return;
    }
    if (action === 'doc-import-confirm') {
      // The review is claimed synchronously, before any await, so a
      // double tap cannot build the same trip twice.
      if (!this.docImport || this.docImportInFlight) return;
      this.docImportInFlight = true;
      const parsed = this.docImport;
      try {
        const result = await applyDocumentImport(this.repo, parsed, AUTHOR);
        this.docImport = null;
        location.hash = '#/trip/' + result.trip.id;
      } finally {
        this.docImportInFlight = false;
      }
      return;
    }
    if (action === 'doc-import-cancel') {
      this.docImport = null;
      await this.render();
      return;
    }
    if (action === 'today-peek' && data.date) {
      const tripId = this.route()[1];
      if (tripId) {
        this.dayPreview = { tripId, date: data.date };
        await this.renderSliding('fwd');
      }
      return;
    }
    if (action === 'today-peek-back') {
      this.dayPreview = null;
      await this.renderSliding('back');
      return;
    }
    if (action === 'peek-itinerary' && data.trip) {
      this.dayPreview = null;
      this.scrollToDay = data.day ?? null;
      location.hash = '#/trip/' + data.trip;
      return;
    }
    if (action === 'today-preview-end') {
      this.todayPreviewTripId = null;
      this.dayPreview = null;
      await this.render();
      return;
    }
    if (action === 'today-preview' && data.trip) {
      this.todayPreviewTripId = data.trip;
      await this.render();
      return;
    }
    if ((action === 'trip-delete-ask' || action === 'trip-delete-confirm') && data.trip) {
      // Delete at once, offer Undo for a few seconds, then remove for
      // good. Killing the app inside the window keeps the trip, so the
      // safe failure is "not deleted yet", never "lost by accident".
      const trip = await this.repo.getTrip(data.trip);
      if (!trip) return;
      const tripId = trip.id;
      // Fog upgrade: a trip with recorded coverage is asked about at
      // the moment of deletion, in plain words: keep the coverage
      // outline, or remove everything with the trip. No standing
      // policy; the ask is the policy. It comes before the undo
      // bar, because the answer changes what the commit does. A
      // trip with no coverage deletes exactly as before.
      const coverageCellSets: Set<number>[] = [];
      let hasCoverage = false;
      for (const coverageDay of await this.repo.listDays(tripId)) {
        const coverageTrack = await this.repo.rawStore().get<{ id: string; points: unknown[] }>(
          'settings',
          trackRecordId(coverageDay.id),
        );
        if (coverageTrack && coverageTrack.points.length > 0) hasCoverage = true;
        const coverageCells = await this.repo.rawStore().get<FogCellsRecord>(
          'settings',
          fogCellsRecordId(coverageDay.id),
        );
        if (coverageCells && coverageCells.cells) {
          hasCoverage = true;
          coverageCellSets.push(decodeCells(coverageCells.cells));
        }
      }
      const coverageBg = await this.repo.rawStore().get<BackgroundStateRecord>(
        'settings',
        backgroundStateRecordId(tripId),
      );
      if (coverageBg) hasCoverage = true;
      let keepCoverage = false;
      if (hasCoverage) {
        const ask = tripDeleteAskCopy(trip.title);
        const choice = await this.askChoiceBar({
          message: ask.message,
          choices: [
            { key: 'keep', label: ask.keepLabel },
            { key: 'remove', label: ask.removeLabel },
          ],
        });
        if (choice === null) {
          await this.render();
          return;
        }
        keepCoverage = choice === 'keep';
      }
      this.pendingTripDelete = tripId;
      showUndoBar({
        message: 'Deleted ' + trip.title + '.',
        onUndo: async () => {
          this.pendingTripDelete = null;
          await this.render();
        },
        onCommit: async () => {
          if (keepCoverage) {
            // The detailed record still goes with the trip (tracks,
            // timestamps, recording state, per day cells). Only a
            // thinned, timestamp free outline of the cells is kept,
            // merged into the one device local kept coverage
            // record, which carries no trip name, date, or point.
            const existingKept = await this.repo.rawStore().get<KeptCoverageRecord>(
              'settings',
              'fog-kept',
            );
            await this.repo.rawStore().put(
              'settings',
              mergeIntoKept(existingKept, coverageCellSets),
            );
          }
          await this.repo.deleteTrip(this.vault, tripId);
          // The trip's budget key lives in localStorage, outside
          // the store deleteTrip clears, so the commit removes it
          // here. This runs only when the deletion commits, never
          // during the undo window, so undoing the delete keeps
          // the budget with the trip.
          saveTripBudget(tripId, null);
          // The trip's Discover selection lives in the same
          // localStorage map, outside the store deleteTrip clears,
          // so the commit removes that entry here too, on the same
          // commit only terms as the budget key.
          removeDiscoverSelection(tripId);
          // The trip's Now mode overrides and its safety check in
          // state live in their own localStorage records, keyed by
          // trip, outside the store deleteTrip clears, so the
          // commit removes those entries here too, on the same
          // commit only terms.
          clearModeOverridesForTrip(tripId);
          clearSafetyStateForTrip(tripId);
          if (this.pendingTripDelete === tripId) this.pendingTripDelete = null;
        },
      });
      if (location.hash !== '#/') location.hash = '#/';
      await this.render();
      return;
    }
    if (action === 'trip-delete-cancel') {
      await this.render();
      return;
    }
    if (action === 'share-idea') {
      const idea = this.shareIdea;
      const tripId = (this.root.querySelector('#share-idea-trip') as HTMLSelectElement | null)?.value;
      if (!idea || !tripId) return;
      const days = await this.repo.listDays(tripId);
      if (!days.length) return;
      const dayId = days[0].id;
      const existing = await this.repo.listItems(dayId);
      const sortOrder = existing.reduce((m, i) => Math.max(m, i.sortOrder), 0) + 1;
      const item = benchItemForCandidate(
        { name: idea.name, gloss: idea.url, estimatedDurationMin: 90 } as Parameters<typeof benchItemForCandidate>[0],
        { tripId, dayId, createdBy: AUTHOR, sortOrder },
      );
      await this.repo.saveItem(item);
      await this.repo.logEvent(tripId, item.id, 'created', 'Saved from a share');
      location.hash = '#/trip/' + tripId;
      return;
    }
    if (action === 'share-doc-import') {
      // A share that reads as a whole itinerary document: hand it to
      // the document import's review on Home, where the one Import
      // tap builds the trip. The booking review queue keeps the
      // shared text untouched for the trip by trip path.
      const parsed = parseItineraryDocument(this.parsedSourceText);
      if (!parsed.startDate || !parsed.endDate) return;
      this.docImport = parsed;
      location.hash = '#/';
      await this.render();
      return;
    }
    if (action === 'fx-save') {
      // Traveler set exchange rates: read the home currency and every
      // rate input on the Money view, stamp each changed rate with
      // today's date, and save the whole settings value device local.
      // An input left blank or unreadable keeps any rate already set;
      // clearing is the Clear button's job, never a side effect.
      let fx = await this.repo.getFxSettings();
      const homeInput = this.root.querySelector('#fx-home') as HTMLInputElement | null;
      const home = normalizeCurrencyCode(homeInput?.value ?? null);
      // A home currency change in this same save must not reinterpret
      // the rate inputs: they were rendered against the old home, so
      // applying them now would silently restamp old home rates as
      // rates in the new home (cross review, Nov 29, 2026). The rates
      // stay recorded against their old home and stop applying; the
      // re rendered editor lets the traveler re enter them. A first
      // home (no previous home) has no old rates to protect, so its
      // inputs still apply in the same save.
      const homeChanged =
        fx.homeCurrency !== null && home !== null && home !== fx.homeCurrency;
      if (home) fx = withHomeCurrency(fx, home);
      let feeNotice: string | null = null;
      const feeInput = this.root.querySelector('#fx-fee') as HTMLInputElement | null;
      if (feeInput) {
        const raw = feeInput.value.trim().replace(',', '.');
        if (raw === '') fx = withCardFee(fx, null);
        else {
          const n = Number(raw);
          if (normalizeCardFeePercent(n) !== null) fx = withCardFee(fx, n);
          else feeNotice = 'The card fee must be a percent from 0 to 10, so it was not changed.';
        }
      }
      if (fx.homeCurrency && !homeChanged) {
        const now = new Date();
        const today =
          now.getFullYear() +
          '-' +
          String(now.getMonth() + 1).padStart(2, '0') +
          '-' +
          String(now.getDate()).padStart(2, '0');
        // An entry that is not a usable rate (zero, negative, or non
        // numeric) never clears and never changes a stored rate; it
        // is reported in the section instead of failing silently.
        let rejectedKept = false;
        let rejectedUnset = false;
        this.root.querySelectorAll('.fx-rate-input').forEach((el) => {
          const input = el as HTMLInputElement;
          const currency = input.dataset.currency ?? '';
          const value = Number(input.value);
          if (input.value.trim() === '') return;
          const existing = rateFor(fx, currency);
          if (!Number.isFinite(value) || value <= 0) {
            if (existing) rejectedKept = true;
            else rejectedUnset = true;
            return;
          }
          if (existing && existing.homePerUnit === value) return;
          const rate = makeFxRate(currency, fx.homeCurrency as string, value, today);
          if (rate) fx = withRate(fx, rate);
          else if (existing) rejectedKept = true;
          else rejectedUnset = true;
        });
        this.fxRateNotice = rejectedKept
          ? 'A rate you entered was not usable, so the previous rate was kept.'
          : rejectedUnset
            ? 'A rate you entered was not usable, so no rate was set.'
            : null;
      } else {
        this.fxRateNotice = null;
      }
      if (feeNotice) this.fxRateNotice = feeNotice;
      await this.repo.saveFxSettings(fx);
      await this.render();
      return;
    }
    if (action === 'fx-clear' && data.currency) {
      this.fxRateNotice = null;
      const fx = await this.repo.getFxSettings();
      await this.repo.saveFxSettings(withoutRate(fx, data.currency));
      await this.render();
      return;
    }
    if (action === 'commons-photos' && data.trip) {
      const status = this.root.querySelector<HTMLElement>('#commons-photos-status');
      const btn = this.root.querySelector<HTMLButtonElement>('[data-action="commons-photos"]');
      if (btn) btn.disabled = true;
      const result = await this.repo.addCommonsPhotos(
        data.trip,
        await this.allTripItems(data.trip),
        (u) => fetch(u),
        { onProgress: (done, total) => { if (status) status.textContent = 'Downloading ' + done + ' of ' + total + '\u2026'; } },
      );
      const left = result.skipped.length;
      if (status) {
        status.textContent =
          result.added + (result.added === 1 ? ' photo added.' : ' photos added.') +
          (left ? ' ' + left + ' skipped (not openly licensed, not found, or no connection).' : '');
      }
      await this.refreshItemPhotos(data.trip);
      return;
    }
    if (action === 'share-create' && data.trip) {
      const token = newShareToken();
      const link: ShareLink = {
        id: newId('link'),
        tripId: data.trip,
        token,
        createdAtISO: new Date().toISOString(),
        revoked: false,
        createdBy: AUTHOR,
      };
      // Share links are server authoritative commands while syncing
      // (decision 0001): the server writes the row and returns the
      // record to store. When sync is off the link is local only,
      // exactly as before. A failed server command writes nothing
      // locally, so the app never shows a link the server does not
      // hold (or, for revoke, claims a revocation that did not land).
      let serverFailed = false;
      let stored: ShareLink | null = null;
      if (this.account) {
        try {
          stored = await this.account.createShareLink(link);
        } catch {
          serverFailed = true;
        }
      }
      if (!stored && !serverFailed) await this.repo.saveShareLink(link);
      const out = this.root.querySelector('#share-out');
      if (out) {
        out.innerHTML = serverFailed
          ? '<p>Could not create the share link. Check your connection and try again.</p>'
          : '<p class="share-made">' + waxSealHtml() + 'Share link: <a href="#/share/' + token + '">#/share/' + token + '</a></p>' +
            (stored ? '' : '<p class="muted share-honesty">' + SHARE_LOCAL_ONLY_LINE + '</p>');
      }
      return;
    }
    if (action === 'edition-share-create' && data.trip && data.edition) {
      // Claim this trip and edition synchronously, before the first
      // await: the alreadyLinked check below reads stored links only
      // after several awaits, so two concurrent activations would both
      // pass it and both create, minting a second live link the exports
      // view never lists and cannot revoke.
      const claimKey = data.trip + ':' + data.edition;
      if (this.editionShareInFlight.has(claimKey)) return;
      this.editionShareInFlight.add(claimKey);
      try {
        const kind: EditionKind | null =
          data.edition === 'family' || data.edition === 'buddy' ? data.edition : null;
        const trip = await this.repo.getTrip(data.trip);
        // One live link per edition: the exports view lists a single link
        // per edition with its revoke button, so a second live link for
        // the same edition would be invisible there and unrevocable.
        // When one already exists, creating another is a no-op.
        const alreadyLinked =
          kind !== null &&
          trip !== null &&
          (await this.repo.listShareLinks(trip.id)).some(
            (l) => !l.revoked && isEditionLink(l, kind),
          );
        if (kind && trip && !alreadyLinked) {
          const days = await this.repo.listDays(trip.id);
          const items = await this.repo.listTripItems(trip.id);
          const checks = await this.repo.listChecks(trip.id);
          const branchLists = await Promise.all(days.map((d) => this.repo.listBranches(d.id)));
          // The payload is built and scanned before any record exists:
          // a safety refusal throws, and no link is created at all.
          let link: ShareLink | null = null;
          try {
            link = createEditionShareLink(
              {
                trip,
                days,
                items,
                checks,
                branches: branchLists.flat(),
                emergencyContacts: formatEmergencyContacts(
                  await this.repo.listEmergencyContacts(trip.id),
                ),
                // The buddy live link carries the edition as the card
                // currently shows it: when the traveler has hidden
                // booking references on the buddy card, the link's
                // payload is built stripped too. Family ignores the flag.
                stripBookingReferences:
                  kind === 'buddy' ? (this.buddyStripSelections.get(trip.id) ?? false) : false,
              },
              kind,
              {
                id: newId('link'),
                token: newShareToken(),
                createdAtISO: new Date().toISOString(),
                createdBy: AUTHOR,
              },
            );
          } catch {
            link = null;
          }
          if (link) {
            // Same server authoritative command path as the full share
            // link: the edition rides inside the payload, no new command.
            let serverFailed = false;
            let stored: ShareLink | null = null;
            if (this.account) {
              try {
                stored = await this.account.createShareLink(link);
              } catch {
                serverFailed = true;
              }
            }
            if (!stored && !serverFailed) await this.repo.saveShareLink(link);
            if (serverFailed) {
              this.editionShareNotice = {
                tripId: trip.id,
                line: 'The live link could not be created. Check your connection and try again.',
              };
            } else {
              this.editionShareNotice = null;
            }
          } else {
            // The payload was withheld for safety (the build threw).
            this.editionShareNotice = {
              tripId: trip.id,
              line: 'Withheld for safety: the edition could not be built, so no link was created.',
            };
          }
        }
        await this.render();
        return;
      } finally {
        this.editionShareInFlight.delete(claimKey);
      }
    }
    if (action === 'share-revoke' && data.trip && data.link) {
      const link = (await this.repo.listShareLinks(data.trip)).find((l) => l.id === data.link);
      if (link && !link.revoked) {
        let stored: ShareLink | null = null;
        let serverFailed = false;
        if (this.account) {
          try {
            stored = await this.account.revokeShareLink(link);
          } catch {
            serverFailed = true;
          }
        }
        if (!stored && !serverFailed) {
          await this.repo.saveShareLink({ ...link, revoked: true });
        }
        if (serverFailed) {
          this.editionShareNotice = {
            tripId: data.trip,
            line: 'The link could not be revoked. Check your connection and try again.',
          };
        } else {
          this.editionShareNotice = null;
        }
      }
      await this.render();
      return;
    }
    if (action === 'day-share' && data.trip && data.day) {
      // Build the sanitized snapshot and its foundation link, then
      // hand the link to the share sheet. A snapshot that fails the
      // safety scan throws inside createDayShare and no link exists:
      // the traveler simply gets the day back unchanged.
      const svc = this.pushShare;
      const trip = await this.repo.getTrip(data.trip);
      const day = (await this.repo.listDays(data.trip)).find((d) => d.id === data.day);
      if (svc && trip && day) {
        try {
          const items = await this.repo.listTripItems(trip.id);
          const days = await this.repo.listDays(trip.id);
          const link = await svc.createDayShare({ trip, days, items, dateIso: day.date });
          if (link) {
            this.dayShareLinks.set(day.id, link);
            const url =
              (typeof location !== 'undefined' ? location.origin + location.pathname : '') +
              '#/d/' +
              link.token;
            await shareText({
              title: 'A day from my trip',
              text: 'Here is one day from my trip:',
              url,
            }).catch(() => undefined);
          }
        } catch {
          // Withheld for safety or offline: no link, no partial share.
        }
      }
      await this.render();
      return;
    }
    if (action === 'day-share-revoke' && data.day) {
      const link = this.dayShareLinks.get(data.day);
      if (this.pushShare && link) {
        await this.pushShare.revokeDayShare(link.id).catch(() => false);
        this.dayShareLinks.delete(data.day);
      }
      await this.render();
      return;
    }
    if (action === 'trip-card-share' && data.trip) {
      // The post trip summary card: stops and days as text on a PNG,
      // rendered on device and shared only on this tap.
      const trip = await this.repo.getTrip(data.trip);
      if (trip) {
        const days = await this.repo.listDays(trip.id);
        const label = dateLabel(trip.startDate) + ' to ' + dateLabel(trip.endDate);
        try {
          const png = await renderTripSummaryCardPng({
            destinations: trip.destinations,
            dayCount: days.length,
            dateRangeLabel: label,
          });
          await shareBlobFile(
            png,
            'trip-summary.png',
            {
              title: 'Trip summary',
              text: trip.destinations.join(' · ') + ' · ' + days.length + ' days · ' + label,
            },
            async (blob, fileName) => {
              const { Directory, Filesystem } = await import('@capacitor/filesystem');
              const buffer = await blob.arrayBuffer();
              let binary = '';
              const bytes = new Uint8Array(buffer);
              for (let i = 0; i < bytes.length; i += 8192) {
                binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
              }
              const written = await Filesystem.writeFile({
                path: fileName,
                data: btoa(binary),
                directory: Directory.Cache,
              });
              return written.uri;
            },
          );
        } catch {
          // No canvas or share channel here: the trip page is unchanged.
        }
      }
      return;
    }
    if (action === 'safety-save' && data.trip) {
      const enabled = (this.root.querySelector('#safety-enabled') as HTMLInputElement | null)
        ?.checked;
      const buddy = (this.root.querySelector('#safety-buddy') as HTMLSelectElement | null)?.value;
      const dueRaw = (this.root.querySelector('#safety-due') as HTMLInputElement | null)?.value ?? '';
      const graceRaw = (this.root.querySelector('#safety-grace') as HTMLInputElement | null)
        ?.value;
      const dueTimes = dueRaw
        .split(',')
        .map((t) => t.trim())
        .filter((t) => /^\d{2}:\d{2}$/.test(t));
      writeSafetyConfig(data.trip, {
        enabled: enabled === true,
        buddyUserId: buddy ? buddy : null,
        dueTimes,
        graceMin: graceRaw ? Number(graceRaw) || 60 : 60,
      });
      this.safetyMessage = 'Safety check ins saved on this device.';
      await this.render();
      return;
    }
    if (action === 'safety-checkin' && data.trip) {
      recordSafetyCheckIn(data.trip, new Date().toISOString());
      this.safetyMessage = 'Checked in. Your buddy will not be alerted for the times you have covered.';
      await this.render();
      return;
    }
    if (action === 'safety-help' && data.trip) {
      const state = readSafetyState(data.trip);
      if (this.pushShare && state.config.buddyUserId) {
        const outcome = await this.pushShare
          .requestBuddyHelp({
            tripId: data.trip,
            buddyUserId: state.config.buddyUserId,
            requestId: new Date().toISOString(),
          })
          .catch(() => null);
        this.safetyMessage =
          outcome && outcome.kind === 'enqueued' && outcome.inserted > 0
            ? 'Your buddy has been alerted.'
            : 'The alert could not be sent. Use another way to reach your buddy.';
      }
      await this.render();
      return;
    }
    if (action === 'branch-select' && data.branch && data.option) {
      const branch = await this.findBranch(data.branch);
      if (branch) {
        branch.selectedOptionId = data.option;
        await this.repo.saveBranch(branch);
        await this.render();
      }
      return;
    }
    if (action === 'pivot-flip' && data.branch) {
      // Flipping is preference only: the session state turns over,
      // nothing on the day changes.
      const branch = await this.findBranch(data.branch);
      if (branch) {
        const dayItems = await this.repo.listItems(branch.dayId);
        const sides = pivotSides(branch, dayItems);
        if (sides) {
          const state = derivePivotState(
            branch,
            sides,
            this.pivotStates.get(branch.id) ?? null,
          );
          this.pivotStates.set(branch.id, flipPivot(state, branch));
        }
        await this.render();
      }
      return;
    }
    if (action === 'pivot-choose' && data.branch && data.option) {
      // A manual pivot resolution: the ordinary branch resolution,
      // applied through the pivot service, with its exact undo
      // record held for the 15 minute undo.
      const branch = await this.findBranch(data.branch);
      if (branch && branch.options.some((o) => o.id === data.option)) {
        const days = await this.repo.listDays(branch.tripId);
        const day = days.find((d) => d.id === branch.dayId);
        const dayItems = await this.repo.listItems(branch.dayId);
        const dayBranches = await this.repo.listBranches(branch.dayId);
        const sides = pivotSides(branch, dayItems);
        // Only the day's one pivot resolves through this path; a
        // stale card for another fork does nothing.
        if (day && sides && dayPivotBranch(dayBranches, dayItems)?.id === branch.id) {
          const events = await this.repo.listEvents(branch.tripId);
          const resolution = await applyPivotResolution(this.repo, {
            branch,
            optionId: data.option,
            items: dayItems,
            events,
          });
          const nowDate = todayIso();
          const nowMin = nowMinutes();
          const state = derivePivotState(
            branch,
            sides,
            this.pivotStates.get(branch.id) ?? null,
          );
          this.pivotStates.set(
            branch.id,
            resolvePivotNow(
              state,
              data.option,
              'traveler',
              new Date().toISOString(),
              daysBetween(day.date, nowDate) * 1440 + nowMin,
            ),
          );
          this.branchResolutionUndo.set(
            branch.tripId + '|' + day.id + '|' + branch.id,
            resolution.undo,
          );
          this.pivotFlagged.set(
            branch.id,
            resolution.flaggedBookings.map((f) => f.title),
          );
          this.pivotNotices.delete(branch.id);
        }
        await this.render();
      }
      return;
    }
    if (action === 'pivot-undo' && data.branch) {
      // Undo inside the core gate's window (15 minutes, or the
      // fork's start, whichever comes first): the service
      // revalidates the exact record before restoring anything,
      // and a refusal surfaces its reason on the card.
      const branch = await this.findBranch(data.branch);
      if (branch) {
        const days = await this.repo.listDays(branch.tripId);
        const day = days.find((d) => d.id === branch.dayId);
        const dayItems = await this.repo.listItems(branch.dayId);
        const sides = pivotSides(branch, dayItems);
        const key = branch.tripId + '|' + branch.dayId + '|' + branch.id;
        const undo = this.branchResolutionUndo.get(key) ?? null;
        const state = sides
          ? derivePivotState(branch, sides, this.pivotStates.get(branch.id) ?? null)
          : null;
        if (day && sides && state && undo) {
          const gate = pivotUndoGate({
            state,
            day,
            branch,
            items: dayItems,
            sides,
            nowDateISO: todayIso(),
            nowMin: nowMinutes(),
          });
          if (!gate.available) {
            this.pivotNotices.set(
              branch.id,
              gate.reason ?? 'This choice can no longer be undone.',
            );
          } else {
            const result = await undoPivotResolution(this.repo, {
              day,
              branch,
              items: dayItems,
              undo,
            });
            if (result.ok) {
              this.branchResolutionUndo.delete(key);
              this.pivotFlagged.delete(branch.id);
              this.pivotNotices.delete(branch.id);
              // Back to an open fork, with the branch that had won
              // showing in front (the spec's undo landing).
              const winner = state.resolvedOptionId;
              this.pivotStates.set(branch.id, {
                ...initialPivotState(branch, sides),
                frontOptionId: winner ?? sides.dryOptionId,
                phase: winner === sides.wetOptionId ? 'alternate' : 'front',
              });
            } else {
              this.pivotNotices.set(branch.id, result.reason);
            }
          }
        }
        await this.render();
      }
      return;
    }
    if (action === 'choice-open') {
      const tpl = el.parentElement?.querySelector('.choice-row__tpl') as HTMLTemplateElement | null;
      if (!tpl || document.querySelector('.choice-sheet')) return;
      const sheet = openFormSheet({ title: data.title ?? 'Choose', bodyHtml: '<div class="choice-sheet">' + tpl.innerHTML + '</div>', className: 'choice-sheet-host', opener: el });
      sheet.panel.addEventListener('click', (ev) => {
        const b = (ev.target as HTMLElement).closest('button[data-action]') as HTMLElement | null;
        if (!b) return;
        sheet.close();
        void this.handleAction({ ...b.dataset } as DOMStringMap, b);
      });
      return;
    }
    if (action === 'daypart-set' && data.item && data.daypart) {
      const daypart = DAYPARTS.find((d) => d === data.daypart);
      const item = await this.findItem(data.item);
      if (item && daypart && item.kind === 'bench') {
        item.daypart = daypart;
        this.daypartSkipped.delete(item.id);
        await this.repo.saveItem(item);
        await this.render();
      }
      return;
    }
    if (action === 'daypart-clear' && data.item) {
      const item = await this.findItem(data.item);
      if (item && item.kind === 'bench') {
        item.daypart = null;
        await this.repo.saveItem(item);
        await this.render();
      }
      return;
    }
    if (action === 'daypart-skip' && data.item) {
      this.daypartSkipped.add(data.item);
      await this.render();
      return;
    }
    if (action === 'daypart-ask' && data.item) {
      this.daypartSkipped.delete(data.item);
      await this.render();
      return;
    }
    if (action === 'fork-make' && data.day && data.daypart) {
      const daypart = DAYPARTS.find((d) => d === data.daypart);
      const tripId = this.route()[1];
      if (daypart && tripId) {
        const dayItems = await this.repo.listItems(data.day);
        const group = forkOfferGroups(dayItems).find((g) => g.daypart === daypart);
        if (group) {
          const built = buildForkFromPicks({
            tripId,
            dayId: data.day,
            daypart,
            picks: group.picks,
            createdBy: AUTHOR,
            makeId: newId,
          });
          await this.repo.saveBranch(built.branch);
          for (const patch of built.patches) {
            const target = group.picks.find((p) => p.id === patch.itemId);
            if (target) await this.repo.saveItem({ ...target, ...patch.changes });
          }
          await this.render();
        }
      }
      return;
    }
    if (action === 'disruption-undo' && data.day) {
      // The Plan card's disruption undo: the same record and the same
      // service path the Today detail view's undo button uses.
      const pending = this.disruptionUndo;
      const tripId = this.route()[1];
      if (pending && pending.tripId === tripId && pending.dayId === data.day) {
        const outcome = await undoDisruptionPlan(this.repo, pending.dayId, pending.undo);
        if (pending.historyId) await this.repo.undoHistory().removeEntry(pending.historyId);
        this.disruptionUndo = null;
        this.disruptionAppliedReview = null;
        this.disruptionRefill = null;
        this.disruptionRefillPlaced = null;
        this.setUndoSkipNotice(
          pending.tripId,
          pending.dayId,
          'The disruption change',
          outcome,
          await this.titlesByIdForDay(pending.dayId),
        );
        await this.render();
        return;
      }
      // No session record: fall back to the persistent unified
      // history for this day, rehydrating the stored ReflowUndo.
      if (tripId) {
        const history = this.repo.undoHistory();
        const found = await history.latestReflow(tripId, data.day);
        if (found) {
          const outcome = await undoDisruptionPlan(this.repo, found.entry.dayId, found.undo);
          await history.removeEntry(found.entry.id);
          this.setUndoSkipNotice(
            tripId,
            found.entry.dayId,
            'The change',
            outcome,
            await this.titlesByIdForDay(found.entry.dayId),
          );
          await this.render();
        }
      }
      return;
    }
    if (action === 'unified-undo' && data.day) {
      // The Plan card's hand edit undo: the unified dispatcher
      // applies the day's newest applicable history entry (an 'edit'
      // entry's record snapshots) and consumes exactly that entry.
      const tripId = this.route()[1];
      if (tripId) {
        await undoLastUnifiedFromHistory(this.repo.undoHistory(), this.repo, tripId, data.day);
      }
      await this.render();
      return;
    }
    if (action === 'fork-undo' && data.branch) {
      const branch = await this.findBranch(data.branch);
      if (branch && branch.origin === 'picks') {
        const dayItems = await this.repo.listItems(branch.dayId);
        for (const patch of undoForkPatches(branch, dayItems)) {
          const target = dayItems.find((p) => p.id === patch.itemId);
          if (target) await this.repo.saveItem({ ...target, ...patch.changes });
        }
        await this.repo.removeBranch(branch.id);
        await this.render();
      }
      return;
    }
    if (action === 'companion-pick' && data.trip) {
      // Names only: the picker is asked for nothing else, and nothing else is kept.
      try {
        const picked: { name?: string[] }[] = await (navigator as unknown as { contacts: { select(p: string[], o: { multiple: boolean }): Promise<{ name?: string[] }[]> } }).contacts.select(['name'], { multiple: true });
        const have = new Set((await this.repo.listCompanions(data.trip)).map((c) => c.name.toLowerCase()));
        for (const c of picked) {
          const name = (c.name?.[0] ?? '').trim();
          if (!name || have.has(name.toLowerCase())) continue;
          have.add(name.toLowerCase());
          await this.repo.saveCompanion({ id: newId('companion'), tripId: data.trip, name, createdBy: AUTHOR });
        }
        await this.render();
      } catch {
        // Cancelled or refused: nothing changes.
      }
      return;
    }
    if (action === 'companion-add' && data.trip) {
      const input = this.root.querySelector('#companion-name') as HTMLInputElement | null;
      const name = input?.value.trim() ?? '';
      if (!name) {
        flashNotice('Type a name first.');
        input?.focus();
        return;
      }
      await this.repo.saveCompanion({
        id: newId('companion'),
        tripId: data.trip,
        name,
        createdBy: AUTHOR,
      });
      await this.render();
      return;
    }
    if (action === 'companion-remove' && data.companion) {
      const tripId = this.route()[1];
      if (tripId) {
        const gone = (await this.repo.listCompanions(tripId)).find((c) => c.id === data.companion);
        await this.repo.removeCompanion(tripId, data.companion);
        if (gone) {
          showUndoBar({
            message: gone.name + ' removed from the trip.',
            onUndo: async () => {
              await this.repo.saveCompanion(gone);
              await this.render();
            },
          });
        }
        if (this.voteAsCompanionId === data.companion) {
          this.voteAsCompanionId = OWNER_COMPANION_ID;
        }
        await this.render();
      }
      return;
    }
    if (action === 'emergency-contact-add' && data.trip) {
      const read = (id: string): string =>
        (this.root.querySelector(id) as HTMLInputElement | null)?.value ?? '';
      try {
        await this.repo.saveEmergencyContact(
          buildEmergencyContact({
            tripId: data.trip,
            name: read('#ec-add-name'),
            relationship: read('#ec-add-relationship'),
            phone: read('#ec-add-phone'),
            email: read('#ec-add-email'),
            createdBy: AUTHOR,
          }),
        );
      } catch {
        // A contact with no name or no phone number is not saved:
        // the form stays as the traveler left it.
        return;
      }
      await this.render();
      return;
    }
    if (action === 'emergency-contact-edit' && data.contact) {
      this.editingEmergencyContactId = data.contact;
      await this.render();
      return;
    }
    if (action === 'emergency-contact-cancel') {
      this.editingEmergencyContactId = null;
      await this.render();
      return;
    }
    if (action === 'emergency-contact-save' && data.contact) {
      const tripId = this.route()[1];
      if (!tripId) return;
      const existing = (await this.repo.listEmergencyContacts(tripId)).find(
        (c) => c.id === data.contact,
      );
      if (!existing) return;
      const read = (id: string): string =>
        (this.root.querySelector(id) as HTMLInputElement | null)?.value ?? '';
      try {
        await this.repo.saveEmergencyContact(
          buildEmergencyContact({
            tripId,
            name: read('#ec-edit-name'),
            relationship: read('#ec-edit-relationship'),
            phone: read('#ec-edit-phone'),
            email: read('#ec-edit-email'),
            createdBy: existing.createdBy,
            id: existing.id,
            createdAtISO: existing.createdAtISO,
          }),
        );
      } catch {
        return;
      }
      this.editingEmergencyContactId = null;
      await this.render();
      return;
    }
    if (action === 'emergency-contact-remove' && data.contact) {
      const tripForUndo = this.route()[1];
      const gone = tripForUndo
        ? (await this.repo.listEmergencyContacts(tripForUndo)).find((c) => c.id === data.contact)
        : undefined;
      await this.repo.removeEmergencyContact(data.contact);
      if (gone) {
        showUndoBar({
          message: 'Contact removed.',
          onUndo: async () => {
            await this.repo.saveEmergencyContact(gone);
            await this.render();
          },
        });
      }
      if (this.editingEmergencyContactId === data.contact) {
        this.editingEmergencyContactId = null;
      }
      await this.render();
      return;
    }
    // Branch option votes are cast in the swap deck only (its own
    // handler, ui/swap-deck.ts). The Plan card vote buttons were
    // removed in iteration 4 part 1, so no app level vote handler
    // remains here.
    if (action === 'split-save' && data.item) {
      const tripId = this.route()[1];
      if (!tripId) return;
      const boxes = this.root.querySelectorAll<HTMLInputElement>(
        'input[name="split-' + data.item + '"]:checked',
      );
      const companionIds = Array.from(boxes).map((box) => box.value);
      const existing = (await this.repo.listCostSplits(tripId)).find(
        (sp) => sp.itemId === data.item,
      );
      if (companionIds.length === 0) {
        if (existing) await this.repo.removeCostSplit(existing.id);
      } else {
        await this.repo.saveCostSplit({
          id: existing?.id ?? newId('split'),
          tripId,
          itemId: data.item,
          companionIds,
          // Settled state survives a re save only for companions who
          // still share the cost; a removed companion's settled share
          // goes with them.
          settledCompanionIds: (existing?.settledCompanionIds ?? []).filter((id) =>
            companionIds.includes(id),
          ),
        });
      }
      await this.render();
      return;
    }
    if ((action === 'split-settle' || action === 'split-unsettle') && data.split && data.companion) {
      const tripId = this.route()[1];
      if (!tripId) return;
      const split = (await this.repo.listCostSplits(tripId)).find((sp) => sp.id === data.split);
      if (split) {
        await this.repo.saveCostSplit(
          action === 'split-settle'
            ? settleShare(split, data.companion)
            : unsettleShare(split, data.companion),
        );
      }
      await this.render();
      return;
    }
    if (action === 'split-clear' && data.split) {
      await this.repo.removeCostSplit(data.split);
      await this.render();
      return;
    }
    if (action === 'add-item-open' && data.day) {
      this.addItemOpenDay = data.day;
      await this.render();
      return;
    }
    if (action === 'plan-best-order' && data.day && data.trip) {
      const dayId = data.day;
      const tripId = data.trip;
      registerPlanProposal(dayId, {});
      const trip = await this.repo.getTrip(tripId);
      if (!trip) return;
      const days = await this.repo.listDays(tripId);
      const day = days.find((d) => d.id === dayId);
      if (!day) return;
      const dayItems = await this.repo.listItems(dayId);
      const city = cityForDay(day, dayItems)?.city ?? null;
      const resolver = (item: Item) => catalogCoordsForItem(item, city);
      const classified = classifyDayItems(dayItems, resolver);
      const orderable = classified.filter((c) => c.classification === 'orderable');
      const unorderable = classified.filter((c) => c.classification === 'unorderable');
      const pinned = classified.filter((c) => c.classification === 'pinned');

      const unorderableSection = (headingText: string): HTMLDivElement => {
        const section = document.createElement('div');
        section.className = 'plan-best-order-sheet__unorderable';
        const heading = document.createElement('h5');
        heading.className = 'change-review__group-title';
        heading.textContent = headingText;
        section.appendChild(heading);
        const list = document.createElement('ul');
        list.className = 'change-review__list';
        for (const u of unorderable) {
          const li = document.createElement('li');
          li.textContent = u.item.title + ': no location, not reordered.';
          list.appendChild(li);
        }
        section.appendChild(list);
        return section;
      };
      const mountSheet = (sheet: HTMLDivElement): void => {
        const dayCard = this.root.querySelector('#day-' + dayId);
        if (dayCard) {
          const existing = dayCard.querySelector('.plan-best-order-sheet');
          if (existing) existing.remove();
          dayCard.appendChild(sheet);
        }
      };
      const showExplanation = (message: string): void => {
        const sheet = document.createElement('div');
        sheet.className = 'plan-best-order-sheet';
        const msg = document.createElement('p');
        msg.className = 'plan-best-order-sheet__message';
        msg.textContent = message;
        sheet.appendChild(msg);
        if (unorderable.length > 0) {
          sheet.appendChild(unorderableSection('No location'));
        }
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'change-review__cancel btn-secondary';
        dismiss.textContent = 'Dismiss';
        dismiss.addEventListener('click', () => {
          consumeProposal(dayId);
          sheet.remove();
        });
        sheet.appendChild(dismiss);
        mountSheet(sheet);
      };

      if (orderable.length < 3) {
        showExplanation(
          orderable.length === 0
            ? 'None of the stops on this day have a location yet. Add locations to your stops so a route suggestion can help.'
            : 'Only ' +
                orderable.length +
                ' ' +
                (orderable.length === 1 ? 'stop has' : 'stops have') +
                ' a location. Add locations to at least 3 stops so a route suggestion can help.',
        );
        return;
      }

      // 3+ orderable: run the shared proposer
      const result = await buildSharedBestOrderProposal(
        dayItems,
        resolver,
        dateLabel(day.date),
        (stops) => this.dayRoute.tableForStops(stops),
      );

      if (result.kind === 'below-threshold') {
        // Enough stops carry locations, but too few of them carry
        // times for the proposer to work with.
        showExplanation(
          'More of this day needs a time and a location before a route suggestion can help.',
        );
        return;
      }

      const { proposal } = result;
      const sheet = document.createElement('div');
      sheet.className = 'plan-best-order-sheet';

      if (proposal.alreadyBest) {
        const msg = document.createElement('p');
        msg.className = 'plan-best-order-sheet__message';
        msg.textContent = 'The stops are already in a good order. No changes needed.';
        sheet.appendChild(msg);
        if (unorderable.length > 0) {
          sheet.appendChild(unorderableSection('Not reordered'));
        }
        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'change-review__cancel btn-secondary';
        dismiss.textContent = 'Dismiss';
        dismiss.addEventListener('click', () => {
          consumeProposal(dayId);
          sheet.remove();
        });
        sheet.appendChild(dismiss);
      } else {
        const reviewEl = renderChangeReview(proposal.review, {
          applyLabel: 'Accept',
          cancelLabel: 'Dismiss',
          onApply: async () => {
            consumeProposal(dayId);
            const changes: EditRecordChange[] = [];
            // Apply orderable items: time changes from optimization
            for (const change of proposal.optimization.changes) {
              const after: Item = {
                ...change.item,
                startMin: change.toStartMin,
                endMin: change.toEndMin,
              };
              // Find the new sortOrder from reanchored
              const ra = proposal.reanchored.find((r) => r.item.id === change.item.id);
              if (ra) after.sortOrder = ra.newSortOrder;
              await this.repo.saveItem(after);
              changes.push(
                editChange(
                  'items',
                  change.item as unknown as Record<string, unknown> & { id: string },
                  after as unknown as Record<string, unknown> & { id: string },
                ),
              );
              await this.repo.logEvent(tripId, change.item.id, 'moved', 'Route order');
            }
            // Apply sortOrder changes for all items (including unorderable re-anchoring)
            for (const ra of proposal.reanchored) {
              if (ra.item.sortOrder !== ra.newSortOrder) {
                // Skip items already handled by optimization changes
                if (proposal.optimization.changes.some((ch) => ch.item.id === ra.item.id)) continue;
                const after = { ...ra.item, sortOrder: ra.newSortOrder };
                await this.repo.saveItem(after);
                changes.push(
                  editChange(
                    'items',
                    ra.item as unknown as Record<string, unknown> & { id: string },
                    after as unknown as Record<string, unknown> & { id: string },
                  ),
                );
              }
            }
            await recordEditUndo(this.repo.undoHistory(), {
              tripId,
              dayId,
              label: 'Route order',
              changes,
            });
            sheet.remove();
            await this.render();
          },
          onCancel: () => {
            consumeProposal(dayId);
            sheet.remove();
          },
        });
        sheet.appendChild(reviewEl);

        // Unorderable section
        if (unorderable.length > 0) {
          sheet.appendChild(unorderableSection('Not reordered'));
        }

        // Pinned items note
        if (pinned.length > 0) {
          const pinnedNote = document.createElement('p');
          pinnedNote.className = 'plan-best-order-sheet__pinned-note';
          pinnedNote.textContent =
            pinned.map((p) => p.item.title).join(', ') +
            (pinned.length === 1 ? ' keeps' : ' keep') +
            ' its time and position.';
          sheet.appendChild(pinnedNote);
        }

        // Note about items moved to end
        const movedToEnd = proposal.reanchored.filter((r) => r.movedToEnd);
        if (movedToEnd.length > 0) {
          const note = document.createElement('p');
          note.className = 'plan-best-order-sheet__end-note';
          note.textContent =
            movedToEnd.map((r) => r.item.title).join(', ') +
            ' moved to the end of the day (no preceding stop to follow).';
          sheet.appendChild(note);
        }
      }

      mountSheet(sheet);
      return;
    }
    if (action === 'bench-it' && data.day) {
      const input = this.root.querySelector('#add-title-' + data.day) as HTMLInputElement | null;
      const title = input?.value.trim() ?? '';
      if (!title) {
        flashNotice('Type a name for the idea first.');
        input?.focus();
        return;
      }
      this.addTitleDrafts.delete(data.day);
      await this.addItem(data.day, 'bench', title, null, null);
      this.addItemOpenDay = null;
      await this.render();
      return;
    }
    if (action === 'anchor-it' && data.day) {
      // Opening the form re renders the day card, which would wipe the
      // title box: keep what was typed as a draft for the re render.
      const input = this.root.querySelector('#add-title-' + data.day) as HTMLInputElement | null;
      if (input) this.addTitleDrafts.set(data.day, input.value);
      this.anchorFormDay = data.day;
      await this.render();
      return;
    }
    if (action === 'add-anchor' && data.day) {
      const input = this.root.querySelector('#add-title-' + data.day) as HTMLInputElement | null;
      const startEl = this.root.querySelector('#anchor-start') as HTMLInputElement | null;
      const endEl = this.root.querySelector('#anchor-end') as HTMLInputElement | null;
      const title = input?.value.trim() ?? '';
      const startMin = startEl?.value ? labelToMinutes(startEl.value) : null;
      const endMin = endEl?.value ? labelToMinutes(endEl.value) : null;
      if (!title) {
        flashNotice('Type a name for the stop first.');
        input?.focus();
        return;
      }
      this.anchorFormDay = null;
      this.addItemOpenDay = null;
      this.addTitleDrafts.delete(data.day);
      await this.addItem(data.day, 'anchor', title, startMin, endMin);
      await this.render();
      flashNotice('Added "' + title + '"' + (startMin === null ? ' with no time yet.' : '.'));
      return;
    }
    if (action === 'item-done' && data.item) {
      try {
        const done = await this.repo.getItem(data.item);
        if (done) writeHabits(recordKept(readHabits(), [done.title]));
      } catch {
        // Learning is optional.
      }
      await this.setItemStatus(data.item, 'done');
      await this.render();
      return;
    }
    if (action === 'item-drop' && data.item) {
      void playHaptic('warning');
      // First tap only arms the button; nothing is written. The drop
      // itself happens on item-drop-confirm, through the same status
      // change and event log as before. Arming also holds the row's
      // overflow open, so the armed button is the one on screen.
      this.dropArmId = data.item;
      this.planOverflowId = data.item;
      await this.render();
      return;
    }
    if (action === 'item-drop-confirm' && data.item) {
      if (this.dropArmId === data.item) {
        this.dropArmId = null;
        this.planOverflowId = null;
        await this.setItemStatus(data.item, 'dropped');
      }
      await this.render();
      return;
    }
    if ((action === 'cut-up' || action === 'cut-down') && data.trip && data.day && data.item) {
      const day = (await this.repo.listDays(data.trip)).find((d) => d.id === data.day);
      if (day) {
        const dayItems = await this.repo.listItems(day.id);
        const branches = await this.repo.listBranches(day.id);
        const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
        const visibleItems = visibleUnderBranch(dayItems, selections);
        const next = moveInCutOrder(day, visibleItems, data.item, action === 'cut-up' ? -1 : 1);
        if (next !== day) await this.repo.saveDayUndoable(next, 'Day order changed');
      }
      await this.render();
      return;
    }
    if (action === 'item-demote' && data.item) {
      const item = await this.findItem(data.item);
      // Only anchors demote (see canDemote in derive.ts): a booking is
      // never stripped to a bench idea by this action.
      if (item && canDemote(item)) {
        item.kind = 'bench';
        if (item.startMin !== null && item.endMin !== null) {
          item.durationMin = item.endMin - item.startMin;
        }
        item.startMin = null;
        item.endMin = null;
        item.conditions = item.conditions ?? {};
        await this.repo.saveItemUndoable(item, 'Demoted to the bench');
        await this.repo.logEvent(item.tripId, item.id, 'demoted', 'Demoted to the bench');
        await this.render();
      }
      return;
    }
    if (action === 'substitute-open' && data.item && data.target) {
      this.substituteOpenId = data.item;
      this.substituteTargetId = data.target;
      this.planOpen.add(data.item);
      this.swapArmId = null;
      await this.render();
      return;
    }
    if (action === 'swap-in' && data.item) {
      this.swapArmId = data.item;
      await this.render();
      return;
    }
    if (action === 'swap-in-confirm' && data.item && data.target) {
      const idea = await this.findItem(data.item);
      const target = await this.findItem(data.target);
      if (idea && target) {
        await this.performSubstituteSwap(idea, target);
      }
      this.swapArmId = null;
      this.substituteOpenId = null;
      this.substituteTargetId = null;
      await this.render();
      return;
    }
    if (action === 'item-promote' && data.item) {
      this.promoteItemId = data.item;
      await this.render();
      return;
    }
    if (action === 'promote-confirm' && data.item) {
      const timeEl = this.root.querySelector('#promote-time') as HTMLInputElement | null;
      const startMin = timeEl?.value ? labelToMinutes(timeEl.value) : null;
      const item = await this.findItem(data.item);
      if (item && startMin !== null) {
        item.kind = 'anchor';
        item.startMin = startMin;
        item.endMin = item.durationMin !== null ? startMin + item.durationMin : null;
        await this.repo.saveItemUndoable(item, 'Promoted from the bench');
        await this.repo.logEvent(item.tripId, item.id, 'promoted', 'Promoted from the bench');
        this.promoteItemId = null;
        await this.render();
      }
      return;
    }
    if (action === 'item-to-check' && data.item) {
      const item = await this.findItem(data.item);
      const day = item?.dayId ? (await this.repo.listDays(item.tripId)).find((d) => d.id === item.dayId) : undefined;
      const check = item && day ? itemToCheck(item, day, { id: newId('check'), createdBy: AUTHOR, atISO: new Date().toISOString() }) : null;
      if (item && check) {
        const original = { ...item };
        await this.repo.saveCheck(check);
        await this.repo.removeItem(item.id);
        this.planOverflowId = null;
        showUndoBar({
          message: 'Moved to your checklist.',
          onUndo: async () => {
            await this.repo.saveItem(original);
            await this.repo.removeCheck(check.id);
            await this.render();
          },
        });
        await this.render();
      }
      return;
    }
    if (action === 'check-create' && data.trip) {
      const val = (id: string): string => (this.root.querySelector('#' + id) as HTMLInputElement | null)?.value ?? '';
      const title = val('check-new-title').trim();
      const due = val('check-new-due');
      const trip = await this.repo.getTrip(data.trip);
      if (!trip || !title || !due) {
        showToast({ message: !title ? 'Give the to-do a name first.' : 'Pick a due date first.' });
        return;
      }
      const everyDays = Number(val('check-new-repeat')) || 0;
      const anchored = (this.root.querySelector('#check-new-anchor') as HTMLInputElement | null)?.checked === true;
      const check: Check = {
        id: newId('check'),
        tripId: trip.id,
        dayId: null,
        itemId: null,
        title,
        deadline: due,
        done: false,
        createdBy: this.account?.currentUser()?.id ?? AUTHOR,
        createdAtISO: new Date().toISOString(),
        ...(anchored ? { deadlineAnchor: anchorForDeadline(due, trip) } : {}),
        ...(everyDays > 0 ? { recurrence: { everyDays } } : {}),
      };
      await this.repo.saveCheck(check);
      await this.render();
      return;
    }
    if (action === 'check-reserve' && data.check) {
      const check = (await this.repo.listChecks(this.route()[1] ?? '')).find((c) => c.id === data.check);
      const day = check?.dayId ? (await this.repo.listDays(check.tripId)).find((d) => d.id === check.dayId) : undefined;
      if (check && day) {
        const slot = firstFreeSlot(await this.repo.listItems(day.id), 60);
        const made = reserveTimeForCheck(check, day, slot, { id: newId('item'), createdBy: AUTHOR, atISO: new Date().toISOString() });
        await this.repo.saveItem(made.item);
        await this.repo.saveCheck(made.check);
        showUndoBar({
          message: 'Reserved an hour on the plan.',
          onUndo: async () => {
            await this.repo.removeItem(made.item.id);
            await this.repo.saveCheck(check);
            await this.render();
          },
        });
        await this.render();
      }
      return;
    }
    if (action === 'check-to-plan' && data.check) {
      const check = (await this.repo.listChecks(this.route()[1] ?? '')).find((c) => c.id === data.check);
      const day = check?.dayId ? (await this.repo.listDays(check.tripId)).find((d) => d.id === check.dayId) : undefined;
      if (check && day) {
        const item = checkToItem(check, day, { id: newId('item'), createdBy: AUTHOR, atISO: new Date().toISOString() });
        await this.repo.saveItem(item);
        await this.repo.removeCheck(check.id);
        showUndoBar({
          message: 'Put on the plan.',
          onUndo: async () => {
            await this.repo.removeItem(item.id);
            await this.repo.saveCheck(check);
            await this.render();
          },
        });
        await this.render();
      }
      return;
    }
    if (action === 'check-close' && data.check) {
      const check = (await this.repo.listChecks(this.route()[1] ?? '')).find((c) => c.id === data.check);
      if (check && checkIsOpen(check)) {
        check.status = 'not-applicable';
        await this.repo.saveCheckUndoable(check, 'To-do marked as not applying');
        await this.render();
      }
      return;
    }
    if (action === 'check-toggle' && data.check) {
      const checks = await this.repo.listChecks(this.route()[1] ?? '');
      const check = checks.find((c) => c.id === data.check);
      if (check) {
        const wasOpen = checkIsOpen(check);
        check.done = wasOpen;
        // Reopening clears every way a check can be closed; finishing records who and when.
        delete check.status;
        if (wasOpen) {
          check.completedBy = this.account?.currentUser()?.id ?? AUTHOR;
          check.completedAtISO = new Date().toISOString();
        } else {
          delete check.completedBy;
          delete check.completedAtISO;
        }
        await this.repo.saveCheckUndoable(check, wasOpen ? 'To-do done' : 'To-do reopened');
        await this.render();

      }
      return;
    }
    if (action === 'running-late' && data.day && data.trip) {
      // Claim the day synchronously so a second tap while the first
      // reflow is still saving cannot interleave and double log the
      // running late events or double record the undo entry.
      if (this.runningLateInFlight.has(data.day)) return;
      this.runningLateInFlight.add(data.day);
      try {
        const trip = await this.repo.getTrip(data.trip);
        const days = await this.repo.listDays(data.trip);
        const day = days.find((d) => d.id === data.day);
        const items = await this.repo.listItems(data.day);
        const branches = await this.repo.listBranches(data.day);
        const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
        // The day is reworked by the same reflow the other disruption
        // flows use, not by a blanket drop. How late the traveler is
        // comes from the behind schedule assessment (the plan's
        // expected end read against now, in the day's own zone), and
        // the engine shifts what still fits and drops, in cut order,
        // only what no longer fits. Only bench items the traveler can
        // see are in play: an item on an unchosen branch option is not
        // part of the day they are living, and dropping it would
        // rewrite a plan they have not picked. The engine protects the
        // fork's alternatives itself through the selections, and the
        // visible list is what is applied, exactly as the stay longer
        // flow applies its preview.
        const visible = visibleUnderBranch(items, selections);
        // fix/action-feedback-audit: track whether the reflow actually
        // changed anything. The success message and push notification
        // must not fire when nothing moved, and when trip or day is
        // missing the handler returns silently.
        let reflowChanged = false;
        if (trip && day) {
          const dayZone = dayZoneFor(day, items, trip.destinations);
          const instant = new Date();
          const placeLocal = dayZone ? utcToLocalInZone(dayZone, instant) : null;
          const now = placeLocal ? placeLocal.minutes : nowMinutes();
          const assessment = assessBehindSchedule({
            day,
            items,
            branches,
            now: instant,
            nowMin: now,
            zone: dayZone,
          });
          const result = reflowDay(day, visible, assessment.behindMin, now, {
            branchSelections: selections,
          });
          const origById = new Map(visible.map((i) => [i.id, i] as const));
          let itemsWritten = 0;
          for (const r of result.items) {
            const o = origById.get(r.id);
            if (o && (o.startMin !== r.startMin || o.endMin !== r.endMin || o.status !== r.status)) {
              await this.repo.saveItem(r);
              itemsWritten++;
            }
          }
          for (const ev of result.events) {
            await this.repo.logEvent(data.trip, ev.itemId, ev.type, ev.detail);
          }
          // Record into the persistent unified history too, so the
          // undo survives a reload and is offered on this day exactly
          // as a stay longer or disruption undo is. A reflow that
          // changed nothing has nothing to undo and records nothing.
          if (result.undo.entries.length > 0) {
            await this.repo.undoHistory().record(
              unifiedEntryForReflowUndo(data.trip, 'reflow', 'Running late', result.undo),
            );
          }
          reflowChanged = itemsWritten > 0 || result.undo.entries.length > 0;
        }
        // fix/action-feedback-audit: no success message and no
        // notification when the reflow changed nothing. When something
        // did change, the message says what happened in plain words.
        if (reflowChanged) {
          this.lateMessage = s.runningLateDone;
          this.lateMessageTripId = data.trip;
          this.lateMessageDayId = data.day;
          await this.notifyService.notify({ title: s.appName, body: s.runningLateDone });
        }
        await this.render();
      } finally {
        this.runningLateInFlight.delete(data.day);
      }
      return;
    }
    if ((action === 'item-flex' || action === 'item-importance') && data.item && data.val) {
      const item = await this.findItem(data.item);
      if (item) {
        const next = { ...item };
        if (action === 'item-flex' && ['fixed', 'movable', 'loose'].includes(data.val)) next.timeFlex = data.val as Item['timeFlex'];
        if (action === 'item-importance' && ['must', 'want', 'nice'].includes(data.val)) next.importance = data.val as Item['importance'];
        await this.repo.saveItemUndoable(next, 'Changed how it counts');
        await this.render();
      }
      return;
    }
    if (action === 'adjust-open' && data.trip && data.day) {
      this.adjust = { tripId: data.trip, dayId: data.day, step: 'choose' };
      this.adjustApplied = null;
      await this.render();
      return;
    }
    if (action === 'arrival-dismiss' && data.key) {
      this.arrivals().dismiss(data.key);
      await this.render();
      return;
    }
    if (action === 'postcard-copy' && data.text) {
      const ok = await copyText(data.text);
      flashNotice(ok ? 'Copied. Send it to someone who will be jealous.' : 'Could not copy. Select the text and copy it yourself.');
      return;
    }
    if (action === 'energy-help' && data.day) {
      const tripId = this.route()[1];
      const days = tripId ? await this.repo.listDays(tripId) : [];
      const dayFound = days.find((d) => d.id === data.day);
      if (!dayFound) return;
      const dayItems = await this.repo.listItems(dayFound.id);
      openEnergyHelp(dayLoad(dayItems.filter((i) => i.status !== 'dropped'), { pacing: currentPacing() }), () => void this.render());
      return;
    }
    if (action === 'energy-lighten' && data.trip && data.day) {
      this.adjust = { tripId: data.trip, dayId: data.day, step: 'review', kind: 'ease', easeReason: 'heavy' };
      this.adjustApplied = null;
      await this.render();
      return;
    }
    if (action === 'adjust-ai-replan' && data.day) {
      const tripId = this.route()[1];
      const day = (tripId ? await this.repo.listDays(tripId) : []).find((d) => d.id === data.day);
      if (!day) return;
      this.adjust = null;
      await this.aiReplan.start(day, nowMinutes());
      return;
    }
    if (action === 'ai-replan-tap') {
      const tripId = this.route()[1];
      const st = this.aiReplan.state;
      this.aiReplan.state = null;
      if (tripId && st) this.adjust = { tripId, dayId: st.dayId, step: 'choose' };
      await this.render();
      return;
    }
    if (action && action.startsWith('ai-replan-') && (await this.aiReplan.handle(action))) return;
    if (action === 'adjust-ask-ai' && data.day) {
      const tripId = this.route()[1];
      const trip = tripId ? await this.repo.getTrip(tripId) : null;
      const day = (tripId ? await this.repo.listDays(tripId) : []).find((d) => d.id === data.day);
      if (!trip || !day) return;
      const text = adjustDayHandoff(trip, day, await this.repo.listItems(day.id), nowMinutes());
      const ok = await copyText(text);
      flashNotice(ok ? 'Copied. Paste it into your AI chat. Nothing changes in the app.' : 'Could not copy. Select the text and copy it yourself.');
      return;
    }
    if (action === 'trip-check-ai' && data.trip) {
      const trip = await this.repo.getTrip(data.trip);
      if (!trip) return;
      const days = await this.repo.listDays(trip.id);
      const items = (await Promise.all(days.map((d) => this.repo.listItems(d.id)))).flat();
      const ok = await copyText(tripCheckHandoff(trip, days, items));
      flashNotice(ok ? 'Copied. Paste it into your AI chat to have the plan checked.' : 'Could not copy. Select the text and copy it yourself.');
      return;
    }
    if (action === 'adjust-close') {
      this.adjust = null;
      this.adjustApplied = null;
      await this.render();
      return;
    }
    if (action === 'adjust-back' && this.adjust) {
      this.adjust = { ...this.adjust, step: 'choose' };
      await this.render();
      return;
    }
    if (action === 'adjust-pick' && this.adjust) {
      const next: AdjustState = { ...this.adjust, step: 'review', kind: data.kind as AdjustState['kind'] };
      if (data.kind === 'late') next.lateMin = Number(data.min) || 30;
      if (data.kind === 'skip') next.skipId = data.item;
      if (data.kind === 'ease') next.easeReason = data.reason === 'rain' ? 'rain' : data.reason === 'heavy' ? 'heavy' : 'tired';
      if (data.kind === 'add') {
        const title = (this.root.querySelector('#adjust-add-title') as HTMLInputElement | null)?.value.trim() ?? '';
        const v = (this.root.querySelector('#adjust-add-time') as HTMLInputElement | null)?.value ?? '';
        const m = /^(\d{1,2}):(\d{2})$/.exec(v);
        if (!title || !m) {
          flashNotice(!title ? 'Type a name for the stop first.' : 'Pick a start time first.');
          return;
        }
        next.addTitle = title;
        next.addStartMin = Number(m[1]) * 60 + Number(m[2]);
        next.addDurationMin = Number((this.root.querySelector('#adjust-add-dur') as HTMLSelectElement | null)?.value) || 60;
      }
      if (data.kind === 'short') {
        const v = (this.root.querySelector('#adjust-until-time') as HTMLInputElement | null)?.value ?? '';
        const m = /^(\d{1,2}):(\d{2})$/.exec(v);
        if (!m) return;
        next.untilMin = Number(m[1]) * 60 + Number(m[2]);
      }
      this.adjust = next;
      await this.render();
      return;
    }
    if (action === 'item-marks' && data.item) {
      const item = await this.repo.getItem(data.item);
      if (!item) return;
      openMarksSheet({
        tripId: item.tripId,
        subjectKind: 'item',
        subjectId: item.id,
        title: item.title,
        by: AUTHOR,
        opener: el,
        list: () => this.repo.listAnnotations(item.tripId),
        save: (m) => this.repo.saveAnnotation(m),
        remove: (id) => this.repo.removeAnnotation(id),
      });
      return;
    }
    if (action === 'item-edit' && data.item) {
      // The pencil on a stop: its name, times and notes open in a bottom sheet over the list, which
      // stays where it was. Save keeps them (one undo); Cancel, Escape, the scrim and back leave it as it was.
      const item = await this.repo.getItem(data.item);
      if (!item || document.querySelector('.stop-sheet')) return;
      const timeVal = (m: number | null): string =>
        m === null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
      const timed = item.startMin !== null;
      const formHtml =
        '<form class="stop-edit" novalidate>' +
        '<label>Name <input class="stop-edit__title" name="title" type="text" maxlength="120" autocomplete="off" value="' + esc(item.title) + '" /></label>' +
        '<span class="stop-edit__times"><label>' + (timed ? 'Starts' : 'Start time (optional)') + ' <input name="start" type="time" autocomplete="off" value="' + timeVal(item.startMin) + '" /></label>' +
        (timed || item.durationMin === null
          ? '<label>Ends <input name="end" type="time" autocomplete="off" value="' + timeVal(item.endMin) + '" /></label>'
          : '') +
        '</span>' +
        bookingFormHtml(item.booking) +
        '<label>Notes <textarea name="notes" rows="3" maxlength="2000" autocomplete="off">' + esc(item.notes) + '</textarea></label>' +
        (() => {
          const showDelay = item.kind === 'booking' && item.booking && item.booking.subtype === 'flight' && item.booking.fromCode && item.booking.toCode;
          if (!showDelay) return '';
          const existingDelay = parseDelayMinutes(item.notes);
          const existingCancelled = parseCancellation(item.notes);
          return '<fieldset class="stop-edit__delay"><legend>Delay or cancellation</legend>' +
            '<label>Flight delayed (minutes) <input name="delayMinutes" type="number" min="0" max="9999" step="1" autocomplete="off" value="' + (existingDelay !== null && existingDelay > 0 ? String(existingDelay) : '') + '" /></label>' +
            '<label class="stop-edit__delay-check"><input name="flightCancelled" type="checkbox"' + (existingCancelled ? ' checked' : '') + ' /> Flight cancelled</label>' +
            '<p class="muted stop-edit__delay-guidance">This is what the compensation note on the flight card reads.</p>' +
            '</fieldset>';
        })() +
        '<p class="stop-edit__err muted" role="alert" hidden></p>' +
        '<span class="stop-edit__buttons"><button type="submit" class="btn-primary">Save</button><button type="button" class="btn-tertiary" data-stop-cancel>Cancel</button></span></form>';
      const sheet = openFormSheet({ title: item.kind === 'booking' ? 'Edit booking' : 'Edit stop', bodyHtml: formHtml, className: 'stop-sheet', opener: el });
      const form = sheet.panel.querySelector('form') as HTMLFormElement;
      const titleInput = form.elements.namedItem('title') as HTMLInputElement;
      titleInput.focus();
      const cancel = (): void => sheet.close();
      form.querySelector('[data-stop-cancel]')?.addEventListener('click', cancel);
      form.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Escape') cancel();
      });
      // Picking another booking type swaps in that type's own fields.
      form.querySelector('[name="bkind"]')?.addEventListener('change', (ev) => {
        const host2 = form.querySelector('[data-kind-fields]');
        const v = (ev.target as HTMLSelectElement).value;
        if (host2 && item.booking) host2.innerHTML = kindFieldsHtml(isBookingKind(v) ? v : undefined, item.booking);
      });
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const err = form.querySelector('.stop-edit__err') as HTMLElement;
        const parse = (v: string): number | null => {
          const m = /^(\d{1,2}):(\d{2})$/.exec(v);
          return m ? Number(m[1]) * 60 + Number(m[2]) : null;
        };
        const title = titleInput.value.trim();
        if (!title) {
          err.textContent = 'A stop needs a name.';
          err.hidden = false;
          return;
        }
        let startMin = item.startMin;
        let endMin = item.endMin;
        const endField = form.elements.namedItem('end') as HTMLInputElement | null;
        const startRaw = (form.elements.namedItem('start') as HTMLInputElement).value;
        if (!timed && startRaw === '') {
          // Still untimed: nothing to change in the times.
        } else if (!timed && parse(startRaw) !== null) {
          // Giving an untimed stop a time: keep its own length when it has one.
          const s0 = parse(startRaw) as number;
          const e0 = endField && endField.value ? parse(endField.value) : null;
          if (e0 !== null && e0 <= s0) {
            err.textContent = 'It has to end after it starts.';
            err.hidden = false;
            return;
          }
          startMin = s0;
          endMin = e0 ?? (item.durationMin !== null ? s0 + item.durationMin : null);
        } else if (timed) {
          const s0 = parse(startRaw);
          const e0raw = endField ? endField.value : '';
          const e0 = e0raw ? parse(e0raw) : null;
          if (s0 === null) {
            err.textContent = 'Pick a start time.';
            err.hidden = false;
            return;
          }
          if (e0 !== null && e0 <= s0) {
            err.textContent = 'It has to end after it starts.';
            err.hidden = false;
            return;
          }
          startMin = s0;
          endMin = e0;
        }
        let notes = (form.elements.namedItem('notes') as HTMLTextAreaElement).value;
        const delayInput = form.elements.namedItem('delayMinutes') as HTMLInputElement | null;
        const cancelledInput = form.elements.namedItem('flightCancelled') as HTMLInputElement | null;
        if (delayInput) {
          const rawVal = delayInput.value.trim();
          const delayVal = rawVal === '' ? null : Math.max(0, Math.floor(Number(rawVal)));
          notes = withDelayMinutes(notes, delayVal !== null && Number.isFinite(delayVal) ? delayVal : null);
        }
        if (cancelledInput) {
          notes = withCancellation(notes, cancelledInput.checked);
        }
        void (async () => {
          const booking = item.booking
            ? applyKindForm(item.booking, (n) => (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? null)
            : item.booking;
          const bookingChanged = JSON.stringify(booking) !== JSON.stringify(item.booking);
          if (title !== item.title || notes !== item.notes || startMin !== item.startMin || endMin !== item.endMin || bookingChanged) {
            await this.repo.saveItemUndoable({ ...item, title, notes, startMin, endMin, booking }, 'Stop edited');
            void playHaptic('done');
          }
          sheet.close();
          await this.render();
        })();
      });
      return;
    }
    if (action === 'reset-skip-habits') {
      clearHabits();
      await this.render();
      return;
    }
    if (action === 'adjust-late-step' && this.adjust && this.adjust.kind === 'late') {
      const m = (this.adjust.lateMin ?? 30) + (Number(data.step) || 0);
      this.adjust = { ...this.adjust, lateMin: Math.max(5, Math.min(240, m)) };
      await this.render();
      return;
    }
    if (action === 'adjust-apply' && this.adjust) {
      const st = this.adjust;
      const sit = this.adjustSituation(st);
      const trip = await this.repo.getTrip(st.tripId);
      const days = await this.repo.listDays(st.tripId);
      const day = days.find((d) => d.id === st.dayId);
      if (!sit || !trip || !day) return;
      const items = await this.repo.listItems(day.id);
      const branches = await this.repo.listBranches(day.id);
      const selections = new Map(branches.map((b) => [b.id, b.selectedOptionId] as const));
      const zone = dayZoneFor(day, items, trip.destinations);
      const local = zone ? utcToLocalInZone(zone, new Date()) : null;
      const nowMin = local ? local.minutes : nowMinutes();
      const proposal = proposeAdjustment({ day, items, nowMin, situation: sit, branchSelections: selections, pacing: currentPacing(), habits: readHabits(), legMinutes: await this.routedLegs(day, items, trip) });
      const orig = new Map(items.map((i) => [i.id, i] as const));
      for (const r of proposal.items) {
        const o = orig.get(r.id);
        if (!o && r.dayId === day.id) await this.repo.saveItem(r);
        else if (o && (o.startMin !== r.startMin || o.endMin !== r.endMin || o.status !== r.status)) await this.repo.saveItem(r);
      }
      for (const ev of proposal.events) await this.repo.logEvent(st.tripId, ev.itemId, ev.type, ev.detail);
      if (proposal.skips.length) writeHabits(recordSkips(readHabits(), proposal.skips.map((x) => x.title)));
      let historyId: string | null = null;
      if (proposal.undo.entries.length > 0) {
        const rec = await this.repo.undoHistory().record(
          unifiedEntryForReflowUndo(st.tripId, 'reflow', 'Adjust my day', proposal.undo),
        );
        historyId = rec.id;
      }
      this.adjustApplied = { tripId: st.tripId, dayId: st.dayId, headline: proposal.headline, historyId, undo: proposal.undo };
      this.adjust = null;
      await this.render();
      return;
    }
    if (action === 'adjust-undo' && this.adjustApplied) {
      const done = this.adjustApplied;
      const current = await this.repo.listItems(done.dayId);
      const { items: restored, events } = undoReflow(current, done.undo);
      const cur = new Map(current.map((i) => [i.id, i] as const));
      for (const r of restored) {
        const c = cur.get(r.id);
        if (c && (c.startMin !== r.startMin || c.endMin !== r.endMin || c.status !== r.status)) await this.repo.saveItem(r);
      }
      for (const ev of events) await this.repo.logEvent(done.tripId, ev.itemId, ev.type, ev.detail);
      if (done.historyId) await this.repo.undoHistory().removeEntry(done.historyId);
      this.adjustApplied = null;
      await this.render();
      return;
    }
    void el;
  }

  // "How it counts": how fixed the item's time is and how much it matters.
  // Adjust my day reads these to decide what slides, what stays and what is
  // skipped first. Two small segmented groups in the opened stop.
  private howItCountsHtml(item: Item, date: string): string {
    const group = (action: string, title: string, help: string, cur: string, opts: [string, string][]): string =>
      '<span class="counts-group" role="group" aria-label="' + esc(title) + '">' +
      '<span class="counts-group__label" role="button" tabindex="0" data-tip="' + esc(help) + '">' + esc(title) + '</span>' +
      opts
        .map(
          ([val, label]) =>
            '<button type="button" class="counts-opt" data-action="' + action + '" data-item="' + esc(item.id) + '" data-val="' + val + '" aria-pressed="' + (val === cur ? 'true' : 'false') + '">' + esc(label) + '</button>',
        )
        .join('') +
      '</span>';
    return this.choiceRowHtml(
      'How it counts',
      TIME_FLEX_LABEL[timeFlexOf(item)] + ', ' + IMPORTANCE_LABEL[importanceOf(item, date)],
      '<span class="plan-row__counts">' +
      group(
        'item-flex',
        'Time',
        'How fixed the time is. Set time never moves. Can slide moves later when the day runs behind. Anytime fits wherever there is room.',
        timeFlexOf(item),
        [['fixed', TIME_FLEX_LABEL.fixed], ['movable', TIME_FLEX_LABEL.movable], ['loose', TIME_FLEX_LABEL.loose]],
      ) +
      group(
        'item-importance',
        'Matters',
        'How much it matters. Must do is never skipped for you. If there is time is skipped first when the day is short.',
        importanceOf(item, date),
        [['must', IMPORTANCE_LABEL.must], ['want', IMPORTANCE_LABEL.want], ['nice', IMPORTANCE_LABEL.nice]],
      ) +
      '</span>',
    );
  }

  /** A choice set that lives behind one quiet row: the row names the current answer, a tap opens the
   *  options in a bottom sheet. The options stay in the row as a template, so the same buttons run the
   *  same actions whether they are pressed in the sheet or (for tests and no-script reading) found in it. */
  private choiceRowHtml(title: string, summary: string, optionsHtml: string): string {
    return (
      '<span class="choice-row"><button type="button" class="choice-row__btn" data-action="choice-open" data-title="' + esc(title) + '">' +
      '<span class="choice-row__label">' + esc(title) + '</span><span class="choice-row__value">' + esc(summary) + '</span></button>' +
      '<template class="choice-row__tpl">' + optionsHtml + '</template></span>'
    );
  }

  /** Routed minutes between the day's timed stops, or a lookup that knows
   *  nothing when routing is unavailable (offline, blocked, no coordinates). */
  private async routedLegs(day: Day, items: Item[], trip: Trip | null): Promise<(a: Item, b: Item) => number | null> {
    try {
      const city = cityForDay(day, items)?.city ?? null;
      const stops = buildDayStops(
        items.filter((i) => i.dayId === day.id && i.status === 'planned'),
        (item) => item.coords ?? catalogCoordsForItem(item, city),
      );
      if (stops.length < 2 || stops.length > 20) return () => null;
      const table = await this.footRoute.tableForStops(stops);
      if (!table) return () => null;
      const at = new Map(stops.map((st, idx) => [st.item.id, idx] as const));
      return (a, b) => {
        const i = at.get(a.id);
        const j = at.get(b.id);
        if (i === undefined || j === undefined) return null;
        const sec = table[i]?.[j];
        return typeof sec === 'number' && Number.isFinite(sec) ? sec / 60 : null;
      };
    } catch {
      return () => null;
    }
  }

  private adjustSituation(st: AdjustState): Situation | null {
    if (st.kind === 'late' && st.lateMin) return { type: 'late', minutes: st.lateMin };
    if (st.kind === 'short' && st.untilMin !== undefined) return { type: 'short', untilMin: st.untilMin };
    if (st.kind === 'skip' && st.skipId) return { type: 'skip', itemId: st.skipId };
    if (st.kind === 'add' && st.addTitle && st.addStartMin !== undefined) return { type: 'add', title: st.addTitle, startMin: st.addStartMin, durationMin: st.addDurationMin ?? 60 };
    if (st.kind === 'ease' && st.easeReason) return { type: 'ease', reason: st.easeReason };
    return null;
  }

  private async findBranch(branchId: string): Promise<Branch | null> {
    const parts = this.route();
    const tripId = parts[1];
    if (!tripId) return null;
    const days = await this.repo.listDays(tripId);
    for (const day of days) {
      const branches = await this.repo.listBranches(day.id);
      const found = branches.find((b) => b.id === branchId);
      if (found) return found;
    }
    return null;
  }

  private async performSubstituteSwap(idea: Item, target: Item): Promise<void> {
    // Re-read both items fresh
    const freshIdea = await this.findItem(idea.id);
    const freshTarget = await this.findItem(target.id);
    if (!freshIdea || !freshTarget) return;
    if (!(freshIdea.substituteForIds ?? []).includes(freshTarget.id)) return;

    // 1. Snapshot both before any change
    const ideaBefore = { ...freshIdea } as unknown as Record<string, unknown> & { id: string };
    const targetBefore = { ...freshTarget } as unknown as Record<string, unknown> & { id: string };

    // Find the target's day for the swap note
    const days = await this.repo.listDays(freshTarget.tripId);
    const targetDay = days.find((d) => d.id === freshTarget.dayId);
    const targetDayDate = targetDay ? targetDay.date : '';

    // 2. The idea takes the target's slot
    freshIdea.startMin = freshTarget.startMin;
    if (freshIdea.durationMin !== null && freshTarget.startMin !== null) {
      freshIdea.endMin = freshTarget.startMin + freshIdea.durationMin;
    } else {
      freshIdea.endMin = freshTarget.endMin;
    }
    freshIdea.kind = 'anchor';
    freshIdea.daypart = null;
    freshIdea.dayId = freshTarget.dayId;
    // Remove the swapped target from substituteForIds
    freshIdea.substituteForIds = (freshIdea.substituteForIds ?? []).filter((id) => id !== freshTarget.id);
    if (freshIdea.substituteForIds.length === 0) delete freshIdea.substituteForIds;
    // conditions are NOT touched

    // 3. The target becomes dropped
    freshTarget.status = 'dropped';
    freshTarget.notes = (freshTarget.notes ? freshTarget.notes + '\n' : '') +
      'Swapped out for ' + freshIdea.title + ' on ' + targetDayDate + '.';

    // 4. Save both items and log events
    await this.repo.saveItem(freshIdea);
    await this.repo.saveItem(freshTarget);
    await this.repo.logEvent(freshIdea.tripId, freshIdea.id, 'promoted', 'Swapped in for ' + freshTarget.title);
    await this.repo.logEvent(freshTarget.tripId, freshTarget.id, 'dropped', 'Swapped out for ' + freshIdea.title);

    // 5. Record the undo as one entry through the edit undo seam
    const ideaAfter = { ...freshIdea } as unknown as Record<string, unknown> & { id: string };
    const targetAfter = { ...freshTarget } as unknown as Record<string, unknown> & { id: string };
    await recordEditUndo(this.repo.undoHistory(), {
      tripId: freshIdea.tripId,
      dayId: freshTarget.dayId,
      label: 'Swapped in ' + freshIdea.title,
      changes: [
        editChange('items', ideaBefore, ideaAfter),
        editChange('items', targetBefore, targetAfter),
      ],
    });
  }

  private async findItem(itemId: string): Promise<Item | null> {
    const parts = this.route();
    const tripId = parts[1];
    if (!tripId) return null;
    const items = await this.repo.listTripItems(tripId);
    return items.find((i) => i.id === itemId) ?? null;
  }

  // Record an undo's outcome for its day: skipped items (edited
  // since the change was applied, so the undo left them alone) are
  // named in the day's undo skip notice; a clean undo clears any
  // earlier notice for the day. Titles come from the caller, which
  // knows where they live (the day's items for a disruption undo,
  // the undo record itself for a weather swap).
  private setUndoSkipNotice(
    tripId: string,
    dayId: string,
    changeLabel: string,
    outcome: { restored: string[]; skipped: string[] },
    titlesById: ReadonlyMap<string, string>,
  ): void {
    const line = undoSkipNoticeLine(
      changeLabel,
      outcome.skipped.map((id) => titlesById.get(id) ?? 'An item'),
      outcome.restored.length,
    );
    if (line) {
      this.undoSkipNotice = { tripId, dayId, line };
    } else if (
      this.undoSkipNotice &&
      this.undoSkipNotice.tripId === tripId &&
      this.undoSkipNotice.dayId === dayId
    ) {
      this.undoSkipNotice = null;
    }
  }

  // The day's current item titles by id, read after an undo ran:
  // the titles a skip notice names for a disruption undo.
  private async titlesByIdForDay(dayId: string): Promise<Map<string, string>> {
    const items = await this.repo.listItems(dayId);
    return new Map(items.map((i) => [i.id, i.title] as const));
  }

  private async setItemStatus(itemId: string, status: 'done' | 'dropped'): Promise<void> {
    const item = await this.findItem(itemId);
    if (!item) return;
    item.status = status;
    await this.repo.saveItemUndoable(item, status === 'done' ? 'Item done' : 'Item dropped');
    await this.repo.logEvent(item.tripId, item.id, status, 'From the day card');
  }

  // Step by step walking guide to one stop. The leg comes from the device's
  // route cache when the network is gone; following reads the position every
  // few seconds only while the traveler has tapped Follow me.
  private async renderNavigate(tripId: string, itemId: string): Promise<void> {
    const seq = this.renderSeq;
    const item = await this.findItem(itemId);
    const trip = await this.repo.getTrip(tripId);
    if (!item || !trip) {
      this.root.innerHTML = notFoundHtml('trip');
      return;
    }
    const days = await this.repo.listDays(tripId);
    const day = days.find((d) => d.id === item.dayId);
    const dayItems = await this.repo.listItems(item.dayId);
    const city = day ? cityForDay(day, dayItems)?.city ?? null : null;
    const stops = buildDayStops(dayItems, (it) => catalogCoordsForItem(it, city));
    const idx = stops.findIndex((x) => x.item.id === itemId);
    const back = '#/trip/' + tripId + '/today';
    const head = '<header><a href="' + back + '">Back</a><h1>To ' + esc(item.title) + '</h1></header>';
    if (idx < 0) {
      this.root.innerHTML = head + '<main><p class="muted">This stop has no place on the map yet, so there is no route to draw. Add its address, or use Directions.</p></main>';
      return;
    }
    let from = idx > 0 ? stops[idx - 1] : null;
    let fixNow: { lat: number; lng: number; accuracyM?: number } | null = null;
    if (!from) {
      fixNow = await this.measuredPosition(false);
      if (fixNow) from = { ...stops[idx], item: stops[idx].item, coords: { lat: fixNow.lat, lng: fixNow.lng } };
    }
    if (renderSeqStale(seq, this.renderSeq)) return;
    const route = from ? await this.walkRoute.routeForStops([from, stops[idx]]) : null;
    if (renderSeqStale(seq, this.renderSeq)) return;
    const steps: RouteStep[] = route?.legs[0]?.steps ?? [];
    if (!route || steps.length === 0) {
      this.root.innerHTML = head + '<main class="nav-page"><p class="muted">' + (from ? 'No saved route for this walk and no connection to get one. Open this page once with a connection and it will work offline after that. You can still use Directions.' : 'Turn on location (Follow me needs it) or plan a stop before this one so there is a start point.') + '</p></main>';
      return;
    }
    const line = route.geometry;
    const total = route.legs[0].distanceM;
    let state: ReturnType<typeof follow> = null;
    let off: number[] = [];
    let accuracy: number | undefined;
    let lastFix: { lat: number; lng: number } | null = null;
    let offRoute = false;
    let following = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const rideLinksHtml = buildRideLinks({
      lat: stops[idx].coords.lat,
      lng: stops[idx].coords.lng,
      name: item.title,
    })
      .map(
        (l) =>
          '<a class="btn-secondary" href="' +
          esc(l.url) +
          '" target="_blank" rel="noopener">Get a car \u00B7 ' +
          esc(l.label) +
          '</a>',
      )
      .join(' ');
    this.root.innerHTML =
      head +
      '<main class="nav-page"><section class="card nav-card" id="nav-card" aria-live="polite"></section>' +
      '<p><button type="button" class="btn-primary" id="nav-follow">Follow me</button></p>' +
      (rideLinksHtml ? '<p class="nav-rides">' + rideLinksHtml + '</p>' : '') +
      '<h2>All steps</h2><div id="nav-steps"></div>' +
      '<p class="muted">Saved on this device, so the steps work with no signal. The position comes from your phone. Route data © OpenStreetMap contributors.</p></main>';
    const card = this.root.querySelector<HTMLElement>('#nav-card') as HTMLElement;
    const list = this.root.querySelector<HTMLElement>('#nav-steps') as HTMLElement;
    const draw = (): void => {
      card.innerHTML = liveCardHtml({ steps, state, accuracyM: accuracy, offRoute, following, returnLine: offRoute && lastFix ? routeReturn(lastFix, line)?.line : undefined }, total);
      list.innerHTML = stepsHtml(steps, following && state && !state.arrived ? state.stepIndex : null);
      card.querySelector('[data-nav-reroute]')?.addEventListener('click', () => void reroute());
    };
    const reroute = async (): Promise<void> => {
      const fix = await this.measuredPosition(false);
      if (!fix) return;
      const fresh = await this.walkRoute.routeForStops([{ ...stops[idx], coords: { lat: fix.lat, lng: fix.lng } }, stops[idx]]);
      if (!fresh || !fresh.legs[0]?.steps?.length) {
        flashNotice('Could not get a new route. Check your connection.');
        return;
      }
      steps.splice(0, steps.length, ...(fresh.legs[0].steps as RouteStep[]));
      line.splice(0, line.length, ...fresh.geometry);
      off = [];
      offRoute = false;
      draw();
    };
    let announcerState = initialAnnouncerState();
    let hapticState = initialTurnHapticState();
    let turnBuzz = getPrefs().turnHaptics;
    const speaker = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
    let voiceOn = false;
    const speakText = (text: string): void => {
      if (!speaker || !voiceOn) return;
      const u = new SpeechSynthesisUtterance(text);
      speaker.speak(u);
    };
    const cancelSpeech = (): void => {
      if (speaker) speaker.cancel();
    };
    const tick = async (): Promise<void> => {
      const fix = await this.measuredPosition(false);
      if (!fix) return;
      accuracy = fix.accuracyM;
      lastFix = { lat: fix.lat, lng: fix.lng };
      state = follow({ lat: fix.lat, lng: fix.lng }, line, steps);
      if (state) {
        off = [...off, state.offRouteM].slice(-3);
        offRoute = !state.arrived && offRouteVerdict(off, accuracy);
        if (state.arrived && timer) {
          clearInterval(timer);
          timer = null;
        }
      }
          // Voice guidance: after each draw, speak what the announcer decides.
          const voiceResult = announce(state, steps, offRoute, announcerState);
          announcerState = voiceResult.state;
          if (voiceResult.utterance) speakText(voiceResult.utterance);
          if (turnBuzz) {
            const hv = turnHaptic(state, steps, offRoute, hapticState);
            hapticState = hv.state;
            if (hv.name) void playHaptic(hv.name);
          }
          draw();
          };
          // Voice toggle: shown only when speech synthesis exists on this platform.
          if (speaker) {
            const voiceBtn = document.createElement('button');
            voiceBtn.type = 'button';
            voiceBtn.className = 'btn-secondary';
            voiceBtn.id = 'nav-voice';
            voiceBtn.textContent = 'Voice guidance: off';
            voiceBtn.addEventListener('click', () => {
              voiceOn = !voiceOn;
              voiceBtn.textContent = voiceOn ? 'Voice guidance: on' : 'Voice guidance: off';
              if (!voiceOn) cancelSpeech();
            });
            const followBtn = this.root.querySelector('#nav-follow');
            if (followBtn?.parentElement) followBtn.parentElement.insertBefore(voiceBtn, followBtn.nextSibling);
          }
          {
            const buzzBtn = document.createElement('button');
            buzzBtn.type = 'button';
            buzzBtn.className = 'btn-secondary';
            buzzBtn.id = 'nav-buzz';
            buzzBtn.setAttribute('aria-pressed', String(turnBuzz));
            buzzBtn.textContent = turnBuzz ? 'Turn buzzes: on' : 'Turn buzzes: off';
            buzzBtn.addEventListener('click', () => {
              turnBuzz = !turnBuzz;
              setPrefs({ turnHaptics: turnBuzz });
              buzzBtn.setAttribute('aria-pressed', String(turnBuzz));
              buzzBtn.textContent = turnBuzz ? 'Turn buzzes: on' : 'Turn buzzes: off';
              if (turnBuzz) void playHaptic('turnLeft');
            });
            const followBtn = this.root.querySelector('#nav-follow');
            if (followBtn?.parentElement) followBtn.parentElement.insertBefore(buzzBtn, followBtn.nextSibling);
          }
          this.root.querySelector('#nav-follow')?.addEventListener('click', () => {
      if (timer) return;
      following = true;
      void tick();
      timer = setInterval(() => void tick(), 5000);
      const btn = this.root.querySelector<HTMLElement>('#nav-follow');
      if (btn) btn.hidden = true;
    });
    this.mounts.push({ destroy: () => { if (timer) clearInterval(timer); timer = null; } });
    draw();
  }

  // Desktop planner: on a wide screen the Itinerary is a list of days with a
  // sticky map of the day being read beside it. The map follows the day in
  // view (or the day picked in the rail); a pin opens its stop in the list.
  // At the same width the three pane planner (launch list A5) takes the
  // split over when the full planner is on screen (the rail is present):
  // trip card left, day timeline middle, route map right. The simple view
  // keeps the map beside the list, as does any failure to load the module.
  private mountPlanMap(days: Day[], allItems: Item[], trip: Trip): void {
    const pane = this.root.querySelector<HTMLElement>('#plan-map-pane');
    const host = this.root.querySelector<HTMLElement>('#plan-map-host');
    const title = this.root.querySelector<HTMLElement>('#plan-map-title');
    if (!pane || !host || !title || days.length === 0) return;
    if (typeof window === 'undefined' || !window.matchMedia || !window.matchMedia('(min-width: 1100px)').matches) return;
    pane.hidden = false;
    const split = this.root.querySelector<HTMLElement>('.plan-split');
    if (split && split.querySelector('.plan-rail-pane')) {
      void import('./three-pane')
        .then(async ({ mountThreePane }) => {
          // Real figures for the trip card: planned and spent from the budget view (home currency),
          // the traveler's own budget, and saved ideas. A failure leaves the rows out, never invented.
          let view: ReturnType<typeof buildBudgetView> | null = null;
          try {
            const fx = await this.repo.getFxSettings();
            const expenses = await this.repo.listExpenses(trip.id);
            const ecb = await ensureEcbRates(this.repo, this.ecbFetcher, todayIso());
            view = buildBudgetView({ trip, days, items: allItems, expenses, homeCurrency: fx.homeCurrency, table: ecb.table });
          } catch {
            view = null;
          }
          if (!split.isConnected) return;
          const summaryRows = tripSummaryRows({ view, budgetCents: readTripBudget(trip.id), items: allItems });
          const handle = mountThreePane(split, {
            summaryRows,
            trip,
            days,
            allItems,
            forecast: this.forecast,
            resolveCoords: (item) => {
              const c = cityForDay(days.find((d) => d.id === item.dayId) ?? days[0], allItems)?.city ?? null;
              return catalogCoordsForItem(item, c);
            },
            loadRoute: (stops) => this.dayRoute.routeForStops(stops),
            onEdit: (id) =>
              this.root
                .querySelector<HTMLElement>('[data-action="item-edit"][data-item="' + id + '"]')
                ?.click(),
            onSelect: (item) => {
              this.planDetailSel = item.id;
            },
          });
          split.classList.add('plan-split--three-pane');
          this.root.querySelector<HTMLElement>('[data-action="plan-expand-all"]')?.setAttribute('hidden', '');
          this.mounts.push({
            destroy: () => {
              handle.destroy();
              split.classList.remove('plan-split--three-pane');
            },
          });
        })
        .catch(() => undefined);
      return;
    }
    const detailHost = this.root.querySelector<HTMLElement>('#plan-detail-host');
    const detail = detailHost
      ? mountPlanDetail(detailHost, (id) => this.root.querySelector<HTMLElement>('[data-action="item-edit"][data-item="' + id + '"]')?.click())
      : null;
    // The row whose stop the pane is reading wears a marker, so list, map and detail agree on one selection.
    const markSelected = (itemId: string | null): void => {
      this.root.querySelectorAll<HTMLElement>('[data-plan-selected]').forEach((el) => el.removeAttribute('data-plan-selected'));
      if (itemId) this.root.querySelector<HTMLElement>('details[data-item="' + itemId + '"]')?.setAttribute('data-plan-selected', 'true');
    };
    // The pane takes the stop's own body, so the details never open twice: the row stays a summary.
    let held: { body: HTMLElement; home: HTMLElement } | null = null;
    const select = (item: Item): void => {
      const home = this.root.querySelector<HTMLElement>('details[data-item="' + item.id + '"]');
      // Already reading this stop: its body is in the pane, nothing to move.
      if (held && home && held.home === home) {
        markSelected(item.id);
        return;
      }
      if (held) held.home.appendChild(held.body);
      held = null;
      const body = home?.querySelector<HTMLElement>(':scope > .plan-row__body') ?? null;
      if (home && body) held = { body, home };
      detail?.show(item, body);
      markSelected(item.id);
      this.planDetailSel = item.id;
    };
    this.root.querySelector<HTMLElement>('[data-action="plan-expand-all"]')?.setAttribute('hidden', '');
    this.root.addEventListener(
      'toggle',
      (ev) => {
        const t = ev.target;
        if (!(t instanceof HTMLDetailsElement) || !t.open || !t.dataset.item) return;
        const item = allItems.find((i) => i.id === t.dataset.item);
        if (item) {
          select(item);
          // Opening a row selects it; the row itself stays shut because its body now lives in the pane.
          t.open = false;
        }
      },
      true,
    );
    // The day column: the day in view wears aria-current, one tab stop, arrows move between days.
    const rail = this.root.querySelector<HTMLElement>('#plan-rail-pane');
    const railDays = (): HTMLElement[] => Array.from(rail?.querySelectorAll<HTMLElement>('.plan-rail-pane__day') ?? []);
    const markRailDay = (dayId: string): void => {
      for (const b of railDays()) {
        const on = b.dataset.day === dayId;
        b.classList.toggle('plan-rail-pane__day--current', on);
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        b.tabIndex = on ? 0 : -1;
      }
    };
    rail?.addEventListener('keydown', (ev) => {
      if (!isPlannerKey(ev.key)) return;
      const btns = railDays();
      const from = (document.activeElement as HTMLElement | null)?.dataset.day ?? null;
      const to = stepId(btns.map((b) => b.dataset.day ?? ''), from, ev.key);
      if (!to) { ev.preventDefault(); return; }
      ev.preventDefault();
      const btn = btns.find((b) => b.dataset.day === to);
      btn?.focus();
      btn?.click();
    });
    // Arrows between the stop rows of the list, so the middle column is keyboard first too.
    this.root.querySelector<HTMLElement>('.plan-days')?.addEventListener('keydown', (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLElement) || !t.matches('details[data-item] > summary') || !isPlannerKey(ev.key)) return;
      const rows = Array.from(this.root.querySelectorAll<HTMLElement>('.plan-days details[data-item] > summary'));
      const ids = rows.map((r) => r.parentElement?.dataset.item ?? '');
      const to = stepId(ids, t.parentElement?.dataset.item ?? null, ev.key);
      ev.preventDefault();
      if (to) rows[ids.indexOf(to)]?.focus();
    });
    // Escape in the place pane hands focus back to the stop it is reading.
    this.root.querySelector<HTMLElement>('#plan-detail-host')?.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape' || !this.planDetailSel) return;
      this.root.querySelector<HTMLElement>('details[data-item="' + this.planDetailSel + '"] > summary')?.focus();
    });
    let handle: DayMapHandle | null = null;
    let current = '';
    let selected: string | null = null;
    let seq = 0;
    const show = (dayId: string): void => {
      const day = days.find((d) => d.id === dayId);
      if (!day) return;
      current = dayId;
      markRailDay(dayId);
      title.textContent = dateLabel(day.date) + (day.title ? ' \u00b7 ' + day.title : '');
      const city = cityForDay(day, allItems)?.city ?? null;
      const stops = buildDayStops(
        allItems.filter((i) => i.dayId === dayId),
        (item) => catalogCoordsForItem(item, city),
      );
      const options = (route: Awaited<ReturnType<DayRouteService['routeForStops']>> | null) => ({
        stops,
        route,
        corridor: [],
        selectedItemId: selected,
        onSelect: (item: Item) => {
          selected = item.id;
          select(item);
          const row = this.root.querySelector<HTMLElement>('[data-item="' + item.id + '"]');
          row?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'center' });
          handle?.setSelected(item.id);
        },
      });
      if (!handle) handle = mountDayMap(host, options(null), defaultDayMapAdapterFactory);
      else handle.update(options(null));
      const mine = ++seq;
      void this.dayRoute.routeForStops(stops).then((route) => {
        if (mine === seq && route && handle) handle.update(options(route));
      });
    };
    this.mounts.push({
      destroy: () => {
        seq++;
        handle?.destroy();
        handle = null;
        observer?.disconnect();
      },
    });
    // The day in view: the card with the most of itself on screen.
    const visible = new Map<string, number>();
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const e of entries) visible.set((e.target as HTMLElement).id.replace(/^day-/, ''), e.isIntersecting ? e.intersectionRatio : 0);
          let best = current;
          let bestRatio = 0;
          for (const [id, ratio] of visible) if (ratio > bestRatio) { best = id; bestRatio = ratio; }
          if (best && best !== current && bestRatio > 0) show(best);
        },
        { threshold: [0, 0.25, 0.5, 0.75, 1] },
      );
      for (const d of days) {
        const el = this.root.querySelector('#day-' + d.id);
        if (el) observer.observe(el);
      }
    }
    const today = days.find((d) => d.date === todayIso());
    show((today ?? days[0]).id);
    // After a re-render (an armed drop, a promote form, a saved edit) the pane returns to the stop it was reading.
    const again = this.planDetailSel ? allItems.find((i) => i.id === this.planDetailSel) : undefined;
    if (again && this.root.querySelector('details[data-item="' + again.id + '"]')) {
      selected = again.id;
      select(again);
    }
  }

  private async addItem(
    dayId: string,
    kind: 'anchor' | 'bench',
    title: string,
    startMin: number | null,
    endMin: number | null,
  ): Promise<void> {
    const parts = this.route();
    const tripId = parts[1];
    if (!tripId) return;
    const existing = await this.repo.listItems(dayId);
    const item: Item = {
      id: newId('item'),
      tripId,
      dayId,
      kind,
      title,
      notes: '',
      startMin,
      endMin,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: kind === 'bench' ? {} : null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder: (existing.length + 1) * 10,
      costAmount: null,
      costCurrency: null,
      createdBy: AUTHOR,
      visibility: 'private',
      createdAtISO: new Date().toISOString(),
    };
    await this.repo.saveItemUndoable(item, kind === 'bench' ? 'Idea added' : 'Item added');
    await this.repo.logEvent(tripId, item.id, 'created', kind === 'bench' ? 'Saved as an idea in one tap' : 'Added to the day');
  }
}
