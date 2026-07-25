import os
from PIL import Image, ImageDraw

def generate_icons():
    src_path = "assets/branding/logo.png"
    if not os.path.exists(src_path):
        print(f"Error: Source image {src_path} does not exist.")
        return

    base_img = Image.open(src_path).convert("RGBA")

    # Densities and sizes for standard/round (ic_launcher, ic_launcher_round) and foreground (ic_launcher_foreground)
    densities = {
        "mipmap-mdpi": {"icon": 48, "foreground": 108},
        "mipmap-hdpi": {"icon": 72, "foreground": 162},
        "mipmap-xhdpi": {"icon": 96, "foreground": 216},
        "mipmap-xxhdpi": {"icon": 144, "foreground": 324},
        "mipmap-xxxhdpi": {"icon": 192, "foreground": 432},
    }

    res_base = "android/app/src/main/res"

    for density, sizes in densities.items():
        folder = os.path.join(res_base, density)
        os.makedirs(folder, exist_ok=True)

        icon_size = sizes["icon"]
        fg_size = sizes["foreground"]

        # 1. Standard ic_launcher.png
        icon_img = base_img.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
        icon_path = os.path.join(folder, "ic_launcher.png")
        icon_img.save(icon_path, "PNG")
        print(f"Saved {icon_path} ({icon_size}x{icon_size})")

        # 2. Round ic_launcher_round.png
        # Create 4x anti-aliased mask for round icon
        mask_scale = 4
        mask_size = icon_size * mask_scale
        mask = Image.new("L", (mask_size, mask_size), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, mask_size - 1, mask_size - 1), fill=255)
        mask = mask.resize((icon_size, icon_size), Image.Resampling.LANCZOS)

        round_img = icon_img.copy()
        round_img.putalpha(mask)
        round_path = os.path.join(folder, "ic_launcher_round.png")
        round_img.save(round_path, "PNG")
        print(f"Saved {round_path} ({icon_size}x{icon_size})")

        # 3. Foreground ic_launcher_foreground.png (for adaptive icon)
        # Safe area is ~66.6% to 70% of fg_size (e.g. 72dp out of 108dp)
        fg_logo_size = int(fg_size * 0.68)
        resized_fg_logo = base_img.resize((fg_logo_size, fg_logo_size), Image.Resampling.LANCZOS)

        # Create transparent canvas
        fg_canvas = Image.new("RGBA", (fg_size, fg_size), (0, 0, 0, 0))
        offset = (fg_size - fg_logo_size) // 2
        fg_canvas.paste(resized_fg_logo, (offset, offset))

        fg_path = os.path.join(folder, "ic_launcher_foreground.png")
        fg_canvas.save(fg_path, "PNG")
        print(f"Saved {fg_path} ({fg_size}x{fg_size})")

if __name__ == "__main__":
    generate_icons()
