# Theme Studio

Open Settings → Appearance and choose a preset, or choose Custom theme to open Theme Studio. Presets preview immediately and apply when settings are saved. Closing settings cancels the preview. A preset changes the active light or dark palette. Linked palettes change together. Existing workspace palette and material preferences seed the first draft. Studio changes take precedence on this browser. **Inherit** removes the selected override. Removing the application override restores the original server preferences. Studio never writes provider settings or workspace data.

Choose Application, Workspace or the current Agent. A more specific saved scope wins. New themes use the inherited palette. Selecting a saved theme edits the shared definition wherever assigned. Use Duplicate to fork before saving under a new name. Save applies to the chosen scope. Cancel drops the draft. Inherit and Delete require confirmation and act immediately. Undo is limited to 40 edits in the current draft and excludes image bytes, library and scope operations.

Existing agent palette overrides keep their colors when an application or workspace Studio theme is active. Studio material settings still apply. A Studio theme saved specifically for that agent takes precedence over the legacy agent palette.

## Examples

- Choose System, turn off Link palettes, preview Light and select Sage. Preview Dark and select Midnight. Save to Workspace. The device color scheme now selects the palette.
- Select Agent and Duplicate. Choose the primary accent. Enter `oklch(55% 0.12 175)` or `#20785e`. Under Advanced color, lock the color, choose Analogous and Generate. Check the contrast report and Save. Linked manual colors invert HSL lightness in the opposite palette. Linked presets apply both authored palettes.
- Select Liquid glass, tune opacity, blur, edge and reflection, then choose Minimal to suppress interface motion independently of Character animation. The distortion control changes edge highlight diffusion, with no pixel warping. Ambient movement pans gradients only.
- Choose Background and a local JPEG, WebP or PNG under 12 MB. Extract samples a downscaled strip for three accents. Local images use Cache Storage on secure origins, resized to 1,600 pixels on their longest side. They are omitted from JSON exports. Cache eviction or missing images fall back to the palette environment.

## Integration and validation

`public/theme.js` initializes from `odwyn-studio-v1` on module evaluation. `syncTheme` runs after profile changes. It applies typed CSS custom properties on the root, restoring the original values when a theme is removed. The preview uses the same renderer on a scoped element. System color and transparency changes trigger reapplication. Themes stay in the browser and do not sync across devices. Avoid sensitive images on shared devices. Export JSON to transfer colors between browsers.

Schema v1 requires a name, appearance mode, complete six-digit sRGB palette for each side, booleans, bounded material, motion and environment settings, and 2–8 gradient stops. Import rejects unknown fields, unsupported versions, free-form styles, URLs and files over 16 KB. The browser canvas maps supported text color formats into sRGB. Unsupported color spaces require HEX or the native picker.

Contrast checks use relative luminance over solid base surfaces and estimated composited glass. Auto-adjust moves foregrounds toward black or white and reports affected roles without changing stored values. Mixed light and dark surfaces can remain below target. Review backgrounds and actual screen content manually. System accessibility preferences still apply.

Dialogs and chat menus use the selected glass material. If backdrop filters are unavailable or the system requests reduced transparency, surfaces render solid without changing the saved theme.

Run `bun test test/theme.test.js` and `bun test test/theme-ui.test.js` separately.
