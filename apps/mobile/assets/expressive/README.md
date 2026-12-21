# TailorMade expressive 2D artwork

Approved direction: option 01 from the cartoon art exploration on 16 November 2026.

## Assets and use

- `stylist.png`: stylist presenting a violet jacket. Customer home, welcome storytelling, Explore empty state.
- `fit.png`: the same stylist checking a dress on a dress form. Fit onboarding and authentication welcome.
- `maker.png`: companion tailor at a sewing machine. Tailor onboarding/workroom and admin welcome/empty states.

The matching admin copies are in `apps/admin/public/expressive/`. `StylistArt.tsx` supplies the shared native/web implementation. Keep images contained with their complete silhouette visible; use decorative accessibility when nearby copy already conveys the message. Keep actual product photographs, customer uploads, body guides and generated try-on imagery separate from brand illustration.

## Drawing rules

Expressive adult cartoon characters; large eyes and gestural poses; confident varied plum outlines; selective cel shading; cream/coral/violet clothing and lime accents. Garments have visible seams, folds and details. Avoid corporate stick figures, photoreal characters, rubber-hose cartoon gloves and 3D rendering. `StyleLookArt.tsx` contains native vector garment companions in this vocabulary, including dress, shirt, trousers and bag.

## Generation provenance and prompts

Generated with the built-in image-generation tool, using the approved option-01 comparison board as the first reference and the resulting character as reference for companion poses. These are original illustrative brand assets, not real people or proof of a service result.

Production prompt set:

1. Stylist: isolate the expressive 2D adult Black woman from the approved left panel; preserve short curly hair, warm brown skin, expressive eyes, joyful smile, cream cropped tee, coral wide-leg trousers, lime sneakers and violet earrings. One hand on hip; other holds a violet tailored jacket on a wooden hanger. Variable plum outlines, flat fills and selective cel shading. Full silhouette, transparent background, no text or framing. A cleanup pass requested removal of all surrounding glow/background while preserving the drawing.
2. Fit: same character, face, clothing and drawing medium; three-quarter pose happily checking a violet dress on a cream dress form, holding a yellow tape across its waist. Whole person and stand visible, transparent background, no scene or text.
3. Maker: companion adult Black male tailor, short textured hair and small beard, expressive eyes and warm smile; cream tee, violet apron, coral trousers and lime sneakers. Seated at a cream sewing machine guiding violet fabric. Same line quality, palette and cel shading; transparent background, complete silhouette, no scene or text.

Original generated output files retained under the Codex generated-images directory; application assets are copied into the repository so builds do not depend on that directory.
