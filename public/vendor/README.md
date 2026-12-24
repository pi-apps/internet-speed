# Vendored front-end libraries

Served from this site (the CSP only allows `script-src 'self'`), so there is no CDN
and no build step. Update by replacing the files with the same names.

| Library | Version | Files | License |
| --- | --- | --- | --- |
| [GSAP](https://gsap.com) core, ScrollTrigger, SplitText | 3.15.1 | `gsap/*.min.js` | GSAP Standard "no charge" license, https://gsap.com/standard-license |
| [Lenis](https://github.com/darkroomengineering/lenis) smooth scroll | 1.3.30 | `lenis/lenis.min.js`, `lenis/lenis.css` | MIT (`lenis/LICENSE`) |
| [Lucide](https://lucide.dev) icons, a hand-picked set | 1.96.0 | `lucide/icons.svg` | ISC (`lucide/LICENSE`) |

Refresh with `npm pack gsap@<ver> lenis@<ver>` and copy the `dist/` files listed above.
GSAP and Lenis are used only by `public/js/fx.js`. If they fail to load, the site falls back to
its plain CSS animations.
