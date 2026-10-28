# @indisoftpro/identicon

zero-dependency, GitHub-style identicons. Same algorithm GitHub uses for default
avatars: the seed is hashed with MD5, the first 15 nibbles fill a horizontally
mirrored 5x5 sprite, and the last 28 bits become the HSL colour.

## Usage

```ts
import {
  identiconDataUri,
  identiconSprite,
  identiconSvg,
} from "@indisoftpro/identicon";

// Inline SVG string (6x6 viewBox: 5 sprite cells + a half-cell margin).
const svg = identiconSvg(companyNameOrId, { size: 512 });

// Base64 data URI, ready for <img src> / Next <Image src>.
const uri = identiconDataUri(companyNameOrId, { size: 512 });

// Raw sprite: 5x5 boolean grid [row][column] + "#rrggbb" foreground colour.
const { cells, color } = identiconSprite(companyNameOrId);
```

Options: `size` (default 420, GitHub's output size) and `background`
(default `#f0f0f0`). Invalid values fall back to those defaults.

## Fidelity

The implementation was verified against GitHub's own production output:

- `identicons.github.com/jasonlong.png` resolves to user id `6104`.
- `md5("6104")` → sprite `##### / #.#.# / ##.## / ##### / #####`, colour `#83d6a7`.
- Our sprite grid and colour match exactly (see the test suite).

References: [GitHub's identicon announcement](https://github.blog/news-insights/company-news/identicons/)
and the [dgraham/identicon](https://github.com/dgraham/identicon) algorithm notes.

## Notes

- No runtime dependencies; MD5 lives in `src/md5.ts` (RFC 1321).
- Isomorphic: uses `TextEncoder` for UTF-8 and `Buffer` when present, otherwise
  `btoa`, so it works in Node and the browser.
- Company name or company id make equally good seeds; the same seed always
  produces the same identicon.
