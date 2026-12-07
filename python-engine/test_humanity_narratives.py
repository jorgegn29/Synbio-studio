import unittest

from humanity_narratives import (
    ai_literacy,
    purpose_note,
    quantum_note,
    summarize_spread,
    year_2050_vignette,
)


class HumanityNarrativesTest(unittest.TestCase):
    def test_purpose_notes_refuse_legal_advice(self):
        for purpose in ("research", "industry", "therapeutic", "human_enhancement"):
            english = purpose_note(purpose, "en")
            spanish = purpose_note(purpose, "es")
            self.assertEqual(english["severity"], "info")
            self.assertIn("not legal advice", english["message"])
            self.assertIn("no es asesoramiento legal", spanish["message"])
        enhancement = purpose_note("human enhancement", "en")
        self.assertEqual(enhancement["purpose"], "human_enhancement")
        self.assertIn("does not create a protocol", enhancement["message"])
        unknown = purpose_note("clinic", "en")
        self.assertEqual(unknown["severity"], "warning")

    def test_spread_is_the_population_standard_deviation(self):
        spread = summarize_spread([2, 4, 6])
        self.assertEqual(spread["mean"], 4)
        self.assertAlmostEqual(spread["std"], (8 / 3) ** 0.5)
        self.assertIsNone(summarize_spread([])["cv"])

    def test_quantum_note_does_not_claim_a_backend(self):
        spread = summarize_spread([10, 14])
        note = quantum_note(spread, "en", "inverter", [7, 8])
        flat = note["method"] + "\n" + "\n".join(note["could_not"])
        self.assertIn("does not run a quantum backend", flat)
        self.assertIn("10", note["method"])
        self.assertNotIn("quantum speedup", flat.lower())

    def test_vignette_is_deterministic_and_labelled_fiction(self):
        spread = summarize_spread([8, 12])
        first = year_2050_vignette("Repressilator", "TetR", spread, [11, 22], 30, "SynBioDirectSSA", "en")
        second = year_2050_vignette("Repressilator", "TetR", spread, [11, 22], 30, "SynBioDirectSSA", "en")
        self.assertEqual(first, second)
        self.assertIn("mean 10", first["scene"])
        self.assertIn("not a prediction", first["disclaimer"])
        spanish = year_2050_vignette("Repressilator", "TetR", spread, [11, 22], 30, "SynBioDirectSSA", "es")
        self.assertIn("no es una predicción", spanish["disclaimer"])
        blank = year_2050_vignette("Repressilator", "TetR", summarize_spread([]), [], 30, "SynBioDirectSSA", "en")
        self.assertIn("no counts", blank["scene"])

    def test_literacy_card_keeps_a_human_check(self):
        card = ai_literacy("en")
        self.assertTrue(any("do not call a language model" in line for line in card["does_not"]))
        self.assertIn("person has to read", card["human"])


if __name__ == "__main__":
    unittest.main()
