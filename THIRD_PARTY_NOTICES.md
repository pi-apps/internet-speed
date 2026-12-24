# Third-party notices

The [PiOS License](LICENSE) covers this project's own code. The files and services
below belong to others and keep their own terms.

## Included in this repository

| Component | Version | Location | License |
|---|---|---|---|
| [Archivo](https://github.com/Omnibus-Type/Archivo) | 5.3.1 (Fontsource) | `public/fonts` | [SIL Open Font License 1.1](public/fonts/archivo-LICENSE.txt) |
| [Lucide](https://lucide.dev) | 1.96.0 | `public/vendor/lucide` | [ISC](public/vendor/lucide/LICENSE) |
| [Lenis](https://github.com/darkroomengineering/lenis) | 1.3.30 | `public/vendor/lenis` | [MIT](public/vendor/lenis/LICENSE) |
| [GSAP](https://gsap.com) | 3.15.1 | `public/vendor/gsap` | [GSAP Standard License](https://gsap.com/standard-license) |

## Installed with npm

`express`, `better-sqlite3`, `helmet`, `compression`, `cookie-parser`, `dotenv`,
`express-rate-limit` and the optional `pi-backend`. The license of each package is
in its folder under `node_modules` after `npm install`.

## Services

| Service | Used for | Note |
|---|---|---|
| [OpenSpeedTest](https://openspeedtest.com) | Download and upload test | Keep the "Provided by" credit under the widget |
| [Pi Platform](https://minepi.com) | Sign-in, payments, ads | Subject to Pi's developer terms |
| [ip-api.com](https://ip-api.com) | Provider and place of a visitor | Its free service has its own terms of use. Turn it off with `GEO_PROVIDER=none` |

Service names shown in the latency test are trademarks of their owners and are
used only to say what is measured.
