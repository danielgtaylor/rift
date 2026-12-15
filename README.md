# Rift

[**Play Rift in your browser**](https://danielgtaylor.github.io/rift/) · [Play on a phone](#play-on-a-phone) · [Install on iPad](#install-on-ipad) · [Build from source](#development)

Rift is a polyphonic wavetable synth, sampler and step sequencer for desktop, tablets and phones. Layer two independent synths and five sample tracks, draw modulation, punch in glitch effects and export a stereo WAV. The audio engine runs locally. No account or plug-ins required.

![Rift playing Neon Drift with the oscillator, filter spectrum, effects, sequencer and keyboard visible](docs/rift.png)

## Play your first loop

Open [Rift](https://danielgtaylor.github.io/rift/) and tap **Play** or press **Space** to start Neon Drift. Hold **1** for a stutter on the next snare, switch to **2** for reverse, and release to hear the original beat. **3** crushes the sound and **4** slows it to a stop. You can also hold a **Punch FX** pad and drag with a mouse or finger. Release to drop back into the groove.

| Pad | Drag sideways | Drag up or down |
| --- | --- | --- |
| Stutter | Repeat rate | Pitch in semitones |
| Reverse | Slice length | Playback speed |
| Crush | Sample hold time | Quantization |
| Tape Stop | Braking time | Scratch forward or backward, even after it stops |

Open **Effects → Glitch** and try **Remix** for a shifting mix of chops, echoes, crushed hits, chirps, repeats, reversals and tape dives. **Shred** favors cuts and repeats. **Arcade** leans into pitch sweeps. Set **Rate** to choose the beat division and turn up **Chaos** for more extreme changes. **Gate** keeps the original rhythmic on/off effect. Older projects with Glitch enabled open in Gate mode.

On a phone or tablet, open **•••** or **Settings** and tap **Enable tilt**. Hold the device in a comfortable playing position and allow motion access if prompted. Tilt left to bend held synth and chromatic sample notes up, right to bend down. Lean forward before a strike to play louder, back to play softer. The marker above the keys shows bend and velocity. Choose a bend range of ±2, ±7 or ±12 semitones, turn off either gesture, or tap **Recenter**. Tilt is optional for each session and leaves sequencer playback alone. Record **Live mix** to capture the bends. Motion access requires a compatible browser and a secure context.

Open **Projects & demos** to see your saved projects and 16 demos. Each demo loads the entire arrangement and keeps your master volume. **Return to draft** brings back the last unsaved project you left, even after browsing several demos and reopening Rift. **Earlier drafts** lists up to two more. Save a named project with **⌘S** to keep it permanently on this device.

Choose **Lead sound** or **Bass sound** to change a single instrument while keeping your beat and samples. **Wave** changes just the selected oscillator. Undo with **⌘Z**.

## Play on a phone

Open [Rift](https://danielgtaylor.github.io/rift/) on your phone. Tap **Projects & demos** to pick a groove, press **Play**, and hold a colored pad for a live effect. The piano and pads stay within reach while you move between editors.

<img src="docs/phone.png" alt="Phone synth with live output, punch effects and a one-octave piano" width="320"> <img src="docs/steps.png" alt="One track of the phone sequencer with all 16 steps visible" width="320">

- **Sound** selects Lead, Bass or Sampler. The colored menu above the keys shows the current instrument. Pick another sound there to switch the keyboard and editor together.
- **Shape** opens the filter, envelope and two LFOs. Tap an LFO’s target menu to assign a knob. Play the keys while adjusting the amount. For samples this tab becomes **Trim**, with a larger waveform.
- **Steps** shows one track at a time. Pick a colored track. For synths and chromatic samples, tap a step and play a key. For one-shots, tap or drag to paint hits. Turn on **Edit steps** for finer adjustments. The small moving grid shows all seven tracks. Tap the sliders icon for swing, undo, redo and pattern tools.
- **Effects** opens the rack. Tap the effect icon to switch it on or off, or its name for more controls.
- **•••** opens project saving, WAV export, master volume, rewind and the metronome.

Turn the phone sideways and tap the expand icon beside the octave controls for [two octaves with pitch and modulation wheels](docs/keyboard.png). Tap any editor tab to return. If an earlier version is cached, open Rift online, wait a few seconds and reload.

## Install on iPad

Open [Rift in Safari](https://danielgtaylor.github.io/rift/), tap **Share → More → Add to Home Screen**, turn on **Open as Web App** and tap **Add**. Launch the icon once while online so the instrument can finish caching. [Apple’s Home Screen guide](https://support.apple.com/en-gb/guide/ipad/ipad8f1f7a29/ipados) covers the installation steps.

Play chords with multiple fingers. Tap **Sound**, **Effects** or **Sequencer** to change views. The moving pattern also opens the sequencer. Tap a step and play a note, or drag to paint one-shots. Enable **Edit steps** and tap a note to change length, pitch or bend. Use the LFO target menu to assign modulation.

If notes light up but you hear nothing, check Rift’s speaker button, the device’s media volume and the selected audio output. Rift requests music playback on touch browsers that support the [Audio Session API](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type). On older iPhones, try switching off [Silent Mode](https://bugs.webkit.org/show_bug.cgi?id=237322) as a quick check. To pick up a new build, open Rift online, wait a few seconds and reload. Keep your site data to preserve your songs.

Rift saves songs and samples in local storage on your device. It has no account system or upload service. Browsers, installed web apps and standalone apps can have separate libraries. Clearing site data can remove projects and offline files. Export a WAV to keep a recording of a track.

## Four-bar grooves

These four presets play all four bars by default. Select A, B, C or D to loop one bar, then click the chain icon to bring back the full arrangement.

| Groove | Style | BPM | Try this |
| --- | --- | --- | --- |
| Ironclad | Metal | 168 | Solo Lead. Shift-scroll a step to try a palm mute below 70% velocity or a ringing power chord above 83%. |
| Factory Reset | Industrial techno-rock | 134 | Edit Lead → LFO 2 to change the glitch intensity and distortion rhythm. Tap the Scrapyard pad to layer more grit. |
| Rift Hazard | Dubstep | 144 | Follow the roll in B to the drop at C. Loop C and paint Bass → LFO 1 to reshape the growls. |
| Starfall Sprint | Video game | 162 | Select pattern D and change the final note’s octave bend. |

## Lead and Bass

Both play at the same time. Click a track name or the **Lead** or **Bass** tab to choose which instrument the keyboard, MIDI input and recorder control. Each part has its own keyboard octave, oscillators, filter, envelope and two LFOs. Both parts and all five sample pads feed the effects rack.

Use the arrows beside **Lead sound** or **Bass sound** to hear each instrument, or tap the sound name for the list. Pick any of 26 patches for either part without changing the other part or the pattern. Try **Copper Bells** over **Deep Sub**, **Bamboo Air** over **Nylon String**, or **Pixel Arp** over **Wobble**. Use the waveform menu on the left to change just one oscillator.

## Modulation

- Drag **LFO 1** or **LFO 2** by its tab onto a highlighted knob or effect mix slider. Leave Filter or Envelope open to reach its knobs. Assign the same LFO to multiple targets, or both LFOs to one knob.
- Right-click the destination to adjust either amount, invert it with a negative value, or remove the connection. The moving dot shows the combined modulation. Click an LFO tab to edit it and use its targets button for a list of connections.
- **Random** gives eight fresh, held values each cycle. **Stepper** repeats eight values you paint directly on the graph. Rate sets the length of a complete cycle. Smooth softens transitions.
- Each glowing point in **Envelope** follows one voice through attack, decay, sustain and release. Hold a chord and release one key at a time to see the voices separate.

## Sound design

- Drag the wave vertically to scan through a table and horizontally to warp it. Try OSC B an octave below OSC A. The stacked and flat views show the selected oscillator. Sources such as FM Bell, Plucked String and Breath also change over the lifetime of a note.
- Choose **Amp Stack** for sampled electric guitar. Drag the display vertically for Tone and horizontally for amp Gain. The bright line follows the cabinet output as you play. Unison at 2v plays a different take on each side. In **Downstroke**, OSC B adds the fifth. Turn it off for single-note riffs.
- Drag the point on the filter to set cutoff and resonance. Its background spectrum shows the master output. In **Envelope**, pull the peak right for a slower attack. Drag the middle point sideways for decay and vertically for sustain. Pull the last point left for a longer release.
- Drag knobs vertically, hold **Shift** for small adjustments, or double-click to reset. Click an effect icon to switch it on, click the name for parameters, and drag its dotted handle to reorder it. Raising either Mix control enables the effect. The rack’s overall bypass stays where you set it.
- Play the on-screen keyboard or the computer keys shown on it. Use **[** and **]** to change octave. Use the settings button to connect MIDI inputs. Note velocity, pitch bend, and CC1 are supported.

## Samples and recording

- Select **Sampler** and tap a pad. Pick one of 32 sounds, drop audio on the pad, or use **Import**. Clips are downmixed to mono at 48 kHz and limited to 60 seconds.
- **One shot** is the default. Any key triggers the full selection at the pad’s tuning. Click or drag across its sequencer row to add or erase hits.
- Choose **Chromatic** to play notes and chords on the piano, computer keyboard or MIDI controller. **C4** matches the pad. Lower keys play it slower and higher keys play it faster. Release a key to fade out its note. Try recording a single sung word and playing a chord.
- The mode applies to this pad across all four patterns. Switching back to Chromatic restores the pitches of steps you kept. The pads and **Z X C V B** always trigger the full selection.
- **Mic** asks for microphone access. **Resample** records the output including punch effects. The red stop button shows the original destination pad and elapsed time, even if you switch instruments. Stop within 59 seconds or wait for the timer. Listen to the take, then discard it or replace the pad. Keep its rhythm or clear its steps across all four patterns. If the take lasts longer than one beat and the pad has steps, choose one of these options before replacing it.
- Adjust **Volume**, **Tune** and **Reverse** for each pad. Volume is linked to the track mixer, where you can also set pan.
- Drag the waveform edges to trim playback. Double-click to reset the edges. **Crop** permanently removes audio outside the selection from this pad’s clip. It leaves the original file and other pads alone. Use **Undo** to recover the previous clip during this session.

## Sequencing and export

- Click a step on Lead, Bass or a chromatic pad and play a key or chord. Slide to change a pitch before you lift your finger. Release the last key to advance. Finishing step 16 returns the keys to free play. Playback is optional. The highlighted pitches show the current step. Replacing them keeps its length, velocity, bend, chance and repeats.
- **Skip** leaves a step untouched. **Hold** extends the preceding note into an empty step. **Delete** clears the selected step. Use **←** and **→** to move. **Jam** lets you play freely while remembering your place. Starting playback also switches to Jam. Tap **Write** beside the keys to resume, or click any melodic step while playing. **Done** or **Esc** closes the step controls. You can also start painting one-shots immediately.
- Scroll a note to change pitch. One undo reverses a whole scroll gesture. Scroll a one-shot step or Shift-scroll a note for velocity. Right-click or Shift-click to edit a step, add chord tones, or change probability and repeats. An empty step stays empty until you change a value or choose **Add step**.
- Drag the right edge of a note horizontally to shorten or extend it. The line under the pitch shows short lengths and shaded cells show held notes. Drag vertically from the same edge to bend up or down. Double-click the edge to reset.
- Right-click for finer control. Length ranges from 1/16 of a step to 16 steps. Bend moves up or down by up to 24 semitones. **Start bend** sets where the slide begins as a percentage of the note length. The starting pitch, duration and bend apply to the step, including its chord tones.
- Choose a recording mode beside the red record button. Press the button or **R** to start and again to stop. **Notes** records keys and pad hits into the grid. Playing slightly ahead of the beat snaps to the upcoming step, even across patterns. **Live mix** captures up to five minutes of stereo audio, including live playing and Punch FX. You can start the loop before or during the take, then listen back and save the WAV. **Space** pauses or resumes. **Shift + Space** rewinds.
- Select patterns A through D or turn on the chain icon to cycle all four. Copy takes a snapshot of the current pattern. Pick a destination whenever you like, even as the chain plays on. M and S mute or solo tracks in the sequence. Click a track icon to audition it.
- **Vary** lets you try ideas for one track or clear that track in the selected pattern. **New groove** and **Clear pattern** affect every track in that pattern. On a phone, open the sliders menu in **Steps** to find **Vary**.
- **⌘S** saves a named project with its audio in the local app library. The last working session also autosaves. Browser development sessions use separate storage.
- The download button exports the pattern or chain as a 48 kHz, 16-bit stereo WAV to Downloads. Export preserves track levels, mutes and effects, and uses a fixed master level so you can turn your speakers down. Use **Live mix** for a performance.

## Development

Use Node.js 24 and npm. Run `npm ci`, then choose a command.

| Command | Result |
| --- | --- |
| `npm run dev` | Start the local Vite development server. |
| `npm test` | Run the lightweight Node audio tests. |
| `npm run icons` | On macOS with librsvg installed, rebuild the app icons from [the synth artwork](tools/icon.svg) and [the small favicon](public/rift.svg). The generated files are checked in. |
| `npm run build:web` | Create the installable web app in `dist-web/`. Serve it over HTTPS or localhost. |
| `npm start` | Build and launch the Electron desktop app. |
| `npm run package` | Package for the current OS and CPU. The macOS build uses local signing and has no notarization. |
| `npm run package:tablet` | On macOS, generate the standalone iPad Xcode project and zipped web app. |

For the standalone iPad app, open the generated `release/<version>/Rift-iPad/Rift.xcodeproj` and select a signing team and your device in Xcode. Rebuilding the same release keeps the selected team. [Apple’s Personal Team limits](https://developer.apple.com/help/account/basics/about-your-developer-account) apply to free device signing.

### GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) runs the tests and builds the site on pull requests and pushes to `main`. Successful builds on `main` publish only `dist-web/`. To host a fork, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**, then run the workflow. The manifest, audio workers and offline cache work under a repository subpath. See [GitHub’s Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

### Source layout

Realtime playback and the export worker share `src/engine.ts`, `src/synth.ts`, `src/modulation.ts`, `src/effects.ts` and `src/sound.ts`. The instrument bank is in `src/patches.ts`. Factory grooves and pattern types are in `src/model.ts`. Four-bar arrangements live in `src/arrangements.ts` and additional drum voices in `src/drums.ts`. React controls communicate with the engine through `src/store.ts` and `src/audio.ts`.

## License and credits

Rift’s original source, presets and artwork are available under the [MIT License](LICENSE). React, Lucide, Inter and Space Grotesk retain their own licenses. The [runtime notices](https://danielgtaylor.github.io/rift/licenses.txt) are assembled from the installed dependencies during the build.

Amp Stack uses 22 bridge pickup recordings from [FreePats FSBS Electric Guitar Direct](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html#FSBS_Direct), released under [CC0](public/FreePats-CC0.txt). The recordings in `src/assets/bridge.json` are trimmed to the pick attack with crossfaded sustain loops and stored as base64-encoded 24 kHz mono signed 16-bit little-endian PCM. `src/guitar.ts` applies palm damping, distortion and cabinet filtering in real time.

The prepared bank ships with the source. To regenerate it, extract the 2022-09-11 SFZ + FLAC release of FSBS Direct. In a Python environment with NumPy, SciPy and SoundFile, run `python tools/bridge.py /path/to/samples/bridge` from the repository root.
