# Glass Studio

Liquid Glass controls for the web. Touch them, tune the glass, copy the code into your project.

**[Open the studio](https://wsq4kar.github.io/glass-studio/)**

![The glass slider being dragged over dots that bend inside the lens](assets/demo.webp)

## Use it

Set up a control in the studio, press **Get the code** and paste the result. A slider looks like this:

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/wsq4kar/glass-studio@0.2.0/dist/glass-studio.js"></script>

<glass-slider min="0" max="100" value="50" label="Volume"></glass-slider>
```

The studio writes three formats: HTML with a CDN link, a React component, and one self-contained file that needs no network.
With a bundler: `npm install github:wsq4kar/glass-studio`, then `import 'glass-studio'`.

| Element | Value and event | Own attributes |
|---|---|---|
| `<glass-slider>` | `value`, `input` / `change` | `min` `max` `step` `ticks` `neutral` `thumbless`, slots `start` and `end` for icons |
| `<glass-switch>` | `checked`, `change` | |
| `<glass-tabbar>` | `value`, `change` | children are plain `<button value="…">` with an `<svg>` and a word; `data-badge="3"` adds a counter, `data-badge=""` a dot |
| `<glass-segmented>` | `value`, `change` | the same, words only |
| `<glass-button>` | `click` | `type="submit"` |
| `<glass-panel>` | | `radius`, any content inside |

Glass settings on every element: `refraction` `edge` `highlight` `tint` `scheme` (`light` or `dark`). Controls with a lens add
`dispersion` `magnify` `lift` `stretch` `shade` `glow`; surfaces add `dispersion` `milk` `frost` `shade` `shadow` (more `milk` and `frost` keep text readable over busy content). Everything has a default, so an element
without attributes already works. The controls take part in forms, answer the keyboard and tell screen readers their role and value.

## How close is it to Apple's?

The slider follows the native one in Apple's WWDC25 session [Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/) (18:07),
measured frame by frame:

| | Native, measured | Here |
|---|---|---|
| Thumb at rest | 37 × 24 pt | 37 × 24 px |
| Thumb held | about 57 × 37 pt | 57 × 37 px |
| Speeding up | 66 × 32 pt | 67 × 32 px |
| Braking | 51 × 40 pt | 51 × 41 px |
| Pulled past an end | that end moves up to 22 pt, the other 35 % of it, the track gets thinner, the icon moves along | the same rule |

The tab bar follows the same session (2:20) and an iOS 27 capture: bar height, the mark that is wider than its item, a lens 1.28 times as high that shows
the bar at 0.87 of its size, a stretch of up to 28 % on the way, and labels that change colour exactly along the edge of the glass.

Marks, a neutral value and the thumbless style come from the same session. The look of the lens was compared with an iOS 27 capture in light
and dark. Apple publishes no parameters, so the optics and springs are fitted, not copied: expect it to be very close, not pixel-identical.
How far a flicked thumb glides is our own guess.

## Which browsers bend what

| | Chrome, Edge | Safari, Firefox |
|---|---|---|
| Track, labels and icons inside the lens | yes | yes |
| Picture, canvas or video named in `backdrop="#id"` | yes | yes |
| Live page behind panels, bars and buttons | yes | blurred, not bent |

A cross-origin picture needs CORS headers, otherwise the control quietly works without it. Without WebGL2 the controls become plain ones.
Reduce Motion, Reduce Transparency, Increase Contrast and forced colours are respected.

One WebGL context serves the whole page, and nothing is drawn while the controls are at rest.

## Develop

```sh
npm install
npm run build      # src -> dist/glass-studio.js
npm run serve      # http://localhost:4173
npm test           # drives the controls in Chromium and runs every snippet the studio can produce
```

`node scripts/filmstrip.mjs out.png` and `node scripts/tabstrip.mjs out.png` film a drag frame by frame, handy when changing the springs.

## Licence

MIT. The optics come from [apple-design-skill](https://github.com/wsq4kar/apple-design-skill); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
This project is not affiliated with Apple.
