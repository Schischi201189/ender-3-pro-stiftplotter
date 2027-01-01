import io
import re
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import image_to_gcode as app


class ImageToGcodeTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)

    def tearDown(self):
        self.temp_dir.cleanup()

    def make_image(self, name="input.png", empty=False):
        image = Image.new("L", (60, 40), 255)
        if not empty:
            draw = ImageDraw.Draw(image)
            draw.rectangle((10, 8, 45, 30), fill=0)
        path = self.root / name
        image.save(path)
        return path

    def run_main(self, arguments):
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            return app.main(arguments)

    def test_line_mode_creates_safe_gcode(self):
        source = self.make_image()
        output = self.root / "output.gcode"
        result = self.run_main([str(source), str(output), "--mode", "lines"])
        self.assertEqual(result, 0)
        text = output.read_text(encoding="utf-8")
        self.assertIn("G1 X", text)
        self.assertIn("G0 Z10", text)
        self.assertIn("G0 Z0", text)
        self.assertIn("M2", text)
        self.assertNotIn("M104", text)
        self.assertNotIn("M109", text)
        self.assertNotIn(" E", text)

    def test_gray_mode_creates_gcode(self):
        source = self.make_image("gray.png")
        output = self.root / "gray.gcode"
        result = self.run_main([str(source), str(output), "--mode", "gray"])
        self.assertEqual(result, 0)
        self.assertIn("G1 X", output.read_text(encoding="utf-8"))

    def test_svg_input_creates_gcode(self):
        source = self.root / "input.svg"
        source.write_text(
            '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">'
            '<path d="M 10 10 L 90 10 L 90 90 L 10 90 Z"/>'
            '<rect x="20" y="20" width="30" height="30"/>'
            "</svg>",
            encoding="utf-8",
        )
        output = self.root / "svg.gcode"
        result = self.run_main([str(source), str(output)])
        self.assertEqual(result, 0)
        self.assertIn("G1 X", output.read_text(encoding="utf-8"))

    def test_preview_is_created(self):
        source = self.make_image()
        output = self.root / "output.gcode"
        preview = self.root / "preview.png"
        result = self.run_main([str(source), str(output), "--preview", str(preview)])
        self.assertEqual(result, 0)
        self.assertTrue(preview.exists())

    def test_invalid_pen_height_is_rejected(self):
        with self.assertRaises(ValueError):
            app.validate_settings(
                width=220,
                height=220,
                margin=5,
                origin_x=0,
                origin_y=0,
                pen_up=0,
                pen_down=0,
                feed=1500,
                travel_feed=3000,
                pixels_per_mm=2,
                hatch_spacing=1,
                threshold=128,
            )

    def test_invalid_plot_size_is_rejected(self):
        with self.assertRaises(ValueError):
            app.validate_settings(221, 220, 5, 0, 0, 10, 0, 1500, 3000, 2, 1, 128)

    def test_origin_outside_machine_is_rejected(self):
        with self.assertRaises(ValueError):
            app.validate_settings(220, 220, 5, 10, 0, 10, 0, 1500, 3000, 2, 1, 128)

    def test_gcode_stays_inside_plot_area(self):
        paths = app.fit_paths([[(0, 0), (10, 0), (10, 10)]], 100, 100, 5, 10, 20, True)
        text = app.generate_gcode(paths, 10, 0, 1500, 3000)
        for axis, value in re.findall(r"([XY])(-?\d+(?:\.\d+)?)", text):
            number = float(value)
            if axis == "X":
                self.assertGreaterEqual(number, 10)
                self.assertLessEqual(number, 110)
            else:
                self.assertGreaterEqual(number, 20)
                self.assertLessEqual(number, 120)

    def test_travel_happens_with_pen_up(self):
        source = self.make_image()
        output = self.root / "output.gcode"
        self.assertEqual(self.run_main([str(source), str(output)]), 0)
        pen_up = True
        for line in output.read_text(encoding="utf-8").splitlines():
            if line.startswith("G0 Z"):
                pen_up = float(line.split()[1][1:]) > 0
            elif line.startswith("G0 X"):
                self.assertTrue(pen_up)

    def test_empty_image_is_rejected(self):
        source = self.make_image(empty=True)
        output = self.root / "empty.gcode"
        result = self.run_main([str(source), str(output)])
        self.assertEqual(result, 1)
        self.assertFalse(output.exists())

    def test_invalid_svg_is_rejected(self):
        source = self.root / "broken.svg"
        source.write_text("<svg><path", encoding="utf-8")
        output = self.root / "broken.gcode"
        result = self.run_main([str(source), str(output)])
        self.assertEqual(result, 1)
        self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
