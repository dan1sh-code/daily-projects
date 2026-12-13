"""Unit test untuk password_tool — jalankan: python3 -m unittest -v"""

import string
import unittest

from password_tool import (
    AMBIGUOUS,
    WORDLIST,
    check_strength,
    entropy_bits,
    generate_passphrase,
    generate_password,
)


class TestGeneratePassword(unittest.TestCase):
    def test_length_and_groups(self):
        pw = generate_password(20)
        self.assertEqual(len(pw), 20)
        self.assertTrue(any(c.islower() for c in pw))
        self.assertTrue(any(c.isupper() for c in pw))
        self.assertTrue(any(c.isdigit() for c in pw))
        self.assertTrue(any(c in string.punctuation for c in pw))

    def test_no_symbols_no_ambiguous(self):
        pw = generate_password(16, use_symbols=False, exclude_ambiguous=True)
        self.assertTrue(all(c.isalnum() for c in pw))
        self.assertFalse(set(pw) & AMBIGUOUS)

    def test_too_short_raises(self):
        with self.assertRaises(ValueError):
            generate_password(2)

    def test_randomness(self):
        passwords = {generate_password(16) for _ in range(50)}
        self.assertEqual(len(passwords), 50)


class TestPassphrase(unittest.TestCase):
    def test_format(self):
        phrase = generate_passphrase(4)
        parts = phrase.split("-")
        self.assertEqual(len(parts), 5)  # 4 kata + angka
        self.assertTrue(all(p in WORDLIST for p in parts[:4]))
        self.assertTrue(parts[4].isdigit())

    def test_too_few_words_raises(self):
        with self.assertRaises(ValueError):
            generate_passphrase(2)


class TestStrength(unittest.TestCase):
    def test_weak_vs_strong(self):
        self.assertLess(check_strength("abc")["score"], 2)
        self.assertGreaterEqual(check_strength("Tr0ub4dor&3xK!9zQ")["score"], 3)

    def test_entropy_grows_with_length(self):
        self.assertLess(entropy_bits("abcd1234"), entropy_bits("abcd1234abcd1234"))

    def test_tips_for_simple_password(self):
        tips = check_strength("password")["tips"]
        self.assertTrue(any("12" in t for t in tips))


if __name__ == "__main__":
    unittest.main()
