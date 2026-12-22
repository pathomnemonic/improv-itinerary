package com.improvitinerary.wear

import org.junit.Assert.*
import org.junit.Test

/**
 * Gate G4: feeds a JSON string carrying fields that exist in the
 * Item model but not in the watch allowlist (notes, costAmount,
 * and a booking confirmationCode) and asserts the parsed WatchPlan
 * holds none of them.
 *
 * Negative control: the model does not exist at head cabca796.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
class PlanParsingTest {

    @Test
    fun unknownFieldsAreIgnored() {
        // A plan JSON with extra fields that must not appear in the
        // parsed Kotlin model. The allowlist fails closed.
        val json = """
        {
            "version": 1,
            "generatedAtUtc": "2027-05-15T07:00:00.000Z",
            "state": "today",
            "tripTitle": "Lisbon and Porto",
            "dayLabel": "Day 3 of 9",
            "dateISO": "2027-05-15",
            "validFromUtc": "2027-05-14T23:00:00.000Z",
            "validUntilUtc": "2027-05-15T23:00:00.000Z",
            "notes": "PRIVATE NOTE that must not appear",
            "costAmount": 123456,
            "confirmationCode": "ZXQ12345",
            "frames": [
                {
                    "fromUtc": "2027-05-14T23:00:00.000Z",
                    "untilUtc": "2027-05-15T08:00:00.000Z",
                    "phase": "before",
                    "current": null,
                    "next": {
                        "title": "Monastery",
                        "kind": "fixed",
                        "timeLabel": "9:00 AM",
                        "startUtc": "2027-05-15T08:00:00.000Z",
                        "endUtc": "2027-05-15T09:00:00.000Z",
                        "notes": "SHOULD NOT PARSE",
                        "costAmount": 999
                    },
                    "targetUtc": "2027-05-15T08:00:00.000Z",
                    "targetKind": "start",
                    "blocksLeft": 1
                }
            ],
            "help": null
        }
        """.trimIndent()

        val plan = parseWatchPlan(json)
        assertNotNull(plan)

        // The plan parsed successfully despite extra fields.
        assertEquals(1, plan!!.version)
        assertEquals("Lisbon and Porto", plan.tripTitle)
        assertEquals(1, plan.frames.size)

        // Verify the parsed JSON does not contain any of the
        // forbidden fields by re-serializing and checking.
        val reserialized = watchPlanJson.encodeToString(WatchPlan.serializer(), plan)
        assertFalse("notes must not appear in parsed plan", reserialized.contains("PRIVATE NOTE"))
        assertFalse("costAmount must not appear in parsed plan", reserialized.contains("123456"))
        assertFalse("confirmationCode must not appear in parsed plan", reserialized.contains("ZXQ12345"))
        assertFalse("block notes must not appear", reserialized.contains("SHOULD NOT PARSE"))
        assertFalse("block costAmount must not appear", reserialized.contains("999"))
    }

    @Test
    fun malformedJsonReturnsNull() {
        assertNull(parseWatchPlan("not json"))
        assertNull(parseWatchPlan(""))
        assertNull(parseWatchPlan("{"))
    }
}
