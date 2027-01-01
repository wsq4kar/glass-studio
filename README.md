<p align="center">
  <a href="https://wsq4kar.github.io/glass-studio/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.webp">
      <img src="docs/hero-light.webp" alt="A glass lens glides over the words Glass Studio and bends the letters" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  Liquid Glass controls for the web.<br>
  Touch them, tune the glass, copy the code into your project.
</p>

<p align="center">
  <b><a href="https://wsq4kar.github.io/glass-studio/">Open the studio</a></b>
  &nbsp;·&nbsp; <a href="#put-it-on-your-page">Put it on your page</a>
  &nbsp;·&nbsp; <a href="#tune-the-glass">Tune the glass</a>
  &nbsp;·&nbsp; <a href="#how-close-is-it-to-apples">How close is it to Apple's?</a>
</p>

<br>

<table>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/slider-dark.webp"><img src="docs/slider-light.webp" alt="Slider: the thumb turns into a lens, stretches and pulls the track past its end"></picture></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/tabs-dark.webp"><img src="docs/tabs-light.webp" alt="Tab bar: a lens travels between the tabs and colours the icons under it"></picture></td>
  </tr>
  <tr>
    <td><b>Slider</b><br>Stretches on the move, squashes when it stops, drags the track past its end.</td>
    <td><b>Tab bar</b><br>Icons change colour exactly along the edge of the glass.</td>
  </tr>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/switch-dark.webp"><img src="docs/switch-light.webp" alt="Switch: the thumb becomes glass on its way across"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/segments-dark.webp"><img src="docs/segments-light.webp" alt="Segments: a lens slides along the rail"></picture></td>
  </tr>
  <tr>
    <td><b>Switch</b><br>The thumb becomes a lens on its way across.</td>
    <td><b>Segments</b><br>The same lens on a plain rail.</td>
  </tr>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/button-dark.webp"><img src="docs/button-light.webp" alt="Button: grows under the finger and leans after it"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/panel-dark.webp"><img src="docs/panel-light.webp" alt="Panel: the pattern behind it bends at the edge of the glass"></picture></td>
  </tr>
  <tr>
    <td><b>Button</b><br>Grows under the finger and leans after it.</td>
    <td><b>Panel</b><br>A sheet of glass for a search field, tools or a card.</td>
  </tr>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/menu-dark.webp"><img src="docs/menu-light.webp" alt="Menu: the button melts and flows into a list"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/alert-dark.webp"><img src="docs/alert-light.webp" alt="Alert: a question grows out of its button"></picture></td>
  </tr>
  <tr>
    <td><b>Menu</b><br>The button turns into a drop and the drop into a list. Press, slide, let go.</td>
    <td><b>Alert</b><br>A question that grows out of the button that asks it.</td>
  </tr>
  <tr>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/sheet-dark.webp"><img src="docs/sheet-light.webp" alt="Sheet: floats at half height and grows to the edges when pulled up"></picture></td>
    <td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/search-dark.webp"><img src="docs/search-light.webp" alt="Search: a round button pulls out into a field"></picture></td>
  </tr>
  <tr>
    <td><b>Sheet</b><br>Floats at half height, grows to the edges and turns milky on the way up.</td>
    <td><b>Search</b><br>A round button that pulls out into a field.</td>
  </tr>
</table>

Every picture here is rendered by the engine itself.

## Put it on your page

Two lines are enough:

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/wsq4kar/glass-studio@0.5.1/dist/glass-studio.js"></script>

<glass-slider min="0" max="100" value="50" label="Volume"></glass-slider>
```

One file, 32 KB gzipped, no dependencies. In the [studio](https://wsq4kar.github.io/glass-studio/), press **Get the code** and take the control with your settings as

- **HTML** with a CDN link,
- a **React** component,
- **one file** with the whole engine inside, which needs no network.

With a bundler: `npm install github:wsq4kar/glass-studio`, then `import 'glass-studio'`.

## Controls

| Element | Value and event | Its own attributes |
|---|---|---|
| `<glass-slider>` | `value`, `input` / `change` | `min` `max` `step` `ticks` `neutral` `thumbless`; slots `start` and `end` for icons |
| `<glass-tabbar>` | `value`, `change` | children are `<button value="…">` with an `<svg>` and a word; `data-badge="3"` adds a counter, `data-badge=""` a dot |
| `<glass-segmented>` | `value`, `change` | children are `<button value="…">`, words only |
| `<glass-switch>` | `checked`, `change` | |
| `<glass-button>` | `click` | `type="submit"` |
| `<glass-panel>` | | `radius`; any content inside |
| `<glass-menu>` | `value`, `change` / `close` | `for`: id of the button it grows out of; children are `<button value="…">`, `<hr>` and `<small>`; with a `value` the current item gets a tick; `data-role="destructive"` is red |
| `<glass-alert>` | `value`, `change` / `close` | `for`, `heading`, `message`; children are `<button value="…">`, with `data-role="destructive"`, `"primary"` or `"cancel"`. Out of its button it is narrow with the answers on top of each other; with `placement="center"`, or from code with `alert.show()`, it stands in the middle with two answers side by side |
| `<glass-sheet>` | `open`, `detent`, `change` / `close` | `for`; `detents="50% 100%"`: heights it rests at; `persistent`: cannot be flung away; `inline`: stays inside its parent |
| `<glass-search>` | `value`, `input` / `change` | `placeholder`, `label`, `side="start"`, `open` |

They work in forms, answer the keyboard and tell screen readers their role and value.

## Tune the glass

Everything has a default, so a control without attributes already works.

| Attribute | What it does | Where |
|---|---|---|
| `refraction` | how strongly the edge bends what is behind it | everywhere |
| `edge` | how wide the bending edge is | everywhere |
| `dispersion` | how far the edge splits light into colour | everywhere |
| `highlight` | light along the rim | everywhere |
| `shade` | soft shadow inside the glass | everywhere |
| `tint` | colour, any CSS value | everywhere |
| `scheme` | `light` or `dark`; follows the system without it | everywhere |
| `lift` | how much the lens grows while held | slider, switch, segments, tab bar |
| `stretch` | how much it deforms on the move | the same, and buttons |
| `magnify` | how much it enlarges | slider, switch, segments, tab bar |
| `glow` | colour that spills around the lens | slider, switch, tab bar |
| `milk`, `frost` | milkiness and blur; more of both keeps text readable over busy content | panels, buttons, tab bar, menu, alert, sheet, search |
| `backdrop` | selector of a picture, canvas or video behind the control, for real refraction in every browser | everywhere |

## Speed

- At rest nothing is drawn, and controls out of sight wait until they are seen.
- While a lens moves over things that stand still, nothing is sent to the GPU again; only the small box around the lens is rendered. The same goes for scrolling.
- If frames come late all the same, glass in motion is drawn with fewer pixels. At rest it is always drawn in full.

If you redraw a canvas named in `backdrop`, call `control.invalidate()` afterwards, or `control.backdropChanged()` on every frame of an animation. For a large canvas, give it a method `canvas.glassPaint = (ctx, x, y, w, h) => { … }` that paints just that piece of it: Safari then never has to copy the whole canvas.

## How close is it to Apple's?

The slider follows the native one in Apple's WWDC25 session [Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/) (18:07), measured frame by frame:

| | Native, measured | Here |
|---|---|---|
| Thumb at rest | 37 × 24 pt | 37 × 24 px |
| Thumb held | about 57 × 37 pt | 57 × 37 px |
| Speeding up | 66 × 32 pt | 67 × 32 px |
| Braking | 51 × 40 pt | 52 × 41 px |
| Pulled past an end | that end moves up to 22 pt, the other 35 % of it, the track gets thinner, the icon moves along | the same rule |

The tab bar follows the same session (2:20) and an iOS 27 capture: the height of the bar, a mark wider than its item, a lens 1.28 times as high that shows the bar at 0.87 of its size, and a stretch of up to 28 % on the way.

Menu and alert follow three sessions. Their shape comes from [Build a SwiftUI app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/) (16:41) and the alert in the [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/alerts): where icons and words start, rows, corners, capsules 14 pt from the edge. The motion comes from [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) (5:05): a flash, a drop over the button, almost full size after 0.15 s, while the content starts about 1.5 times too large and is bent by the edge until it settles. The glass itself is fitted to pairs of frames, the same place without and with the menu, to within about 2 %: brightness is squeezed into a narrow band that suits the text and the colour of the page stays. So a menu over a sunset is peach, not grey.

The sheet (14:20) floats 8 pt from the edges and closes that gap on the way up; the search button (16:17) needs 0.25 s to become a field.

Apple publishes no parameters, so the optics and springs are fitted, not copied. Expect it to be very close, not identical to the pixel. How far a flicked thumb glides is our own guess.

## Browsers

| | Chrome, Edge | Safari, Firefox |
|---|---|---|
| Track, labels and icons inside the lens | bent | bent |
| Picture, canvas or video named in `backdrop="#id"` | bent | bent |
| Live page behind panels, bars and buttons | bent | blurred only |

A cross-origin picture needs CORS headers; without them the control still works, just without the picture. Without WebGL2 the controls become plain ones. Reduce Motion, Reduce Transparency, Increase Contrast and forced colours are respected.

<details>
<summary><b>Work on the engine</b></summary>

<br>

```sh
npm install
npm run build          # src -> dist/glass-studio.js
npm run serve          # http://localhost:4173
npm test               # drives every control in Chromium and runs every snippet the studio can produce
npm run test:firefox   # layout, themes and drawing in an installed Firefox
npm run test:webkit    # the same in WebKitGTK, the engine family of Safari
npm run bench -- firefox   # what a frame costs; see scripts/bench.mjs for the other modes
```

| Folder | What is inside |
|---|---|
| `src/engine` | the shader, the shared renderer, the backdrop, the animation loop, springs |
| `src/elements` | the ten elements |
| `studio` | the page: scene, settings, code generator |
| `scripts` | build, and cameras that film a drag frame by frame: `filmstrip.mjs`, `tabstrip.mjs`, `readme.mjs` |

</details>

## Licence

MIT. The optics grew out of [apple-design-skill](https://github.com/wsq4kar/apple-design-skill) and include code from [Glass HQ](https://github.com/Glass-HQ/liquid-glass); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Not affiliated with Apple.
