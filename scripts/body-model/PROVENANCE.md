# Measurement mannequin source

MakeHuman hm08 base mesh and young adult macro targets, released CC0 (see LICENSE.ASSETS.md and individual file headers).
Source: https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482

Only the body face group is exported; helper geometry is excluded. Male and female variants blend the three upstream ancestry targets equally. No customer data enters the model. These are generic instructional figures, not predicted body scans.

The derived model is in `apps/mobile/src/body3d/model.json`; regenerate its viewer bundle with `npm run build:body-guide`. Upstream mesh source is linked above.
