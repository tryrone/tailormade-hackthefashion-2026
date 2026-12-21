# TailorMade judging fixtures

The two sample images here are synthetic. The outfit is the garment used for the
original project try-on smoke test, and the standard model is rendered locally
from TailorMade's clothed masculine 3D illustration at 768 × 1152. Neither image
contains a tester photo or a real person's body measurements.

The isolated browser demo uses a pre-rendered frame of the standard model for
browser compatibility. It invokes live Clothsy with the chosen garment after
explicit consent. The iPhone build also supports the selected My Fit model.
The browser quote screen is a read-only handoff and creates no order.

Export with `node scripts/export-hackthefashion-judge.mjs /tmp/tailormade-judge-site /tmp/tailormade-judge-binding.json`.
The browser build must bind to the verified TailorMade staging backend, and treats
Clothsy judge availability as a server-side decision. Keep the API key and judge
credentials out of all artifacts. Distribute credentials only via a
verified organizer-only channel.
