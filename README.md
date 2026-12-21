![EchoAtlas · violet headphones and a sound wave](cover.jpg)

# EchoAtlas

**[Open the audio lab ↗](https://prottete.github.io/echoatlas/)** · [Signal processing](model.js) · [Tests](model.test.js)

Can you tell a rising tone from a falling one if you throw away most of the audio? EchoAtlas turns a clip into 17 numbers, finds its closest neighbors and shows where that shortcut breaks down. All computation runs in your browser.

![EchoAtlas displaying a rising signal and one misclassified example](preview.jpg)

## Hear the mistake

1. Press **Rise**, then **Play clip**. The bright ridge climbs the spectrogram. Switch to **Fall** and watch the sign of *Shift* change.
2. Read the **Fall** row in the matrix. With three neighbors, one falling example gets mistaken for a rising sweep.
3. Move **Neighbors** to one. The orange cell disappears. Try eleven and watch it come back.

| Neighbors | Correct out of 24 | Data |
| ---: | ---: | --- |
| 1 | 24 | Deterministic synthetic clips |
| 3 | 23 | Same clips |
| 5 | 23 | Same clips |

The test leaves one clip out at a time and fits feature scales on the remaining 23. These examples come from four generators. Tuning on that same small bank can flatter a model. A useful next test is to train on recordings from one room and evaluate in another.

## Train a different classifier

Try desk taps and finger snaps. **Clear** the demo bank, open several different recordings per label, type the label and press **Add clip**. Keep a few recordings aside. Open those without adding them and tally the predictions. The live vote excludes exact copies of the current vector.

**Export** saves labels and numeric features as JSON. **Import** replaces the bank. There is no automatic save. Treat the exported features as potentially sensitive. The app makes no network requests for analysis.

## Under the hood

| Stage | Implementation |
| --- | --- |
| Decode | Browser-supported audio up to 6 MiB. Use channel one at 16 kHz for up to two seconds. The decoder reads the entire file, so choose short recordings. |
| Transform | A Hann window covers 512 samples. A radix-2 FFT advances by 128 samples per frame. The time-frequency display emphasizes low frequencies. |
| Describe | Twelve normalized band energies, zero-crossing rate, mean and spread of the spectral centroid, its shift between halves and a level ratio. |
| Vote | Scale each dimension by training standard deviation with a 0.045 floor. Weight neighbors by `1 / (0.05 + distance)`. The bars show vote share, with no calibration or unknown class. |
| Check | Leave one example out and repeat. Rows show true labels, columns show predictions. Duplicate vectors are rejected. |

## Run locally

Download the repository and open `index.html`. No server, model download or API key is required. Run `node --test` with Node 22 to check the signal processing and classifier. The [browser check](browser-check.cjs) uses Playwright and Chrome at 390 and 1280 pixels.

The cover is an AI-generated illustration. The spectrogram in the app is drawn from the current clip.
