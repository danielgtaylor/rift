# Rift

[**Play Rift in your browser**](https://rift.voxelmud.com/) · [**Download for Mac** (Apple silicon)](https://github.com/danielgtaylor/rift/releases/latest/download/Rift-Apple-Silicon.zip) · [Release notes](https://github.com/danielgtaylor/rift/releases)

Rift is a polyphonic wavetable synth, sampler and step sequencer for desktop, tablets and phones. Layer two independent synths and five sample tracks, draw modulation, punch in glitch effects and export WAVs and MIDI. The audio engine runs locally. No account or plug-ins required.

[Install on Mac](#install-on-mac) · [Play on a phone](#play-on-a-phone) · [Install on iPad](#install-on-ipad) · [Build from source](#development)

![Rift playing Sunroof with the oscillator, filter spectrum, effects, sequencer and keyboard visible](docs/rift.png)

## Play your first loop

Look for **? Tips** by the filter, envelope, effects or pattern order. **Play A** and **Play B** compare two settings on the same recorded cello sound. Tap the active button to stop. Opening Tips is silent and leaves your project alone. The **Chain** example lets you step through bars and see what gets exported as you switch between **Edit B**, **Follow** and **Loop B**.

Open [Rift](https://rift.voxelmud.com/) and tap **Play** or press **Space** to start Sunroof. Hold **1** for talking vowels or tap **2** on the snare for a stutter. **3** builds tension and **4** slows the beat to a stop. Hold a **Punch FX** pad and drag with a mouse or finger. The arrows show what changes as you drag sideways or up and down. Release to drop back into the groove.

Use the arrow on a pad or right-click it to choose an effect. With the loop playing, hold any effect in the chooser to preview it, then release to hear the original loop. Tap to assign it. Choosing an effect already on another pad swaps the two. Each project saves its own four assignments for keys **1–4**. Swapping pads leaves previously recorded effects intact.

| Pad | Drag sideways | Drag up or down |
| --- | --- | --- |
| Stutter | Repeat rate | Pitch in semitones |
| Talkbox | OO through AH to EE | Throat size |
| Crush | Sample hold time | Quantization |
| Tape Stop | Braking time | Scratch forward or backward, even after it stops |
| Reverse | Slice length | Playback speed |
| Gravity | Grain length | Pitch spread |
| Laser | Carrier frequency | Metallic harmonics |
| Black Hole | Room size | Octave shimmer |
| Build Up | Rise duration | Filter sweep |
| Underwater | Depth | Swirl |
| Wobble | Pulses per beat | Growl |
| Screech | Resonant pitch | Bite |

**Pressure** adds a third axis to every Punch FX pad with a pressure-sensitive pen or Force Touch trackpad. Press lightly to blend the effect with the original sound, then press harder to bring it forward. The Z meter shows the mix. Fingers control X and Y at full mix.

**Aftertouch** shapes held synth and chromatic sample notes. Drag the Aftertouch tab onto a knob or tap it and pick **Add target**. On small screens it appears as **AT**. Start with **Vibrato** or **Cutoff**. Each finger can control pitch, vibrato, volume and pan independently. Shared controls like cutoff follow the strongest press on that track. The demos have aftertouch set up for both synths and every chromatic pad. In Sunroof, press into a long Lead note to open the filter and add vibrato and delay.

Try routing **Aftertouch** to **Distortion → Mix**. Press harder and watch the colored marker and percentage in Effects. The slider thumb stays at your saved mix. Open Distortion to see the same movement around the Mix knob. LFO assignments also show their live values.

Strike closer to the bottom of a piano key to play louder. Key position and optional tilt set the strike immediately. MIDI keyboards supply their own velocity. The sequencer records strike velocity and aftertouch separately. One-shot pads keep a consistent attack.

- In the Mac app or Safari, physically click a Force Touch trackpad and vary the pressure while holding. Tap-to-click has no pressure range.
- On iPhone or iPad, slide a held note up for more aftertouch and back toward the starting point to ease off. Try sliding one finger in a chord. Each note keeps its strike velocity. Slide sideways to play other notes. A pressure-sensitive stylus can supply direct pressure.
- Open **Settings → Pressure** or **••• → Pressure** to test your device. Choose **Light**, **Normal**, **Firm** or **Off**. This setting stays on the device. When no signal is available, key position sets velocity and Punch FX plays at full strength.

Open **Effects → Glitch** and try **Remix** for a shifting mix of chops, echoes, crushed hits, chirps, repeats, reversals and tape dives. **Shred** favors cuts and repeats. **Arcade** leans into pitch sweeps. Set **Rate** to choose the beat division and turn up **Chaos** for more extreme changes. **Gate** keeps the original rhythmic on/off effect. Older projects with Glitch enabled open in Gate mode.

On a phone or tablet, open **•••** or **Settings** and tap **Enable tilt**. Hold the device in a comfortable playing position and allow motion access if prompted. Tilt left to bend held synth and chromatic sample notes up, right to bend down. Lean forward before a strike to play louder, back to play softer. The marker above the keys shows bend and velocity. Choose a bend range of ±2, ±7 or ±12 semitones, turn off either gesture, or tap **Recenter**. Tilt is optional for each session and leaves sequencer playback alone. Record **Live mix** to capture the bends. Motion access requires a compatible browser and a secure context.

Tap the current project name and choose **New beat** for an empty four-bar project with Sunroof’s instruments. It starts with pattern A looping at 120 BPM. Tap **Save project** in that same menu to name your work.

Open **Projects & demos** to see your saved projects and sixteen demos. The two lines in each preview show the melody and bass across all four bars. Each demo loads the entire arrangement and keeps your master volume. When you switch away from unsaved edits, tap **Return to draft** in the message to jump back. The same command in **Projects & demos** brings back the last unsaved project you left, even after browsing several demos and reopening Rift. **Earlier drafts** lists up to two more. When two windows edit the same session, their autosaves branch. A reload returns to that tab’s last successful save. A new window without that history resumes the most recent save. The other sessions appear with the drafts. Rift keeps up to eight recent sessions. Save a named project with **⌘S** to keep it in your local library.

If an older Rift build saved work on this device, check **Projects & demos → Earlier drafts & older Rift autosave**. Choose **Open a copy** beside the older song. Rift adds “(recovered)” to its name and leaves the original autosave intact. Use **Save project** to keep the copy. If Rift cannot autosave, use **Save a copy** before quitting.

To move a song between devices, choose **Projects & demos → Save a copy**. The `.rift` file includes both synths, sample recordings, effects, arps, patterns A–D, your chain order, aftertouch and Punch FX. You can save it to Files or send it via AirDrop. On the other device choose **Projects & demos → Open file**, or drop the file onto Rift. It opens as an editable copy at the receiving device’s listening volume. Choose **Save project** to add it to **My projects**.

Choose **Lead sound** or **Bass sound** to change a single instrument while keeping your beat and samples. **Wave** changes just the selected oscillator. Undo with **⌘Z**.

## Install on Mac

On an Apple silicon Mac running macOS 12 or later, [download the latest ZIP](https://github.com/danielgtaylor/rift/releases/latest/download/Rift-Apple-Silicon.zip), unzip it and drag **Rift.app** into **Applications**. Quit Rift before replacing an older copy.

Keep one working copy in Applications and store backups as ZIP files. The window title and **About Rift** show the version and a short build ID. **View → Show Rift in Finder** reveals the running copy. Rift labels copies outside Applications in the title. Quit older versions before opening a newer one.

Rift is signed locally and hasn't been notarized by Apple. If macOS blocks the first launch, review [Apple’s guidance on opening downloaded apps](https://support.apple.com/en-us/102445). You can also [play in your browser](https://rift.voxelmud.com/). The Mac app and browser keep separate project libraries.

## Play on a phone

Open [Rift](https://rift.voxelmud.com/) on your phone. Tap **Projects & demos** to pick a groove, press **Play**, and hold a colored pad for a live effect. The piano and pads stay within reach while you move between editors.

On iPhone, add Rift to the Home Screen and launch it from there before saving your first project. A Safari tab and the Home Screen app can have separate libraries.

<img src="docs/phone.png" alt="Phone synth with live output, punch effects and a one-octave piano" width="320"> <img src="docs/steps.png" alt="One track of the phone sequencer with all 16 steps visible" width="320">

- **Sound** selects Lead, Bass or Sampler. The colored menu above the keys shows the current instrument. Pick another sound there to switch the keyboard and editor together.
- **Shape** opens the filter, envelope and two LFOs. Tap an LFO’s target menu to assign a knob. Play the keys while adjusting the amount. For samples this tab becomes **Trim**, with a larger waveform.
- **Steps** shows one track at a time. Pick a colored track. For synths and chromatic samples, tap a step and play a key. For one-shots, tap or drag to paint hits. Tap **Edit** for finer adjustments, then **Done** to go back to painting. Opening another project also turns editing off. The small moving grid shows all seven tracks. Tap the sliders icon for swing, undo, redo and pattern tools.
- **Effects** opens the rack. Tap the effect icon to switch it on or off, or its name for more controls.
- **•••** opens project saving, export, master volume, rewind and the metronome.

Turn the phone sideways and tap the expand icon beside the octave controls for [two octaves with pitch and modulation wheels](docs/keyboard.png). Expanding keeps the current step and **Write / Jam** choice. Tap the restore icon to return to the grid. If an earlier version is cached, open Rift online, wait a few seconds and reload.

## Install on iPad

Open [Rift in Safari](https://rift.voxelmud.com/), tap **Share → More → Add to Home Screen**, turn on **Open as Web App** and tap **Add**. Launch the icon once while online so the instrument can finish caching. [Apple’s Home Screen guide](https://support.apple.com/en-gb/guide/ipad/ipad8f1f7a29/ipados) covers the installation steps.

Play chords with multiple fingers. Tap **Sound**, **Effects** or **Sequencer** to change views. The moving pattern also opens the sequencer. Tap a step and play a note, or drag to paint one-shots. Painting selects that row for the keyboard, effects and Vary menu unless you're holding keys or have a chord latched. Enable **Edit steps** and tap a note to change length, pitch or bend. Tap **Done** to return to painting. Use the LFO target menu to assign modulation.

If notes light up but you hear nothing, check Rift’s speaker button, the device’s media volume and the selected audio output. Rift requests music playback on touch browsers that support the [Audio Session API](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type). On older iPhones, try switching off [Silent Mode](https://bugs.webkit.org/show_bug.cgi?id=237322) as a quick check. To pick up a new build, open Rift online, wait a few seconds and reload. Keep your site data to preserve your songs.

Rift saves songs and samples locally on your device. It has no account system or upload service. Browsers, installed web apps and standalone apps can have separate libraries. If you or your browser clear site data, projects and offline files may be lost. Keep a `.rift` copy to edit later or export a WAV to listen anywhere.

## Four-bar grooves

Each demo plays A through D by default. Select a letter to edit that pattern while the arrangement plays. Choose **Loop B** to hear just B, then click **Chain** to return to the arrangement. Each demo has two synth tracks, five sample pads, aftertouch and recorded Punch FX. The last pad plays chromatically. Ironwood and Cup Club also use the fourth pad as a pitched instrument. The remaining pads are one-shots. Each track has its own effects settings.

| Groove | Style | BPM | Try this |
| --- | --- | --- | --- |
| Sunroof | Synth pop | 122 | Listen for the Sun Keys pickup at the end of B. On Bass, switch LFO 2 off and on to hear how it makes room for the kick. |
| Cup Club | One sample | 105 | Mute Lead and Bass to hear the original five-pad loop. Solo Lead, hold C4 and drag up and down on the waveform. |
| Ironwood | Cello quartet | 106 | Solo Lead and Cello Arco for the two melodies. Add Bass and Cello Chop to hear them trade bow strokes in C. |
| Corner Store | Classic hip-hop | 93 | Tap out a new rhythm on Soul Cut. Try sliding from A♭5 down to F5 on Coastline and use Tape Stop on the last beat. |
| Sky Harbor | Video game | 132 | Play short Pizzicato chords under the Wind Rider melody. |
| Morning Room | Acoustic piano | 60 | Solo Lead and Bass for the two hands of the upright. Try varying the pressure on a held chord. |
| Byte Rush | Chiptune | 174 | Use Stutter to turn a Bit Coin chirp into a rapid trill. |
| Glass Armada | Glitch hop | 92 | Play Torn Wire against the strings. Listen for the backbeat to drop into half-time in C, then try Stutter over the clap in D. |
| Fault Lines | Prog metal | 111 | Count groups of 3, 2, 2 across the beat. Listen for the palm mutes on step 5 of A and B. Raise their velocity to let the low C ring. |
| Tidal Glass | Ambient | 66 | Hold a chord and sweep Underwater slowly across the pad. |
| Disco Pit | Techno metal | 136 | Play Rave Choir over the offbeat bass. Listen for Crowd Hey before the half-time guitar breakdown in C. |
| Dead Letter | Industrial rock | 96 | Press into a low note on Trip Coil. Listen for the guitar wall in C and the exposed Spool Keys at the end of D. |
| Jawbreaker | Hard dubstep | 146 | Follow the snare roll in B into the drop in C. Solo Bass and Razor together. Hold F2 on Razor and press to change the growl and gate while staying in tune. |
| Rust Ritual | Industrial | 107 | Solo Arc Welder and Scrapyard. Drag Crush across the beat. |
| Jump Start | Hard techno | 152 | Solo Hard Kick and Bass together. Listen to the bass between kicks and the gap at the end of B. Bring back Lead to hear the hook return in harmony in C. |
| First Light | Uplifting trance | 138 | Open Lead’s Arp settings and change Played to Up/down. Listen for the kick returning in C. Select Halo to draw a new Trance Gate rhythm. |

**Cup Club** starts with one synthesized **Cup Tap**. The five pads turn it into a kick, rim hit, reversed swell, chromatic bass and keys. On Lead, **Ripple** scans Cup Keys on oscillator A and the reversed Cup Rise on B. Aftertouch moves the scan toward the attack and increases Warp. On Bass, **Undertow** combines Cup Bass with Cup Rim through a stepped filter. Tap **Sampler** to see the original trims and effects.

## Lead and Bass

Both play at the same time. Click a track name or the **Lead** or **Bass** tab to choose which instrument the keyboard, MIDI input and recorder control. Each part has its own keyboard octave, oscillators, filter, envelope and two LFOs. Each synth and sample has its own effects rack. The name in the Effects header follows the selected instrument. A colored dot in the sequencer marks tracks with active effects. Only Punch FX act on the combined mix.

Use the arrows beside **Lead sound** or **Bass sound** to hear each instrument, or tap the sound name for the list. Pick any of 59 patches for either part without changing the other part or the pattern. Try **Copper Bells** over **Deep Sub**, **Bamboo Air** over **Nylon String**, or **Pixel Arp** over **Wobble**. Use the waveform menu on the left to change just one oscillator.

### Start with a basic waveform

Choose **Init · New sound** in **Lead sound** or **Bass sound** to start with one clean sine. This resets the selected synth, its effects and its aftertouch assignments in one undoable step. Your patterns, mixer and other instruments stay as they were. The sound arrows skip Init.

Open **Wave → Basic Shapes** on either oscillator. Picking a basic shape resets its shape controls and keeps your tuning, unison and modulation routes.

- **Sine**, **Triangle**, **Saw** and **Square** start clean. Turn **Phase** to shift one oscillator relative to the other, or **Warp** to reshape it.
- **Pulse** starts at 25% width. Widen it to 50% for a square wave.
- **Basic Morph** blends from sine through triangle and saw to square. Tap a shape name below the wave or drag along the scale. For a slow sweep, set **Morph** to 50%, drag **LFO 1** onto it and turn up the LFO depth and routing amount.
- **Noise** starts white. Turn **Color** toward **Pink** for a softer sound with equal energy per octave. A dedicated filter colors the noise, leaving the synth filter free. Raise **Hold** to repeat each noise sample for a crunchy, digital texture.

### Play an arpeggio

Tap **Arp** beside the keyboard, then hold a chord. Try **A D G** on a computer keyboard. The brighter key follows the sounding note. Tap the arrow beside Arp to change the order, rate, octave range or gate length. **T** marks triplets. **Latch** keeps a chord going until you play a new one. Turn Latch off or switch instruments to release it.

Tap the 16 rhythm bars to cycle through a hit, a rest and an accent. Drag to paint several at once. In the sequencer, enter a chord and tap **Hold** to extend it across empty steps. **Notes + FX** keeps the original chord, length and pressure editable. Switch Arp off to hear the chord together. MIDI and audio exports include the generated notes.

**Sync** follows the playing bar, so a chord that lands on a rest waits for the next hit. **Retrigger** starts the rhythm at the first cell with each new chord. Try putting an accent on the first cell and playing chords on different beats to hear the difference. With the loop stopped, both modes start at the first cell.

Lead, Bass and each chromatic sample have independent Arp settings. One-shots keep their usual pad controls.

### Turn a sample into a wavetable

Choose **Lead** or **Bass**, then oscillator A or B. Open the waveform menu at the top left of the graph and pick one of the five **Sample pads**. Hold a key and drag up and down to scan the sample with **Position**. Drag sideways to change **Warp**. Try routing an LFO or aftertouch to Position.

The oscillator follows the pad's audio, trim handles and Reverse setting. Replace the recording to change the synth, or mute the pad to hear the synth alone. Tuning, volume and effects stay independent. Each oscillator can use a different pad, including one you recorded yourself.

## Modulation

- Drag **LFO 1** or **LFO 2** by its tab onto a highlighted knob or effect mix slider. Leave Filter or Envelope open to reach its knobs. Assign the same LFO to multiple targets, or both LFOs to one knob.
- Right-click the destination to adjust either amount, invert it with a negative value, or remove the connection. The moving dot shows the combined modulation. Click an LFO tab to edit it and use its targets button for a list of connections.
- **Random** gives eight fresh, held values each cycle. **Stepper** repeats eight values you paint directly on the graph. Rate sets the length of a complete cycle. Smooth softens transitions.
- Each glowing point in **Envelope** follows one voice through attack, decay, sustain and release. Hold a chord and release one key at a time to see the voices separate.

## Sound design

- Drag the wave vertically to scan through a table and horizontally to warp it. Try OSC B an octave below OSC A. The stacked and flat views show the selected oscillator. Sources such as FM Bell, Plucked String and Breath also change over the lifetime of a note.
- Try **JP Super Saw** for seven detuned saws. **Mix** blends the six outer voices into the center, **Width** spreads them in stereo and **Detune** controls their tuning. **Skyline** and **Afterglow** pair it with **JP Low Pass**.
- In **Envelope**, switch **Poly** to **Mono** to play one note at a time. **Legato** keeps the envelope going when notes overlap. **Glide** controls slide time. Try overlapping notes on **Lemon Drop** with the **Acid 18** filter, or switch to **Slip Drive** for **Ladder 24** bass.
- In **Chorus**, try **Juno I** or the faster **Juno II**. In **Glitch**, select **Trance Gate** and draw 16 volume levels, or try **Pump** for a tempo-synced dip and recovery. Pump follows the clock even when the kick is muted.
- Choose **Upright Piano** to play a sampled acoustic piano. Drag the display vertically for **Tone** and sideways for **Felt**. Play softly for a darker attack.
- Choose **Solo Cello** for a sustained bowed string. Drag vertically for **Tone** and sideways for **Bite**, the strength of the short bow attack. Try **Cantabile** for melody or **Black Rosin** for sharper low strokes.
- Choose **Amp Stack** for sampled electric guitar. Drag the display vertically for Tone and horizontally for amp Gain. The bright line follows the cabinet output as you play. Unison at 2v plays a different take on each side. In **Downstroke**, OSC B adds the fifth. Turn it off for single-note riffs.
- Drag the point on the filter to set cutoff and resonance. Its background spectrum shows the master output. In **Envelope**, pull the peak right for a slower attack. Drag the middle point sideways for decay and vertically for sustain. Pull the last point left for a longer release.
- Drag a filled slider sideways or tap its track. Click the number or press **Enter** for exact entry. Press **Esc** to cancel. Double-click the track or press **Delete** to reset. Right-click a routable Mix control to adjust its links.
- Drag a knob vertically or horizontally, hold **Shift** for finer control, or double-click the dial to reset. Tap the value below a knob to type an exact setting. For example, type **420** for a 420 Hz cutoff. Tap an effect’s power button to switch it on, click the name for parameters, and drag its dotted handle to reorder it. Raising either Mix control enables the effect. The power button in the Effects header bypasses just that track.
- For a heavy bass, select **Bass**, open **Effects → Distortion**, choose **Growl**, and drag **LFO 2** onto **Tone**. Try **Fold** for a harsher texture. **Classic** keeps the original soft saturation.
- Play the on-screen keyboard or the computer keys shown on it. Piano keys, pads and Punch FX follow physical QWERTY positions even on other keyboard layouts. Use **[** and **]** to change octave. Use the settings button to connect MIDI inputs. Rift supports note velocity, channel and polyphonic aftertouch, pitch bend and CC1.

## Samples and recording

- Select **Sampler** and tap a pad. Pick one of 66 sounds, drop audio on the pad, or use **Import**. Clips are downmixed to mono at 48 kHz and limited to 60 seconds. Preview the file and check the destination and any linked synth oscillators. For a pad with steps, choose **Keep rhythm** or **Clear rhythm** before replacing it. **Undo** restores the sound and steps together.
- In sample review, **Play** previews the take and **Stop** returns to its start. Drag the seek bar or use the arrow keys on it. The player shows elapsed and total time in milliseconds for hits under a second. Switching **Trim silence** resets the preview and updates the time for the trimmed clip.
- Use the pencil in the **Sampler** header to rename a pad. Its name follows it through the keyboard, sequencer and Effects. The original library sound keeps its name.
- Tap **Copy** beside the pencil, choose one or more destination pads, then confirm. **Whole sound** gives each copy its own name and duplicates the trim, tuning, mode, mix, effects and aftertouch. **Audio only** replaces the recording and keeps each pad’s name and settings. Both keep the destination steps, mute and solo. **Undo** restores all the pads together.
- Try it in **Cup Club**. Import or record a short tap on Cup Keys, then choose **Copy → Audio only → Select all**. The four other pads keep their different sounds and the linked synth oscillators follow your recording. Crop any copy without changing the others.
- **One shot** is the default for new drum parts. On a touch screen, one-shots turn the keyboard into five playable sample pads. Tap lower on a pad for a louder hit. Choosing a chromatic pad or a synth brings the piano back. On desktop, any key triggers the selected one-shot at its own tuning. Click or drag across its sequencer row to add or erase hits.
- Choose **Chromatic** to play notes and chords on the piano, computer keyboard or MIDI controller. **C4** matches the pad. Lower keys play it slower and higher keys play it faster. Release a key to fade out its note. Try recording a single sung word and playing a chord.
- The mode applies to this pad across all four patterns. Switching back to Chromatic restores the pitches of steps you kept. The pads and **Z X C V B** always trigger the full selection.
- **Mic** and **Resample** let you pick the destination pad first. For **Mic**, tap **Start mic**, allow access if asked and wait for the red timer. You can cancel while waiting.
- **Resample → Arm on sound** waits for the first sound in the mix, including a running loop. With playback stopped, it clears old echoes so you can switch instruments and play when ready. **Record now** starts immediately and keeps any lead-in. The red stop button shows the original destination pad and elapsed time, even if you switch instruments. Stop within 59 seconds or wait for the timer. Listen to the take, then discard it or replace the pad. If Rift detects silence at the edges, try **Trim silence**. It starts on for armed takes. Restore the full recording anytime with **Reset trim** before cropping. Keep its rhythm or clear its steps across all four patterns. If the take lasts longer than one beat and the pad has steps, choose one of these options before replacing it.
- **Live mix** and **Resample** capture track levels, inserts and Punch FX at a fixed output level. You can mute the speakers or change the master volume during a take. The metronome and count-in stay out of the recording.
- Adjust **Volume**, **Tune** and **Reverse** for each pad. Volume is linked to the track mixer, where you can also set pan.
- Tap the waveform to listen. **Stop** on the waveform ends the preview while sequenced hits keep playing. Drag the edges to trim playback and tap **Reset trim** to play the whole sample again. **Crop** permanently removes audio outside the selection from this pad’s clip. It leaves the original file and other pads alone. Use **Undo** to restore the clip with its previous trim during this session. Tap the download arrow beside **Sampler** to save the trimmed sample as a mono WAV. It includes Reverse and preserves the original level and pitch before the instrument’s tuning, volume and effects.

## Sequencing and export

- Click a step on Lead, Bass or a chromatic pad and play a key or chord. Slide to change a pitch before you lift your finger. Release the last key to advance. Finishing step 16 returns the keys to free play. Playback is optional. The highlighted pitches show the current step. Replacing them keeps its length, velocity, bend, chance and repeats.
- **Skip** leaves a step untouched. **Hold** extends the preceding note into an empty step. **Delete** clears the selected step. Use **←** and **→** to move. **Jam** lets you play freely while remembering your place. Starting playback also switches to Jam. Tap **Write** beside the keys to resume, or click any melodic step while playing. **Done** or **Esc** closes the step controls. You can also start painting one-shots immediately.
- Scroll a note to change pitch. One undo reverses a whole scroll gesture. Scroll a one-shot step or Shift-scroll a note for velocity. Right-click or Shift-click to edit a step, add chord tones, or change probability and repeats. An empty step stays empty until you change a value or choose **Add step**.
- Drag the right edge of a note horizontally to shorten or extend it. The line under the pitch shows short lengths and shaded cells show held notes. Drag vertically from the same edge to bend up or down. Double-click the edge to reset.
- Right-click for finer control. Length ranges from 1/16 of a step to 16 steps. Bend moves up or down by up to 24 semitones. **Start bend** sets where the slide begins as a percentage of the note length. The starting pitch, duration and bend apply to the step, including its chord tones.
- Choose a recording mode beside the red record button. Press the button or **R** to start and again to stop. **Notes + FX** records keys, aftertouch, sample hits and Punch FX into the grid. Playing slightly ahead of the beat snaps to the upcoming step, even across patterns. **Live mix** captures up to five minutes of stereo audio, including live playing and Punch FX. You can start the loop before or during the take, then listen back and save the WAV. **Space** pauses or resumes. **Shift + Space** rewinds.
- Turn on **Count-in** in the recording menu for four clicks and a visual countdown. **Notes + FX** then starts at the beginning of the current bar. Turn on **Start loop with Live mix** to start recording and playback together from the first bar, or leave it off to play freely. Press **R** or tap the countdown to cancel. Count-in starts off, remembers your choice on this device and skips the wait when the loop is already playing.
- Try routing aftertouch to **Distortion → Mix**, then record a chord and slide one finger up or press harder with a pen or trackpad. A dot on the step’s length line marks recorded pressure. Open the step editor, select a note and use **Clear** beside its curve to remove only its aftertouch. The curve follows changes to note length, pitch and repeats. You can change the target even after recording.
- To add Punch FX to an existing beat, press **R**, hold and drag a pad, then press **R** again. Orange underlines mark affected steps. The gesture remembers the effect, X/Y motion and mix pressure even if you swap pads. A new pass replaces only the time you touch. Playing a pad live temporarily takes over. Use **Vary → Clear Punch FX** to remove a pattern’s gestures while keeping its notes. **⌘Z** undoes a recording pass.
- With **Chain** off, select a letter to loop one bar. With **Chain** on, selecting a letter keeps that pattern in the grid for editing while playback and export follow the order. **Editing B** can sit beside **Playing A**. Choose **Follow** to move the grid with playback. Starting **Notes + FX** also turns Follow on. **Loop B** plays and exports just B. Turn **Chain** back on to restore your order.
- Open the arrow beside **Chain** for up to 16 bars. Tap a letter to add it. Select a numbered bar to move it earlier or later, duplicate it or remove it. The arrow keys select bars, Shift with an arrow moves a bar, and Delete removes it. Dim letters still take a bar. Changing A updates every A. **Use chain** applies the draft order. Cancel leaves the previous order intact.
- **Copy** takes a snapshot of the current pattern. Pick a destination whenever you like, even as the chain plays on. M and S mute or solo tracks in the sequence. Click a track icon to audition it.
- **Vary** lets you try ideas for one track or clear that track in the selected pattern. **New groove** and **Clear pattern** affect every track in that pattern. On a phone, open the sliders menu in **Steps** to find **Vary**.
- **⌘S** saves a named project with its audio in the local app library. The last working session also autosaves. Browser development sessions use separate storage.

### Turn a loop into a shareable arrangement

1. In **New beat**, put some steps in A. Select **Copy**, then B. Select B to edit it and change one hit.
2. Open the arrow beside **Chain** or choose **Export → Arrange patterns**. Expand **From loop to Full mix** and try the suggested order, or choose **Clear** and add **A A B**. Select **Use chain**.
3. At 120 BPM, **A A B** takes six seconds. In **Export**, set **Repeat** to **2×** for a 12-second loop. Choose **Song** for a 14-second version with a clean start and an ending. Select **Full mix** for a WAV anyone can listen to. Use **Save a copy** instead to share a project someone can edit.

### Export options

Choose a pattern or enable **Chain**, then tap the download button (**••• → Export** on phones). Check the bar order and use **Repeat** to see the total length before exporting. Repeats apply to this export only, up to eight passes or 80 seconds including the ending. **Loop** wraps the effects around to the start. **Song** starts clean, lets releases and one-shots ring for two extra seconds and fades the final half-second. The ending applies to every WAV. MIDI ends at the last bar. On Mac, Rift confirms once the file is written. In a browser, check your downloads. Exports follow mute and solo. You can turn the master volume down without changing the files.

| Choice | What you get |
| --- | --- |
| **Full mix** | One 48 kHz, 16-bit stereo WAV including recorded aftertouch and Punch FX. Use **Live mix** beside the record button to capture live playing. |
| **Individual tracks** | A ZIP with seven aligned 48 kHz, 24-bit stereo WAVs. Tap the arrow next to this option to save just one track. |
| **MIDI sequence** | A standard format 1 MIDI file with tempo, seven named parts, swing, repeats, velocity, bends and polyphonic aftertouch. Choose sounds in the receiving app. |
| **Everything** | The mix, seven tracks and MIDI in one ZIP. Chance steps are decided once so the files agree. |

To remix, set your session to the BPM in the filename and place the seven WAVs at the same starting point. Each track keeps its level, pan and effects with extra headroom. The full mix applies Punch FX and master processing to the combined sound, so use it as a reference.

MIDI one-shots use channel 10 and notes 36, 38, 42, 46 and 49 in pad order. Synths and chromatic pads use their track number as the channel. Bends affect all notes on that channel, and expression depends on the receiving instrument.

## Development

Use Node.js 24 and npm. Run `npm ci`, then choose a command. The native Mac trackpad bridge uses the Xcode command line tools and the Node headers that accompany a standard Node installation. It observes pressure only inside Rift.

| Command | Result |
| --- | --- |
| `npm run dev` | Start the local Vite development server. |
| `npm test` | Run the lightweight Node audio tests. |
| `npm run test:tips` | Check Tips, drafts and step entry in a muted Electron window with a temporary project library. |
| `npm run icons` | On macOS with librsvg installed, rebuild the app icons from [the synth artwork](tools/icon.svg) and [the small favicon](public/rift.svg). The generated files are checked in. |
| `npm run build:web` | Create the installable web app in `dist-web/`. Serve it over HTTPS or localhost. |
| `npm start` | Build and launch the Electron desktop app. |
| `npm run package` | Package for the current OS and CPU. On Apple silicon, sign and verify the app locally and create `release/<version>/Rift-Apple-Silicon.zip`. |
| `npm run package -- --local` | On Apple silicon, create a verified ZIP in a unique `release/Local-<version>-…/` directory. Packaging leaves no extra launchable app in the release folder. |
| `npm run package:tablet` | On macOS, generate the standalone iPad Xcode project and zipped web app. |

For the standalone iPad app, open the generated `release/<version>/Rift-iPad/Rift.xcodeproj` and select a signing team and your device in Xcode. Rebuilding the same release keeps the selected team. [Apple’s Personal Team limits](https://developer.apple.com/help/account/basics/about-your-developer-account) apply to free device signing.

### GitHub releases

Publish each stable version as a `v<version>` tag with its release notes. Attach `Rift-Apple-Silicon.zip` before marking the release latest. Keep the filename unchanged so the [permanent Mac download](https://github.com/danielgtaylor/rift/releases/latest/download/Rift-Apple-Silicon.zip) follows each [new release](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases).

### GitHub Pages

For a test build, run `VITE_RIFT_PREVIEW=1 npm run build:web` and serve the contents of `dist-web/` at a separate path such as `/rift/preview/`. The test build uses the name **Rift Preview** and separate local project and pressure settings. Each deployment path has its own offline cache.

The [Pages workflow](.github/workflows/pages.yml) runs the tests and builds the site on pull requests and pushes to `main`. Successful builds on `main` publish only `dist-web/`. To host a fork, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**, then run the workflow. The manifest, audio workers and offline cache work under a repository subpath. See [GitHub’s Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

### Source layout

Realtime playback and the export worker share `src/engine.ts`, `src/synth.ts`, `src/modulation.ts`, `src/effects.ts` and `src/sound.ts`. The instrument bank is in `src/patches.ts`. The scores, instrument settings and Punch FX gestures in `src/arrangements.ts` become editable projects in `src/model.ts`. Additional drums and sampler sounds live in `src/drums.ts` and `src/tones.ts`. React controls communicate with the engine through `src/store.ts` and `src/audio.ts`.

## License and credits

Rift’s original source, presets and artwork are available under the [MIT License](LICENSE). React, Lucide, Inter and Space Grotesk retain their own licenses. The [runtime notices](https://rift.voxelmud.com/licenses.txt) are assembled from the installed dependencies during the build.

Amp Stack uses 22 bridge pickup recordings from [FreePats FSBS Electric Guitar Direct](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html#FSBS_Direct), released under [CC0](public/FreePats-CC0.txt). The recordings in `src/assets/bridge.json` are trimmed to the pick attack with crossfaded sustain loops, in 24 kHz mono. `src/guitar.ts` applies palm damping, distortion and cabinet filtering in real time.

Upright Piano uses nine soft notes from [FreePats Upright Piano KW](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html#UprightKW), also [CC0](public/FreePats-CC0.txt). The recordings in `src/assets/upright.json` cover C2 to C6 in half-octave steps. They are trimmed, faded and downmixed to 16 kHz mono. `src/piano.ts` selects the nearest recording and shapes its tone in response to velocity and pressure.

Solo Cello, Cello Arco and Cello Chop use 15 individual bow strokes from [Karoryfer × bigcat cello v1.001](https://github.com/sfzinstruments/karoryfer-bigcat.cello/tree/v1.001), released under [CC0](public/Cello-CC0.txt). The 16 kHz mono bank in `src/assets/cello.json` combines seven pairs of sustained and staccato recordings with a softer middle C. Soul Cut combines an original upright chord with that softer cello.

All three prepared banks ship with the source as 16-bit PCM, packed without loss in the text format that `src/pcm.ts` describes. Only the page carries them. It unpacks an instrument when a song first uses it, and sends the result to the audio thread and the export worker with the song. To regenerate the banks, extract the SFZ + FLAC releases of FSBS Direct (2022-09-11) and Upright Piano KW (2022-02-21), plus the cello library above. From the repository root, run these commands in a Python environment with NumPy, SciPy and SoundFile. Then pack the three files they write.

```sh
python tools/bridge.py /path/to/guitar/samples/bridge
python tools/upright.py /path/to/piano/samples
python tools/cello.py /path/to/cello/Samples
for bank in bridge upright cello; do node tools/pack.mjs $bank.json src/assets/$bank.json; done
```


## VoxelMud Kit

This checkout includes the shared files it uses in `vmkit/`. Builds work independently. To update them, edit `vmkit.json` as needed and run `npm run kit:sync -- ../synth2` from a sibling `voxel-mud` checkout. Review the diff, run the app tests and include `vmkit/versions.json` with the changes.

Browser projects belong to their original site. If you still use an older installation, save editable copies there before moving to the new address.
