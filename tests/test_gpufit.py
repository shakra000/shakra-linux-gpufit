import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import gpufit  # noqa: E402

SAMPLE = """+---------------------------------------------------------------------------------------+
| NVIDIA-SMI 545.29.06              Driver Version: 545.29.06    CUDA Version: 12.3     |
|-----------------------------------------+----------------------+----------------------+
| GPU  Name                 Persistence-M | Bus-Id        Disp.A | Volatile Uncorr. ECC |
| Fan  Temp   Perf          Pwr:Usage/Cap |         Memory-Usage | GPU-Util  Compute M. |
|=========================================+======================+======================|
|   0  NVIDIA GeForce RTX 3060        Off | 00000000:01:00.0  On |                  N/A |
| 30%   45C    P8              20W / 170W |    512MiB / 12288MiB |      3%      Default |
+-----------------------------------------+----------------------+----------------------+"""


class TestParse(unittest.TestCase):
    def test_name(self):
        cards, _ = gpufit.parse(SAMPLE)
        self.assertEqual(cards[0]["name"], "NVIDIA GeForce RTX 3060")

    def test_memory(self):
        cards, _ = gpufit.parse(SAMPLE)
        self.assertEqual(cards[0]["total_mib"], 12288)
        self.assertEqual(cards[0]["used_mib"], 512)

    def test_one_card(self):
        cards, _ = gpufit.parse(SAMPLE)
        self.assertEqual(len(cards), 1)

    def test_two_cards(self):
        second = SAMPLE.replace("RTX 3060", "RTX 4090").replace(
            "512MiB / 12288MiB", "2048MiB / 24564MiB")
        cards, _ = gpufit.parse(SAMPLE + "\n" + second)
        self.assertEqual(len(cards), 2)
        self.assertEqual(cards[1]["total_mib"], 24564)
        self.assertEqual(cards[1]["name"], "NVIDIA GeForce RTX 4090")

    def test_lspci_only(self):
        text = ("01:00.0 VGA compatible controller: NVIDIA Corporation GA106 "
                "[GeForce RTX 3060] (rev a1)")
        cards, notes = gpufit.parse(text)
        self.assertIsNone(cards[0]["total_mib"])
        self.assertEqual(len(notes), 1)

    def test_empty(self):
        cards, _ = gpufit.parse("")
        self.assertEqual(cards, [])


class TestMaths(unittest.TestCase):
    def test_free(self):
        cards, _ = gpufit.parse(SAMPLE)
        self.assertAlmostEqual(gpufit.free_gb(cards[0]), 11.5)

    def test_reserve(self):
        cards, _ = gpufit.parse(SAMPLE)
        self.assertAlmostEqual(gpufit.free_gb(cards[0], 2), 9.5)

    def test_need(self):
        self.assertAlmostEqual(gpufit.need_gb(7, 2, 1.5), 15.5)
        self.assertAlmostEqual(gpufit.need_gb(7, 0.5, 1.5), 5.0)

    def test_verdicts(self):
        self.assertEqual(gpufit.verdict(5, 11.5), "fits")
        self.assertEqual(gpufit.verdict(11, 11.5), "close")
        self.assertEqual(gpufit.verdict(15.5, 11.5), "no")
        self.assertEqual(gpufit.verdict(5, None), "unknown")

    def test_report_rows(self):
        cards, _ = gpufit.parse(SAMPLE)
        text = gpufit.report(cards, 1.5, 0.0)
        self.assertIn("NVIDIA GeForce RTX 3060", text)
        self.assertIn("11.5 GB free", text)
        self.assertIn("15.5 GB  no", text)
        self.assertIn("5.0 GB  fits", text)


class TestCli(unittest.TestCase):
    def test_total_flag(self):
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = gpufit.main(["--total", "12288", "--used", "512"])
        self.assertEqual(code, 0)
        out = buf.getvalue()
        self.assertIn("11.5 GB free", out)
        self.assertIn("70B", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
