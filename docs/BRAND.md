# Brand

**YEK! Arena**, always with the exclamation mark and a capital A. The line under it is **The Next Move Is Yours.** File names and addresses use `YEK-Arena` or `yek-arena`.

## The logo

`brand/yek-arena-logo.png` is the logo as supplied and must not be edited. `npm run brand` cuts the emblem and the lettering out of it and makes everything else: the pictures in the app, all icons, the splash screens and the installers. Nothing is redrawn. After changing the logo, run it again and look at the results.

- It belongs on charcoal. The lettering is white, so it disappears on anything light.
- Scale it evenly. Never stretch, recolour, outline or turn it, and add no glow.
- The emblem alone stands for the app where the name is already written, and in small places. In the app use `Logo` and `Emblem` from `apps/client/src/ui/logo.tsx`.

## Colours

| | | For |
|---|---|---|
| Charcoal | `#141416` | The ground of everything. Panels are `#1e1e22`, raised parts `#2b2b31`. |
| Lime | `#c6ff00` | "Act here", and success. The one main step on a screen. Text on it is charcoal. |
| White | `#ffffff` | Text, and what is chosen. |
| Alert | `#d81f3a` | Only for losing something. |

Red `#dc2239`, blue `#1b60e0`, green `#0a7d45` and yellow `#ffc61a` belong to the cards and to team sides. Each has a shape as well (triangle, circle, square, diamond), so nobody has to tell colours apart. They never colour a button. The tokens are at the top of `apps/client/src/styles.css`.

White panels and other table surfaces are choices of the player. The ground, the navigation and the logo stay charcoal.

## Type and form

Archivo in one file, from regular text to very wide and heavy headings. Page titles are in capitals. Corners are cut like the blades of the emblem, top right and bottom left: `.cut`, `.btn`, the cards and the faces. No gradients, no glow, no emoji as icons; icons are lines in `apps/client/src/ui/icons.tsx`.

Text on its ground has a contrast of at least 4.5 to 1. The tests check every screen in dark, with white panels and with large text.

## Rights

- The rules of a card game are free to use, but another maker's name, logo and artwork are not. The app never shows the name UNO. The README names it once, to say what the game is inspired by and that there is no connection.
- Cards, faces, emblems and icons were drawn for this project. The cards use no oval and no lettering like that of the original.
- The call with one card left is "YEK!". In code and saved games it is still named `uno`, because older saves depend on it.
- Archivo is under the SIL Open Font License 1.1, which allows it in apps.
- This is not legal advice. Before a commercial release have the name and logo checked for trademarks in the countries where you publish.
