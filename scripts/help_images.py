"""Convertit les captures d'écran des guides de l'aide en WebP servis par l'app (story 11.2).

Usage : ``python scripts/help_images.py tmp/help-img``. Les captures (``<nom>-nuit.png``,
``<nom>-papier.png``) viennent de ``e2e/scene-help.spec.ts``. Les dimensions affichées se
recopient dans ``frontend/src/components/help/helpImages.ts``.
"""

import sys
from pathlib import Path

from PIL import Image

TARGET_DIR = Path(__file__).resolve().parents[1] / "frontend" / "src" / "components" / "help" / "images"
MAX_WIDTH = 960


def main(source_dir: Path) -> None:
    for source in sorted(source_dir.glob("*.png")):
        with Image.open(source) as opened:
            image = opened.convert("RGB")
        if image.width > MAX_WIDTH:
            image = image.resize((MAX_WIDTH, round(image.height * MAX_WIDTH / image.width)), Image.Resampling.LANCZOS)
        target = TARGET_DIR / f"{source.stem}.webp"
        image.save(target, "WEBP", quality=90, method=6)
        print(f"{target.name} : {image.width} x {image.height}, {target.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage : python scripts/help_images.py <dossier des captures>")
    main(Path(sys.argv[1]))
